import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  USER_SCOPED_KEYS,
  createMemoryStorage,
  readScopedJson,
  resolveUserScope,
  writeScopedJson,
} from '../src/services/userStorage';
import {
  CloudLibraryItem,
  flushLibrarySyncQueueWithDeps,
  loadLastSyncedCloudIds,
  loadPendingLibraryQueue,
  loadRankTimestamps,
  mergeCloudAndLocalLibrary,
  recordLocalRankMutation,
  saveLastSyncedCloudIds,
} from '../src/services/librarySyncService';
import {
  GUEST_MIGRATION_LEDGER_KEY,
  inspectGuestDataForMigration,
  migrateGuestDataToAccount,
} from '../src/services/guestMigrationService';
import { DEFAULT_TASTE_DNA, loadTasteDNA, saveTasteDNA } from '../src/services/tasteDnaService';
import { loadAllLibraryMeta, setPersonalNote, toggleAlreadyOwned } from '../src/services/libraryMetadataService';
import { INITIAL_PRODUCTS } from '../src/data/products';
import { AuthProvider } from '../src/contexts/AuthContext';
import { ProfileView } from '../src/components/ProfileView';
import type { ProductStatus } from '../src/types';

describe('Phase P0 Stage 1 — Cloud Library Sync, Offline Queue, Guest Migration & Profile Saved Tab', () => {
  it('hydrates cloud items, prefers newer cloud timestamps over stale local cache, and propagates cross-device deletions', () => {
    const storage = createMemoryStorage();
    const scope = resolveUserScope('user-sync-1');

    // Local stale cache from earlier session (already synced previously)
    recordLocalRankMutation({
      scope,
      productId: 'ordinary-niacinamide',
      status: 'maybe',
      nowMs: 1_000,
      storage,
    });
    recordLocalRankMutation({
      scope,
      productId: 'cerave-hydrating-cleanser',
      status: 'favorite',
      nowMs: 1_000,
      storage,
    });
    // Simulate both items were previously synced cleanly (queue empty, recorded in lastSyncedCloudIds)
    writeScopedJson(scope, 'zawq_library_sync_queue_v1', {}, storage);
    saveLastSyncedCloudIds(scope, ['ordinary-niacinamide', 'cerave-hydrating-cleanser'], storage);

    // Offline newly ranked item added locally while disconnected
    recordLocalRankMutation({
      scope,
      productId: 'lrp-anthelios-uvmune',
      status: 'wishlist',
      nowMs: 5_000,
      storage,
    });

    // Cloud snapshot:
    // - ordinary-niacinamide updated to 'favorite' on Device B at ts=3000 (newer than local 1000)
    // - cerave-hydrating-cleanser deleted on Device B (absent from cloud)
    const cloudItems: CloudLibraryItem[] = [
      { productId: 'ordinary-niacinamide', category: 'favorite', updatedAtMs: 3_000 },
    ];

    const merged = mergeCloudAndLocalLibrary({
      scope,
      cloudItems,
      storage,
      nowMs: 6_000,
    });

    // Stale 'maybe' updated to 'favorite' from cloud (canonicalized)
    assert.equal(merged.mergedRanks['the-ordinary-niacinamide-10-zinc-1'], 'favorite');
    // Deleted on Device B -> removed locally
    assert.equal(merged.mergedRanks['cerave-hydrating-cleanser'], undefined);
    // Offline local addition preserved and queued
    assert.equal(merged.mergedRanks['lrp-anthelios-uvmune'], 'wishlist');
    assert.equal(merged.queue['lrp-anthelios-uvmune']?.status, 'wishlist');
  });

  it('queues offline mutations, blocks premature writes when users/{uid} profile doc is not ready, deletes unranked docs on flush, and preserves newer concurrent writes', async () => {
    const storage = createMemoryStorage();
    const uid = 'user-offline-2';
    const scope = resolveUserScope(uid);

    // Save + then unrank while offline
    recordLocalRankMutation({
      scope,
      productId: 'ordinary-niacinamide',
      status: 'favorite',
      nowMs: 1_000,
      storage,
    });
    recordLocalRankMutation({
      scope,
      productId: 'lrp-cicaplast',
      status: 'recommend',
      nowMs: 1_100,
      storage,
    });
    recordLocalRankMutation({
      scope,
      productId: 'lrp-cicaplast',
      status: 'unranked',
      nowMs: 1_500,
      storage,
    });

    const upserts: Array<{ uid: string; productId: string; tier: ProductStatus }> = [];
    const deletes: Array<{ uid: string; productId: string }> = [];

    // 1. Offline -> should queue without touching adapter
    const offlineRes = await flushLibrarySyncQueueWithDeps(
      uid,
      {
        isOnline: () => false,
        ensureProfileReady: async () => true,
        upsertItem: async (u, pid, tier) => {
          upserts.push({ uid: u, productId: pid, tier });
          return { ok: true };
        },
        deleteItem: async (u, pid) => {
          deletes.push({ uid: u, productId: pid });
          return { ok: true };
        },
      },
      storage
    );
    assert.equal(offlineRes.status, 'offline_queued');
    assert.equal(offlineRes.remainingCount, 2);
    assert.equal(upserts.length, 0);
    assert.equal(deletes.length, 0);

    // 2. Online, but profile doc users/{uid} not ready yet -> must not issue premature library writes
    const unreadyRes = await flushLibrarySyncQueueWithDeps(
      uid,
      {
        isOnline: () => true,
        ensureProfileReady: async () => false,
        upsertItem: async (u, pid, tier) => {
          upserts.push({ uid: u, productId: pid, tier });
          return { ok: true };
        },
        deleteItem: async (u, pid) => {
          deletes.push({ uid: u, productId: pid });
          return { ok: true };
        },
      },
      storage
    );
    assert.equal(unreadyRes.status, 'offline_queued');
    assert.equal(unreadyRes.lastError, 'profile_not_ready');
    assert.equal(upserts.length, 0);

    // 3. Profile ready + online, and simulate concurrent edit during upsert of ordinary-niacinamide
    const flushRes = await flushLibrarySyncQueueWithDeps(
      uid,
      {
        isOnline: () => true,
        ensureProfileReady: async () => true,
        upsertItem: async (u, pid, tier) => {
          upserts.push({ uid: u, productId: pid, tier });
          if (pid === 'the-ordinary-niacinamide-10-zinc-1') {
            // Concurrent newer edit happens while network call is in flight
            recordLocalRankMutation({
              scope,
              productId: 'ordinary-niacinamide',
              status: 'skip',
              nowMs: 9_999,
              storage,
            });
          }
          return { ok: true };
        },
        deleteItem: async (u, pid) => {
          deletes.push({ uid: u, productId: pid });
          return { ok: true };
        },
      },
      storage
    );

    assert.equal(upserts.length, 1);
    assert.equal(deletes.length, 1);
    assert.equal(deletes[0].productId, 'la-roche-posay-cicaplast-baume-b5');
    // Concurrent newer mutation ('skip' at 9999ms) must NOT be deleted from queue!
    const remainingQueue = loadPendingLibraryQueue(scope, storage);
    assert.equal(remainingQueue['the-ordinary-niacinamide-10-zinc-1']?.status, 'skip');
    assert.equal(flushRes.remainingCount, 1);

    // 4. Second flush clears the concurrent edit cleanly
    const finalRes = await flushLibrarySyncQueueWithDeps(
      uid,
      {
        isOnline: () => true,
        ensureProfileReady: async () => true,
        upsertItem: async (u, pid, tier) => {
          upserts.push({ uid: u, productId: pid, tier });
          return { ok: true };
        },
        deleteItem: async () => ({ ok: true }),
      },
      storage
    );
    assert.equal(finalRes.status, 'synced');
    assert.equal(finalRes.remainingCount, 0);
    assert.deepEqual(loadLastSyncedCloudIds(scope, storage), ['the-ordinary-niacinamide-10-zinc-1']);
  });

  it('keeps queued sync metadata, timestamps, and cloud IDs strictly isolated across accounts', () => {
    const storage = createMemoryStorage();
    const scopeA = resolveUserScope('uid-alpha');
    const scopeB = resolveUserScope('uid-beta');

    recordLocalRankMutation({
      scope: scopeA,
      productId: 'ordinary-niacinamide',
      status: 'favorite',
      nowMs: 2_000,
      storage,
    });

    assert.equal(Object.keys(loadPendingLibraryQueue(scopeA, storage)).length, 1);
    assert.equal(Object.keys(loadRankTimestamps(scopeA, storage)).length, 1);
    assert.equal(Object.keys(loadPendingLibraryQueue(scopeB, storage)).length, 0);
    assert.equal(Object.keys(loadRankTimestamps(scopeB, storage)).length, 0);
    assert.deepEqual(loadLastSyncedCloudIds(scopeB, storage), []);
  });

  it('inspects and safely migrates guest data to signed-in account, preserving guest backup if cloud sync fails and supporting keep_separate', async () => {
    const storage = createMemoryStorage();
    const uid = 'uid-mig-1';
    const targetScope = resolveUserScope(uid);

    // Pre-existing account rank for lrp-cicaplast must NOT be overwritten by guest
    writeScopedJson(
      targetScope,
      USER_SCOPED_KEYS.USER_RANKS,
      { 'lrp-cicaplast': 'favorite' },
      storage
    );

    // Blank guest (except default summary check): before adding real data, requiresPrompt is false
    assert.equal(inspectGuestDataForMigration(uid, storage).requiresPrompt, false);

    // Populate guest session data
    recordLocalRankMutation({
      scope: 'guest',
      productId: 'lrp-cicaplast',
      status: 'skip', // conflict with existing 'favorite' on account
      nowMs: 1_000,
      storage,
    });
    recordLocalRankMutation({
      scope: 'guest',
      productId: 'ordinary-niacinamide',
      status: 'wishlist', // new item to migrate
      nowMs: 2_000,
      storage,
    });
    writeScopedJson(
      'guest',
      USER_SCOPED_KEYS.CUSTOM_SHELVES,
      [
        {
          id: 'guest-shelf-1',
          name: 'Guest Night Routine',
          description: 'Hydration focus',
          coverImage: '',
          productIds: ['ordinary-niacinamide'],
          createdAt: 'Today',
        },
      ],
      storage
    );
    setPersonalNote('ordinary-niacinamide', 'Great for T-zone', 'guest', storage);
    toggleAlreadyOwned('ordinary-niacinamide', true, 'guest', storage);
    saveTasteDNA(
      { ...DEFAULT_TASTE_DNA, skinType: 'Combination', onboardingCompleted: true },
      'guest',
      storage
    );
    writeScopedJson(
      'guest',
      USER_SCOPED_KEYS.ADVISOR_SESSIONS,
      [{ id: 'sess-guest-1', title: 'Barrier help', createdAt: 'now', messages: [] }],
      storage
    );

    const summary = inspectGuestDataForMigration(uid, storage);
    assert.equal(summary.hasGuestData, true);
    assert.equal(summary.requiresPrompt, true);
    assert.equal(summary.ranksCount, 2);
    assert.equal(summary.shelvesCount, 1);
    assert.equal(summary.metaCount, 1);
    assert.equal(summary.hasTasteDna, true);
    assert.equal(summary.advisorSessionsCount, 1);

    // 1. Offline/failed cloud push -> guest keys MUST NOT be deleted yet!
    const failedCloudRes = await migrateGuestDataToAccount({
      uid,
      mode: 'merge',
      storage,
      pushRanksToCloud: async () => ({ ok: false, error: 'unavailable' }),
    });
    assert.equal(failedCloudRes.cloudSynced, false);
    assert.equal(failedCloudRes.guestCleared, false);
    assert.equal(failedCloudRes.migratedRanksCount, 1); // only ordinary-niacinamide (lrp-cicaplast preserved!)
    assert.equal(failedCloudRes.skippedCount >= 1, true);
    // Guest ranks still intact in storage
    assert.equal(
      readScopedJson<Record<string, ProductStatus>>('guest', USER_SCOPED_KEYS.USER_RANKS, {}, storage)[
        'the-ordinary-niacinamide-10-zinc-1'
      ],
      'wishlist'
    );
    // Account kept existing 'favorite' on la-roche-posay-cicaplast-baume-b5 and received migrated items
    const accountRanks = readScopedJson<Record<string, ProductStatus>>(
      targetScope,
      USER_SCOPED_KEYS.USER_RANKS,
      {},
      storage
    );
    assert.equal(accountRanks['la-roche-posay-cicaplast-baume-b5'], 'favorite');
    assert.equal(accountRanks['the-ordinary-niacinamide-10-zinc-1'], 'wishlist');
    assert.equal(loadTasteDNA(targetScope, storage).skinType, 'Combination');
    assert.equal(loadAllLibraryMeta(targetScope, storage)['the-ordinary-niacinamide-10-zinc-1']?.alreadyOwned, true);

    // 2. Subsequent successful cloud push -> clears guest keys and writes ledger
    const pushedBatches: Record<string, ProductStatus>[] = [];
    // Add another distinct guest item so pushRanksToCloud fires cleanly
    recordLocalRankMutation({
      scope: 'guest',
      productId: 'cerave-hydrating-cleanser',
      status: 'recommend',
      nowMs: 3_000,
      storage,
    });
    const successRes = await migrateGuestDataToAccount({
      uid,
      mode: 'merge',
      storage,
      pushRanksToCloud: async (batch) => {
        pushedBatches.push(batch);
        return { ok: true };
      },
    });
    assert.equal(successRes.cloudSynced, true);
    assert.equal(successRes.guestCleared, true);
    assert.equal(pushedBatches.length, 1);
    assert.equal(pushedBatches[0]['cerave-hydrating-cleanser'], 'recommend');
    // Guest keys cleared cleanly
    assert.deepEqual(
      readScopedJson('guest', USER_SCOPED_KEYS.USER_RANKS, {}, storage),
      {}
    );
    assert.equal(inspectGuestDataForMigration(uid, storage).requiresPrompt, false);

    // 3. Test keep_separate mode on another UID
    recordLocalRankMutation({
      scope: 'guest',
      productId: 'ordinary-niacinamide',
      status: 'favorite',
      nowMs: 4_000,
      storage,
    });
    const sepRes = await migrateGuestDataToAccount({
      uid: 'uid-keep-separate',
      mode: 'keep_separate',
      storage,
    });
    assert.equal(sepRes.mode, 'keep_separate');
    assert.equal(sepRes.guestCleared, false);
    assert.equal(inspectGuestDataForMigration('uid-keep-separate', storage).requiresPrompt, false);
    const ledger = JSON.parse(storage.getItem(GUEST_MIGRATION_LEDGER_KEY) || '{}');
    assert.equal(ledger.resolvedByUids['uid-keep-separate']?.decision, 'keep_separate');
  });

  it('renders honest empty state on ProfileView Saved tab when empty and real userRanks only when populated (no catalog placeholder leakage)', () => {
    const baseProfile = {
      uid: 'ssr-user-1',
      name: 'Nour',
      email: 'nour@example.com',
      points: 0,
      isGuest: false,
      emailVerified: true,
      joinedDate: 'November 2026',
      redeemedVouchers: [],
      username: 'nour',
      bio: '',
      avatarUrl: '',
    };

    const emptyHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(ProfileView, {
          userProfile: baseProfile,
          products: INITIAL_PRODUCTS,
          userRanks: {},
          ownedProductIds: [],
          shelves: [],
          onNavigateToTab: () => {},
          onOpenSavedBrand: () => {},
          language: 'en',
          onToggleLanguage: () => {},
          theme: 'dark',
          onToggleTheme: () => {},
          onBack: () => {},
          defaultTab: 'saved',
        })
      )
    );

    assert.match(emptyHtml, /No saved or ranked products yet/);
    assert.doesNotMatch(emptyHtml, /The Ordinary/);
    assert.doesNotMatch(emptyHtml, /CeraVe/);

    const targetProd = INITIAL_PRODUCTS[0];
    const unrelatedProd = INITIAL_PRODUCTS[2];
    const populatedHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(ProfileView, {
          userProfile: baseProfile,
          products: INITIAL_PRODUCTS,
          userRanks: { [targetProd.id]: 'wishlist' },
          ownedProductIds: [],
          shelves: [],
          onNavigateToTab: () => {},
          onOpenSavedBrand: () => {},
          language: 'en',
          onToggleLanguage: () => {},
          theme: 'dark',
          onToggleTheme: () => {},
          onBack: () => {},
          defaultTab: 'saved',
        })
      )
    );

    assert.ok(populatedHtml.includes(targetProd.name));
    assert.match(populatedHtml, /Want to Try/);
    assert.ok(!populatedHtml.includes(unrelatedProd.name));
  });
});
