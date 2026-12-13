import { ProductStatus } from '../types';
import {
  StorageLike,
  USER_SCOPED_KEYS,
  getDefaultStorage,
  readScopedJson,
  readScopedString,
  removeScopedKey,
  resolveUserScope,
  writeScopedJson,
} from './userStorage';
import {
  getEquivalentProductIds,
  normalizeCustomShelves,
  normalizeLibraryMetadataMap,
  normalizeUserRanks,
  resolveCanonicalProductId,
} from './productIdentity';
import { DEFAULT_TASTE_DNA, TasteDNAProfile } from './tasteDnaService';
import { LibraryMetadataMap } from './libraryMetadataService';
import { CustomShelf } from './store';
import { loadRankTimestamps, saveRankTimestamps } from './librarySyncService';
import { normalizeBudgetMaxEgp, validateBudgetMaxEgp } from '../shared/budgetValidation';

export const GUEST_MIGRATION_LEDGER_KEY = 'zawq_guest_migration_ledger_v1';

interface GuestMigrationLedger {
  resolvedByUids: Record<
    string,
    {
      fingerprint: string;
      decision: 'migrated' | 'keep_separate';
      resolvedAt: string;
    }
  >;
}

export interface GuestMigrationSummary {
  hasGuestData: boolean;
  requiresPrompt: boolean;
  fingerprint: string;
  ranksCount: number;
  shelvesCount: number;
  metaCount: number;
  hasTasteDna: boolean;
  advisorSessionsCount: number;
  totalItems: number;
}

export interface GuestMigrationResult {
  ok: boolean;
  mode: 'merge' | 'keep_separate';
  migratedRanksCount: number;
  migratedShelvesCount: number;
  migratedMetaCount: number;
  migratedTasteDna: boolean;
  migratedAdvisorCount: number;
  skippedCount: number;
  cloudSynced: boolean;
  guestCleared: boolean;
  error?: string;
}

function loadGuestLedger(storage: StorageLike | null): GuestMigrationLedger {
  if (!storage) return { resolvedByUids: {} };
  try {
    const raw = storage.getItem(GUEST_MIGRATION_LEDGER_KEY);
    if (!raw) return { resolvedByUids: {} };
    const parsed = JSON.parse(raw) as Partial<GuestMigrationLedger>;
    if (parsed && typeof parsed.resolvedByUids === 'object' && parsed.resolvedByUids) {
      return { resolvedByUids: parsed.resolvedByUids };
    }
  } catch {
    // ignore malformed ledger
  }
  return { resolvedByUids: {} };
}

function saveGuestLedger(ledger: GuestMigrationLedger, storage: StorageLike | null): void {
  if (!storage) return;
  try {
    storage.setItem(GUEST_MIGRATION_LEDGER_KEY, JSON.stringify(ledger));
  } catch {
    // ignore quota errors
  }
}

function hasCustomTasteDna(dna: Partial<TasteDNAProfile> | null): boolean {
  if (!dna || typeof dna !== 'object') return false;
  const budgetCheck = validateBudgetMaxEgp(dna.budgetMaxEgp);
  return Boolean(
    dna.onboardingCompleted ||
      (typeof dna.skinType === 'string' && dna.skinType !== 'All') ||
      (Array.isArray(dna.interests) && dna.interests.length > 0) ||
      (Array.isArray(dna.skinConcerns) && dna.skinConcerns.length > 0) ||
      (Array.isArray(dna.fragrancePrefs) && dna.fragrancePrefs.length > 0) ||
      (Array.isArray(dna.texturePrefs) && dna.texturePrefs.length > 0) ||
      (Array.isArray(dna.favoriteBrands) && dna.favoriteBrands.length > 0) ||
      (Array.isArray(dna.avoidIngredients) && dna.avoidIngredients.length > 0) ||
      (budgetCheck.ok && budgetCheck.value !== null) ||
      (Array.isArray(dna.interactionSignals?.history) && dna.interactionSignals.history.length > 0)
  );
}

function computeSnapshotFingerprint(parts: {
  ranks: Record<string, ProductStatus>;
  shelves: CustomShelf[];
  meta: LibraryMetadataMap;
  hasTasteDna: boolean;
  tasteDnaUpdatedAt: string;
  sessionsCount: number;
}): string {
  const rankKeys = Object.keys(parts.ranks).sort();
  const shelfIds = parts.shelves.map((s) => s.id).sort();
  const metaKeys = Object.keys(parts.meta).sort();
  return [
    `r:${rankKeys.length}:${rankKeys.slice(0, 8).join(',')}`,
    `s:${shelfIds.length}:${shelfIds.slice(0, 5).join(',')}`,
    `m:${metaKeys.length}`,
    `d:${parts.hasTasteDna ? parts.tasteDnaUpdatedAt || '1' : '0'}`,
    `a:${parts.sessionsCount}`,
  ].join('|');
}

/**
 * Inspects active `guest` scope (`zawq_guest__*`) for user-created data
 * (excluding unedited seeded shelf defaults) and determines whether
 * the signed-in UID should be prompted to migrate it.
 */
export function inspectGuestDataForMigration(
  uid: string | null,
  storage: StorageLike | null = getDefaultStorage()
): GuestMigrationSummary {
  const empty: GuestMigrationSummary = {
    hasGuestData: false,
    requiresPrompt: false,
    fingerprint: '',
    ranksCount: 0,
    shelvesCount: 0,
    metaCount: 0,
    hasTasteDna: false,
    advisorSessionsCount: 0,
    totalItems: 0,
  };
  if (!storage || !uid) return empty;

  const rawRanks = readScopedJson<Record<string, ProductStatus> | null>(
    'guest',
    USER_SCOPED_KEYS.USER_RANKS,
    null,
    storage
  );
  const cleanRanks = normalizeUserRanks(
    rawRanks && typeof rawRanks === 'object' && !Array.isArray(rawRanks) ? rawRanks : {}
  );
  const activeRanks: Record<string, ProductStatus> = {};
  for (const [id, status] of Object.entries(cleanRanks)) {
    if (status && status !== 'unranked') activeRanks[id] = status;
  }
  const ranksCount = Object.keys(activeRanks).length;

  // Only inspect CUSTOM_SHELVES if explicitly written to guest storage (ignore unedited INITIAL_SHELVES)
  const rawShelvesString = readScopedString('guest', USER_SCOPED_KEYS.CUSTOM_SHELVES, storage);
  let customGuestShelves: CustomShelf[] = [];
  if (rawShelvesString !== null) {
    const parsed = readScopedJson<CustomShelf[] | null>(
      'guest',
      USER_SCOPED_KEYS.CUSTOM_SHELVES,
      null,
      storage
    );
    if (Array.isArray(parsed)) {
      customGuestShelves = normalizeCustomShelves(parsed);
    }
  }
  const shelvesCount = customGuestShelves.length;

  const rawMeta = readScopedJson<LibraryMetadataMap | null>(
    'guest',
    USER_SCOPED_KEYS.LIBRARY_META,
    null,
    storage
  );
  const cleanMeta = normalizeLibraryMetadataMap(
    rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta) ? rawMeta : {}
  );
  const metaCount = Object.values(cleanMeta).filter(
    (m) =>
      Boolean(m.personalNote?.trim()) ||
      Boolean(m.alreadyOwned) ||
      (Array.isArray(m.experienceLogs) && m.experienceLogs.length > 0)
  ).length;

  const guestDna = readScopedJson<TasteDNAProfile | null>(
    'guest',
    USER_SCOPED_KEYS.TASTE_DNA,
    null,
    storage
  );
  const hasDna = hasCustomTasteDna(guestDna);

  const rawSessions = readScopedJson<Array<{ id: string }> | null>(
    'guest',
    USER_SCOPED_KEYS.ADVISOR_SESSIONS,
    null,
    storage
  );
  const advisorSessionsCount = Array.isArray(rawSessions) ? rawSessions.length : 0;

  const totalItems =
    ranksCount +
    shelvesCount +
    metaCount +
    (hasDna ? 1 : 0) +
    advisorSessionsCount;

  if (totalItems === 0) return empty;

  const fingerprint = computeSnapshotFingerprint({
    ranks: activeRanks,
    shelves: customGuestShelves,
    meta: cleanMeta,
    hasTasteDna: hasDna,
    tasteDnaUpdatedAt: guestDna?.updatedAt || '',
    sessionsCount: advisorSessionsCount,
  });

  const ledger = loadGuestLedger(storage);
  const prior = ledger.resolvedByUids[uid];
  const requiresPrompt = !prior || prior.fingerprint !== fingerprint;

  return {
    hasGuestData: true,
    requiresPrompt,
    fingerprint,
    ranksCount,
    shelvesCount,
    metaCount,
    hasTasteDna: hasDna,
    advisorSessionsCount,
    totalItems,
  };
}

/**
 * Migrates active guest-scope data into `uid:<uid>` on user choice ('merge' or 'keep_separate').
 * Cloud rank sync MUST succeed before any guest keys are cleared so guest progress is never lost.
 */
export async function migrateGuestDataToAccount(params: {
  uid: string;
  mode: 'merge' | 'keep_separate';
  pushRanksToCloud?: (ranksToPush: Record<string, ProductStatus>) => Promise<{ ok: boolean; error?: string }>;
  pushShelvesToCloud?: (shelvesToPush: CustomShelf[]) => Promise<{ ok: boolean; error?: string }>;
  pushLibraryMetaToCloud?: (metaToPush: LibraryMetadataMap) => Promise<{ ok: boolean; error?: string }>;
  pushTasteDnaToCloud?: (dnaToPush: TasteDNAProfile) => Promise<{ ok: boolean; error?: string }>;
  storage?: StorageLike | null;
  nowMs?: number;
}): Promise<GuestMigrationResult> {
  const storage = params.storage !== undefined ? params.storage : getDefaultStorage();
  const uid = (params.uid || '').trim();
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const summary = inspectGuestDataForMigration(uid, storage);
  if (!uid || !storage || !summary.hasGuestData) {
    return {
      ok: true,
      mode: params.mode,
      migratedRanksCount: 0,
      migratedShelvesCount: 0,
      migratedMetaCount: 0,
      migratedTasteDna: false,
      migratedAdvisorCount: 0,
      skippedCount: 0,
      cloudSynced: true,
      guestCleared: false,
    };
  }

  const ledger = loadGuestLedger(storage);

  if (params.mode === 'keep_separate') {
    ledger.resolvedByUids[uid] = {
      fingerprint: summary.fingerprint,
      decision: 'keep_separate',
      resolvedAt: nowIso,
    };
    saveGuestLedger(ledger, storage);
    return {
      ok: true,
      mode: 'keep_separate',
      migratedRanksCount: 0,
      migratedShelvesCount: 0,
      migratedMetaCount: 0,
      migratedTasteDna: false,
      migratedAdvisorCount: 0,
      skippedCount: summary.totalItems,
      cloudSynced: true,
      guestCleared: false,
    };
  }

  const targetScope = resolveUserScope(uid);
  const migratedRanksToCloud: Record<string, ProductStatus> = {};
  const migratedShelvesToCloud: CustomShelf[] = [];
  const migratedMetaToCloud: LibraryMetadataMap = {};
  let migratedTasteDnaProfile: TasteDNAProfile | null = null;
  let migratedRanksCount = 0;
  let migratedShelvesCount = 0;
  let migratedMetaCount = 0;
  let migratedTasteDna = false;
  let migratedAdvisorCount = 0;
  let skippedCount = 0;

  // 1. Merge Ranks non-destructively (never overwrite existing non-unranked account ranks)
  const guestRanks = normalizeUserRanks(
    readScopedJson<Record<string, ProductStatus>>('guest', USER_SCOPED_KEYS.USER_RANKS, {}, storage)
  );
  const guestTimestamps = loadRankTimestamps('guest', storage);
  const targetRanks = normalizeUserRanks(
    readScopedJson<Record<string, ProductStatus>>(targetScope, USER_SCOPED_KEYS.USER_RANKS, {}, storage)
  );
  const targetTimestamps = loadRankTimestamps(targetScope, storage);
  let ranksChanged = false;

  for (const [id, status] of Object.entries(guestRanks)) {
    if (!status || status === 'unranked') continue;
    const canonical = resolveCanonicalProductId(id);
    const equivalents = getEquivalentProductIds(canonical);
    const existingKey = equivalents.find(
      (eq) => targetRanks[eq] && targetRanks[eq] !== 'unranked'
    );
    if (!existingKey) {
      targetRanks[canonical] = status;
      targetTimestamps[canonical] = guestTimestamps[canonical] || nowMs;
      migratedRanksToCloud[canonical] = status;
      migratedRanksCount += 1;
      ranksChanged = true;
    } else {
      skippedCount += 1;
    }
  }
  if (ranksChanged) {
    writeScopedJson(targetScope, USER_SCOPED_KEYS.USER_RANKS, targetRanks, storage);
    saveRankTimestamps(targetScope, targetTimestamps, storage);
  }

  // 2. Merge Custom Shelves (only if guest customized shelves)
  const rawShelves = readScopedString('guest', USER_SCOPED_KEYS.CUSTOM_SHELVES, storage);
  if (rawShelves !== null) {
    const guestShelves = normalizeCustomShelves(
      readScopedJson<CustomShelf[]>('guest', USER_SCOPED_KEYS.CUSTOM_SHELVES, [], storage)
    );
    const targetShelves = normalizeCustomShelves(
      readScopedJson<CustomShelf[]>(targetScope, USER_SCOPED_KEYS.CUSTOM_SHELVES, [], storage)
    );
    const seenShelfIds = new Set(targetShelves.map((s) => s.id));
    const mergedShelves = [...targetShelves];
    for (const shelf of guestShelves) {
      if (seenShelfIds.has(shelf.id)) {
        skippedCount += 1;
        continue;
      }
      mergedShelves.push(shelf);
      migratedShelvesToCloud.push(shelf);
      seenShelfIds.add(shelf.id);
      migratedShelvesCount += 1;
    }
    if (migratedShelvesCount > 0) {
      writeScopedJson(targetScope, USER_SCOPED_KEYS.CUSTOM_SHELVES, mergedShelves, storage);
    }
  }

  // 3. Merge Library Metadata (union logs & owned flags; preserve target newer note)
  const guestMeta = normalizeLibraryMetadataMap(
    readScopedJson<LibraryMetadataMap>('guest', USER_SCOPED_KEYS.LIBRARY_META, {}, storage)
  );
  if (Object.keys(guestMeta).length > 0) {
    const targetMeta = normalizeLibraryMetadataMap(
      readScopedJson<LibraryMetadataMap>(targetScope, USER_SCOPED_KEYS.LIBRARY_META, {}, storage)
    );
    const nextMeta: LibraryMetadataMap = { ...targetMeta };
    for (const [id, gEntry] of Object.entries(guestMeta)) {
      const canonical = resolveCanonicalProductId(id);
      const tEntry = nextMeta[canonical];
      if (!tEntry) {
        nextMeta[canonical] = gEntry;
        migratedMetaToCloud[canonical] = gEntry;
        migratedMetaCount += 1;
        continue;
      }
      const logsById = new Map(tEntry.experienceLogs.map((l) => [l.id, l]));
      let addedLog = false;
      for (const l of gEntry.experienceLogs) {
        if (!logsById.has(l.id)) {
          logsById.set(l.id, l);
          addedLog = true;
        }
      }
      const mergedOwned = Boolean(tEntry.alreadyOwned || gEntry.alreadyOwned);
      const tNote = tEntry.personalNote?.trim() || '';
      const gNote = gEntry.personalNote?.trim() || '';
      const mergedNote = tNote || gNote;
      if (addedLog || mergedOwned !== tEntry.alreadyOwned || (!tNote && gNote)) {
        const mergedEntry = {
          ...tEntry,
          personalNote: mergedNote,
          alreadyOwned: mergedOwned,
          experienceLogs: Array.from(logsById.values()),
          updatedAt: nowIso,
        };
        nextMeta[canonical] = mergedEntry;
        migratedMetaToCloud[canonical] = mergedEntry;
        migratedMetaCount += 1;
      } else {
        skippedCount += 1;
      }
    }
    if (migratedMetaCount > 0) {
      writeScopedJson(targetScope, USER_SCOPED_KEYS.LIBRARY_META, nextMeta, storage);
    }
  }

  // 4. Merge Taste DNA (import if target blank or guest newer)
  const guestDna = readScopedJson<TasteDNAProfile | null>('guest', USER_SCOPED_KEYS.TASTE_DNA, null, storage);
  if (hasCustomTasteDna(guestDna) && guestDna) {
    const targetDna = readScopedJson<TasteDNAProfile | null>(targetScope, USER_SCOPED_KEYS.TASTE_DNA, null, storage);
    const targetBlank = !hasCustomTasteDna(targetDna);
    const targetTs = targetDna?.updatedAt ? Date.parse(targetDna.updatedAt) : 0;
    const guestTs = guestDna.updatedAt ? Date.parse(guestDna.updatedAt) : 0;
    const budgetCheck = validateBudgetMaxEgp(guestDna.budgetMaxEgp);
    if (!budgetCheck.ok) {
      return {
        ok: false,
        mode: 'merge',
        migratedRanksCount,
        migratedShelvesCount,
        migratedMetaCount,
        migratedTasteDna,
        migratedAdvisorCount,
        skippedCount,
        cloudSynced: false,
        guestCleared: false,
        error: budgetCheck.reason,
      };
    }
    if (targetBlank || (!Number.isNaN(guestTs) && guestTs > (Number.isNaN(targetTs) ? 0 : targetTs))) {
      const mergedDna: TasteDNAProfile = {
        ...DEFAULT_TASTE_DNA,
        ...guestDna,
        budgetMaxEgp: normalizeBudgetMaxEgp(guestDna.budgetMaxEgp),
      };
      writeScopedJson(targetScope, USER_SCOPED_KEYS.TASTE_DNA, mergedDna, storage);
      migratedTasteDnaProfile = mergedDna;
      migratedTasteDna = true;
    } else {
      skippedCount += 1;
    }
  }

  // 5. Merge Advisor Sessions (deduplicated by ID)
  type SessionShape = { id: string; [k: string]: unknown };
  const guestSessions = readScopedJson<SessionShape[]>('guest', USER_SCOPED_KEYS.ADVISOR_SESSIONS, [], storage);
  if (Array.isArray(guestSessions) && guestSessions.length > 0) {
    const targetSessions = readScopedJson<SessionShape[]>(
      targetScope,
      USER_SCOPED_KEYS.ADVISOR_SESSIONS,
      [],
      storage
    );
    const seen = new Set(Array.isArray(targetSessions) ? targetSessions.map((s) => s.id) : []);
    const merged = Array.isArray(targetSessions) ? [...targetSessions] : [];
    for (const s of guestSessions) {
      if (!s || typeof s.id !== 'string') continue;
      if (seen.has(s.id)) {
        skippedCount += 1;
        continue;
      }
      merged.push(s);
      seen.add(s.id);
      migratedAdvisorCount += 1;
    }
    if (migratedAdvisorCount > 0) {
      writeScopedJson(targetScope, USER_SCOPED_KEYS.ADVISOR_SESSIONS, merged.slice(0, 15), storage);
    }
  }

  // 6. Push migrated records to Firestore BEFORE deleting guest data
  let cloudSynced = true;
  let cloudError: string | undefined;
  const recordCloudFailure = (errMsg?: string) => {
    cloudSynced = false;
    if (!cloudError && errMsg) cloudError = errMsg;
  };

  if (Object.keys(migratedRanksToCloud).length > 0 && params.pushRanksToCloud) {
    try {
      const pushRes = await params.pushRanksToCloud(migratedRanksToCloud);
      if (!pushRes.ok) recordCloudFailure(pushRes.error || 'Ranks sync failed');
    } catch (err) {
      recordCloudFailure(err instanceof Error ? err.message : 'Cloud sync error');
    }
  }
  if (migratedShelvesToCloud.length > 0 && params.pushShelvesToCloud) {
    try {
      const pushRes = await params.pushShelvesToCloud(migratedShelvesToCloud);
      if (!pushRes.ok) recordCloudFailure(pushRes.error || 'Shelves sync failed');
    } catch (err) {
      recordCloudFailure(err instanceof Error ? err.message : 'Shelves sync error');
    }
  }
  if (Object.keys(migratedMetaToCloud).length > 0 && params.pushLibraryMetaToCloud) {
    try {
      const pushRes = await params.pushLibraryMetaToCloud(migratedMetaToCloud);
      if (!pushRes.ok) recordCloudFailure(pushRes.error || 'Library metadata sync failed');
    } catch (err) {
      recordCloudFailure(err instanceof Error ? err.message : 'Library metadata sync error');
    }
  }
  if (migratedTasteDnaProfile && params.pushTasteDnaToCloud) {
    try {
      const pushRes = await params.pushTasteDnaToCloud(migratedTasteDnaProfile);
      if (!pushRes.ok) recordCloudFailure(pushRes.error || 'Taste DNA sync failed');
    } catch (err) {
      recordCloudFailure(err instanceof Error ? err.message : 'Taste DNA sync error');
    }
  }

  // Clear guest data ONLY after confirmed cloud sync so guest records are never lost offline
  let guestCleared = false;
  if (cloudSynced) {
    removeScopedKey('guest', USER_SCOPED_KEYS.USER_RANKS, storage);
    removeScopedKey('guest', USER_SCOPED_KEYS.CUSTOM_SHELVES, storage);
    removeScopedKey('guest', USER_SCOPED_KEYS.LIBRARY_META, storage);
    removeScopedKey('guest', USER_SCOPED_KEYS.TASTE_DNA, storage);
    removeScopedKey('guest', USER_SCOPED_KEYS.ADVISOR_SESSIONS, storage);
    guestCleared = true;

    ledger.resolvedByUids[uid] = {
      fingerprint: summary.fingerprint,
      decision: 'migrated',
      resolvedAt: nowIso,
    };
    saveGuestLedger(ledger, storage);
  }

  return {
    ok: true,
    mode: 'merge',
    migratedRanksCount,
    migratedShelvesCount,
    migratedMetaCount,
    migratedTasteDna,
    migratedAdvisorCount,
    skippedCount,
    cloudSynced,
    guestCleared,
    ...(cloudError ? { error: cloudError } : {}),
  };
}
