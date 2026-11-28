import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  clearPendingAuthDeletionMarker,
  clearUidScopedStorage,
  createFirebaseDeletionBackend,
  deleteAccountWithAuthOrderSafely,
  deleteAdvisorMessageSafely,
  deleteAdvisorSessionSafely,
  deleteLibraryMetaSafely,
  deletePreferenceSafely,
  deleteShelfSafely,
  deleteUserAccountDataSafely,
  DeletionDocRef,
  FirestoreDeletionBackend,
  getPendingAuthDeletionKey,
  hasPendingAuthDeletionMarker,
  MAX_DELETION_BATCH_SIZE,
  resumePendingDeletions,
  setPendingAuthDeletionMarker,
} from '../src/services/firestoreDeletionService';
import {
  createMemoryStorage,
  getScopedKey,
  resolveUserScope,
  USER_SCOPED_KEYS,
  writeScopedJson,
} from '../src/services/userStorage';

/**
 * Faithful rule-enforcing in-memory Firestore deletion harness modeling DRAFT_firestore.rules:
 * - Two-phase lock: deleting any parent (users, shelves, library_meta, preferences, advisor_sessions, messages)
 *   is DENIED unless `deletingAt` is already set on that document.
 * - Write-freeze: creating or updating any descendant fails if its immediate parent OR `/users/{uid}` (or session/msg)
 *   has `deletingAt` set or does not exist.
 * - Leaf/orphan deletes remain allowed even if parent is missing.
 * - Batch size > 500 is rejected cleanly (and `FirestoreDeletionBackend` enforces `<= 450`).
 */
class RuleEnforcingMemoryFirestore {
  private docs = new Map<string, Record<string, unknown>>();
  public maxObservedBatchSize = 0;

  seed(path: string, data: Record<string, unknown>): void {
    this.docs.set(path, { ...data });
  }

  getRaw(path: string): Record<string, unknown> | null {
    return this.docs.get(path) ?? null;
  }

  countUnderCollection(collectionPath: string): number {
    const prefix = `${collectionPath}/`;
    let count = 0;
    for (const key of this.docs.keys()) {
      if (key.startsWith(prefix)) {
        const rest = key.slice(prefix.length);
        if (!rest.includes('/')) count += 1;
      }
    }
    return count;
  }

  countAnyUnderPrefix(prefix: string): number {
    let count = 0;
    for (const key of this.docs.keys()) {
      if (key === prefix || key.startsWith(`${prefix}/`)) count += 1;
    }
    return count;
  }

  private assertNotFrozenForChildWrite(segments: readonly string[]): void {
    if (segments.length < 4 || segments[0] !== 'users') {
      throw new Error(`Unsupported path in test store: ${segments.join('/')}`);
    }
    const uid = segments[1];
    const userDoc = this.docs.get(`users/${uid}`);
    if (!userDoc || userDoc.deletingAt !== undefined) {
      throw new Error('permission-denied: user missing or deletingAt write-freeze active');
    }

    // Immediate parent path
    const parentPath = segments.slice(0, -2).join('/');
    const parentDoc = this.docs.get(parentPath);
    if (!parentDoc || parentDoc.deletingAt !== undefined) {
      throw new Error(`permission-denied: parent ${parentPath} missing or locked with deletingAt`);
    }

    // Depth-4 advisor descendant: check session doc too
    if (segments.length === 8 && segments[2] === 'advisor_sessions') {
      const sessionPath = segments.slice(0, 4).join('/');
      const sessionDoc = this.docs.get(sessionPath);
      if (!sessionDoc || sessionDoc.deletingAt !== undefined) {
        throw new Error(`permission-denied: session ${sessionPath} missing or locked with deletingAt`);
      }
    }
  }

  simulateChildCreateOrUpdate(path: string, data: Record<string, unknown>): void {
    const segments = path.split('/').filter(Boolean);
    this.assertNotFrozenForChildWrite(segments);
    this.docs.set(path, { ...data });
  }

  private isLockedParentPath(segments: readonly string[]): boolean {
    if (segments[0] !== 'users') return false;
    if (segments.length === 2) return true; // users/{uid}
    if (segments.length === 4 && ['shelves', 'library_meta', 'preferences', 'advisor_sessions'].includes(segments[2])) {
      return true;
    }
    if (segments.length === 6 && segments[2] === 'advisor_sessions' && segments[4] === 'messages') {
      return true;
    }
    return false;
  }

  private deleteDocWithRules(path: string): void {
    const segments = path.split('/').filter(Boolean);
    const existing = this.docs.get(path);
    if (!existing) return;
    if (this.isLockedParentPath(segments)) {
      if (existing.deletingAt === undefined || existing.deletingAt === null) {
        throw new Error(`permission-denied: direct delete of parent ${path} requires deletingAt lock first`);
      }
    }
    this.docs.delete(path);
  }

  asBackend(): FirestoreDeletionBackend {
    return {
      getDocData: async (pathSegments) => {
        const key = pathSegments.join('/');
        const existing = this.docs.get(key);
        return existing ? { ...existing } : null;
      },

      listDocs: async (collectionPath, pageSize, options) => {
        const prefix = `${collectionPath.join('/')}/`;
        const matches = [];
        for (const [docPath, docData] of this.docs.entries()) {
          if (!docPath.startsWith(prefix)) continue;
          const rest = docPath.slice(prefix.length);
          if (rest.includes('/')) continue; // Direct children only
          if (options?.onlyWithDeletingAt && (docData.deletingAt === undefined || docData.deletingAt === null)) {
            continue;
          }
          matches.push({
            id: rest,
            ref: { path: docPath } as DeletionDocRef,
            data: { ...docData },
          });
          if (matches.length >= pageSize) break;
        }
        return matches;
      },

      queryWhereEq: async (collectionPath, field, value, pageSize) => {
        const prefix = `${collectionPath.join('/')}/`;
        const matches = [];
        for (const [docPath, docData] of this.docs.entries()) {
          if (!docPath.startsWith(prefix)) continue;
          const rest = docPath.slice(prefix.length);
          if (rest.includes('/')) continue;
          if (docData[field] !== value) continue;
          matches.push({
            id: rest,
            ref: { path: docPath } as DeletionDocRef,
            data: { ...docData },
          });
          if (matches.length >= pageSize) break;
        }
        return matches;
      },

      listCollectionPage: async (collectionPath, pageSize, cursor) => {
        const prefix = `${collectionPath.join('/')}/`;
        const allMatches = [];
        for (const [docPath, docData] of this.docs.entries()) {
          if (!docPath.startsWith(prefix)) continue;
          const rest = docPath.slice(prefix.length);
          if (rest.includes('/')) continue;
          allMatches.push({
            id: rest,
            ref: { path: docPath } as DeletionDocRef,
            data: { ...docData },
          });
        }
        const startIdx = typeof cursor === 'number' ? cursor : 0;
        const pageDocs = allMatches.slice(startIdx, startIdx + pageSize);
        const nextIdx = startIdx + pageDocs.length;
        const nextCursor = pageDocs.length === pageSize && nextIdx < allMatches.length ? nextIdx : null;
        return { docs: pageDocs, nextCursor };
      },

      markDeleting: async (pathSegments, options) => {
        const key = pathSegments.join('/');
        const existing = this.docs.get(key);
        if (!existing) {
          throw new Error(`not-found: ${key}`);
        }
        const now = new Date();
        this.docs.set(key, {
          ...existing,
          deletingAt: now,
          ...(options?.includeUpdatedAt !== false ? { updatedAt: now } : {}),
        });
      },

      deleteSingleDoc: async (pathSegments) => {
        this.deleteDocWithRules(pathSegments.join('/'));
      },

      deleteBatch: async (refs) => {
        if (refs.length > 500) {
          throw new Error(`Firestore batch limit 500 exceeded (${refs.length})`);
        }
        if (refs.length > this.maxObservedBatchSize) {
          this.maxObservedBatchSize = refs.length;
        }
        for (const r of refs) {
          this.deleteDocWithRules(r.path);
        }
      },
    };
  }
}

test('Deletion Service 1: 525-item shelf cleanup locks parent, pages <= 450 ops, deletes children bottom-up, and removes parent last', async () => {
  const store = new RuleEnforcingMemoryFirestore();
  const uid = 'uid-paginated';
  const shelfId = 'shelf-525';

  store.seed(`users/${uid}`, { uid, email: 'a@example.com' });
  store.seed(`users/${uid}/shelves/${shelfId}`, { id: shelfId, name: 'Big Shelf' });
  for (let i = 0; i < 525; i += 1) {
    const pid = `item_${String(i).padStart(4, '0')}`;
    store.seed(`users/${uid}/shelves/${shelfId}/items/${pid}`, { shelfId, productId: pid });
  }

  const backend = store.asBackend();
  const res = await deleteShelfSafely(backend, uid, shelfId, { pageSize: 250 });

  assert.equal(res.ok, true);
  assert.equal(res.parentMarkedDeleting, true);
  assert.equal(res.parentDeleted, true);
  assert.equal(res.deletedChildren, 525);
  assert.equal(res.pagesCommitted, 3); // 250 + 250 + 25
  assert.ok(store.maxObservedBatchSize <= 250);
  assert.ok(store.maxObservedBatchSize <= MAX_DELETION_BATCH_SIZE);
  assert.equal(store.countUnderCollection(`users/${uid}/shelves/${shelfId}/items`), 0);
  assert.equal(store.getRaw(`users/${uid}/shelves/${shelfId}`), null);
});

test('Deletion Service 2: mid-pagination commit failure preserves deletingAt lock, freezes child writes, preserves parent, and resumes idempotently', async () => {
  const store = new RuleEnforcingMemoryFirestore();
  const uid = 'uid-retry';
  const shelfId = 'shelf-retry';

  store.seed(`users/${uid}`, { uid });
  store.seed(`users/${uid}/shelves/${shelfId}`, { id: shelfId, name: 'Retry Shelf' });
  for (let i = 0; i < 525; i += 1) {
    const pid = `item_${String(i).padStart(4, '0')}`;
    store.seed(`users/${uid}/shelves/${shelfId}/items/${pid}`, { shelfId, productId: pid });
  }

  const backend = store.asBackend();
  const failed = await deleteShelfSafely(backend, uid, shelfId, {
    pageSize: 250,
    commitBatch: async (_refs, pageNumber, defaultCommit) => {
      if (pageNumber === 2) {
        throw new Error('Simulated network failure on page 2');
      }
      await defaultCommit();
    },
  });

  assert.equal(failed.ok, false);
  assert.equal(failed.parentMarkedDeleting, true);
  assert.equal(failed.parentDeleted, false);
  assert.equal(failed.deletedChildren, 250);
  assert.equal(failed.pagesCommitted, 1);
  assert.match(failed.error || '', /Simulated network failure on page 2/);

  // Parent still exists WITH deletingAt lock, freezing any new child writes during cleanup
  const lockedShelf = store.getRaw(`users/${uid}/shelves/${shelfId}`);
  assert.ok(lockedShelf && lockedShelf.deletingAt);
  assert.throws(
    () =>
      store.simulateChildCreateOrUpdate(`users/${uid}/shelves/${shelfId}/items/race_item`, {
        shelfId,
        productId: 'race_item',
      }),
    /deletingAt/
  );
  assert.equal(store.countUnderCollection(`users/${uid}/shelves/${shelfId}/items`), 275);

  // Idempotent retry via resumePendingDeletions detects deletingAt and finishes remaining 275 items + parent
  const resumed = await resumePendingDeletions(backend, uid, { pageSize: 250 });
  assert.equal(resumed.ok, true);
  assert.equal(resumed.resumedParents, 1);
  assert.equal(resumed.deletedChildren, 275);
  assert.equal(resumed.pagesCommitted, 2);
  assert.equal(store.countUnderCollection(`users/${uid}/shelves/${shelfId}/items`), 0);
  assert.equal(store.getRaw(`users/${uid}/shelves/${shelfId}`), null);
});

test('Deletion Service 3: depth-4 advisor session, library_meta, and preference cleanup remove all descendants strictly bottom-up', async () => {
  const store = new RuleEnforcingMemoryFirestore();
  const uid = 'uid-depth4';

  store.seed(`users/${uid}`, { uid });
  store.seed(`users/${uid}/advisor_sessions/sess-1`, { id: 'sess-1', title: 'Acne Plan' });
  store.seed(`users/${uid}/advisor_sessions/sess-1/messages/m1`, { id: 'm1', sessionId: 'sess-1' });
  store.seed(`users/${uid}/advisor_sessions/sess-1/messages/m1/recommendations/p1`, { productId: 'p1' });
  store.seed(`users/${uid}/advisor_sessions/sess-1/messages/m1/conflict_notices/n1`, { id: 'n1' });

  store.seed(`users/${uid}/library_meta/p1`, { productId: 'p1' });
  store.seed(`users/${uid}/library_meta/p1/experience_logs/l1`, { id: 'l1' });
  store.seed(`users/${uid}/library_meta/p1/conflicting_notes/c1`, { id: 'c1' });

  store.seed(`users/${uid}/preferences/taste_dna`, { prefId: 'taste_dna' });
  store.seed(`users/${uid}/preferences/taste_dna/favorite_brands/lrp`, { brandId: 'lrp' });
  store.seed(`users/${uid}/preferences/taste_dna/disliked_traits/sticky`, { id: 'sticky' });
  store.seed(`users/${uid}/preferences/taste_dna/interaction_weights/w1`, { id: 'w1' });
  store.seed(`users/${uid}/preferences/taste_dna/interaction_history/h1`, { id: 'h1' });
  store.seed(`users/${uid}/preferences/daily_discovery`, { prefId: 'daily_discovery' });
  store.seed(`users/${uid}/preferences/daily_discovery/dismissals/p2`, { productId: 'p2' });

  const backend = store.asBackend();
  const sessRes = await deleteAdvisorSessionSafely(backend, uid, 'sess-1');
  assert.equal(sessRes.ok, true);
  assert.equal(sessRes.parentDeleted, true);
  assert.equal(sessRes.deletedChildren, 3); // rec + conflict_notice + msg
  assert.equal(store.countAnyUnderPrefix(`users/${uid}/advisor_sessions/sess-1`), 0);

  const metaRes = await deleteLibraryMetaSafely(backend, uid, 'p1');
  assert.equal(metaRes.ok, true);
  assert.equal(metaRes.deletedChildren, 2);
  assert.equal(store.countAnyUnderPrefix(`users/${uid}/library_meta/p1`), 0);

  const dnaRes = await deletePreferenceSafely(backend, uid, 'taste_dna');
  assert.equal(dnaRes.ok, true);
  assert.equal(dnaRes.deletedChildren, 4);
  assert.equal(store.countAnyUnderPrefix(`users/${uid}/preferences/taste_dna`), 0);

  const dailyRes = await deletePreferenceSafely(backend, uid, 'daily_discovery');
  assert.equal(dailyRes.ok, true);
  assert.equal(dailyRes.deletedChildren, 1);
  assert.equal(store.countAnyUnderPrefix(`users/${uid}/preferences/daily_discovery`), 0);

  // Also cover direct single-message helper + premature-missing-parent orphan cleanup
  store.seed(`users/${uid}/advisor_sessions/sess-2`, { id: 'sess-2' });
  store.seed(`users/${uid}/advisor_sessions/sess-2/messages/m2`, { id: 'm2' });
  store.seed(`users/${uid}/advisor_sessions/sess-2/messages/m2/recommendations/p9`, { productId: 'p9' });
  const msgRes = await deleteAdvisorMessageSafely(backend, uid, 'sess-2', 'm2');
  assert.equal(msgRes.ok, true);
  assert.equal(msgRes.deletedChildren, 1);
  assert.equal(msgRes.parentDeleted, true);
});

test('Deletion Service 4: deleteAccountWithAuthOrderSafely NEVER calls Auth delete() if Firestore cleanup fails, and deletes Auth strictly AFTER ok: true', async () => {
  const store = new RuleEnforcingMemoryFirestore();
  const storage = createMemoryStorage();
  const uid = 'uid-account-order';
  const otherUid = 'uid-untouched';

  store.seed(`users/${uid}`, { uid });
  store.seed(`users/${uid}/shelves/s1`, { id: 's1' });
  store.seed(`users/${uid}/shelves/s1/items/p1`, { shelfId: 's1', productId: 'p1' });
  store.seed(`users/${uid}/library/p1`, { productId: 'p1', category: 'favorite' });
  store.seed('shared_libraries/nourhan', { ownerUid: uid, username: 'nourhan' });
  store.seed('shared_libraries/stranger', { ownerUid: otherUid, username: 'stranger' });

  // Seed UID-scoped storage + guest + other UID storage
  writeScopedJson(resolveUserScope(uid), USER_SCOPED_KEYS.USER_RANKS, { p1: 'favorite' }, storage);
  writeScopedJson(resolveUserScope(otherUid), USER_SCOPED_KEYS.USER_RANKS, { p2: 'skip' }, storage);
  writeScopedJson('guest', USER_SCOPED_KEYS.USER_RANKS, { p3: 'maybe' }, storage);

  const backend = store.asBackend();
  let authDeleteCalled = 0;

  // 1. Failing cleanup step aborts Auth deletion
  const failedAttempt = await deleteAccountWithAuthOrderSafely({
    dbOrBackend: backend,
    authUser: {
      uid,
      delete: async () => {
        authDeleteCalled += 1;
      },
    },
    options: {
      pageSize: 1,
      sharedLibraryUsername: 'nourhan',
      storage,
      commitBatch: async (_refs, pageNumber, defaultCommit) => {
        if (pageNumber === 1) {
          throw new Error('Simulated Firestore failure before batch 1');
        }
        await defaultCommit();
      },
    },
  });

  assert.equal(failedAttempt.ok, false);
  assert.equal(failedAttempt.authDeleted, false);
  assert.equal(authDeleteCalled, 0);
  assert.ok(store.getRaw(`users/${uid}`), 'User doc must survive failed cleanup so user can retry');
  assert.ok(store.getRaw(`users/${uid}`)?.deletingAt, 'User doc stays locked with deletingAt');
  assert.ok(storage.getItem(getScopedKey(resolveUserScope(uid), USER_SCOPED_KEYS.USER_RANKS)));

  // 2. Retry via deleteAccountWithAuthOrderSafely finishes cleanup FIRST, then deletes Auth
  const events: string[] = [];
  const wrappedBackend: FirestoreDeletionBackend = {
    ...backend,
    deleteSingleDoc: async (pathSegments) => {
      events.push(`deleteSingleDoc:${pathSegments.join('/')}`);
      return backend.deleteSingleDoc(pathSegments);
    },
  };

  const successAttempt = await deleteAccountWithAuthOrderSafely({
    dbOrBackend: wrappedBackend,
    authUser: {
      uid,
      delete: async () => {
        events.push('auth.delete');
        authDeleteCalled += 1;
      },
    },
    options: {
      sharedLibraryUsername: 'nourhan',
      storage,
    },
  });

  assert.equal(successAttempt.ok, true);
  assert.equal(successAttempt.authDeleted, true);
  assert.equal(successAttempt.dataCleanup.userDocDeleted, true);
  assert.equal(successAttempt.dataCleanup.sharedLibraryDeleted, true);
  assert.equal(authDeleteCalled, 1);

  const userDocDelIndex = events.indexOf(`deleteSingleDoc:users/${uid}`);
  const authDelIndex = events.indexOf('auth.delete');
  assert.ok(userDocDelIndex >= 0 && authDelIndex > userDocDelIndex, 'Auth delete MUST happen strictly after users/{uid} doc deletion');
  assert.equal(store.countAnyUnderPrefix(`users/${uid}`), 0);
  assert.equal(store.getRaw('shared_libraries/nourhan'), null);
  assert.ok(store.getRaw('shared_libraries/stranger'), 'Other users shared_library must never be touched');

  // Local storage for target UID cleared, while guest & otherUid remain intact
  assert.equal(storage.getItem(getScopedKey(resolveUserScope(uid), USER_SCOPED_KEYS.USER_RANKS)), null);
  assert.ok(storage.getItem(getScopedKey(resolveUserScope(otherUid), USER_SCOPED_KEYS.USER_RANKS)));
  assert.ok(storage.getItem(getScopedKey('guest', USER_SCOPED_KEYS.USER_RANKS)));

  // 3. auth/requires-recent-login is surfaced cleanly
  const uidRecent = 'uid-recent-login';
  store.seed(`users/${uidRecent}`, { uid: uidRecent });
  const recentErrRes = await deleteAccountWithAuthOrderSafely({
    dbOrBackend: backend,
    authUser: {
      uid: uidRecent,
      delete: async () => {
        const err = new Error('Recent login required') as Error & { code: string };
        err.code = 'auth/requires-recent-login';
        throw err;
      },
    },
    options: { storage },
  });
  assert.equal(recentErrRes.ok, false);
  assert.equal(recentErrRes.authDeleted, false);
  assert.equal(recentErrRes.requiresRecentLogin, true);
  assert.equal(recentErrRes.dataCleanup.ok, true);

  // Verify utility exports exist and enforce invariants
  assert.equal(typeof createFirebaseDeletionBackend, 'function');
  assert.equal(clearUidScopedStorage('', storage), 0);
  const badUidRes = await deleteUserAccountDataSafely(backend, '');
  assert.equal(badUidRes.ok, false);
});

test('Deletion Service 5: AuthContext, userProfileService, and ProfileView wire re-auth, unified server account deletion, and confirmed UI deletion safely', () => {
  const authCtxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/contexts/AuthContext.tsx'), 'utf8');
  assert.ok(authCtxSrc.includes('deleteAccount:'));
  assert.ok(authCtxSrc.includes('reauthenticateWithCredential'));
  assert.ok(authCtxSrc.includes('reauthenticateWithPopup'));
  assert.ok(authCtxSrc.includes('requestServerAccountDeletionWithDeps'));
  assert.ok(authCtxSrc.includes('skipAccountDeletion: true'));
  assert.equal(authCtxSrc.includes('deleteAccountWithAuthOrderSafely'), false);
  const reauthIdx = authCtxSrc.indexOf('reauthenticateWithCredential');
  const serverReqIdx = authCtxSrc.indexOf('requestServerAccountDeletionWithDeps(');
  assert.ok(reauthIdx > 0 && serverReqIdx > reauthIdx, 'Re-authentication must precede server deletion request');

  const profileSvcSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/userProfileService.ts'), 'utf8');
  assert.ok(profileSvcSrc.includes("'deletingAt' in existing"));
  assert.ok(profileSvcSrc.includes('hasPendingAuthDeletionMarker'));
  assert.ok(profileSvcSrc.includes("'account_deletions'"));

  const profileViewSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ProfileView.tsx'), 'utf8');
  assert.ok(profileViewSrc.includes('Delete Account Permanently'));
  assert.ok(profileViewSrc.includes('Confirm Permanent Deletion'));
  assert.ok(profileViewSrc.includes('completePendingAccountDeletion'));
  assert.equal(profileViewSrc.includes('window.confirm('), false);
  assert.equal(profileViewSrc.includes('window.alert('), false);
});

test('Deletion Service 6: cleans ALL owned shared_libraries slugs and accessible public feed_posts, comments, and likes before Auth deletion', async () => {
  const store = new RuleEnforcingMemoryFirestore();
  const storage = createMemoryStorage();
  const uid = 'uid-public-cleanup';
  const otherUid = 'uid-stranger';

  store.seed(`users/${uid}`, { uid });
  store.seed(`users/${uid}/library/p1`, { productId: 'p1', category: 'favorite' });

  // User changed username in the past -> owns 2 shared_libraries slugs; stranger owns 1
  store.seed('shared_libraries/old_slug', { ownerUid: uid, username: 'old_slug' });
  store.seed('shared_libraries/new_slug', { ownerUid: uid, username: 'new_slug' });
  store.seed('shared_libraries/stranger_slug', { ownerUid: otherUid, username: 'stranger_slug' });

  // User authored post_1 and commented/liked on stranger's post_2
  store.seed('feed_posts/post_1', { id: 'post_1', authorUid: uid, userName: 'User' });
  store.seed(`feed_posts/post_1/likes/${uid}`, { uid, postId: 'post_1' });
  store.seed('feed_posts/post_2', { id: 'post_2', authorUid: otherUid, userName: 'Stranger' });
  store.seed(`feed_posts/post_2/likes/${uid}`, { uid, postId: 'post_2' });
  store.seed('feed_posts/post_2/likes/other_liker', { uid: 'other_liker', postId: 'post_2' });
  store.seed('feed_posts/post_2/comments/c_owned', { id: 'c_owned', authorUid: uid, text: 'Mine' });
  store.seed('feed_posts/post_2/comments/c_other', { id: 'c_other', authorUid: otherUid, text: 'Theirs' });
  store.seed(`feed_posts/post_2/comments/c_other/likes/${uid}`, { uid, postId: 'post_2', commentId: 'c_other' });

  let authDeleted = false;
  const res = await deleteAccountWithAuthOrderSafely({
    dbOrBackend: store.asBackend(),
    authUser: {
      uid,
      delete: async () => {
        authDeleted = true;
      },
    },
    options: {
      pageSize: 1,
      storage,
      // Deliberately omit sharedLibraryUsername to verify ownerUid query cleans all slugs
    },
  });

  assert.equal(res.ok, true);
  assert.equal(authDeleted, true);
  assert.equal(res.dataCleanup.sharedLibraryDeleted, true);
  assert.equal(res.dataCleanup.deletedSharedLibrariesCount, 2);
  assert.equal(store.getRaw('shared_libraries/old_slug'), null);
  assert.equal(store.getRaw('shared_libraries/new_slug'), null);
  assert.ok(store.getRaw('shared_libraries/stranger_slug'));

  // Own public post, own comments, own post likes, and own comment likes deleted; stranger's remain intact
  assert.equal(store.getRaw('feed_posts/post_1'), null);
  assert.equal(store.getRaw(`feed_posts/post_1/likes/${uid}`), null);
  assert.equal(store.getRaw(`feed_posts/post_2/likes/${uid}`), null);
  assert.equal(store.getRaw('feed_posts/post_2/comments/c_owned'), null);
  assert.equal(store.getRaw(`feed_posts/post_2/comments/c_other/likes/${uid}`), null);
  assert.ok(store.getRaw('feed_posts/post_2'));
  assert.ok(store.getRaw('feed_posts/post_2/likes/other_liker'));
  assert.ok(store.getRaw('feed_posts/post_2/comments/c_other'));
  assert.equal(hasPendingAuthDeletionMarker(uid, storage), false);
});

test('Deletion Service 7: pending-auth-deletion marker survives clearUidScopedStorage, prevents resurrection across reload, and clears after Auth deletion', async () => {
  const store = new RuleEnforcingMemoryFirestore();
  const storage = createMemoryStorage();
  const uid = 'uid-auth-retry';

  store.seed(`users/${uid}`, { uid });
  writeScopedJson(resolveUserScope(uid), USER_SCOPED_KEYS.USER_RANKS, { p1: 'favorite' }, storage);

  // Attempt deletion where Firestore cleanup succeeds but Auth delete fails (requires-recent-login)
  const partialRes = await deleteAccountWithAuthOrderSafely({
    dbOrBackend: store.asBackend(),
    authUser: {
      uid,
      delete: async () => {
        const err = new Error('Requires recent login') as Error & { code: string };
        err.code = 'auth/requires-recent-login';
        throw err;
      },
    },
    options: { storage },
  });

  assert.equal(partialRes.ok, false);
  assert.equal(partialRes.dataCleanup.ok, true);
  assert.equal(partialRes.requiresRecentLogin, true);
  assert.equal(store.getRaw(`users/${uid}`), null);
  // Scoped ranks cleared, yet non-scoped pending-auth-deletion marker survived
  assert.equal(storage.getItem(getScopedKey(resolveUserScope(uid), USER_SCOPED_KEYS.USER_RANKS)), null);
  assert.equal(hasPendingAuthDeletionMarker(uid, storage), true);
  assert.ok(storage.getItem(getPendingAuthDeletionKey(uid)));

  // Simulated reload: resumePendingDeletions sees marker even with /users/{uid} already deleted
  const resumed = await resumePendingDeletions(store.asBackend(), uid, { storage });
  assert.equal(resumed.ok, true);
  assert.equal(resumed.userAccountResumed, true);
  assert.equal(resumed.pendingAuthDeletion, true);

  // Completing deletion clears marker cleanly
  const retryRes = await deleteAccountWithAuthOrderSafely({
    dbOrBackend: store.asBackend(),
    authUser: {
      uid,
      delete: async () => {},
    },
    options: { storage },
  });
  assert.equal(retryRes.ok, true);
  assert.equal(retryRes.authDeleted, true);
  assert.equal(hasPendingAuthDeletionMarker(uid, storage), false);

  // Helper smoke check
  setPendingAuthDeletionMarker('temp-uid', storage);
  assert.equal(hasPendingAuthDeletionMarker('temp-uid', storage), true);
  clearPendingAuthDeletionMarker('temp-uid', storage);
  assert.equal(hasPendingAuthDeletionMarker('temp-uid', storage), false);
});

test('Deletion Service 8: AuthContext, ProfileView, and App surface pendingDeletionState and fail explicitly for unsupported auth providers', () => {
  const authCtxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/contexts/AuthContext.tsx'), 'utf8');
  assert.ok(authCtxSrc.includes('pendingDeletionState'));
  assert.ok(authCtxSrc.includes('reauth_unsupported_provider'));
  assert.equal(authCtxSrc.includes("console.warn('Pending deletion resume skipped:'"), false);

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes('pendingDeletionState'));
  assert.ok(appSrc.includes('completePendingAccountDeletion'));

  const profileViewSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ProfileView.tsx'), 'utf8');
  assert.ok(profileViewSrc.includes('hasSupportedReauthProvider'));
  assert.ok(profileViewSrc.includes("providerId === 'google.com'"));
});

