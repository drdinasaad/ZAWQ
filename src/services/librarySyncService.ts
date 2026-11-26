import { ProductStatus } from '../types';
import {
  StorageLike,
  StorageScope,
  USER_SCOPED_KEYS,
  extractUidFromScope,
  getDefaultStorage,
  readScopedJson,
  resolveUserScope,
  writeScopedJson,
} from './userStorage';
import {
  getEquivalentProductIds,
  normalizeUserRanks,
  resolveCanonicalProductId,
} from './productIdentity';

export const USER_RANKS_TIMESTAMPS_KEY = 'zawq_user_ranks_timestamps_v1';
export const LIBRARY_SYNC_QUEUE_KEY = 'zawq_library_sync_queue_v1';
export const LIBRARY_LAST_CLOUD_IDS_KEY = 'zawq_library_last_cloud_ids_v1';

export type LibrarySyncStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline_queued'
  | 'error';

export interface CloudLibraryItem {
  productId: string;
  category: ProductStatus;
  updatedAtMs: number;
}

export interface PendingLibraryMutation {
  productId: string;
  status: ProductStatus;
  updatedAtMs: number;
  updatedAtIso: string;
  retryCount: number;
  lastError?: string;
}

export type PendingLibraryQueueMap = Record<string, PendingLibraryMutation>;
export type RankTimestampMap = Record<string, number>;

const VALID_CLOUD_TIERS = new Set<ProductStatus>([
  'favorite',
  'recommend',
  'maybe',
  'skip',
  'wishlist',
]);

export function loadRankTimestamps(
  scope: StorageScope,
  storage: StorageLike | null = getDefaultStorage()
): RankTimestampMap {
  const raw = readScopedJson<Record<string, unknown> | null>(
    scope,
    USER_RANKS_TIMESTAMPS_KEY,
    null,
    storage
  );
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: RankTimestampMap = {};
  for (const [id, val] of Object.entries(raw)) {
    const canonical = resolveCanonicalProductId(id);
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      result[canonical] = Math.max(result[canonical] ?? 0, val);
    }
  }
  return result;
}

export function saveRankTimestamps(
  scope: StorageScope,
  timestamps: RankTimestampMap,
  storage: StorageLike | null = getDefaultStorage()
): void {
  writeScopedJson(scope, USER_RANKS_TIMESTAMPS_KEY, timestamps, storage);
}

export function loadPendingLibraryQueue(
  scope: StorageScope,
  storage: StorageLike | null = getDefaultStorage()
): PendingLibraryQueueMap {
  const raw = readScopedJson<Record<string, unknown> | null>(
    scope,
    LIBRARY_SYNC_QUEUE_KEY,
    null,
    storage
  );
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: PendingLibraryQueueMap = {};
  for (const [key, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Partial<PendingLibraryMutation>;
    const canonical = resolveCanonicalProductId(e.productId || key);
    if (
      canonical &&
      e.status &&
      (VALID_CLOUD_TIERS.has(e.status) || e.status === 'unranked')
    ) {
      result[canonical] = {
        productId: canonical,
        status: e.status,
        updatedAtMs:
          typeof e.updatedAtMs === 'number' && Number.isFinite(e.updatedAtMs)
            ? e.updatedAtMs
            : Date.now(),
        updatedAtIso:
          typeof e.updatedAtIso === 'string'
            ? e.updatedAtIso
            : new Date().toISOString(),
        retryCount: typeof e.retryCount === 'number' ? e.retryCount : 0,
        ...(typeof e.lastError === 'string' ? { lastError: e.lastError } : {}),
      };
    }
  }
  return result;
}

export function savePendingLibraryQueue(
  scope: StorageScope,
  queue: PendingLibraryQueueMap,
  storage: StorageLike | null = getDefaultStorage()
): void {
  writeScopedJson(scope, LIBRARY_SYNC_QUEUE_KEY, queue, storage);
}

export function loadLastSyncedCloudIds(
  scope: StorageScope,
  storage: StorageLike | null = getDefaultStorage()
): string[] {
  const raw = readScopedJson<unknown>(
    scope,
    LIBRARY_LAST_CLOUD_IDS_KEY,
    [],
    storage
  );
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => resolveCanonicalProductId(x))
    )
  );
}

export function saveLastSyncedCloudIds(
  scope: StorageScope,
  ids: string[],
  storage: StorageLike | null = getDefaultStorage()
): void {
  const canonical = Array.from(new Set(ids.map((x) => resolveCanonicalProductId(x))));
  writeScopedJson(scope, LIBRARY_LAST_CLOUD_IDS_KEY, canonical, storage);
}

/**
 * Stages a local rank mutation (or 'unranked' removal), records its timestamp,
 * updates USER_RANKS in storage, and queues it for Firestore sync if UID-scoped.
 */
export function recordLocalRankMutation(params: {
  scope: StorageScope;
  productId: string;
  status: ProductStatus;
  nowMs?: number;
  storage?: StorageLike | null;
}): {
  ranks: Record<string, ProductStatus>;
  timestamps: RankTimestampMap;
  queue: PendingLibraryQueueMap;
  canonicalId: string;
} {
  const storage = params.storage !== undefined ? params.storage : getDefaultStorage();
  const nowMs = params.nowMs ?? Date.now();
  const canonicalId = resolveCanonicalProductId(params.productId);
  const equivIds = getEquivalentProductIds(canonicalId);

  const currentRanks = readScopedJson<Record<string, ProductStatus>>(
    params.scope,
    USER_SCOPED_KEYS.USER_RANKS,
    {},
    storage
  );
  const nextRanks = { ...normalizeUserRanks(currentRanks) };
  for (const eq of equivIds) {
    if (eq !== canonicalId) delete nextRanks[eq];
  }
  if (params.status === 'unranked') {
    delete nextRanks[canonicalId];
  } else {
    nextRanks[canonicalId] = params.status;
  }
  writeScopedJson(params.scope, USER_SCOPED_KEYS.USER_RANKS, nextRanks, storage);

  const nextTimestamps = loadRankTimestamps(params.scope, storage);
  nextTimestamps[canonicalId] = nowMs;
  saveRankTimestamps(params.scope, nextTimestamps, storage);

  const nextQueue = loadPendingLibraryQueue(params.scope, storage);
  if (extractUidFromScope(params.scope)) {
    nextQueue[canonicalId] = {
      productId: canonicalId,
      status: params.status,
      updatedAtMs: nowMs,
      updatedAtIso: new Date(nowMs).toISOString(),
      retryCount: 0,
    };
    savePendingLibraryQueue(params.scope, nextQueue, storage);
  }

  return {
    ranks: nextRanks,
    timestamps: nextTimestamps,
    queue: nextQueue,
    canonicalId,
  };
}

/**
 * Resolves conflicts between Firestore cloud library items, local ranks,
 * local timestamps, pending unsynced mutations, and previously synced cloud IDs.
 *
 * Rules:
 * - Pending offline mutations newer than cloud (or pending 'unranked' deletions) stay active locally.
 * - Cloud items newer than or equal to local timestamps overwrite local ranks cleanly.
 * - Items previously synced from cloud that no longer exist in cloud (and aren't pending locally)
 *   are removed locally so unranking syncs across devices.
 * - Items created locally while offline (never in lastSyncedCloudIds) are preserved and queued for upload.
 */
export function mergeCloudAndLocalLibrary(params: {
  scope: StorageScope;
  cloudItems: CloudLibraryItem[];
  storage?: StorageLike | null;
  nowMs?: number;
}): {
  mergedRanks: Record<string, ProductStatus>;
  timestamps: RankTimestampMap;
  queue: PendingLibraryQueueMap;
  cloudIds: string[];
  changedLocalRanks: boolean;
} {
  const storage = params.storage !== undefined ? params.storage : getDefaultStorage();
  const nowMs = params.nowMs ?? Date.now();

  const localRanks = normalizeUserRanks(
    readScopedJson<Record<string, ProductStatus>>(
      params.scope,
      USER_SCOPED_KEYS.USER_RANKS,
      {},
      storage
    )
  );
  const timestamps = { ...loadRankTimestamps(params.scope, storage) };
  const queue = { ...loadPendingLibraryQueue(params.scope, storage) };
  const lastSyncedSet = new Set(loadLastSyncedCloudIds(params.scope, storage));

  // Index normalized cloud items (deduplicating aliases by latest updatedAtMs)
  const cloudByCanonical = new Map<string, { status: ProductStatus; updatedAtMs: number }>();
  for (const item of params.cloudItems) {
    if (!item || !item.productId || !VALID_CLOUD_TIERS.has(item.category)) continue;
    const canonical = resolveCanonicalProductId(item.productId);
    const existing = cloudByCanonical.get(canonical);
    const ts = typeof item.updatedAtMs === 'number' && Number.isFinite(item.updatedAtMs) ? item.updatedAtMs : 0;
    if (!existing || ts >= existing.updatedAtMs) {
      cloudByCanonical.set(canonical, { status: item.category, updatedAtMs: ts });
    }
  }

  const nextRanks: Record<string, ProductStatus> = {};
  const nextCloudIds = Array.from(cloudByCanonical.keys());

  // 1. Process every item coming from cloud
  for (const [canonicalId, cloudEntry] of cloudByCanonical.entries()) {
    const pending = queue[canonicalId];
    if (pending) {
      if (pending.status === 'unranked') {
        // Keep locally removed until DELETE flushes to cloud (if pending is newer or awaiting flush)
        if (pending.updatedAtMs >= cloudEntry.updatedAtMs || cloudEntry.updatedAtMs === 0) {
          continue;
        }
        // Cloud was updated AFTER local delete -> cloud resurrection wins
        delete queue[canonicalId];
      } else if (pending.updatedAtMs > cloudEntry.updatedAtMs) {
        nextRanks[canonicalId] = pending.status;
        timestamps[canonicalId] = pending.updatedAtMs;
        continue;
      } else {
        // Cloud matches or supersedes pending
        delete queue[canonicalId];
      }
    }

    const localStatus = localRanks[canonicalId];
    const localTs = timestamps[canonicalId] ?? 0;

    if (
      localStatus &&
      VALID_CLOUD_TIERS.has(localStatus) &&
      localTs > cloudEntry.updatedAtMs &&
      localStatus !== cloudEntry.status
    ) {
      // Local edit is genuinely newer -> keep local and ensure it's queued to sync
      nextRanks[canonicalId] = localStatus;
      queue[canonicalId] = {
        productId: canonicalId,
        status: localStatus,
        updatedAtMs: localTs,
        updatedAtIso: new Date(localTs).toISOString(),
        retryCount: 0,
      };
    } else {
      // Cloud wins or matches
      nextRanks[canonicalId] = cloudEntry.status;
      timestamps[canonicalId] = Math.max(cloudEntry.updatedAtMs, localTs);
    }
  }

  // 2. Process local items NOT currently present in cloud
  for (const [rawId, localStatus] of Object.entries(localRanks)) {
    const canonicalId = resolveCanonicalProductId(rawId);
    if (cloudByCanonical.has(canonicalId)) continue;
    if (!VALID_CLOUD_TIERS.has(localStatus)) continue;

    const pending = queue[canonicalId];
    if (pending && pending.status === 'unranked') {
      // Already deleted locally and deleted on cloud too -> clear queue
      delete queue[canonicalId];
      delete timestamps[canonicalId];
      continue;
    }

    if (pending && VALID_CLOUD_TIERS.has(pending.status)) {
      nextRanks[canonicalId] = pending.status;
      timestamps[canonicalId] = pending.updatedAtMs;
      continue;
    }

    if (lastSyncedSet.has(canonicalId)) {
      // Was previously synced in cloud, now missing in cloud -> deleted on another device!
      delete timestamps[canonicalId];
      continue;
    }

    // Never synced to cloud yet (e.g., offline addition or migrated local data) -> preserve & enqueue
    const itemTs = timestamps[canonicalId] || nowMs;
    nextRanks[canonicalId] = localStatus;
    timestamps[canonicalId] = itemTs;
    queue[canonicalId] = {
      productId: canonicalId,
      status: localStatus,
      updatedAtMs: itemTs,
      updatedAtIso: new Date(itemTs).toISOString(),
      retryCount: 0,
    };
  }

  // Clean up any leftover pending unranked mutations for items no longer in cloud
  for (const [id, pending] of Object.entries(queue)) {
    if (pending.status === 'unranked' && !cloudByCanonical.has(id)) {
      delete queue[id];
    }
  }

  const changedLocalRanks = JSON.stringify(localRanks) !== JSON.stringify(nextRanks);
  writeScopedJson(params.scope, USER_SCOPED_KEYS.USER_RANKS, nextRanks, storage);
  saveRankTimestamps(params.scope, timestamps, storage);
  savePendingLibraryQueue(params.scope, queue, storage);
  saveLastSyncedCloudIds(params.scope, nextCloudIds, storage);

  return {
    mergedRanks: nextRanks,
    timestamps,
    queue,
    cloudIds: nextCloudIds,
    changedLocalRanks,
  };
}

export interface LibraryCloudAdapter {
  upsertItem: (uid: string, productId: string, tier: ProductStatus) => Promise<{ ok: boolean; errorCode?: string }>;
  deleteItem: (uid: string, productId: string) => Promise<{ ok: boolean; errorCode?: string }>;
  ensureProfileReady?: (uid: string) => Promise<boolean>;
  isOnline?: () => boolean;
}

/**
 * Flushes all queued library mutations for an authenticated UID to Firestore.
 * Keeps failed mutations in the queue for safe retry without blocking UI.
 */
export async function flushLibrarySyncQueueWithDeps(
  uid: string,
  adapter: LibraryCloudAdapter,
  storage: StorageLike | null = getDefaultStorage()
): Promise<{
  status: LibrarySyncStatus;
  flushedCount: number;
  remainingCount: number;
  lastError?: string;
}> {
  if (!uid) {
    return { status: 'idle', flushedCount: 0, remainingCount: 0 };
  }
  const scope = resolveUserScope(uid);
  const queue = loadPendingLibraryQueue(scope, storage);
  const entries = Object.values(queue);
  if (entries.length === 0) {
    return { status: 'synced', flushedCount: 0, remainingCount: 0 };
  }

  if (adapter.isOnline && !adapter.isOnline()) {
    return {
      status: 'offline_queued',
      flushedCount: 0,
      remainingCount: entries.length,
    };
  }

  if (adapter.ensureProfileReady) {
    const ready = await adapter.ensureProfileReady(uid);
    if (!ready) {
      return {
        status: 'offline_queued',
        flushedCount: 0,
        remainingCount: entries.length,
        lastError: 'profile_not_ready',
      };
    }
  }

  let flushedCount = 0;
  let lastError: string | undefined;
  const knownCloudIds = new Set(loadLastSyncedCloudIds(scope, storage));

  for (const item of entries) {
    const opRes =
      item.status === 'unranked'
        ? await adapter.deleteItem(uid, item.productId)
        : await adapter.upsertItem(uid, item.productId, item.status);

    // Re-read live queue so newer concurrent mutations aren't accidentally dropped
    const liveQueue = loadPendingLibraryQueue(scope, storage);
    const liveEntry = liveQueue[item.productId];

    if (opRes.ok) {
      flushedCount += 1;
      if (item.status === 'unranked') {
        knownCloudIds.delete(item.productId);
      } else {
        knownCloudIds.add(item.productId);
      }
      if (liveEntry && liveEntry.updatedAtMs <= item.updatedAtMs) {
        delete liveQueue[item.productId];
        savePendingLibraryQueue(scope, liveQueue, storage);
      }
    } else {
      lastError = opRes.errorCode || 'sync_failed';
      if (liveEntry && liveEntry.updatedAtMs <= item.updatedAtMs) {
        liveQueue[item.productId] = {
          ...liveEntry,
          retryCount: (liveEntry.retryCount || 0) + 1,
          lastError,
        };
        savePendingLibraryQueue(scope, liveQueue, storage);
      }
    }
  }

  saveLastSyncedCloudIds(scope, Array.from(knownCloudIds), storage);
  const remaining = Object.keys(loadPendingLibraryQueue(scope, storage)).length;
  if (remaining === 0) {
    return { status: 'synced', flushedCount, remainingCount: 0 };
  }
  return {
    status: lastError === 'unavailable' ? 'offline_queued' : 'error',
    flushedCount,
    remainingCount: remaining,
    lastError,
  };
}
