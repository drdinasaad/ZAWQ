import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { requestServerAccountDeletionWithDeps } from '../src/services/accountDeletionClient';
import { executeAccountDeletionFlowWithDeps } from '../src/contexts/AuthContext';
import {
  clearPendingAuthDeletionMarker,
  clearUidScopedStorage,
  FirestoreDeletionBackend,
  hasPendingAuthDeletionMarker,
  resumePendingDeletions,
  setPendingAuthDeletionMarker,
} from '../src/services/firestoreDeletionService';
import {
  createMemoryStorage,
  resolveUserScope,
  USER_SCOPED_KEYS,
  writeScopedJson,
} from '../src/services/userStorage';

test('Frontend Deletion 1: requestServerAccountDeletionWithDeps sends Bearer token, omits target UID in body, force-refreshes token, and validates response strictly', async () => {
  const capturedCalls: Array<{
    url: string;
    method: string | undefined;
    authHeader: string | undefined;
    body: Record<string, unknown>;
    forceRefreshArg: boolean | undefined;
  }> = [];

  const mockFetch = async (
    responseBody: unknown,
    status = 200
  ): Promise<typeof fetch> => {
    return (async (input, init) => {
      const headers = new Headers(init?.headers);
      const parsedBody =
        typeof init?.body === 'string' ? JSON.parse(init.body) : {};
      capturedCalls.push({
        url: String(input),
        method: init?.method,
        authHeader: headers.get('Authorization') ?? undefined,
        body: parsedBody,
        forceRefreshArg: true,
      });
      return new Response(JSON.stringify(responseBody), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;
  };

  let tokenRefreshCalls = 0;
  const user = {
    uid: 'uid-frontend-1',
    isAnonymous: false,
    getIdToken: async (forceRefresh?: boolean) => {
      tokenRefreshCalls += 1;
      assert.equal(forceRefresh, true);
      return 'fresh.id.jwt';
    },
  };

  // 1. Confirmed full deletion
  const okRes = await requestServerAccountDeletionWithDeps({
    getCurrentUser: () => user,
    fetchImpl: await mockFetch({
      ok: true,
      uid: 'uid-frontend-1',
      firestoreCleanupCompleted: true,
      authDeleted: true,
    }),
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.authDeleted, true);
  assert.equal(tokenRefreshCalls, 1);
  assert.equal(capturedCalls[0].url, '/api/account/delete');
  assert.equal(capturedCalls[0].method, 'POST');
  assert.equal(capturedCalls[0].authHeader, 'Bearer fresh.id.jwt');
  assert.deepEqual(capturedCalls[0].body, {});
  assert.equal('uid' in capturedCalls[0].body, false);
  assert.equal('targetUid' in capturedCalls[0].body, false);

  // 2. Partial HTTP 200 (authDeleted !== true) MUST NOT report deletion succeeded
  const partial200Res = await requestServerAccountDeletionWithDeps({
    getCurrentUser: () => user,
    fetchImpl: await mockFetch({
      ok: true,
      uid: 'uid-frontend-1',
      firestoreCleanupCompleted: true,
      authDeleted: false,
    }),
  });
  assert.equal(partial200Res.ok, false);
  assert.equal(partial200Res.authDeleted, false);
  assert.equal(partial200Res.tombstoneStatus, 'auth_pending');
  assert.equal(partial200Res.errorCode, 'INCOMPLETE_DELETION_RESPONSE');

  // 3. 503 ADMIN_IAM_UNAVAILABLE surfaces iamLimitation without falling back
  const iamRes = await requestServerAccountDeletionWithDeps({
    getCurrentUser: () => user,
    fetchImpl: await mockFetch(
      {
        error: 'ADMIN_IAM_UNAVAILABLE',
        iamLimitation: true,
        firestoreCleanupCompleted: false,
        authDeleted: false,
        messageEn: 'Starter Tier IAM missing',
      },
      503
    ),
  });
  assert.equal(iamRes.ok, false);
  assert.equal(iamRes.status, 503);
  assert.equal(iamRes.iamLimitation, true);
  assert.equal(iamRes.tombstoneStatus, 'cleanup_pending');

  // 4. Network error returns explicit cleanup_pending failure
  const netRes = await requestServerAccountDeletionWithDeps({
    getCurrentUser: () => user,
    fetchImpl: (async () => {
      throw new Error('Failed to fetch');
    }) as typeof fetch,
  });
  assert.equal(netRes.ok, false);
  assert.equal(netRes.errorCode, 'NETWORK_ERROR');
  assert.equal(netRes.tombstoneStatus, 'cleanup_pending');
});

test('Frontend Deletion 2: executeAccountDeletionFlowWithDeps orchestrates re-auth, server call, success cleanup, partial/IAM/network errors, and never calls legacy client deletion', async () => {
  const storage = createMemoryStorage();
  const uid = 'uid-flow-test';
  const passwordUser = {
    uid,
    email: 'member@example.com',
    isAnonymous: false,
    providerData: [{ providerId: 'password' }],
    getIdToken: async () => 'jwt.token.val',
  };

  const resetStorage = () => {
    writeScopedJson(resolveUserScope(uid), USER_SCOPED_KEYS.USER_RANKS, { p1: 'favorite' }, storage);
    clearPendingAuthDeletionMarker(uid, storage);
  };

  // 1. Password re-auth failure aborts BEFORE server request and preserves auth_pending if recovering
  resetStorage();
  let serverCalled = 0;
  const badPwOutcome = await executeAccountDeletionFlowWithDeps(
    {
      getCurrentUser: () => passwordUser,
      previousPendingStatus: 'auth_pending',
      reauthenticatePassword: async () => {
        const err = new Error('Wrong password') as Error & { code: string };
        err.code = 'auth/wrong-password';
        throw err;
      },
      reauthenticateGoogle: async () => {},
      requestServerDeletion: async () => {
        serverCalled += 1;
        return {
          ok: true,
          status: 200,
          authDeleted: true,
          firestoreCleanupCompleted: true,
          requiresRecentLogin: false,
          iamLimitation: false,
          tombstoneStatus: 'none',
        };
      },
      clearUidStorage: (u) => clearUidScopedStorage(u, storage),
      setPendingMarker: (u) => setPendingAuthDeletionMarker(u, storage),
      clearPendingMarker: (u) => clearPendingAuthDeletionMarker(u, storage),
      signOutLocal: async () => {},
    },
    { currentPassword: 'wrong-password' }
  );
  assert.equal(badPwOutcome.result.ok, false);
  assert.equal(badPwOutcome.result.requiresRecentLogin, true);
  assert.equal(badPwOutcome.nextPendingState.status, 'auth_pending');
  assert.equal(serverCalled, 0);

  // 2. Unsupported provider fails explicitly
  const phoneOnlyUser = {
    uid: 'uid-phone',
    email: null,
    isAnonymous: false,
    providerData: [{ providerId: 'phone' }],
    getIdToken: async () => 'jwt.token.val',
  };
  const unsupportedOutcome = await executeAccountDeletionFlowWithDeps({
    getCurrentUser: () => phoneOnlyUser,
    previousPendingStatus: 'none',
    reauthenticatePassword: async () => {},
    reauthenticateGoogle: async () => {},
    requestServerDeletion: async () => {
      throw new Error('Should not reach server');
    },
    clearUidStorage: (u) => clearUidScopedStorage(u, storage),
    setPendingMarker: (u) => setPendingAuthDeletionMarker(u, storage),
    clearPendingMarker: (u) => clearPendingAuthDeletionMarker(u, storage),
    signOutLocal: async () => {},
  });
  assert.equal(unsupportedOutcome.result.ok, false);
  assert.equal(unsupportedOutcome.result.requiresRecentLogin, true);
  assert.deepEqual(unsupportedOutcome.result.dataCleanup.failedStages, [
    'reauth_unsupported_provider',
  ]);

  // 3. 503 ADMIN_IAM_UNAVAILABLE surfaces iamLimitation truthfully & preserves pending state without client fallback
  resetStorage();
  let signedOutCount = 0;
  const iamOutcome = await executeAccountDeletionFlowWithDeps(
    {
      getCurrentUser: () => passwordUser,
      previousPendingStatus: 'none',
      reauthenticatePassword: async () => {},
      reauthenticateGoogle: async () => {},
      requestServerDeletion: async () =>
        requestServerAccountDeletionWithDeps({
          getCurrentUser: () => passwordUser,
          fetchImpl: (async () =>
            new Response(
              JSON.stringify({
                error: 'ADMIN_IAM_UNAVAILABLE',
                iamLimitation: true,
                firestoreCleanupCompleted: false,
                authDeleted: false,
                messageEn: 'Admin IAM unavailable on Starter Tier',
              }),
              { status: 503, headers: { 'Content-Type': 'application/json' } }
            )) as typeof fetch,
        }),
      clearUidStorage: (u) => clearUidScopedStorage(u, storage),
      setPendingMarker: (u) => setPendingAuthDeletionMarker(u, storage),
      clearPendingMarker: (u) => clearPendingAuthDeletionMarker(u, storage),
      signOutLocal: async () => {
        signedOutCount += 1;
      },
    },
    { currentPassword: 'correct-password' }
  );
  assert.equal(iamOutcome.result.ok, false);
  assert.equal(iamOutcome.result.iamLimitation, true);
  assert.equal(iamOutcome.nextPendingState.status, 'cleanup_pending');
  assert.equal(iamOutcome.signedOut, false);
  assert.equal(signedOutCount, 0);

  // 4. Partial failure (AUTH_DELETE_FAILED after cleanup) sets auth_pending marker & state, clears local storage, does NOT sign out
  const partialOutcome = await executeAccountDeletionFlowWithDeps(
    {
      getCurrentUser: () => passwordUser,
      previousPendingStatus: 'cleanup_pending',
      reauthenticatePassword: async () => {},
      reauthenticateGoogle: async () => {},
      requestServerDeletion: async () =>
        requestServerAccountDeletionWithDeps({
          getCurrentUser: () => passwordUser,
          fetchImpl: (async () =>
            new Response(
              JSON.stringify({
                error: 'AUTH_DELETE_FAILED',
                firestoreCleanupCompleted: true,
                authDeleted: false,
                tombstoneStatus: 'auth_pending',
                messageEn: 'Data deleted; retry auth delete',
              }),
              { status: 500, headers: { 'Content-Type': 'application/json' } }
            )) as typeof fetch,
        }),
      clearUidStorage: (u) => clearUidScopedStorage(u, storage),
      setPendingMarker: (u) => setPendingAuthDeletionMarker(u, storage),
      clearPendingMarker: (u) => clearPendingAuthDeletionMarker(u, storage),
      signOutLocal: async () => {
        signedOutCount += 1;
      },
    },
    { currentPassword: 'correct-password' }
  );
  assert.equal(partialOutcome.result.ok, false);
  assert.equal(partialOutcome.result.dataCleanup.ok, true);
  assert.equal(partialOutcome.nextPendingState.status, 'auth_pending');
  assert.equal(hasPendingAuthDeletionMarker(uid, storage), true);
  assert.equal(signedOutCount, 0);

  // 5. Google re-auth retry completes deletion -> clears pending marker, clears local scope, signs out cleanly
  const googleUser = {
    uid,
    email: 'member@example.com',
    isAnonymous: false,
    providerData: [{ providerId: 'google.com' }],
    getIdToken: async () => 'fresh.google.jwt',
  };
  let googleReauthCalls = 0;
  const successOutcome = await executeAccountDeletionFlowWithDeps({
    getCurrentUser: () => googleUser,
    previousPendingStatus: 'auth_pending',
    reauthenticatePassword: async () => {},
    reauthenticateGoogle: async () => {
      googleReauthCalls += 1;
    },
    requestServerDeletion: async () =>
      requestServerAccountDeletionWithDeps({
        getCurrentUser: () => googleUser,
        fetchImpl: (async (_input, init) => {
          assert.deepEqual(JSON.parse(String(init?.body || '{}')), {});
          return new Response(
            JSON.stringify({
              ok: true,
              uid,
              firestoreCleanupCompleted: true,
              authDeleted: true,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }) as typeof fetch,
      }),
    clearUidStorage: (u) => clearUidScopedStorage(u, storage),
    setPendingMarker: (u) => setPendingAuthDeletionMarker(u, storage),
    clearPendingMarker: (u) => clearPendingAuthDeletionMarker(u, storage),
    signOutLocal: async () => {
      signedOutCount += 1;
    },
  });
  assert.equal(googleReauthCalls, 1);
  assert.equal(successOutcome.result.ok, true);
  assert.equal(successOutcome.result.authDeleted, true);
  assert.equal(successOutcome.nextPendingState.status, 'none');
  assert.equal(successOutcome.signedOut, true);
  assert.equal(signedOutCount, 1);
  assert.equal(hasPendingAuthDeletionMarker(uid, storage), false);
});

test('Frontend Deletion 3: AuthContext never imports or invokes deleteAccountWithAuthOrderSafely, and resumePendingDeletions respects skipAccountDeletion across devices', async () => {
  const authCtxSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/contexts/AuthContext.tsx'),
    'utf8'
  );
  assert.equal(authCtxSrc.includes('deleteAccountWithAuthOrderSafely'), false);
  assert.ok(authCtxSrc.includes('requestServerAccountDeletionWithDeps'));
  assert.ok(authCtxSrc.includes('skipAccountDeletion: true'));

  // Simulate signing in on a second device (fresh storage, no local marker) when tombstone is in Firestore
  const secondDeviceStorage = createMemoryStorage();
  const docs = new Map<string, Record<string, unknown>>([
    ['account_deletions/uid_device2', { uid: 'uid_device2', status: 'auth_pending' }],
  ]);
  let deleteCalls = 0;
  const backend: FirestoreDeletionBackend = {
    getDocData: async (segs) => docs.get(segs.join('/')) ?? null,
    listDocs: async () => [],
    markDeleting: async () => {},
    deleteSingleDoc: async () => {
      deleteCalls += 1;
    },
    deleteBatch: async () => {
      deleteCalls += 1;
    },
  };

  const resumed = await resumePendingDeletions(backend, 'uid_device2', {
    storage: secondDeviceStorage,
    skipAccountDeletion: true,
  });
  assert.equal(resumed.ok, true);
  assert.equal(resumed.userAccountResumed, true);
  assert.equal(resumed.pendingAuthDeletion, true);
  assert.equal(deleteCalls, 0);
  assert.equal(hasPendingAuthDeletionMarker('uid_device2', secondDeviceStorage), true);
});

test('Frontend Deletion 4: no client module writes or deletes account_deletions tombstones directly', () => {
  for (const relPath of [
    'src/services/firestoreDeletionService.ts',
    'src/services/userProfileService.ts',
    'src/services/accountDeletionClient.ts',
    'src/contexts/AuthContext.tsx',
  ]) {
    const src = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
    assert.equal(
      src.includes('writeAccountDeletionTombstone'),
      false,
      `${relPath} must not reference client-side writeAccountDeletionTombstone`
    );
    assert.equal(
      /setDoc\([^)]*account_deletions|updateDoc\([^)]*account_deletions|deleteDoc\([^)]*account_deletions/.test(
        src
      ),
      false,
      `${relPath} must not write or delete account_deletions via client SDK`
    );
  }
});

