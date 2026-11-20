import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEGACY_SKIN_ASSISTANT_HISTORY_KEY,
  SHARED_LIB_PREFIX,
  USER_SCOPED_KEYS,
  createMemoryStorage,
  extractUidFromScope,
  getActiveStorageScope,
  getScopedKey,
  getScopedSharedLibKey,
  readScopedJson,
  resolveUserScope,
  setActiveStorageScope,
  writeScopedJson,
} from '../src/services/userStorage';
import {
  LEGACY_MIGRATION_LEDGER_KEY,
  LEGACY_RECOVERABLE_KEY,
  inspectLegacyMigrationForUser,
  migrateLegacyDataWithReview,
  preserveLegacyDataSafely,
} from '../src/services/legacyMigrationService';
import {
  DEFAULT_TASTE_DNA,
  dismissDailyPick,
  loadDismissedDailyIds,
  loadTasteDNA,
  saveTasteDNA,
} from '../src/services/tasteDnaService';
import {
  loadAllLibraryMeta,
  setPersonalNote,
  toggleAlreadyOwned,
} from '../src/services/libraryMetadataService';
import {
  getAnalyticsSummary,
  loadReminderPrefs,
  saveReminderPrefs,
  trackEvent,
} from '../src/services/analyticsService';
import {
  hidePostLocally,
  loadModerationState,
  reportPostLocally,
} from '../src/services/feedService';
import {
  MAX_SHARED_LIBRARY_RANKS,
  canAutoPublishSharedLibrary,
  fetchSharedLibraryDetailedWithDeps,
  publishSharedLibraryWithDeps,
  updateLibraryPrivacyWithDeps,
} from '../src/services/sharedLibraryService';
import type { ProductStatus, SharedLibraryProfile } from '../src/types';

function makeBaseSharedProfile(overrides: Partial<SharedLibraryProfile> = {}): SharedLibraryProfile {
  return {
    ownerUid: 'user-a',
    username: 'dina_cairo',
    displayName: 'Dina Cairo',
    bio: 'Barrier repair enthusiast',
    avatarUrl: 'https://cdn.example/dina.jpg',
    isPublic: true,
    shareWishlist: true,
    shareShelves: true,
    ranks: {
      'lrp-cicaplast': 'favorite',
      'ordinary-niacinamide': 'recommend',
    },
    shelves: [
      {
        id: 'shelf-am',
        name: 'AM Routine',
        description: 'Gentle morning lineup',
        coverImage: '',
        productIds: ['lrp-cicaplast'],
        createdAt: '2026-11-18',
      },
    ],
    updatedAt: '2026-11-18T10:00:00.000Z',
    ecoPoints: 120,
    ...overrides,
  };
}

test('Scenario 1: Cross-user and guest storage isolation across all user-scoped keys', () => {
  const storage = createMemoryStorage();
  const scopeA = resolveUserScope('user-a');
  const scopeB = resolveUserScope('user-b');
  const guestScope = resolveUserScope(null);

  assert.equal(scopeA, 'uid:user-a');
  assert.equal(scopeB, 'uid:user-b');
  assert.equal(guestScope, 'guest');
  assert.equal(extractUidFromScope(scopeA), 'user-a');
  assert.equal(extractUidFromScope(guestScope), null);

  // Populate User A across all user-scoped storage domains
  writeScopedJson(scopeA, USER_SCOPED_KEYS.USER_RANKS, { 'lrp-cicaplast': 'favorite' }, storage);
  writeScopedJson(
    scopeA,
    USER_SCOPED_KEYS.CUSTOM_SHELVES,
    [{ id: 's-a', name: 'User A Shelf', description: '', coverImage: '', productIds: ['lrp-cicaplast'], createdAt: 'Today' }],
    storage
  );
  setPersonalNote('lrp-cicaplast', 'Holy grail balm for User A', scopeA, storage);
  toggleAlreadyOwned('lrp-cicaplast', true, scopeA, storage);
  saveTasteDNA({ ...DEFAULT_TASTE_DNA, skinType: 'Sensitive', onboardingCompleted: true }, scopeA, storage);
  dismissDailyPick('ordinary-niacinamide', scopeA, storage);
  trackEvent('product_saved', 'Skincare', scopeA, storage);
  saveReminderPrefs({ weeklyRoutineCheckIn: true, discoveryDigest: true }, scopeA, storage);
  hidePostLocally('post-1', scopeA, storage);
  reportPostLocally('post-2', 'spam', scopeA, storage);
  writeScopedJson(scopeA, USER_SCOPED_KEYS.RANK_BATCH_INDEX, 3, storage);
  writeScopedJson(scopeA, USER_SCOPED_KEYS.ADVISOR_SESSIONS, [{ id: 'adv-a', title: 'Session A', createdAt: 'now', messages: [] }], storage);
  storage.setItem(getScopedSharedLibKey(scopeA, 'dina_cairo'), JSON.stringify(makeBaseSharedProfile()));

  // Verify User B cannot read any of User A's scoped data
  assert.deepEqual(readScopedJson(scopeB, USER_SCOPED_KEYS.USER_RANKS, {}, storage), {});
  assert.deepEqual(readScopedJson(scopeB, USER_SCOPED_KEYS.CUSTOM_SHELVES, [], storage), []);
  assert.deepEqual(loadAllLibraryMeta(scopeB, storage), {});
  assert.equal(loadTasteDNA(scopeB, storage).skinType, 'All');
  assert.equal(loadTasteDNA(scopeB, storage).onboardingCompleted, false);
  assert.deepEqual(loadDismissedDailyIds(scopeB, storage), []);
  assert.equal(getAnalyticsSummary(scopeB, storage).totalEvents, 0);
  assert.deepEqual(loadReminderPrefs(scopeB, storage), { weeklyRoutineCheckIn: false, discoveryDigest: false });
  assert.deepEqual(loadModerationState(scopeB, storage), { hiddenIds: [], reportedIds: {} });
  assert.equal(readScopedJson(scopeB, USER_SCOPED_KEYS.RANK_BATCH_INDEX, 0, storage), 0);
  assert.deepEqual(readScopedJson(scopeB, USER_SCOPED_KEYS.ADVISOR_SESSIONS, [], storage), []);
  assert.equal(storage.getItem(getScopedSharedLibKey(scopeB, 'dina_cairo')), null);

  // Verify Guest cannot read any of User A's scoped data
  assert.deepEqual(readScopedJson(guestScope, USER_SCOPED_KEYS.USER_RANKS, {}, storage), {});
  assert.deepEqual(loadAllLibraryMeta(guestScope, storage), {});
  assert.equal(loadTasteDNA(guestScope, storage).skinType, 'All');
  assert.equal(getAnalyticsSummary(guestScope, storage).totalEvents, 0);
  assert.deepEqual(loadModerationState(guestScope, storage), { hiddenIds: [], reportedIds: {} });
  assert.equal(storage.getItem(getScopedSharedLibKey(guestScope, 'dina_cairo')), null);

  // Verify active default scope tracking switches cleanly
  setActiveStorageScope(scopeB);
  assert.equal(getActiveStorageScope(), 'uid:user-b');
  setActiveStorageScope('guest');
});

test('Scenario 2: Logout switches scope to guest while preserving user data non-destructively', () => {
  const storage = createMemoryStorage();
  const scopeA = resolveUserScope('user-a');

  setActiveStorageScope(scopeA);
  writeScopedJson(getActiveStorageScope(), USER_SCOPED_KEYS.USER_RANKS, { 'prod-x': 'favorite' }, storage);
  setPersonalNote('prod-x', 'Private note', getActiveStorageScope(), storage);

  // Simulate logout transition
  setActiveStorageScope(resolveUserScope(null));
  assert.equal(getActiveStorageScope(), 'guest');

  // Guest active scope cannot see User A's ranks or notes
  assert.deepEqual(readScopedJson(getActiveStorageScope(), USER_SCOPED_KEYS.USER_RANKS, {}, storage), {});
  assert.deepEqual(loadAllLibraryMeta(getActiveStorageScope(), storage), {});

  // Re-login as User A restores access to User A's preserved data
  setActiveStorageScope(resolveUserScope('user-a'));
  assert.deepEqual(readScopedJson(getActiveStorageScope(), USER_SCOPED_KEYS.USER_RANKS, {}, storage), {
    'prod-x': 'favorite',
  });
  assert.equal(loadAllLibraryMeta(getActiveStorageScope(), storage)['prod-x']?.personalNote, 'Private note');
  setActiveStorageScope('guest');
});

test('Scenario 3: Account switch cancels/ignores stale async completions and blocks cross-scope publish', async () => {
  // Simulate auth/component epoch + active scope cancellation guard used in AuthContext, RankBoard, and AIAgentScreen
  let activeEpoch = 1;
  let activeScope = resolveUserScope('user-a');
  const appliedResults: Array<{ scope: string; payload: string }> = [];

  async function runGuardedAsyncTask(callEpoch: number, callScope: string, delayedWork: Promise<string>) {
    const result = await delayedWork;
    if (callEpoch !== activeEpoch || callScope !== activeScope) {
      return 'ignored_stale';
    }
    appliedResults.push({ scope: callScope, payload: result });
    return 'applied';
  }

  let resolveDelayedA!: (value: string) => void;
  const delayedPromiseA = new Promise<string>((resolve) => {
    resolveDelayedA = resolve;
  });

  const pendingTaskA = runGuardedAsyncTask(activeEpoch, activeScope, delayedPromiseA);

  // Switch accounts before User A's async work resolves
  activeEpoch += 1;
  activeScope = resolveUserScope('user-b');
  const taskBStatus = await runGuardedAsyncTask(activeEpoch, activeScope, Promise.resolve('user-b-data'));

  // Now delayed User A work finally completes
  resolveDelayedA('user-a-stale-data');
  const taskAStatus = await pendingTaskA;

  assert.equal(taskBStatus, 'applied');
  assert.equal(taskAStatus, 'ignored_stale');
  assert.deepEqual(appliedResults, [{ scope: 'uid:user-b', payload: 'user-b-data' }]);

  // Auto-publish must also reject any mismatched stateScope / dirtyScope across account switch
  assert.equal(
    canAutoPublishSharedLibrary({
      authLoading: false,
      isAuthenticated: true,
      isEmailVerified: true,
      currentUid: 'user-b',
      profileOwnerUid: 'user-a',
      isLibraryPublic: true,
      username: 'dina_cairo',
      activeScope: 'uid:user-b',
      stateScope: 'uid:user-a',
      dirtyScope: 'uid:user-a',
    }),
    false
  );
});

test('Scenario 4: Legacy unscoped data is preserved intact in recoverable archive without silent migration', () => {
  const legacyEntries: Record<string, string> = {
    [USER_SCOPED_KEYS.USER_RANKS]: JSON.stringify({ 'lrp-cicaplast': 'favorite', 'cosrx-snail-96': 'recommend' }),
    [USER_SCOPED_KEYS.CUSTOM_SHELVES]: JSON.stringify([
      { id: 'legacy-shelf-1', name: 'Old Shelf', description: 'Saved pre-auth', coverImage: '', productIds: ['lrp-cicaplast'], createdAt: '2026-01-01' },
    ]),
    [USER_SCOPED_KEYS.LIBRARY_META]: JSON.stringify({
      'lrp-cicaplast': { personalNote: 'Old note', experienceLogs: [{ id: 'log-1', text: 'Great', date: '2026-01-02' }], alreadyOwned: true, updatedAt: '2026-01-02T00:00:00.000Z' },
    }),
    [USER_SCOPED_KEYS.TASTE_DNA]: JSON.stringify({ ...DEFAULT_TASTE_DNA, skinType: 'Oily', onboardingCompleted: true, updatedAt: '2026-01-02T00:00:00.000Z' }),
    [USER_SCOPED_KEYS.ADVISOR_SESSIONS]: JSON.stringify([{ id: 'sess-legacy', title: 'Old Chat', createdAt: '2026-01-02', messages: [] }]),
    [LEGACY_SKIN_ASSISTANT_HISTORY_KEY]: JSON.stringify([{ role: 'user', content: 'Help with dryness' }]),
    [`${SHARED_LIB_PREFIX}legacyuser`]: JSON.stringify({ username: 'legacyuser', isPublic: true }),
    [USER_SCOPED_KEYS.MODERATED_POSTS]: JSON.stringify({ hiddenIds: ['post-9'], reportedIds: { 'post-10': 'spam' } }),
  };

  const storage = createMemoryStorage(legacyEntries);
  const archived = preserveLegacyDataSafely(storage, '2026-11-18T12:00:00.000Z');
  const report = inspectLegacyMigrationForUser('user-a', storage, '2026-11-18T12:00:00.000Z');

  assert.equal(Object.keys(archived).length, Object.keys(legacyEntries).length);
  assert.ok(storage.getItem(LEGACY_RECOVERABLE_KEY) !== null);
  assert.equal(report.status, 'preserved_for_review');
  assert.equal(report.migratedCount, 0);
  assert.ok(report.preservedCount > 0);
  assert.equal(report.requiresReviewCount, report.preservedCount);

  // Every original unscoped key must remain byte-for-byte intact
  for (const [k, raw] of Object.entries(legacyEntries)) {
    assert.equal(storage.getItem(k), raw, `Unscoped legacy key ${k} must remain untouched`);
  }

  // Scoped namespace for user-a must NOT have received any silent import
  assert.equal(storage.getItem(getScopedKey('uid:user-a', USER_SCOPED_KEYS.USER_RANKS)), null);
});

test('Scenario 5: Unconfirmed migration does not import, and claimed archive is blocked from other UIDs', () => {
  const storage = createMemoryStorage({
    [USER_SCOPED_KEYS.USER_RANKS]: JSON.stringify({ 'lrp-cicaplast': 'favorite' }),
    [USER_SCOPED_KEYS.CUSTOM_SHELVES]: JSON.stringify([
      { id: 'shelf-leg', name: 'Legacy', description: '', coverImage: '', productIds: ['lrp-cicaplast'], createdAt: '2026-01-01' },
    ]),
  });

  // Step A: Without explicit ownership confirmation, nothing is migrated
  const unconfirmed = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: false,
    storage,
    nowIso: '2026-11-18T12:00:00.000Z',
  });
  assert.equal(unconfirmed.status, 'preserved_for_review');
  assert.equal(unconfirmed.migratedCount, 0);
  assert.equal(storage.getItem(getScopedKey('uid:user-a', USER_SCOPED_KEYS.USER_RANKS)), null);

  // Step B: User A confirms ownership -> migrates into uid:user-a
  const confirmedA = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: true,
    storage,
    nowIso: '2026-11-18T12:01:00.000Z',
  });
  assert.equal(confirmedA.status, 'migrated');
  assert.equal(confirmedA.migratedCount, 2);
  assert.equal(confirmedA.claimedByUid, 'user-a');
  assert.deepEqual(readScopedJson('uid:user-a', USER_SCOPED_KEYS.USER_RANKS, {}, storage), {
    'la-roche-posay-cicaplast-baume-b5': 'favorite',
  });

  // Step C: Unrelated User B signs in and attempts inspection or migration -> blocked
  const inspectB = inspectLegacyMigrationForUser('user-b', storage);
  const migrateB = migrateLegacyDataWithReview({
    uid: 'user-b',
    confirmOwnership: true,
    storage,
  });
  assert.equal(inspectB.status, 'claimed_by_other');
  assert.equal(inspectB.claimedByUid, 'user-a');
  assert.equal(migrateB.status, 'claimed_by_other');
  assert.equal(migrateB.migratedCount, 0);
  assert.equal(storage.getItem(getScopedKey('uid:user-b', USER_SCOPED_KEYS.USER_RANKS)), null);
  assert.equal(storage.getItem(getScopedKey('uid:user-b', USER_SCOPED_KEYS.CUSTOM_SHELVES)), null);
});

test('Scenario 6: Idempotent migration avoids duplicates and never overwrites newer UID data', () => {
  const legacyRanks = { 'prod-1': 'skip', 'prod-2': 'recommend' };
  const legacyShelves = [
    { id: 'shelf-1', name: 'Old Shelf 1', description: 'older', coverImage: '', productIds: ['prod-1'], createdAt: '2026-01-01' },
    { id: 'shelf-2', name: 'Legacy Exclusive', description: 'unique', coverImage: '', productIds: ['prod-2'], createdAt: '2026-01-01' },
  ];
  const legacyMeta = {
    'prod-1': {
      personalNote: 'Older legacy note',
      experienceLogs: [{ id: 'log-old', text: 'old entry', date: '2026-01-01' }],
      alreadyOwned: false,
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  };
  const legacyDna = {
    ...DEFAULT_TASTE_DNA,
    skinType: 'Oily',
    onboardingCompleted: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const storage = createMemoryStorage({
    [USER_SCOPED_KEYS.USER_RANKS]: JSON.stringify(legacyRanks),
    [USER_SCOPED_KEYS.CUSTOM_SHELVES]: JSON.stringify(legacyShelves),
    [USER_SCOPED_KEYS.LIBRARY_META]: JSON.stringify(legacyMeta),
    [USER_SCOPED_KEYS.TASTE_DNA]: JSON.stringify(legacyDna),
  });

  const scopeA = resolveUserScope('user-a');
  // Seed newer data already present in User A's account
  writeScopedJson(scopeA, USER_SCOPED_KEYS.USER_RANKS, { 'prod-1': 'favorite' }, storage);
  writeScopedJson(
    scopeA,
    USER_SCOPED_KEYS.CUSTOM_SHELVES,
    [{ id: 'shelf-1', name: 'Newer Shelf 1', description: 'keep me', coverImage: '', productIds: ['prod-9'], createdAt: '2026-12-01' }],
    storage
  );
  writeScopedJson(
    scopeA,
    USER_SCOPED_KEYS.LIBRARY_META,
    {
      'prod-1': {
        personalNote: 'Newer account note',
        experienceLogs: [{ id: 'log-new', text: 'newer entry', date: '2026-12-01' }],
        alreadyOwned: true,
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    },
    storage
  );
  writeScopedJson(
    scopeA,
    USER_SCOPED_KEYS.TASTE_DNA,
    { ...DEFAULT_TASTE_DNA, skinType: 'Sensitive', onboardingCompleted: true, updatedAt: '2026-12-01T00:00:00.000Z' },
    storage
  );

  // Run migration first time
  const firstRun = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: true,
    storage,
    nowIso: '2026-12-02T00:00:00.000Z',
  });
  assert.equal(firstRun.status, 'migrated');
  assert.equal(firstRun.migratedCount, 2); // 'prod-2' rank + 'shelf-2' shelf
  assert.ok(firstRun.skippedCount >= 4); // prod-1 rank, shelf-1, newer libraryMeta, newer tasteDna

  // Verify newer values survived and unique legacy items were added
  assert.deepEqual(readScopedJson(scopeA, USER_SCOPED_KEYS.USER_RANKS, {}, storage), {
    'prod-1': 'favorite',
    'prod-2': 'recommend',
  });
  const shelvesAfter = readScopedJson<Array<{ id: string; name: string }>>(scopeA, USER_SCOPED_KEYS.CUSTOM_SHELVES, [], storage);
  assert.deepEqual(
    shelvesAfter.map((s) => s.id),
    ['shelf-1', 'shelf-2']
  );
  assert.equal(shelvesAfter[0].name, 'Newer Shelf 1');
  assert.equal(loadAllLibraryMeta(scopeA, storage)['prod-1']?.personalNote, 'Newer account note');
  assert.equal(loadTasteDNA(scopeA, storage).skinType, 'Sensitive');

  const snapshotAfterFirst = storage.dump();

  // Run migration second time -> must be strictly idempotent
  const secondRun = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: true,
    storage,
    nowIso: '2026-12-03T00:00:00.000Z',
  });
  assert.equal(secondRun.status, 'already_migrated');
  assert.equal(secondRun.migratedCount, 0);

  // Scoped user records and legacy recoverable archive must remain identical across repeated run
  const snapshotAfterSecond = storage.dump();
  assert.equal(
    snapshotAfterSecond[getScopedKey(scopeA, USER_SCOPED_KEYS.CUSTOM_SHELVES)],
    snapshotAfterFirst[getScopedKey(scopeA, USER_SCOPED_KEYS.CUSTOM_SHELVES)]
  );
  assert.equal(
    snapshotAfterSecond[getScopedKey(scopeA, USER_SCOPED_KEYS.USER_RANKS)],
    snapshotAfterFirst[getScopedKey(scopeA, USER_SCOPED_KEYS.USER_RANKS)]
  );
  assert.equal(
    snapshotAfterSecond[LEGACY_RECOVERABLE_KEY],
    snapshotAfterFirst[LEGACY_RECOVERABLE_KEY]
  );
  assert.ok(snapshotAfterSecond[LEGACY_MIGRATION_LEDGER_KEY]);
});

test('Scenario 7: Auto-publish guard blocks unmutated initial sessions, guests, unverified users, and owner mismatches', async () => {
  const validParams = {
    authLoading: false,
    isAuthenticated: true,
    isEmailVerified: true,
    currentUid: 'user-a',
    profileOwnerUid: 'user-a',
    isLibraryPublic: true,
    username: 'dina_cairo',
    activeScope: 'uid:user-a',
    stateScope: 'uid:user-a',
    dirtyScope: 'uid:user-a',
  };

  assert.equal(canAutoPublishSharedLibrary(validParams), true);
  assert.equal(canAutoPublishSharedLibrary({ ...validParams, dirtyScope: null }), false);
  assert.equal(canAutoPublishSharedLibrary({ ...validParams, dirtyScope: 'uid:user-b' }), false);
  assert.equal(canAutoPublishSharedLibrary({ ...validParams, stateScope: 'guest' }), false);
  assert.equal(canAutoPublishSharedLibrary({ ...validParams, authLoading: true }), false);
  assert.equal(canAutoPublishSharedLibrary({ ...validParams, isAuthenticated: false }), false);
  assert.equal(canAutoPublishSharedLibrary({ ...validParams, isEmailVerified: false }), false);
  assert.equal(canAutoPublishSharedLibrary({ ...validParams, isLibraryPublic: false }), false);
  assert.equal(canAutoPublishSharedLibrary({ ...validParams, profileOwnerUid: 'other-uid' }), false);
  assert.equal(canAutoPublishSharedLibrary({ ...validParams, username: '   ' }), false);

  let setDocCalls = 0;
  const mismatchResult = await publishSharedLibraryWithDeps(makeBaseSharedProfile({ ownerUid: 'other-uid' }), {
    getCurrentUser: () => ({ uid: 'user-a', emailVerified: true }),
    getDoc: async () => ({ exists: false }),
    setDoc: async () => {
      setDocCalls += 1;
    },
    storage: createMemoryStorage(),
  });
  assert.equal(mismatchResult.ok, false);
  assert.equal(mismatchResult.errorCode, 'owner_mismatch');
  assert.equal(setDocCalls, 0);
});

test('Scenario 8: Unverified email is blocked from publishing and privacy updates', async () => {
  const storage = createMemoryStorage();
  let getDocCalls = 0;
  let setDocCalls = 0;

  const deps = {
    getCurrentUser: () => ({ uid: 'user-a', emailVerified: false }),
    getDoc: async () => {
      getDocCalls += 1;
      return { exists: false };
    },
    setDoc: async () => {
      setDocCalls += 1;
    },
    storage,
  };

  const pubRes = await publishSharedLibraryWithDeps(makeBaseSharedProfile(), deps);
  assert.equal(pubRes.ok, false);
  assert.equal(pubRes.errorCode, 'email_unverified');

  const privRes = await updateLibraryPrivacyWithDeps('dina_cairo', false, { shareWishlist: false }, deps);
  assert.equal(privRes.ok, false);
  assert.equal(privRes.errorCode, 'email_unverified');

  assert.equal(getDocCalls, 0);
  assert.equal(setDocCalls, 0);
  assert.equal(storage.getItem(getScopedSharedLibKey('uid:user-a', 'dina_cairo')), null);
});

test('Scenario 9: Non-owner cannot overwrite another owner shared_libraries/{username} doc or leak private profile on permission-denied', async () => {
  const storage = createMemoryStorage();
  let setDocCalls = 0;

  const existingOwnerDoc = {
    ownerUid: 'real-owner',
    username: 'dina_cairo',
    displayName: 'Real Owner',
    bio: 'Private bio',
    avatarUrl: 'https://cdn.example/real.jpg',
    isPublic: true,
    shareWishlist: true,
    shareShelves: true,
    ranks: { 'lrp-cicaplast': 'favorite' },
    shelves: [],
    ecoPoints: 300,
  };

  const attackerDeps = {
    getCurrentUser: () => ({ uid: 'attacker-uid', emailVerified: true }),
    getDoc: async () => ({ exists: true, data: existingOwnerDoc }),
    setDoc: async () => {
      setDocCalls += 1;
    },
    storage,
  };

  const pubAttempt = await publishSharedLibraryWithDeps(
    makeBaseSharedProfile({ ownerUid: 'attacker-uid' }),
    attackerDeps
  );
  assert.equal(pubAttempt.ok, false);
  assert.equal(pubAttempt.errorCode, 'not_owner');

  const privAttempt = await updateLibraryPrivacyWithDeps('dina_cairo', false, undefined, attackerDeps);
  assert.equal(privAttempt.ok, false);
  assert.equal(privAttempt.errorCode, 'not_owner');
  assert.equal(setDocCalls, 0);
  assert.equal(storage.getItem(getScopedSharedLibKey('uid:attacker-uid', 'dina_cairo')), null);

  // Even if attacker cached or requested curated handle 'dina', permission-denied must return accessDenied without fallback leakage
  storage.setItem(
    getScopedSharedLibKey('uid:attacker-uid', 'dina'),
    JSON.stringify(makeBaseSharedProfile({ ownerUid: 'dina-uid', username: 'dina', isPublic: true }))
  );
  const permDeniedDeps = {
    getCurrentUser: () => ({ uid: 'attacker-uid', emailVerified: true }),
    getDoc: async () => {
      throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
    },
    setDoc: async () => {
      setDocCalls += 1;
    },
    storage,
  };

  const deniedPub = await publishSharedLibraryWithDeps(
    makeBaseSharedProfile({ ownerUid: 'attacker-uid', username: 'dina' }),
    permDeniedDeps
  );
  assert.equal(deniedPub.ok, false);
  assert.equal(deniedPub.errorCode, 'not_owner');
  assert.equal(setDocCalls, 0);

  const deniedFetch = await fetchSharedLibraryDetailedWithDeps('dina', permDeniedDeps);
  assert.equal(deniedFetch.profile, null);
  assert.equal(deniedFetch.accessDenied, true);
});

test('Scenario 10: Field preservation, 500-rank limit enforcement, and safe failure without cache mutation on Firestore error', async () => {
  // Part A: Existing fields preserved when caller passes empty fallbacks
  const storage = createMemoryStorage();
  const capturedPayloads: Record<string, unknown>[] = [];

  const existingOwnedDoc = {
    ownerUid: 'user-a',
    username: 'dina_cairo',
    displayName: 'Dina',
    bio: 'Real curated bio',
    avatarUrl: 'https://cdn.example/avatar.jpg',
    isPublic: true,
    shareWishlist: true,
    shareShelves: true,
    ranks: {},
    shelves: [],
    ecoPoints: 250,
  };

  const preserveResult = await publishSharedLibraryWithDeps(
    makeBaseSharedProfile({
      ownerUid: 'user-a',
      displayName: '',
      bio: '',
      avatarUrl: '',
      ecoPoints: 0,
      shareWishlist: false,
      ranks: {
        'lrp-cicaplast': 'favorite',
        'ordinary-niacinamide': 'wishlist',
        'skip-unranked': 'unranked',
      },
    }),
    {
      getCurrentUser: () => ({ uid: 'user-a', emailVerified: true }),
      getDoc: async () => ({ exists: true, data: existingOwnedDoc }),
      setDoc: async (_username, payload) => {
        capturedPayloads.push(payload);
      },
      storage,
      createTimestamp: () => 'SERVER_TS',
    }
  );

  assert.equal(preserveResult.ok, true);
  assert.equal(capturedPayloads.length, 1);
  const capturedPayload = capturedPayloads[0];
  assert.equal(capturedPayload.avatarUrl, 'https://cdn.example/avatar.jpg');
  assert.equal(capturedPayload.bio, 'Real curated bio');
  assert.equal(capturedPayload.displayName, 'Dina');
  assert.equal(capturedPayload.ecoPoints, 250);
  assert.deepEqual(capturedPayload.ranks, { 'lrp-cicaplast': 'favorite' }); // wishlist & unranked filtered
  assert.ok(storage.getItem(getScopedSharedLibKey('uid:user-a', 'dina_cairo')) !== null);

  // Part B: 500-rank limit enforcement
  const tooManyRanks: Record<string, ProductStatus> = {};
  for (let i = 0; i <= MAX_SHARED_LIBRARY_RANKS; i += 1) {
    tooManyRanks[`prod-${i}`] = 'favorite';
  }
  const limitStorage = createMemoryStorage();
  let limitSetDocCalls = 0;
  const limitResult = await publishSharedLibraryWithDeps(
    makeBaseSharedProfile({ ranks: tooManyRanks }),
    {
      getCurrentUser: () => ({ uid: 'user-a', emailVerified: true }),
      getDoc: async () => ({ exists: false }),
      setDoc: async () => {
        limitSetDocCalls += 1;
      },
      storage: limitStorage,
    }
  );
  assert.equal(limitResult.ok, false);
  assert.equal(limitResult.errorCode, 'ranks_limit_exceeded');
  assert.equal(limitSetDocCalls, 0);
  assert.equal(limitStorage.getItem(getScopedSharedLibKey('uid:user-a', 'dina_cairo')), null);

  // Part C: Firestore write failure must NOT update local cache
  const failStorage = createMemoryStorage();
  const failGeneric = await publishSharedLibraryWithDeps(makeBaseSharedProfile(), {
    getCurrentUser: () => ({ uid: 'user-a', emailVerified: true }),
    getDoc: async () => ({ exists: false }),
    setDoc: async () => {
      throw Object.assign(new Error('Service unavailable'), { code: 'unavailable' });
    },
    storage: failStorage,
  });
  assert.equal(failGeneric.ok, false);
  assert.equal(failGeneric.errorCode, 'firestore_error');
  assert.equal(failStorage.getItem(getScopedSharedLibKey('uid:user-a', 'dina_cairo')), null);

  const failPerm = await publishSharedLibraryWithDeps(makeBaseSharedProfile(), {
    getCurrentUser: () => ({ uid: 'user-a', emailVerified: true }),
    getDoc: async () => ({ exists: false }),
    setDoc: async () => {
      throw Object.assign(new Error('Permission denied'), { code: 'permission-denied' });
    },
    storage: failStorage,
  });
  assert.equal(failPerm.ok, false);
  assert.equal(failPerm.errorCode, 'not_owner');
  assert.equal(failStorage.getItem(getScopedSharedLibKey('uid:user-a', 'dina_cairo')), null);
});
