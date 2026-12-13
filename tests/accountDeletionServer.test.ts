import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { createApp } from '../server';
import {
  AdminCleanupBackend,
  AdminDocSnapshot,
  RECENT_AUTH_MAX_AGE_SECONDS,
} from '../server/services/accountAndPostCleanupService';

class InMemoryAdminCleanupBackend implements AdminCleanupBackend {
  public docs = new Map<string, Record<string, unknown>>();
  public storageFiles = new Set<string>();
  public authUsers = new Set<string>();
  public serverClockMs = 1_750_000_000_000;
  public failAtPathPrefix: string | null = null;
  public failStoragePrefix: string | null = null;
  public failAuthWithCode: string | null = null;
  public failWithIamPermissionDenied = false;
  public deleteAuthCalls: string[] = [];

  seedDoc(docPath: string, data: Record<string, unknown>): void {
    this.docs.set(docPath, { ...data });
  }

  seedStorageFile(objectPath: string): void {
    this.storageFiles.add(objectPath);
  }

  private assertIamAvailable(): void {
    if (this.failWithIamPermissionDenied) {
      const err = new Error('PERMISSION_DENIED: Missing or insufficient permissions') as Error & {
        code: number;
      };
      err.code = 7;
      throw err;
    }
  }

  async getDoc(segments: readonly string[]): Promise<Record<string, unknown> | null> {
    this.assertIamAvailable();
    const hit = this.docs.get(segments.join('/'));
    return hit ? { ...hit } : null;
  }

  async setDoc(
    segments: readonly string[],
    data: Record<string, unknown>,
    options?: { merge?: boolean }
  ): Promise<void> {
    this.assertIamAvailable();
    const key = segments.join('/');
    if (this.failAtPathPrefix && key.startsWith(this.failAtPathPrefix)) {
      throw new Error(`Simulated failure writing ${key}`);
    }
    const existing = options?.merge ? this.docs.get(key) ?? {} : {};
    this.docs.set(key, { ...existing, ...data });
  }

  async deleteDoc(segments: readonly string[]): Promise<void> {
    this.assertIamAvailable();
    const key = segments.join('/');
    if (this.failAtPathPrefix && key.startsWith(this.failAtPathPrefix)) {
      throw new Error(`Simulated failure deleting ${key}`);
    }
    this.docs.delete(key);
  }

  async recursiveDeleteDoc(segments: readonly string[]): Promise<void> {
    this.assertIamAvailable();
    const key = segments.join('/');
    if (this.failAtPathPrefix && key.startsWith(this.failAtPathPrefix)) {
      throw new Error(`Simulated recursive delete failure at ${key}`);
    }
    this.docs.delete(key);
    const prefix = `${key}/`;
    for (const existingPath of Array.from(this.docs.keys())) {
      if (existingPath.startsWith(prefix)) {
        this.docs.delete(existingPath);
      }
    }
  }

  async queryWhereEq(
    collectionPath: readonly string[],
    field: string,
    value: unknown
  ): Promise<AdminDocSnapshot[]> {
    this.assertIamAvailable();
    const prefix = `${collectionPath.join('/')}/`;
    const out: AdminDocSnapshot[] = [];
    for (const [docPath, docData] of this.docs.entries()) {
      if (!docPath.startsWith(prefix)) continue;
      const rest = docPath.slice(prefix.length);
      if (rest.includes('/')) continue;
      if (docData[field] === value) {
        out.push({
          id: rest,
          ref: { path: docPath, id: rest },
          data: { ...docData },
        });
      }
    }
    return out;
  }

  async listCollectionGroup(groupName: string, limitCount: number): Promise<AdminDocSnapshot[]> {
    this.assertIamAvailable();
    const out: AdminDocSnapshot[] = [];
    for (const [docPath, docData] of this.docs.entries()) {
      const segs = docPath.split('/');
      if (segs.length >= 2 && segs[segs.length - 2] === groupName) {
        const id = segs[segs.length - 1];
        out.push({
          id,
          ref: { path: docPath, id },
          data: { ...docData },
        });
        if (out.length >= limitCount) break;
      }
    }
    return out;
  }

  async queryCollectionGroupWhereEq(
    groupName: string,
    field: string,
    value: unknown
  ): Promise<AdminDocSnapshot[]> {
    this.assertIamAvailable();
    const out: AdminDocSnapshot[] = [];
    for (const [docPath, docData] of this.docs.entries()) {
      const segs = docPath.split('/');
      if (segs.length >= 2 && segs[segs.length - 2] === groupName && docData[field] === value) {
        const id = segs[segs.length - 1];
        out.push({
          id,
          ref: { path: docPath, id },
          data: { ...docData },
        });
      }
    }
    return out;
  }

  async deleteAuthUser(uid: string): Promise<void> {
    this.deleteAuthCalls.push(uid);
    if (this.failWithIamPermissionDenied) {
      const err = new Error('Caller does not have permission to delete Firebase Auth users') as Error & {
        code: string;
      };
      err.code = 'auth/insufficient-permission';
      throw err;
    }
    if (this.failAuthWithCode) {
      const err = new Error(`Simulated Auth error: ${this.failAuthWithCode}`) as Error & {
        code: string;
      };
      err.code = this.failAuthWithCode;
      throw err;
    }
    if (!this.authUsers.has(uid)) {
      const err = new Error('User record not found') as Error & { code: string };
      err.code = 'auth/user-not-found';
      throw err;
    }
    this.authUsers.delete(uid);
  }

  async deleteStoragePrefix(prefix: string): Promise<number> {
    this.assertIamAvailable();
    if (this.failStoragePrefix && prefix.startsWith(this.failStoragePrefix)) {
      throw new Error(`Simulated storage cleanup failure at ${prefix}`);
    }
    let deleted = 0;
    for (const objectPath of Array.from(this.storageFiles)) {
      if (objectPath.startsWith(prefix)) {
        this.storageFiles.delete(objectPath);
        deleted += 1;
      }
    }
    return deleted;
  }

  serverTimestampValue(): unknown {
    this.serverClockMs += 1000;
    return { __serverTimestampIso: new Date(this.serverClockMs).toISOString() };
  }
}

async function withTestServer(
  app: ReturnType<typeof createApp>,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function makeVerifier(tokens: Record<string, Partial<DecodedIdToken>>) {
  return async (token: string): Promise<DecodedIdToken> => {
    const claims = tokens[token];
    if (!claims) {
      const err = new Error('Invalid token') as Error & { code: string };
      err.code = 'auth/id-token-expired';
      throw err;
    }
    return {
      aud: 'demo-test',
      iss: 'https://securetoken.google.com/demo-test',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      sub: claims.uid || 'uid-default',
      uid: claims.uid || 'uid-default',
      auth_time: claims.auth_time ?? Math.floor(Date.now() / 1000),
      email: claims.email ?? 'member@example.com',
      email_verified: claims.email_verified ?? true,
      firebase: {
        sign_in_provider: 'password',
        identities: {},
      },
      ...claims,
    } as DecodedIdToken;
  };
}

test('Server Deletion 1-4: derives UID from token, rejects target UID in body, enforces auth_time freshness, and allows unverified-email deletion', async () => {
  const fixedNowMs = 1_750_000_000_000;
  const nowSec = Math.floor(fixedNowMs / 1000);
  const backend = new InMemoryAdminCleanupBackend();
  backend.authUsers.add('uid_owner');
  backend.authUsers.add('uid_victim');
  backend.authUsers.add('uid_unverified');
  backend.seedDoc('users/uid_owner', { uid: 'uid_owner' });
  backend.seedDoc('users/uid_victim', { uid: 'uid_victim' });
  backend.seedDoc('users/uid_unverified', { uid: 'uid_unverified', emailVerified: false });

  const app = createApp({
    now: () => fixedNowMs,
    adminCleanupBackend: backend,
    verifyIdToken: makeVerifier({
      'tok.fresh.owner': {
        uid: 'uid_owner',
        auth_time: nowSec - 30,
        emailVerified: true,
        email_verified: true,
      },
      'tok.stale.owner': {
        uid: 'uid_owner_stale',
        auth_time: nowSec - (RECENT_AUTH_MAX_AGE_SECONDS + 120),
        email_verified: true,
      },
      'tok.missing.auth_time': {
        uid: 'uid_owner_missing',
        auth_time: undefined,
        email_verified: true,
      },
      'tok.unverified.fresh': {
        uid: 'uid_unverified',
        auth_time: nowSec - 10,
        email_verified: false,
      },
    }),
  });

  await withTestServer(app, async (baseUrl) => {
    // 1. Unauthenticated -> 401
    const rUnauth = await fetch(`${baseUrl}/api/account/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(rUnauth.status, 401);

    // 2. Target UID in body rejected BEFORE any mutation
    for (const forbiddenBody of [
      { uid: 'uid_victim' },
      { targetUid: 'uid_victim' },
      { userId: 'uid_victim' },
      { accountUid: 'uid_victim' },
    ]) {
      const rTarget = await fetch(`${baseUrl}/api/account/delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok.fresh.owner',
        },
        body: JSON.stringify(forbiddenBody),
      });
      assert.equal(rTarget.status, 400);
      assert.equal((await rTarget.json()).error, 'TARGET_UID_NOT_ALLOWED');
    }
    assert.ok(backend.authUsers.has('uid_victim'));
    assert.ok(backend.docs.has('users/uid_victim'));
    assert.equal(backend.docs.has('account_deletions/uid_victim'), false);

    // 3. Stale or missing auth_time rejected with 401 RECENT_AUTH_REQUIRED before writing tombstone
    for (const [badToken, targetUid] of [
      ['tok.stale.owner', 'uid_owner_stale'],
      ['tok.missing.auth_time', 'uid_owner_missing'],
    ] as const) {
      const rStale = await fetch(`${baseUrl}/api/account/delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${badToken}`,
        },
        body: '{}',
      });
      assert.equal(rStale.status, 401);
      const staleJson = await rStale.json();
      assert.equal(staleJson.error, 'RECENT_AUTH_REQUIRED');
      assert.equal(staleJson.requiresRecentLogin, true);
      assert.equal(backend.docs.has(`account_deletions/${targetUid}`), false);
    }
    assert.ok(backend.authUsers.has('uid_owner'));

    // 4. Unverified email account CAN delete its own account cleanly when auth_time is fresh
    const rUnverified = await fetch(`${baseUrl}/api/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok.unverified.fresh',
      },
      body: '{}',
    });
    assert.equal(rUnverified.status, 200);
    const unvJson = await rUnverified.json();
    assert.equal(unvJson.ok, true);
    assert.equal(unvJson.uid, 'uid_unverified');
    assert.equal(unvJson.authDeleted, true);
    assert.equal(backend.authUsers.has('uid_unverified'), false);
    assert.equal(backend.docs.has('users/uid_unverified'), false);
    assert.equal(backend.docs.get('account_deletions/uid_unverified')?.status, 'auth_pending');
    // Victim untouched
    assert.ok(backend.authUsers.has('uid_victim'));
    assert.ok(backend.docs.has('users/uid_victim'));
  });
});

test('Server Deletion 5-10: recursive descendant cleanup, failure isolation, tombstone status transitions, retry completion, and auth/user-not-found idempotency', async () => {
  const fixedNowMs = 1_750_000_000_000;
  const nowSec = Math.floor(fixedNowMs / 1000);
  const backend = new InMemoryAdminCleanupBackend();
  const uid = 'uid_full';
  const strangerUid = 'uid_stranger';

  backend.authUsers.add(uid);
  backend.authUsers.add(strangerUid);

  // Nested private hierarchy + shared libraries + public feed content & descendants
  backend.seedDoc(`users/${uid}`, { uid });
  backend.seedDoc(`users/${uid}/library/p1`, { productId: 'p1', category: 'favorite' });
  backend.seedDoc(`users/${uid}/shelves/s1`, { id: 's1' });
  backend.seedDoc(`users/${uid}/shelves/s1/items/p1`, { productId: 'p1' });
  backend.seedDoc(`users/${uid}/library_meta/p1/experience_logs/log1`, { id: 'log1' });
  backend.seedDoc(`users/${uid}/advisor_sessions/sess1/messages/m1/recommendations/p1`, {
    productId: 'p1',
  });
  backend.seedDoc('shared_libraries/old_handle', { ownerUid: uid });
  backend.seedDoc('shared_libraries/stranger_handle', { ownerUid: strangerUid });
  backend.seedDoc('feed_posts/post_owned', { id: 'post_owned', authorUid: uid });
  backend.seedDoc('feed_posts/post_owned/comments/c_third_party', {
    id: 'c_third_party',
    authorUid: strangerUid,
  });
  backend.seedDoc('feed_posts/post_stranger', { id: 'post_stranger', authorUid: strangerUid });
  backend.seedDoc(`feed_posts/post_stranger/likes/${uid}`, { uid });
  backend.seedDoc('feed_posts/post_stranger/comments/c_mine', { id: 'c_mine', authorUid: uid });
  backend.seedDoc('feed_posts/post_stranger/comments/c_mine/likes/other', { uid: strangerUid });
  backend.seedDoc('feed_posts/post_stranger/comments/c_theirs', {
    id: 'c_theirs',
    authorUid: strangerUid,
  });
  backend.seedDoc(`feed_posts/post_stranger/comments/c_theirs/likes/${uid}`, { uid });
  backend.seedStorageFile(`feed_posts/${uid}/post_owned/photo-1.jpg`);
  backend.seedStorageFile(`feed_posts/${uid}/post_owned/photo-2.webp`);
  backend.seedStorageFile(`feed_posts/${strangerUid}/post_stranger/photo-keep.jpg`);

  const app = createApp({
    now: () => fixedNowMs,
    adminCleanupBackend: backend,
    verifyIdToken: makeVerifier({
      'tok.full.jwt': { uid, auth_time: nowSec - 5, email_verified: true },
    }),
  });

  await withTestServer(app, async (baseUrl) => {
    // 1. Simulate failure mid-cleanup (on feed_posts/post_owned) -> preserves Auth & keeps cleanup_pending tombstone
    backend.failAtPathPrefix = 'feed_posts/post_owned';
    const rPartial = await fetch(`${baseUrl}/api/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok.full.jwt',
      },
      body: '{}',
    });
    assert.equal(rPartial.status, 500);
    const partialJson = await rPartial.json();
    assert.equal(partialJson.error, 'ACCOUNT_CLEANUP_FAILED');
    assert.equal(partialJson.firestoreCleanupCompleted, false);
    assert.equal(partialJson.storageCleanupCompleted, false);
    assert.equal(partialJson.authDeleted, false);
    assert.equal(backend.deleteAuthCalls.length, 0);
    assert.ok(backend.authUsers.has(uid));
    const midTombstone = backend.docs.get(`account_deletions/${uid}`);
    assert.equal(midTombstone?.status, 'cleanup_pending');
    const firstRequestedAt = midTombstone?.requestedAt;
    assert.ok(firstRequestedAt);

    // 1b. Clear Firestore failure, simulate Storage failure -> preserves Auth & keeps cleanup_pending tombstone
    backend.failAtPathPrefix = null;
    backend.failStoragePrefix = `feed_posts/${uid}/`;
    const rStorageFail = await fetch(`${baseUrl}/api/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok.full.jwt',
      },
      body: '{}',
    });
    assert.equal(rStorageFail.status, 500);
    const storageFailJson = await rStorageFail.json();
    assert.equal(storageFailJson.error, 'ACCOUNT_CLEANUP_FAILED');
    assert.equal(storageFailJson.storageCleanupCompleted, false);
    assert.equal(storageFailJson.authDeleted, false);
    assert.ok(backend.authUsers.has(uid));
    assert.ok(backend.storageFiles.has(`feed_posts/${uid}/post_owned/photo-1.jpg`));
    assert.ok(backend.storageFiles.has(`feed_posts/${strangerUid}/post_stranger/photo-keep.jpg`));

    // 2. Clear Storage failure, simulate Auth failure -> Storage & Firestore cleanup finish, tombstone advances to auth_pending
    backend.failStoragePrefix = null;
    backend.failAuthWithCode = 'auth/internal-error';
    const rAuthFail = await fetch(`${baseUrl}/api/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok.full.jwt',
      },
      body: '{}',
    });
    assert.equal(rAuthFail.status, 500);
    const authFailJson = await rAuthFail.json();
    assert.equal(authFailJson.error, 'AUTH_DELETE_FAILED');
    assert.equal(authFailJson.firestoreCleanupCompleted, true);
    assert.equal(authFailJson.storageCleanupCompleted, true);
    assert.equal(authFailJson.authDeleted, false);
    assert.equal(authFailJson.tombstoneStatus, 'auth_pending');
    assert.ok(backend.authUsers.has(uid));
    assert.equal(backend.storageFiles.has(`feed_posts/${uid}/post_owned/photo-1.jpg`), false);
    assert.equal(backend.storageFiles.has(`feed_posts/${uid}/post_owned/photo-2.webp`), false);
    assert.ok(backend.storageFiles.has(`feed_posts/${strangerUid}/post_stranger/photo-keep.jpg`));

    // All user docs & descendants removed recursively; stranger's intact
    for (const k of backend.docs.keys()) {
      assert.equal(k.startsWith(`users/${uid}`), false, `Orphan remained: ${k}`);
    }
    assert.equal(backend.docs.has('shared_libraries/old_handle'), false);
    assert.equal(backend.docs.has('feed_posts/post_owned'), false);
    assert.equal(backend.docs.has('feed_posts/post_owned/comments/c_third_party'), false);
    assert.equal(backend.docs.has(`feed_posts/post_stranger/likes/${uid}`), false);
    assert.equal(backend.docs.has('feed_posts/post_stranger/comments/c_mine'), false);
    assert.equal(backend.docs.has('feed_posts/post_stranger/comments/c_mine/likes/other'), false);
    assert.equal(backend.docs.has(`feed_posts/post_stranger/comments/c_theirs/likes/${uid}`), false);
    assert.ok(backend.docs.has('shared_libraries/stranger_handle'));
    assert.ok(backend.docs.has('feed_posts/post_stranger'));
    assert.ok(backend.docs.has('feed_posts/post_stranger/comments/c_theirs'));

    const authPendingTombstone = backend.docs.get(`account_deletions/${uid}`);
    assert.equal(authPendingTombstone?.status, 'auth_pending');
    assert.equal(authPendingTombstone?.storageCleanupCompleted, true);
    assert.deepEqual(authPendingTombstone?.requestedAt, firstRequestedAt);
    const completedCleanupAt = authPendingTombstone?.completedCleanupAt;
    assert.ok(completedCleanupAt);

    // 3. Retry when /users/{uid} is already missing and tombstone is auth_pending -> completes Auth deletion
    backend.failAuthWithCode = null;
    const rRetry = await fetch(`${baseUrl}/api/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok.full.jwt',
      },
      body: '{}',
    });
    assert.equal(rRetry.status, 200);
    const retryJson = await rRetry.json();
    assert.equal(retryJson.ok, true);
    assert.equal(retryJson.authDeleted, true);
    assert.equal(retryJson.storageCleanupCompleted, true);
    assert.equal(backend.authUsers.has(uid), false);
    assert.deepEqual(backend.docs.get(`account_deletions/${uid}`)?.completedCleanupAt, completedCleanupAt);

    // 4. Repeated request after auth user already deleted -> idempotent 200 (auth/user-not-found)
    const rRepeat = await fetch(`${baseUrl}/api/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok.full.jwt',
      },
      body: '{}',
    });
    assert.equal(rRepeat.status, 200);
    const repeatJson = await rRepeat.json();
    assert.equal(repeatJson.ok, true);
    assert.equal(repeatJson.authDeleted, true);
    assert.equal(repeatJson.alreadyDeleted, true);
  });
});

test('Server Deletion 11-12: returns 503 ADMIN_IAM_UNAVAILABLE truthfully when Admin IAM is absent without touching live Firebase', async () => {
  const fixedNowMs = 1_750_000_000_000;
  const backend = new InMemoryAdminCleanupBackend();
  backend.authUsers.add('uid_iam');
  backend.seedDoc('users/uid_iam', { uid: 'uid_iam' });
  backend.failWithIamPermissionDenied = true;

  const app = createApp({
    now: () => fixedNowMs,
    adminCleanupBackend: backend,
    verifyIdToken: makeVerifier({
      'tok.iam.jwt': {
        uid: 'uid_iam',
        auth_time: Math.floor(fixedNowMs / 1000) - 5,
        email_verified: true,
      },
    }),
  });

  await withTestServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok.iam.jwt',
      },
      body: '{}',
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.error, 'ADMIN_IAM_UNAVAILABLE');
    assert.equal(body.iamLimitation, true);
    assert.equal(body.firestoreCleanupCompleted, false);
    assert.equal(body.authDeleted, false);
    assert.ok(backend.authUsers.has('uid_iam'));
    assert.ok(backend.docs.has('users/uid_iam'));
  });
});
