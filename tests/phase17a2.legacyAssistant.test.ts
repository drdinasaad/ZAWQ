import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEGACY_SKIN_ASSISTANT_HISTORY_KEY,
  StorageLike,
  USER_SCOPED_KEYS,
  createMemoryStorage,
  getScopedKey,
  readScopedJson,
  resolveUserScope,
  writeScopedJson,
} from '../src/services/userStorage';
import {
  LEGACY_MIGRATION_LEDGER_KEY,
  LEGACY_RECOVERABLE_KEY,
  convertLegacySkinPlanToSession,
  inspectLegacyMigrationForUser,
  migrateLegacyDataWithReview,
  preserveLegacyDataSafely,
} from '../src/services/legacyMigrationService';
import {
  AdvisorMessage,
  LegacySkinPlan,
  SavedConsultationSession,
  ScopedState,
  createWelcomeMessage,
  loadLegacyPlansForScope,
  resolveScopedValue,
  saveConversationForScope,
} from '../src/components/AIAgentScreen';

function makeSampleLegacyPlans() {
  return [
    {
      id: 'plan-acne-01',
      createdAt: '2026-04-12T09:30:00.000Z',
      concern: 'Recurring T-zone breakouts and dehydration',
      summary: 'Focus on gentle cleansing, niacinamide balance, and barrier hydration.',
      amSteps: ['Gentle Gel Cleanser', 'Niacinamide 10% Serum', 'Broad Spectrum SPF 50+'],
      pmSteps: ['Gentle Gel Cleanser', 'Cica Barrier Moisturizer'],
      recommendedProducts: [
        { id: 'ord-niacinamide', name: 'Niacinamide 10% + Zinc 1%' },
        { id: 'lrp-cicaplast', name: 'Cicaplast Baume B5+' },
      ],
    },
  ];
}

test('Test 1: User A -> Guest hides unscoped legacy plans and User A scoped sessions', () => {
  const legacyRaw = JSON.stringify(makeSampleLegacyPlans());
  const storage = createMemoryStorage({
    [LEGACY_SKIN_ASSISTANT_HISTORY_KEY]: legacyRaw,
  });

  const scopeA = resolveUserScope('user-a');
  const guestScope = resolveUserScope(null);
  assert.equal(guestScope, 'guest');

  // Populate User A's scoped sessions
  const userASession: SavedConsultationSession = {
    id: 'session-user-a-1',
    title: 'Private sensitive routine',
    createdAt: '2026-11-18T10:00:00.000Z',
    messages: [
      { id: 'u-1', role: 'user', text: 'My skin stings with Vitamin C', timestamp: '10:00' },
      { id: 'a-1', role: 'assistant', text: 'Switch to calming panthenol.', timestamp: '10:01' },
    ],
  };
  writeScopedJson(scopeA, USER_SCOPED_KEYS.ADVISOR_SESSIONS, [userASession], storage);

  // Preserve legacy snapshot separately as app boot does
  preserveLegacyDataSafely(storage, '2026-11-18T10:05:00.000Z');

  // Transition User A -> Guest:
  // 1) Guest must NEVER load unscoped legacy skin assistant history
  assert.deepEqual(loadLegacyPlansForScope(guestScope), []);
  // 2) Render-time scoped state resolves immediately to clean Guest defaults before effects run
  const sessionsStateA: ScopedState<SavedConsultationSession[]> = {
    scope: scopeA,
    data: [userASession],
  };
  const messagesStateA: ScopedState<AdvisorMessage[]> = {
    scope: scopeA,
    data: userASession.messages,
  };
  const guestSessionsResolved = resolveScopedValue(
    sessionsStateA,
    guestScope,
    () => readScopedJson<SavedConsultationSession[]>(guestScope, USER_SCOPED_KEYS.ADVISOR_SESSIONS, [], storage)
  );
  const guestMessagesResolved = resolveScopedValue(
    messagesStateA,
    guestScope,
    () => [createWelcomeMessage('en')]
  );

  assert.deepEqual(guestSessionsResolved, []);
  assert.equal(guestMessagesResolved.length, 1);
  assert.equal(guestMessagesResolved[0].id, 'msg-welcome');
  assert.equal(storage.getItem(LEGACY_SKIN_ASSISTANT_HISTORY_KEY), legacyRaw);
});

test('Test 2: Guest -> User B has zero one-render stale messages or legacy plans', () => {
  const guestScope = resolveUserScope(null);
  const scopeB = resolveUserScope('user-b');
  const storage = createMemoryStorage({
    [LEGACY_SKIN_ASSISTANT_HISTORY_KEY]: JSON.stringify(makeSampleLegacyPlans()),
  });

  // Guest active chat before signing in as User B (before useEffect runs)
  const guestChatState: ScopedState<AdvisorMessage[]> = {
    scope: guestScope,
    data: [
      createWelcomeMessage('en'),
      { id: 'guest-u1', role: 'user', text: 'Guest private skin question', timestamp: '11:00' },
    ],
  };
  const guestLegacyState: ScopedState<LegacySkinPlan[]> = {
    scope: guestScope,
    data: loadLegacyPlansForScope(guestScope),
  };

  // Synchronous render pass right when activeScope switches to uid:user-b (pre-effect)
  const resolvedMessagesForB = resolveScopedValue(
    guestChatState,
    scopeB,
    () => [createWelcomeMessage('en')]
  );
  const resolvedLegacyForB = resolveScopedValue(
    guestLegacyState,
    scopeB,
    () => loadLegacyPlansForScope(scopeB)
  );

  assert.equal(resolvedMessagesForB.length, 1);
  assert.equal(resolvedMessagesForB[0].id, 'msg-welcome');
  assert.equal(
    resolvedMessagesForB.some((m) => m.text.includes('Guest private skin question')),
    false
  );
  assert.deepEqual(resolvedLegacyForB, []);
  assert.deepEqual(
    readScopedJson<SavedConsultationSession[]>(scopeB, USER_SCOPED_KEYS.ADVISOR_SESSIONS, [], storage),
    []
  );
});

test('Test 3: User A confirmed legacy import converts LegacySkinPlan cleanly to SavedConsultationSession', () => {
  const samplePlans = makeSampleLegacyPlans();
  const storage = createMemoryStorage({
    [LEGACY_SKIN_ASSISTANT_HISTORY_KEY]: JSON.stringify(samplePlans),
  });

  const report = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: true,
    storage,
    nowIso: '2026-11-18T12:00:00.000Z',
  });

  assert.equal(report.status, 'migrated');
  assert.equal(report.migratedCount, 1);
  assert.equal(report.claimedByUid, 'user-a');

  const migratedSessions = readScopedJson<SavedConsultationSession[]>(
    'uid:user-a',
    USER_SCOPED_KEYS.ADVISOR_SESSIONS,
    [],
    storage
  );
  assert.equal(migratedSessions.length, 1);

  const s = migratedSessions[0];
  assert.equal(s.id, 'legacy-plan-plan-acne-01');
  assert.equal(s.title, 'Recurring T-zone breakouts and dehydration');
  assert.equal(s.createdAt, '2026-04-12T09:30:00.000Z');
  // Strictly two real messages (user concern + assistant plan), zero fabricated welcome message
  assert.equal(s.messages.length, 2);
  assert.equal(s.messages[0].role, 'user');
  assert.equal(s.messages[0].text, 'Recurring T-zone breakouts and dehydration');
  assert.equal(s.messages[1].role, 'assistant');
  assert.ok(s.messages[1].text.includes('Focus on gentle cleansing, niacinamide balance, and barrier hydration.'));
  assert.ok(s.messages[1].text.includes('AM: Gentle Gel Cleanser · Niacinamide 10% Serum · Broad Spectrum SPF 50+'));
  assert.ok(s.messages[1].text.includes('PM: Gentle Gel Cleanser · Cica Barrier Moisturizer'));
  assert.deepEqual(s.messages[1].recommendations, [
    { productId: 'the-ordinary-niacinamide-10-zinc-1', rationale: '' },
    { productId: 'la-roche-posay-cicaplast-baume-b5', rationale: '' },
  ]);

  // Verify direct converter rejects empty/fabricated shells
  assert.equal(convertLegacySkinPlanToSession({ id: 'empty-1' }, '2026-11-18T12:00:00.000Z'), null);
});

test('Test 4: Unconfirmed import imports zero records', () => {
  const storage = createMemoryStorage({
    [LEGACY_SKIN_ASSISTANT_HISTORY_KEY]: JSON.stringify(makeSampleLegacyPlans()),
  });

  const report = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: false,
    storage,
    nowIso: '2026-11-18T12:00:00.000Z',
  });

  assert.equal(report.status, 'preserved_for_review');
  assert.equal(report.migratedCount, 0);
  assert.equal(report.requiresReviewCount, 1);
  assert.equal(storage.getItem(getScopedKey('uid:user-a', USER_SCOPED_KEYS.ADVISOR_SESSIONS)), null);
  assert.equal(storage.getItem(LEGACY_MIGRATION_LEDGER_KEY), null);
});

test('Test 5 & Test 6: Repeated imports are idempotent and original unscoped data + recoverable archive remain unchanged', () => {
  const originalRaw = JSON.stringify(makeSampleLegacyPlans());
  const storage = createMemoryStorage({
    [LEGACY_SKIN_ASSISTANT_HISTORY_KEY]: originalRaw,
  });

  preserveLegacyDataSafely(storage, '2026-11-18T12:00:00.000Z');
  const archiveBefore = storage.getItem(LEGACY_RECOVERABLE_KEY);
  assert.ok(archiveBefore !== null);

  const first = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: true,
    storage,
    nowIso: '2026-11-18T12:01:00.000Z',
  });
  assert.equal(first.status, 'migrated');
  assert.equal(first.migratedCount, 1);

  const sessionsAfterFirst = storage.getItem(getScopedKey('uid:user-a', USER_SCOPED_KEYS.ADVISOR_SESSIONS));

  const second = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: true,
    storage,
    nowIso: '2026-11-18T12:02:00.000Z',
  });
  assert.equal(second.status, 'already_migrated');
  assert.equal(second.migratedCount, 0);
  assert.equal(second.skippedCount, 1);

  // Identical scoped sessions, untouched unscoped key, untouched recoverable archive
  assert.equal(
    storage.getItem(getScopedKey('uid:user-a', USER_SCOPED_KEYS.ADVISOR_SESSIONS)),
    sessionsAfterFirst
  );
  assert.equal(storage.getItem(LEGACY_SKIN_ASSISTANT_HISTORY_KEY), originalRaw);
  assert.equal(storage.getItem(LEGACY_RECOVERABLE_KEY), archiveBefore);
});

test('Test 7: User B cannot inspect or import User A claimed archive', () => {
  const storage = createMemoryStorage({
    [LEGACY_SKIN_ASSISTANT_HISTORY_KEY]: JSON.stringify(makeSampleLegacyPlans()),
  });

  const claimA = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: true,
    storage,
    nowIso: '2026-11-18T12:00:00.000Z',
  });
  assert.equal(claimA.status, 'migrated');

  const inspectB = inspectLegacyMigrationForUser('user-b', storage);
  const importB = migrateLegacyDataWithReview({
    uid: 'user-b',
    confirmOwnership: true,
    storage,
  });

  assert.equal(inspectB.status, 'claimed_by_other');
  assert.equal(inspectB.claimedByUid, 'user-a');
  assert.equal(importB.status, 'claimed_by_other');
  assert.equal(importB.migratedCount, 0);
  assert.equal(storage.getItem(getScopedKey('uid:user-b', USER_SCOPED_KEYS.ADVISOR_SESSIONS)), null);
});

test('Test 8: Existing User A sessions are preserved when importing legacy Skin Assistant plans', () => {
  const storage = createMemoryStorage({
    [LEGACY_SKIN_ASSISTANT_HISTORY_KEY]: JSON.stringify(makeSampleLegacyPlans()),
  });

  // Pre-seed 16 existing sessions in User A's scoped storage (exceeding old 15-session slice cap)
  const existingSessions: SavedConsultationSession[] = Array.from({ length: 16 }, (_, idx) => ({
    id: `existing-session-${idx + 1}`,
    title: `Existing Chat #${idx + 1}`,
    createdAt: `2026-11-${String(idx + 1).padStart(2, '0')}T10:00:00.000Z`,
    messages: [{ id: `m-${idx + 1}`, role: 'user', text: `Question ${idx + 1}`, timestamp: '10:00' }],
  }));
  writeScopedJson('uid:user-a', USER_SCOPED_KEYS.ADVISOR_SESSIONS, existingSessions, storage);

  const report = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: true,
    storage,
    nowIso: '2026-11-18T12:00:00.000Z',
  });

  assert.equal(report.status, 'migrated');
  assert.equal(report.migratedCount, 1);

  const finalSessions = readScopedJson<SavedConsultationSession[]>(
    'uid:user-a',
    USER_SCOPED_KEYS.ADVISOR_SESSIONS,
    [],
    storage
  );
  assert.equal(finalSessions.length, 17);
  for (let idx = 0; idx < 16; idx += 1) {
    assert.equal(finalSessions[idx].id, `existing-session-${idx + 1}`);
  }
  assert.equal(finalSessions[16].id, 'legacy-plan-plan-acne-01');
});

test('Test 9: Stale asynchronous advisor completion cannot mutate Guest or User B storage after scope switch', async () => {
  const storage = createMemoryStorage();
  const scopeA = resolveUserScope('user-a');
  const scopeB = resolveUserScope('user-b');
  const guestScope = resolveUserScope(null);

  let liveScope = scopeA;

  const delayedSaveAttempt = async (callScope: typeof scopeA, msgs: AdvisorMessage[]) => {
    await Promise.resolve();
    return saveConversationForScope({
      msgsToSave: msgs,
      targetScope: callScope,
      currentActiveScope: liveScope,
      storage,
    });
  };

  const userAMessages: AdvisorMessage[] = [
    { id: 'u-a-1', role: 'user', text: 'User A confidential skin issue', timestamp: '12:00' },
    { id: 'a-a-1', role: 'assistant', text: 'User A confidential reply', timestamp: '12:01' },
  ];

  // Start request under User A, then switch to Guest before completion
  const pendingToGuest = delayedSaveAttempt(scopeA, userAMessages);
  liveScope = guestScope;
  const resAfterLogout = await pendingToGuest;
  assert.equal(resAfterLogout.saved, false);
  assert.equal(storage.getItem(getScopedKey(guestScope, USER_SCOPED_KEYS.ADVISOR_SESSIONS)), null);
  assert.equal(storage.getItem(getScopedKey(scopeA, USER_SCOPED_KEYS.ADVISOR_SESSIONS)), null);

  // Now start request under User A, then switch to User B before completion
  liveScope = scopeA;
  const pendingToUserB = delayedSaveAttempt(scopeA, userAMessages);
  liveScope = scopeB;
  const resAfterSwitch = await pendingToUserB;
  assert.equal(resAfterSwitch.saved, false);
  assert.equal(storage.getItem(getScopedKey(scopeB, USER_SCOPED_KEYS.ADVISOR_SESSIONS)), null);
  assert.equal(storage.getItem(getScopedKey(scopeA, USER_SCOPED_KEYS.ADVISOR_SESSIONS)), null);
});

test('Test 10: Failed import rolls back cleanly without corrupting archive, migration ledger, or destination data', () => {
  // Part A: Mid-transaction storage write failure triggers full rollback
  const legacyPlansRaw = JSON.stringify(makeSampleLegacyPlans());
  const legacyRanksRaw = JSON.stringify({ 'prod-new': 'favorite' });
  const backing = createMemoryStorage({
    [USER_SCOPED_KEYS.USER_RANKS]: legacyRanksRaw,
    [LEGACY_SKIN_ASSISTANT_HISTORY_KEY]: legacyPlansRaw,
  });

  // Pre-seed User A with existing scoped data that MUST survive rollback intact
  const existingRanks = { 'prod-existing': 'recommend' };
  const existingSessions: SavedConsultationSession[] = [
    {
      id: 'existing-keep',
      title: 'Keep intact',
      createdAt: '2026-11-01T00:00:00.000Z',
      messages: [{ id: 'k1', role: 'user', text: 'Existing question', timestamp: '00:00' }],
    },
  ];
  writeScopedJson('uid:user-a', USER_SCOPED_KEYS.USER_RANKS, existingRanks, backing);
  writeScopedJson('uid:user-a', USER_SCOPED_KEYS.ADVISOR_SESSIONS, existingSessions, backing);
  preserveLegacyDataSafely(backing, '2026-11-18T12:00:00.000Z');
  const archiveBeforeFailure = backing.getItem(LEGACY_RECOVERABLE_KEY);

  // Wrap storage so writing USER_RANKS succeeds first, then ADVISOR_SESSIONS throws quota error
  const failingStorage: StorageLike = {
    get length() {
      return backing.length;
    },
    key(index: number) {
      return backing.key ? backing.key(index) : null;
    },
    getItem(key: string) {
      return backing.getItem(key);
    },
    setItem(key: string, value: string) {
      if (key === getScopedKey('uid:user-a', USER_SCOPED_KEYS.ADVISOR_SESSIONS)) {
        throw new Error('QuotaExceededError: simulated write failure');
      }
      backing.setItem(key, value);
    },
    removeItem(key: string) {
      backing.removeItem(key);
    },
  };

  const failReport = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: true,
    storage: failingStorage,
    nowIso: '2026-11-18T12:05:00.000Z',
  });

  assert.equal(failReport.status, 'failed');
  assert.equal(failReport.migratedCount, 0);
  assert.equal(failReport.claimedByUid, null);
  assert.ok(failReport.error?.includes('QuotaExceededError'));

  // Destination USER_RANKS must have been rolled back to exact pre-failure value (NOT partially updated with prod-new)
  assert.deepEqual(readScopedJson('uid:user-a', USER_SCOPED_KEYS.USER_RANKS, {}, backing), existingRanks);
  assert.deepEqual(
    readScopedJson('uid:user-a', USER_SCOPED_KEYS.ADVISOR_SESSIONS, [], backing),
    existingSessions
  );
  // Migration ledger must NOT have been written or falsely claimed
  assert.equal(backing.getItem(LEGACY_MIGRATION_LEDGER_KEY), null);
  // Original unscoped keys & recoverable archive must remain completely untouched
  assert.equal(backing.getItem(LEGACY_SKIN_ASSISTANT_HISTORY_KEY), legacyPlansRaw);
  assert.equal(backing.getItem(USER_SCOPED_KEYS.USER_RANKS), legacyRanksRaw);
  assert.equal(backing.getItem(LEGACY_RECOVERABLE_KEY), archiveBeforeFailure);

  // Part B: Malformed legacy skin assistant JSON fails atomically before mutating destination or ledger
  const corruptStorage = createMemoryStorage({
    [USER_SCOPED_KEYS.USER_RANKS]: legacyRanksRaw,
    [LEGACY_SKIN_ASSISTANT_HISTORY_KEY]: '{not-valid-json',
  });
  preserveLegacyDataSafely(corruptStorage, '2026-11-18T12:00:00.000Z');
  const corruptArchiveBefore = corruptStorage.getItem(LEGACY_RECOVERABLE_KEY);

  const corruptReport = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: true,
    storage: corruptStorage,
    nowIso: '2026-11-18T12:05:00.000Z',
  });

  assert.equal(corruptReport.status, 'failed');
  assert.equal(corruptReport.migratedCount, 0);
  assert.equal(corruptReport.claimedByUid, null);
  assert.equal(corruptStorage.getItem(getScopedKey('uid:user-a', USER_SCOPED_KEYS.USER_RANKS)), null);
  assert.equal(corruptStorage.getItem(LEGACY_MIGRATION_LEDGER_KEY), null);
  assert.equal(corruptStorage.getItem(LEGACY_RECOVERABLE_KEY), corruptArchiveBefore);
});
