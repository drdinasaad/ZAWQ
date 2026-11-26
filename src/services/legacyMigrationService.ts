import { ProductStatus } from '../types';
import {
  ConflictingNoteEntry,
  GenericExperienceLog,
  ProductConflictRecord,
  deduplicateProductIdsCanonical,
  getEquivalentProductIds,
  normalizeCustomShelves,
  normalizeLastViewedProductId,
  normalizeUserRanksWithReport,
  resolveCanonicalProductId,
} from './productIdentity';
import {
  LEGACY_SKIN_ASSISTANT_HISTORY_KEY,
  SHARED_LIB_PREFIX,
  StorageLike,
  USER_SCOPED_KEYS,
  getDefaultStorage,
  getScopedKey,
  isScopedStorageKey,
  listAllStorageKeys,
  readScopedJson,
  resolveUserScope,
  writeScopedJson,
} from './userStorage';

export const LEGACY_RECOVERABLE_KEY = 'zawq_legacy_recoverable_v1';
export const LEGACY_MIGRATION_LEDGER_KEY = 'zawq_legacy_migration_ledger_v1';

export type LegacyRecordAction =
  | 'preserved'
  | 'migrated'
  | 'skipped_existing_newer'
  | 'skipped_already_imported'
  | 'skipped_no_ownership'
  | 'skipped_claimed_by_other';

export interface LegacyMigrationKeyDetail {
  records: number;
  migrated: number;
  skipped: number;
  preserved: number;
  requiresReview: number;
  action: LegacyRecordAction;
}

export interface LegacyMigrationReport {
  status: 'none' | 'preserved_for_review' | 'migrated' | 'already_migrated' | 'claimed_by_other' | 'failed';
  preservedCount: number;
  migratedCount: number;
  skippedCount: number;
  requiresReviewCount: number;
  legacyKeysFound: string[];
  claimedByUid: string | null;
  targetUid?: string | null;
  details: Record<string, LegacyMigrationKeyDetail>;
  conflicts?: ProductConflictRecord[];
  timestamp: string;
  error?: string;
}

interface RecoverableLegacyArchive {
  schemaVersion: 1;
  archivedAt: string;
  entries: Record<string, string>;
}

interface MigrationLedger {
  schemaVersion: 1;
  claimedByUid: string | null;
  claimedAt: string | null;
  reviewedByUids: Record<string, 'imported' | 'dismissed'>;
  importedRecordIdsByUid: Record<string, Record<string, string[]>>;
}

export interface MigratedAdvisorMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  timestamp: string;
  recommendations?: Array<{ productId: string; rationale: string }>;
}

export interface MigratedConsultationSession {
  id: string;
  title: string;
  createdAt: string;
  messages: MigratedAdvisorMessage[];
}

export interface LegacySkinPlanInput {
  id?: unknown;
  createdAt?: unknown;
  concern?: unknown;
  summary?: unknown;
  amSteps?: unknown;
  pmSteps?: unknown;
  recommendedProducts?: unknown;
}

const ALL_UNSCOPED_LEGACY_BASE_KEYS: string[] = [
  USER_SCOPED_KEYS.USER_RANKS,
  USER_SCOPED_KEYS.CUSTOM_SHELVES,
  USER_SCOPED_KEYS.LIBRARY_META,
  USER_SCOPED_KEYS.TASTE_DNA,
  USER_SCOPED_KEYS.DAILY_DISCOVERY,
  USER_SCOPED_KEYS.RANK_BATCH_INDEX,
  USER_SCOPED_KEYS.RANK_SESSION_RANKS,
  USER_SCOPED_KEYS.RANK_CURRENT_BATCH_IDS,
  USER_SCOPED_KEYS.RANK_CYCLE_NUMBER,
  USER_SCOPED_KEYS.MODERATED_POSTS,
  USER_SCOPED_KEYS.ANALYTICS_EVENTS,
  USER_SCOPED_KEYS.ANALYTICS_OPT_OUT,
  USER_SCOPED_KEYS.REMINDER_PREFS,
  USER_SCOPED_KEYS.LAST_VIEWED_PRODUCT,
  USER_SCOPED_KEYS.ADVISOR_SESSIONS,
  LEGACY_SKIN_ASSISTANT_HISTORY_KEY,
];

function safeParseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function loadLedger(storage: StorageLike | null): MigrationLedger {
  const empty: MigrationLedger = {
    schemaVersion: 1,
    claimedByUid: null,
    claimedAt: null,
    reviewedByUids: {},
    importedRecordIdsByUid: {},
  };
  if (!storage) return empty;
  const parsed = safeParseJson<Partial<MigrationLedger>>(storage.getItem(LEGACY_MIGRATION_LEDGER_KEY));
  if (!parsed || typeof parsed !== 'object') return empty;
  return {
    schemaVersion: 1,
    claimedByUid: typeof parsed.claimedByUid === 'string' && parsed.claimedByUid ? parsed.claimedByUid : null,
    claimedAt: typeof parsed.claimedAt === 'string' ? parsed.claimedAt : null,
    reviewedByUids:
      parsed.reviewedByUids && typeof parsed.reviewedByUids === 'object' ? parsed.reviewedByUids : {},
    importedRecordIdsByUid:
      parsed.importedRecordIdsByUid && typeof parsed.importedRecordIdsByUid === 'object'
        ? parsed.importedRecordIdsByUid
        : {},
  };
}

function saveLedger(ledger: MigrationLedger, storage: StorageLike | null): void {
  if (!storage) return;
  try {
    storage.setItem(LEGACY_MIGRATION_LEDGER_KEY, JSON.stringify(ledger));
  } catch {
    // Ignore storage write errors
  }
}

function cloneLedger(ledger: MigrationLedger): MigrationLedger {
  const clonedImported: Record<string, Record<string, string[]>> = {};
  for (const [uidKey, recMap] of Object.entries(ledger.importedRecordIdsByUid)) {
    clonedImported[uidKey] = {};
    for (const [storageKey, ids] of Object.entries(recMap)) {
      clonedImported[uidKey][storageKey] = [...ids];
    }
  }
  return {
    schemaVersion: 1,
    claimedByUid: ledger.claimedByUid,
    claimedAt: ledger.claimedAt,
    reviewedByUids: { ...ledger.reviewedByUids },
    importedRecordIdsByUid: clonedImported,
  };
}

function commitStagedWritesAtomically(
  storage: StorageLike,
  stagedWrites: Array<{ key: string; value: string }>
): { ok: true } | { ok: false; error: string } {
  const rollbackLog: Array<{ key: string; prev: string | null }> = [];
  try {
    for (const entry of stagedWrites) {
      const prev = storage.getItem(entry.key);
      rollbackLog.push({ key: entry.key, prev });
      storage.setItem(entry.key, entry.value);
      if (storage.getItem(entry.key) !== entry.value) {
        throw new Error(`Storage write verification failed for key "${entry.key}"`);
      }
    }
    return { ok: true };
  } catch (err) {
    for (let i = rollbackLog.length - 1; i >= 0; i -= 1) {
      const { key, prev } = rollbackLog[i];
      try {
        if (prev === null) {
          storage.removeItem(key);
        } else {
          storage.setItem(key, prev);
        }
      } catch {
        // Best-effort rollback on storage failure
      }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Storage write failed during migration.',
    };
  }
}

export function convertLegacySkinPlanToSession(
  rawPlan: unknown,
  fallbackTimestamp: string
): { planId: string; session: MigratedConsultationSession } | null {
  if (!rawPlan || typeof rawPlan !== 'object' || Array.isArray(rawPlan)) {
    return null;
  }
  const plan = rawPlan as LegacySkinPlanInput;
  const planId = typeof plan.id === 'string' ? plan.id.trim() : '';
  if (!planId) return null;

  const concern = typeof plan.concern === 'string' ? plan.concern.trim() : '';
  const summary = typeof plan.summary === 'string' ? plan.summary.trim() : '';
  const amSteps = Array.isArray(plan.amSteps)
    ? plan.amSteps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim())
    : [];
  const pmSteps = Array.isArray(plan.pmSteps)
    ? plan.pmSteps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim())
    : [];
  const recommendations = Array.isArray(plan.recommendedProducts)
    ? plan.recommendedProducts
        .map((item) => {
          if (item && typeof item === 'object' && 'id' in item && typeof (item as { id: unknown }).id === 'string') {
            const cleanProdId = (item as { id: string }).id.trim();
            return cleanProdId ? { productId: resolveCanonicalProductId(cleanProdId), rationale: '' } : null;
          }
          return null;
        })
        .filter((r): r is { productId: string; rationale: string } => r !== null)
    : [];

  if (!concern && !summary && amSteps.length === 0 && pmSteps.length === 0 && recommendations.length === 0) {
    return null;
  }

  const createdAt =
    typeof plan.createdAt === 'string' && plan.createdAt.trim()
      ? plan.createdAt.trim()
      : fallbackTimestamp;
  const displayDate = createdAt.slice(0, 10);

  const messages: MigratedAdvisorMessage[] = [];
  if (concern) {
    messages.push({
      id: `legacy-user-${planId}`,
      role: 'user',
      text: concern,
      timestamp: displayDate,
    });
  }

  const assistantParts: string[] = [];
  if (summary) assistantParts.push(summary);
  if (amSteps.length > 0) assistantParts.push(`AM: ${amSteps.join(' · ')}`);
  if (pmSteps.length > 0) assistantParts.push(`PM: ${pmSteps.join(' · ')}`);
  const assistantText = assistantParts.join('\n');

  if (assistantText || recommendations.length > 0) {
    messages.push({
      id: `legacy-assistant-${planId}`,
      role: 'assistant',
      text: assistantText,
      ...(recommendations.length > 0 ? { recommendations } : {}),
      timestamp: displayDate,
    });
  }

  const titleSource = concern || summary || amSteps[0] || pmSteps[0] || planId;
  return {
    planId,
    session: {
      id: `legacy-plan-${planId}`,
      title: titleSource.slice(0, 64),
      createdAt,
      messages,
    },
  };
}

export function scanUnscopedLegacyData(
  storage: StorageLike | null = getDefaultStorage()
): Record<string, string> {
  if (!storage) return {};
  const found: Record<string, string> = {};

  for (const key of ALL_UNSCOPED_LEGACY_BASE_KEYS) {
    try {
      const val = storage.getItem(key);
      if (val !== null) {
        found[key] = val;
      }
    } catch {
      // Ignore read errors
    }
  }

  for (const key of listAllStorageKeys(storage)) {
    if (isScopedStorageKey(key)) continue;
    if (key.startsWith(SHARED_LIB_PREFIX)) {
      try {
        const val = storage.getItem(key);
        if (val !== null) {
          found[key] = val;
        }
      } catch {
        // Ignore read errors
      }
    }
  }

  return found;
}

function countLegacyRecordsInValue(key: string, raw: string): number {
  const parsed = safeParseJson<unknown>(raw);
  if (key === USER_SCOPED_KEYS.USER_RANKS && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    return Object.values(parsed as Record<string, unknown>).filter((v) => v && v !== 'unranked').length;
  }
  if (key === USER_SCOPED_KEYS.CUSTOM_SHELVES && Array.isArray(parsed)) {
    return parsed.length;
  }
  if (key === USER_SCOPED_KEYS.LIBRARY_META && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    return Object.keys(parsed as Record<string, unknown>).length;
  }
  if (key === USER_SCOPED_KEYS.RANK_SESSION_RANKS && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    return Object.keys(parsed as Record<string, unknown>).length;
  }
  if (key === USER_SCOPED_KEYS.RANK_CURRENT_BATCH_IDS && Array.isArray(parsed)) {
    return parsed.length > 0 ? 1 : 0;
  }
  if (key === USER_SCOPED_KEYS.MODERATED_POSTS && parsed && typeof parsed === 'object') {
    const mod = parsed as { hiddenIds?: unknown[]; reportedIds?: Record<string, unknown> };
    const h = Array.isArray(mod.hiddenIds) ? mod.hiddenIds.length : 0;
    const r = mod.reportedIds && typeof mod.reportedIds === 'object' ? Object.keys(mod.reportedIds).length : 0;
    return h + r;
  }
  if (key === LEGACY_SKIN_ASSISTANT_HISTORY_KEY) {
    return Array.isArray(parsed) ? parsed.length : 0;
  }
  if ((key === USER_SCOPED_KEYS.ANALYTICS_EVENTS || key === USER_SCOPED_KEYS.ADVISOR_SESSIONS) && Array.isArray(parsed)) {
    return parsed.length;
  }
  if (key === USER_SCOPED_KEYS.TASTE_DNA && parsed && typeof parsed === 'object') {
    const dna = parsed as {
      onboardingCompleted?: boolean;
      interests?: unknown[];
      skinType?: string;
      interactionSignals?: { history?: unknown[] };
    };
    const hasCustom =
      Boolean(dna.onboardingCompleted) ||
      (Array.isArray(dna.interests) && dna.interests.length > 0) ||
      (typeof dna.skinType === 'string' && dna.skinType !== 'All') ||
      (Array.isArray(dna.interactionSignals?.history) && dna.interactionSignals.history.length > 0);
    return hasCustom ? 1 : 0;
  }
  if (key === USER_SCOPED_KEYS.DAILY_DISCOVERY && parsed && typeof parsed === 'object') {
    const daily = parsed as { dismissedIds?: unknown[] };
    return Array.isArray(daily.dismissedIds) && daily.dismissedIds.length > 0 ? daily.dismissedIds.length : 0;
  }
  if (key.startsWith(SHARED_LIB_PREFIX) && parsed && typeof parsed === 'object') {
    return 1;
  }
  return raw.trim() ? 1 : 0;
}

/**
 * Idempotently snapshots all unscoped legacy localStorage entries into a separate
 * recoverable legacy namespace (`zawq_legacy_recoverable_v1`).
 * Original unscoped keys are NEVER deleted or modified.
 */
export function preserveLegacyDataSafely(
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString()
): Record<string, string> {
  if (!storage) return {};
  const liveLegacy = scanUnscopedLegacyData(storage);
  const existingArchive = safeParseJson<RecoverableLegacyArchive>(storage.getItem(LEGACY_RECOVERABLE_KEY));
  const mergedEntries: Record<string, string> = {
    ...(existingArchive?.entries && typeof existingArchive.entries === 'object' ? existingArchive.entries : {}),
  };

  let changed = false;
  for (const [k, v] of Object.entries(liveLegacy)) {
    if (!(k in mergedEntries)) {
      mergedEntries[k] = v;
      changed = true;
    }
  }

  if (Object.keys(mergedEntries).length > 0 && (changed || !existingArchive)) {
    const archive: RecoverableLegacyArchive = {
      schemaVersion: 1,
      archivedAt: existingArchive?.archivedAt || nowIso,
      entries: mergedEntries,
    };
    try {
      storage.setItem(LEGACY_RECOVERABLE_KEY, JSON.stringify(archive));
    } catch {
      // Ignore storage quota errors
    }
  }

  return mergedEntries;
}

/**
 * Inspects legacy unscoped data for an account (or guest) without mutating any user data.
 */
export function inspectLegacyMigrationForUser(
  uid: string | null,
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString()
): LegacyMigrationReport {
  const archived = preserveLegacyDataSafely(storage, nowIso);
  const ledger = loadLedger(storage);
  const legacyKeysFound = Object.keys(archived);
  const details: Record<string, LegacyMigrationKeyDetail> = {};

  let preservedCount = 0;
  for (const key of legacyKeysFound) {
    const count = countLegacyRecordsInValue(key, archived[key]);
    if (count > 0) {
      preservedCount += count;
      details[key] = {
        records: count,
        migrated: 0,
        skipped: 0,
        preserved: count,
        requiresReview: 0,
        action: 'preserved',
      };
    }
  }

  if (preservedCount === 0) {
    return {
      status: 'none',
      preservedCount: 0,
      migratedCount: 0,
      skippedCount: 0,
      requiresReviewCount: 0,
      legacyKeysFound: [],
      claimedByUid: ledger.claimedByUid,
      targetUid: uid,
      details: {},
      timestamp: nowIso,
    };
  }

  // If another authenticated account already claimed this legacy archive, never expose/assign to current UID
  if (uid && ledger.claimedByUid && ledger.claimedByUid !== uid) {
    for (const key of Object.keys(details)) {
      details[key].action = 'skipped_claimed_by_other';
      details[key].skipped = details[key].records;
    }
    return {
      status: 'claimed_by_other',
      preservedCount,
      migratedCount: 0,
      skippedCount: preservedCount,
      requiresReviewCount: 0,
      legacyKeysFound,
      claimedByUid: ledger.claimedByUid,
      targetUid: uid,
      details,
      timestamp: nowIso,
    };
  }

  const reviewedStatus = uid ? ledger.reviewedByUids[uid] : undefined;
  if (uid && reviewedStatus) {
    for (const key of Object.keys(details)) {
      details[key].action = 'skipped_already_imported';
      details[key].skipped = details[key].records;
    }
    return {
      status: 'already_migrated',
      preservedCount,
      migratedCount: 0,
      skippedCount: preservedCount,
      requiresReviewCount: 0,
      legacyKeysFound,
      claimedByUid: ledger.claimedByUid,
      targetUid: uid,
      details,
      timestamp: nowIso,
    };
  }

  // Unclaimed legacy data requires explicit user ownership review before any authenticated import
  for (const key of Object.keys(details)) {
    details[key].action = 'preserved';
    details[key].requiresReview = details[key].records;
  }

  return {
    status: 'preserved_for_review',
    preservedCount,
    migratedCount: 0,
    skippedCount: 0,
    requiresReviewCount: preservedCount,
    legacyKeysFound,
    claimedByUid: ledger.claimedByUid,
    targetUid: uid,
    details,
    timestamp: nowIso,
  };
}

export function dismissLegacyReviewForUser(
  uid: string,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!uid || !storage) return;
  const ledger = loadLedger(storage);
  ledger.reviewedByUids[uid] = 'dismissed';
  saveLedger(ledger, storage);
}

/**
 * Cautious, idempotent, non-destructive migration of preserved unscoped legacy data
 * into a specific UID's namespace.
 *
 * - Requires `confirmOwnership === true` and non-empty `uid`.
 * - Refuses to migrate if another UID already claimed the legacy dataset.
 * - Never deletes or overwrites original unscoped legacy keys.
 * - Never overwrites newer data in target UID namespace.
 * - Tracks imported item IDs in `zawq_legacy_migration_ledger_v1` so repeated runs do not duplicate records.
 */
export function migrateLegacyDataWithReview(options: {
  uid: string;
  confirmOwnership: boolean;
  storage?: StorageLike | null;
  nowIso?: string;
}): LegacyMigrationReport {
  const storage = options.storage !== undefined ? options.storage : getDefaultStorage();
  const nowIso = options.nowIso || new Date().toISOString();
  const uid = (options.uid || '').trim();

  const inspection = inspectLegacyMigrationForUser(uid || null, storage, nowIso);
  if (!uid || options.confirmOwnership !== true) {
    return inspection;
  }

  if (!storage) {
    return {
      ...inspection,
      status: 'failed',
      migratedCount: 0,
      error: 'Storage backend unavailable for migration.',
    };
  }

  const initialLedger = loadLedger(storage);
  if (initialLedger.claimedByUid && initialLedger.claimedByUid !== uid) {
    return {
      ...inspection,
      status: 'claimed_by_other',
      migratedCount: 0,
      requiresReviewCount: 0,
    };
  }

  const archived = preserveLegacyDataSafely(storage, nowIso);
  if (Object.keys(archived).length === 0) {
    return inspection;
  }

  const nextLedger = cloneLedger(initialLedger);
  const targetScope = resolveUserScope(uid);
  const uidLedger = (nextLedger.importedRecordIdsByUid[uid] ||= {});
  const details: Record<string, LegacyMigrationKeyDetail> = {};
  const stagedWrites: Array<{ key: string; value: string }> = [];

  let totalMigrated = 0;
  let totalSkipped = 0;
  let totalPreserved = 0;
  const conflicts: ProductConflictRecord[] = [];

  const markImported = (key: string, id: string) => {
    const list = (uidLedger[key] ||= []);
    if (!list.includes(id)) list.push(id);
  };
  const wasImported = (key: string, id: string): boolean => {
    return Boolean(uidLedger[key]?.includes(id));
  };
  const stageJsonWrite = (baseKey: string, value: unknown) => {
    stagedWrites.push({
      key: getScopedKey(targetScope, baseKey),
      value: JSON.stringify(value),
    });
  };
  const stageRawWrite = (baseKey: string, rawValue: string) => {
    stagedWrites.push({
      key: getScopedKey(targetScope, baseKey),
      value: rawValue,
    });
  };

  // 1. User Ranks (canonicalize non-conflicting entries; preserve both records if conflicting)
  if (archived[USER_SCOPED_KEYS.USER_RANKS]) {
    const legacyRanks = safeParseJson<Record<string, ProductStatus>>(archived[USER_SCOPED_KEYS.USER_RANKS]);
    if (legacyRanks && typeof legacyRanks === 'object' && !Array.isArray(legacyRanks)) {
      const currentRanks = readScopedJson<Record<string, ProductStatus>>(
        targetScope,
        USER_SCOPED_KEYS.USER_RANKS,
        {},
        storage
      );
      const nextRanks: Record<string, ProductStatus> = { ...currentRanks };
      let migrated = 0;
      let skipped = 0;
      let total = 0;
      let ranksRequiresReview = 0;
      let ranksDirty = false;

      for (const [productId, status] of Object.entries(legacyRanks)) {
        if (!status || status === 'unranked') continue;
        total += 1;
        if (wasImported(USER_SCOPED_KEYS.USER_RANKS, productId)) {
          skipped += 1;
          continue;
        }
        const canonicalId = resolveCanonicalProductId(productId);
        const equivalents = getEquivalentProductIds(productId);
        const existingNonUnrankedKey = equivalents.find(
          (eqId) => nextRanks[eqId] && nextRanks[eqId] !== 'unranked'
        );

        if (!existingNonUnrankedKey) {
          nextRanks[canonicalId] = status;
          markImported(USER_SCOPED_KEYS.USER_RANKS, productId);
          migrated += 1;
          ranksDirty = true;
          continue;
        }

        const existingStatus = nextRanks[existingNonUnrankedKey];
        if (existingStatus === status) {
          // Collapse equivalent alias cleanly to canonicalId if target only had alias
          if (existingNonUnrankedKey !== canonicalId && !nextRanks[canonicalId]) {
            nextRanks[canonicalId] = existingStatus;
            delete nextRanks[existingNonUnrankedKey];
            ranksDirty = true;
          }
          skipped += 1;
          markImported(USER_SCOPED_KEYS.USER_RANKS, productId);
          continue;
        }

        // Conflict: target UID has a DIFFERENT non-'unranked' status. Preserve BOTH recoverably!
        if (productId !== existingNonUnrankedKey && !nextRanks[productId]) {
          nextRanks[productId] = status;
          ranksDirty = true;
        }
        conflicts.push({
          domain: 'ranks',
          canonicalId,
          legacyId: productId === canonicalId ? existingNonUnrankedKey : productId,
          canonicalValue: nextRanks[canonicalId] ?? existingStatus,
          legacyValue: status,
          policy: 'preserved_both_for_review',
          detectedAt: nowIso,
        });
        ranksRequiresReview += 1;
        skipped += 1;
        markImported(USER_SCOPED_KEYS.USER_RANKS, productId);
      }

      if (ranksDirty) {
        stageJsonWrite(USER_SCOPED_KEYS.USER_RANKS, nextRanks);
      }

      totalPreserved += total;
      totalMigrated += migrated;
      totalSkipped += skipped;
      if (total > 0) {
        details[USER_SCOPED_KEYS.USER_RANKS] = {
          records: total,
          migrated,
          skipped,
          preserved: total,
          requiresReview: ranksRequiresReview,
          action: migrated > 0 ? 'migrated' : 'skipped_already_imported',
        };
      }
    }
  }

  // 2. Custom Shelves (deduplicate by shelf ID and canonicalize productIds)
  if (archived[USER_SCOPED_KEYS.CUSTOM_SHELVES]) {
    type ShelfShape = { id: string; name: string; description: string; coverImage: string; productIds: string[]; createdAt: string };
    const legacyShelves = safeParseJson<ShelfShape[]>(archived[USER_SCOPED_KEYS.CUSTOM_SHELVES]);
    if (Array.isArray(legacyShelves) && legacyShelves.length > 0) {
      const existing = readScopedJson<ShelfShape[]>(targetScope, USER_SCOPED_KEYS.CUSTOM_SHELVES, [], storage);
      const existingIds = new Set(existing.map((s) => s.id));
      const next = [...existing];
      let migrated = 0;
      let skipped = 0;

      for (const shelf of legacyShelves) {
        if (!shelf || typeof shelf.id !== 'string') continue;
        if (wasImported(USER_SCOPED_KEYS.CUSTOM_SHELVES, shelf.id) || existingIds.has(shelf.id)) {
          skipped += 1;
          markImported(USER_SCOPED_KEYS.CUSTOM_SHELVES, shelf.id);
          continue;
        }
        const [normalizedShelf] = normalizeCustomShelves([
          {
            ...shelf,
            productIds: Array.isArray(shelf.productIds) ? shelf.productIds : [],
          },
        ]);
        next.push(normalizedShelf);
        existingIds.add(shelf.id);
        markImported(USER_SCOPED_KEYS.CUSTOM_SHELVES, shelf.id);
        migrated += 1;
      }

      if (migrated > 0) {
        stageJsonWrite(USER_SCOPED_KEYS.CUSTOM_SHELVES, next);
      }

      const total = legacyShelves.length;
      totalPreserved += total;
      totalMigrated += migrated;
      totalSkipped += skipped;
      details[USER_SCOPED_KEYS.CUSTOM_SHELVES] = {
        records: total,
        migrated,
        skipped,
        preserved: total,
        requiresReview: 0,
        action: migrated > 0 ? 'migrated' : 'skipped_already_imported',
      };
    }
  }

  // 3. Library Metadata (notes, experience logs, alreadyOwned; preserve conflicting personal notes recoverably)
  if (archived[USER_SCOPED_KEYS.LIBRARY_META]) {
    type MetaEntry = {
      personalNote?: string;
      experienceLogs?: GenericExperienceLog[];
      alreadyOwned?: boolean;
      updatedAt?: string;
      conflictingNotes?: ConflictingNoteEntry[];
    };
    const legacyMeta = safeParseJson<Record<string, MetaEntry>>(archived[USER_SCOPED_KEYS.LIBRARY_META]);
    if (legacyMeta && typeof legacyMeta === 'object' && !Array.isArray(legacyMeta)) {
      const currentMeta = readScopedJson<Record<string, MetaEntry>>(
        targetScope,
        USER_SCOPED_KEYS.LIBRARY_META,
        {},
        storage
      );
      const nextMeta: Record<string, MetaEntry> = { ...currentMeta };
      let migrated = 0;
      let skipped = 0;
      let metaRequiresReview = 0;
      let metaDirty = false;
      const entries = Object.entries(legacyMeta);

      for (const [productId, leg] of entries) {
        if (!leg || typeof leg !== 'object') continue;
        if (wasImported(USER_SCOPED_KEYS.LIBRARY_META, productId)) {
          skipped += 1;
          continue;
        }
        const canonicalId = resolveCanonicalProductId(productId);
        const equivalents = getEquivalentProductIds(productId);
        const existingKey = equivalents.find((eqId) => Boolean(nextMeta[eqId]));
        const cur = existingKey ? nextMeta[existingKey] : undefined;

        if (!cur) {
          const normalizedInitialConflicts = Array.isArray(leg.conflictingNotes)
            ? leg.conflictingNotes
                .map((item): ConflictingNoteEntry | null => {
                  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
                  const c = item as Partial<ConflictingNoteEntry> & { updatedAt?: unknown };
                  if (typeof c.sourceId !== 'string' || !c.sourceId.trim()) return null;
                  if (typeof c.note !== 'string' || !c.note.trim()) return null;
                  const rawTs = c.recordedAt !== undefined ? c.recordedAt : c.updatedAt;
                  const recordedAt =
                    typeof rawTs === 'string' && rawTs.trim().length > 0 ? rawTs.trim().slice(0, 64) : null;
                  return {
                    sourceId: c.sourceId.trim().slice(0, 128),
                    note: c.note.slice(0, 600),
                    recordedAt,
                  };
                })
                .filter((entry): entry is ConflictingNoteEntry => entry !== null)
            : [];
          nextMeta[canonicalId] = {
            personalNote: typeof leg.personalNote === 'string' ? leg.personalNote : '',
            experienceLogs: Array.isArray(leg.experienceLogs) ? leg.experienceLogs : [],
            alreadyOwned: Boolean(leg.alreadyOwned),
            updatedAt: typeof leg.updatedAt === 'string' ? leg.updatedAt : nowIso,
            ...(normalizedInitialConflicts.length > 0
              ? { conflictingNotes: normalizedInitialConflicts }
              : {}),
          };
          markImported(USER_SCOPED_KEYS.LIBRARY_META, productId);
          migrated += 1;
          metaDirty = true;
          continue;
        }

        const curTs = cur.updatedAt ? Date.parse(cur.updatedAt) : 0;
        const legTs = leg.updatedAt ? Date.parse(leg.updatedAt) : 0;
        const isSameKeyNewer =
          existingKey === productId &&
          !Number.isNaN(curTs) &&
          curTs > 0 &&
          (Number.isNaN(legTs) || curTs >= legTs);
        if (isSameKeyNewer) {
          markImported(USER_SCOPED_KEYS.LIBRARY_META, productId);
          skipped += 1;
          continue;
        }

        // Merge experienceLogs (union by log.id without losing any)
        const logsById = new Map<string, GenericExperienceLog>();
        for (const l of cur.experienceLogs || []) {
          if (l && typeof l.id === 'string') logsById.set(l.id, l);
        }
        for (const l of leg.experienceLogs || []) {
          if (l && typeof l.id === 'string' && !logsById.has(l.id)) logsById.set(l.id, l);
        }
        const mergedLogs = Array.from(logsById.values());
        const mergedOwned = Boolean(cur.alreadyOwned || leg.alreadyOwned);

        const curNote = typeof cur.personalNote === 'string' ? cur.personalNote.trim() : '';
        const legNote = typeof leg.personalNote === 'string' ? leg.personalNote.trim() : '';
        const noteConflictCandidates: ConflictingNoteEntry[] = [];
        const pushExistingConflicts = (list: unknown) => {
          if (!Array.isArray(list)) return;
          for (const item of list) {
            if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
            const c = item as Partial<ConflictingNoteEntry> & { updatedAt?: unknown };
            if (typeof c.sourceId !== 'string' || !c.sourceId.trim()) continue;
            if (typeof c.note !== 'string' || !c.note.trim()) continue;
            const rawTs = c.recordedAt !== undefined ? c.recordedAt : c.updatedAt;
            const recordedAt =
              typeof rawTs === 'string' && rawTs.trim().length > 0 ? rawTs.trim().slice(0, 64) : null;
            noteConflictCandidates.push({
              sourceId: c.sourceId.trim().slice(0, 128),
              note: c.note.slice(0, 600),
              recordedAt,
            });
          }
        };
        pushExistingConflicts(cur.conflictingNotes);
        pushExistingConflicts(leg.conflictingNotes);
        if (curNote) {
          noteConflictCandidates.push({
            sourceId: existingKey || canonicalId,
            note: (cur.personalNote || curNote).slice(0, 600),
            recordedAt:
              typeof cur.updatedAt === 'string' && cur.updatedAt.trim().length > 0
                ? cur.updatedAt.trim().slice(0, 64)
                : null,
          });
        }
        if (legNote) {
          noteConflictCandidates.push({
            sourceId: productId,
            note: (leg.personalNote || legNote).slice(0, 600),
            recordedAt:
              typeof leg.updatedAt === 'string' && leg.updatedAt.trim().length > 0
                ? leg.updatedAt.trim().slice(0, 64)
                : null,
          });
        }

        // Deduplicate by note text while preserving distinct conflicting notes
        const uniqueNotesByTrimmed = new Map<string, ConflictingNoteEntry>();
        for (const c of noteConflictCandidates) {
          if (c && typeof c.note === 'string' && c.note.trim()) {
            const k = c.note.trim();
            if (!uniqueNotesByTrimmed.has(k)) {
              uniqueNotesByTrimmed.set(k, c);
            }
          }
        }

        let mergedPersonalNote = curNote ? cur.personalNote || curNote : leg.personalNote || '';
        let mergedConflictingNotes: ConflictingNoteEntry[] | undefined;
        if (uniqueNotesByTrimmed.size > 1) {
          mergedConflictingNotes = Array.from(uniqueNotesByTrimmed.values());
          if (curNote && legNote && curNote !== legNote) {
            conflicts.push({
              domain: 'library_meta',
              canonicalId,
              legacyId: productId,
              canonicalValue: curNote,
              legacyValue: legNote,
              policy: 'preserved_both_for_review',
              detectedAt: nowIso,
            });
            metaRequiresReview += 1;
          }
        }

        const latestUpdatedAt =
          !Number.isNaN(legTs) && legTs > (Number.isNaN(curTs) ? 0 : curTs)
            ? leg.updatedAt || nowIso
            : cur.updatedAt || nowIso;

        nextMeta[canonicalId] = {
          personalNote: mergedPersonalNote,
          experienceLogs: mergedLogs,
          alreadyOwned: mergedOwned,
          updatedAt: latestUpdatedAt,
          ...(mergedConflictingNotes ? { conflictingNotes: mergedConflictingNotes } : {}),
        };
        if (existingKey && existingKey !== canonicalId) {
          delete nextMeta[existingKey];
        }

        markImported(USER_SCOPED_KEYS.LIBRARY_META, productId);
        migrated += 1;
        metaDirty = true;
      }

      if (metaDirty) {
        stageJsonWrite(USER_SCOPED_KEYS.LIBRARY_META, nextMeta);
      }

      totalPreserved += entries.length;
      totalMigrated += migrated;
      totalSkipped += skipped;
      if (entries.length > 0) {
        details[USER_SCOPED_KEYS.LIBRARY_META] = {
          records: entries.length,
          migrated,
          skipped,
          preserved: entries.length,
          requiresReview: metaRequiresReview,
          action: migrated > 0 ? 'migrated' : 'skipped_existing_newer',
        };
      }
    }
  }

  // 4. Taste DNA (never overwrite newer profile)
  if (archived[USER_SCOPED_KEYS.TASTE_DNA]) {
    const legCount = countLegacyRecordsInValue(USER_SCOPED_KEYS.TASTE_DNA, archived[USER_SCOPED_KEYS.TASTE_DNA]);
    if (legCount > 0) {
      const legacyDna = safeParseJson<{ updatedAt?: string }>(archived[USER_SCOPED_KEYS.TASTE_DNA]);
      const currentDna = readScopedJson<{ updatedAt?: string; onboardingCompleted?: boolean } | null>(
        targetScope,
        USER_SCOPED_KEYS.TASTE_DNA,
        null,
        storage
      );
      let migrated = 0;
      let skipped = 0;
      let action: LegacyRecordAction = 'skipped_already_imported';

      if (!wasImported(USER_SCOPED_KEYS.TASTE_DNA, 'profile') && legacyDna) {
        const curTs = currentDna?.updatedAt ? Date.parse(currentDna.updatedAt) : 0;
        const legTs = legacyDna.updatedAt ? Date.parse(legacyDna.updatedAt) : 0;
        const curIsBlank = !currentDna || (!currentDna.onboardingCompleted && (!curTs || curTs === 0));
        if (curIsBlank || (!Number.isNaN(legTs) && legTs > (Number.isNaN(curTs) ? 0 : curTs))) {
          stageJsonWrite(USER_SCOPED_KEYS.TASTE_DNA, legacyDna);
          migrated = 1;
          action = 'migrated';
        } else {
          skipped = 1;
          action = 'skipped_existing_newer';
        }
        markImported(USER_SCOPED_KEYS.TASTE_DNA, 'profile');
      } else {
        skipped = 1;
      }

      totalPreserved += 1;
      totalMigrated += migrated;
      totalSkipped += skipped;
      details[USER_SCOPED_KEYS.TASTE_DNA] = {
        records: 1,
        migrated,
        skipped,
        preserved: 1,
        requiresReview: 0,
        action,
      };
    }
  }

  // 5. Moderated Posts (union deduplication)
  if (archived[USER_SCOPED_KEYS.MODERATED_POSTS]) {
    const legCount = countLegacyRecordsInValue(
      USER_SCOPED_KEYS.MODERATED_POSTS,
      archived[USER_SCOPED_KEYS.MODERATED_POSTS]
    );
    if (legCount > 0) {
      type ModShape = { hiddenIds?: string[]; reportedIds?: Record<string, string> };
      const legMod = safeParseJson<ModShape>(archived[USER_SCOPED_KEYS.MODERATED_POSTS]);
      const curMod = readScopedJson<ModShape>(
        targetScope,
        USER_SCOPED_KEYS.MODERATED_POSTS,
        { hiddenIds: [], reportedIds: {} },
        storage
      );
      let migrated = 0;
      let skipped = 0;
      if (legMod) {
        const curHidden = new Set(curMod.hiddenIds || []);
        const nextReported = { ...(curMod.reportedIds || {}) };
        for (const id of legMod.hiddenIds || []) {
          if (!wasImported(USER_SCOPED_KEYS.MODERATED_POSTS, `h:${id}`) && !curHidden.has(id)) {
            curHidden.add(id);
            migrated += 1;
          } else {
            skipped += 1;
          }
          markImported(USER_SCOPED_KEYS.MODERATED_POSTS, `h:${id}`);
        }
        for (const [id, reason] of Object.entries(legMod.reportedIds || {})) {
          if (!wasImported(USER_SCOPED_KEYS.MODERATED_POSTS, `r:${id}`) && !(id in nextReported)) {
            nextReported[id] = reason;
            migrated += 1;
          } else {
            skipped += 1;
          }
          markImported(USER_SCOPED_KEYS.MODERATED_POSTS, `r:${id}`);
        }
        if (migrated > 0) {
          stageJsonWrite(USER_SCOPED_KEYS.MODERATED_POSTS, {
            hiddenIds: Array.from(curHidden),
            reportedIds: nextReported,
          });
        }
      }
      totalPreserved += legCount;
      totalMigrated += migrated;
      totalSkipped += skipped;
      details[USER_SCOPED_KEYS.MODERATED_POSTS] = {
        records: legCount,
        migrated,
        skipped,
        preserved: legCount,
        requiresReview: 0,
        action: migrated > 0 ? 'migrated' : 'skipped_already_imported',
      };
    }
  }

  // 6. Advisor Sessions + Legacy Skin Assistant History merged into scoped ADVISOR_SESSIONS
  //    Preserves all existing user sessions and deduplicates by stable ID.
  const hasLegacyAdvisorSessions = USER_SCOPED_KEYS.ADVISOR_SESSIONS in archived;
  const hasLegacySkinHistory = LEGACY_SKIN_ASSISTANT_HISTORY_KEY in archived;

  if (hasLegacyAdvisorSessions || hasLegacySkinHistory) {
    const existingSessionsRaw = readScopedJson<unknown>(
      targetScope,
      USER_SCOPED_KEYS.ADVISOR_SESSIONS,
      [],
      storage
    );
    const existingSessions: MigratedConsultationSession[] = Array.isArray(existingSessionsRaw)
      ? existingSessionsRaw.filter(
          (s): s is MigratedConsultationSession =>
            Boolean(s && typeof s === 'object' && typeof (s as { id?: unknown }).id === 'string')
        )
      : [];
    const existingIds = new Set(existingSessions.map((s) => s.id));
    const mergedSessions: MigratedConsultationSession[] = [...existingSessions];
    let sessionsDirty = false;

    if (hasLegacyAdvisorSessions) {
      const legSessions = safeParseJson<MigratedConsultationSession[]>(
        archived[USER_SCOPED_KEYS.ADVISOR_SESSIONS]
      );
      if (Array.isArray(legSessions) && legSessions.length > 0) {
        let migrated = 0;
        let skipped = 0;
        for (const s of legSessions) {
          if (!s || typeof s.id !== 'string') continue;
          if (wasImported(USER_SCOPED_KEYS.ADVISOR_SESSIONS, s.id) || existingIds.has(s.id)) {
            skipped += 1;
            markImported(USER_SCOPED_KEYS.ADVISOR_SESSIONS, s.id);
            continue;
          }
          const normalizedSession: MigratedConsultationSession = {
            ...s,
            messages: Array.isArray(s.messages)
              ? s.messages.map((m) =>
                  Array.isArray(m.recommendations)
                    ? {
                        ...m,
                        recommendations: m.recommendations.map((rec) => ({
                          ...rec,
                          productId: resolveCanonicalProductId(rec.productId),
                        })),
                      }
                    : m
                )
              : [],
          };
          mergedSessions.push(normalizedSession);
          existingIds.add(s.id);
          markImported(USER_SCOPED_KEYS.ADVISOR_SESSIONS, s.id);
          migrated += 1;
          sessionsDirty = true;
        }
        totalPreserved += legSessions.length;
        totalMigrated += migrated;
        totalSkipped += skipped;
        details[USER_SCOPED_KEYS.ADVISOR_SESSIONS] = {
          records: legSessions.length,
          migrated,
          skipped,
          preserved: legSessions.length,
          requiresReview: 0,
          action: migrated > 0 ? 'migrated' : 'skipped_already_imported',
        };
      }
    }

    if (hasLegacySkinHistory) {
      const rawSkinHistory = archived[LEGACY_SKIN_ASSISTANT_HISTORY_KEY];
      const legPlans = safeParseJson<unknown>(rawSkinHistory);
      if (!Array.isArray(legPlans)) {
        return {
          ...inspection,
          status: 'failed',
          migratedCount: 0,
          skippedCount: 0,
          claimedByUid: initialLedger.claimedByUid,
          error: 'Legacy skin assistant history payload is malformed and could not be imported.',
        };
      }

      if (legPlans.length > 0) {
        let migrated = 0;
        let skipped = 0;
        for (const rawPlan of legPlans) {
          const converted = convertLegacySkinPlanToSession(rawPlan, nowIso);
          if (!converted) {
            skipped += 1;
            continue;
          }
          const { planId, session } = converted;
          if (
            wasImported(LEGACY_SKIN_ASSISTANT_HISTORY_KEY, planId) ||
            existingIds.has(session.id)
          ) {
            skipped += 1;
            markImported(LEGACY_SKIN_ASSISTANT_HISTORY_KEY, planId);
            continue;
          }
          mergedSessions.push(session);
          existingIds.add(session.id);
          markImported(LEGACY_SKIN_ASSISTANT_HISTORY_KEY, planId);
          migrated += 1;
          sessionsDirty = true;
        }
        totalPreserved += legPlans.length;
        totalMigrated += migrated;
        totalSkipped += skipped;
        details[LEGACY_SKIN_ASSISTANT_HISTORY_KEY] = {
          records: legPlans.length,
          migrated,
          skipped,
          preserved: legPlans.length,
          requiresReview: 0,
          action: migrated > 0 ? 'migrated' : 'skipped_already_imported',
        };
      }
    }

    if (sessionsDirty) {
      stageJsonWrite(USER_SCOPED_KEYS.ADVISOR_SESSIONS, mergedSessions);
    }
  }

  // 7. Remaining single-state keys (keep preserved; import only if target empty and not yet imported)
  const simpleKeys = [
    USER_SCOPED_KEYS.DAILY_DISCOVERY,
    USER_SCOPED_KEYS.RANK_BATCH_INDEX,
    USER_SCOPED_KEYS.RANK_SESSION_RANKS,
    USER_SCOPED_KEYS.RANK_CURRENT_BATCH_IDS,
    USER_SCOPED_KEYS.RANK_CYCLE_NUMBER,
    USER_SCOPED_KEYS.ANALYTICS_EVENTS,
    USER_SCOPED_KEYS.ANALYTICS_OPT_OUT,
    USER_SCOPED_KEYS.REMINDER_PREFS,
    USER_SCOPED_KEYS.LAST_VIEWED_PRODUCT,
  ];
  for (const key of simpleKeys) {
    if (!(key in archived)) continue;
    const count = countLegacyRecordsInValue(key, archived[key]);
    if (count === 0) continue;
    const scopedKey = getScopedKey(targetScope, key);
    const alreadyExists = storage.getItem(scopedKey) !== null;
    if (!wasImported(key, 'value') && !alreadyExists) {
      let valueToWrite = archived[key];
      if (key === USER_SCOPED_KEYS.LAST_VIEWED_PRODUCT) {
        const parsedLast = safeParseJson<string | null>(archived[key]);
        const normalizedLast =
          typeof parsedLast === 'string'
            ? normalizeLastViewedProductId(parsedLast)
            : normalizeLastViewedProductId(archived[key]);
        if (normalizedLast) {
          valueToWrite = typeof parsedLast === 'string' ? JSON.stringify(normalizedLast) : normalizedLast;
        }
      } else if (key === USER_SCOPED_KEYS.RANK_SESSION_RANKS) {
        const parsedRanks = safeParseJson<Record<string, ProductStatus>>(archived[key]);
        if (parsedRanks && typeof parsedRanks === 'object' && !Array.isArray(parsedRanks)) {
          valueToWrite = JSON.stringify(normalizeUserRanksWithReport(parsedRanks, nowIso).ranks);
        }
      } else if (key === USER_SCOPED_KEYS.RANK_CURRENT_BATCH_IDS) {
        const parsedIds = safeParseJson<string[]>(archived[key]);
        if (Array.isArray(parsedIds)) {
          valueToWrite = JSON.stringify(deduplicateProductIdsCanonical(parsedIds));
        }
      } else if (key === USER_SCOPED_KEYS.DAILY_DISCOVERY) {
        const parsedDaily = safeParseJson<{ dateKey?: string; dismissedIds?: string[] }>(archived[key]);
        if (parsedDaily && Array.isArray(parsedDaily.dismissedIds)) {
          valueToWrite = JSON.stringify({
            ...parsedDaily,
            dismissedIds: deduplicateProductIdsCanonical(parsedDaily.dismissedIds),
          });
        }
      }
      stageRawWrite(key, valueToWrite);
      markImported(key, 'value');
      totalPreserved += count;
      totalMigrated += count;
      details[key] = {
        records: count,
        migrated: count,
        skipped: 0,
        preserved: count,
        requiresReview: 0,
        action: 'migrated',
      };
    } else {
      markImported(key, 'value');
      totalPreserved += count;
      totalSkipped += count;
      details[key] = {
        records: count,
        migrated: 0,
        skipped: count,
        preserved: count,
        requiresReview: 0,
        action: 'skipped_already_imported',
      };
    }
  }

  // Record ownership claim and review completion on staged ledger
  nextLedger.claimedByUid = uid;
  nextLedger.claimedAt = nextLedger.claimedAt || nowIso;
  nextLedger.reviewedByUids[uid] = 'imported';
  stagedWrites.push({
    key: LEGACY_MIGRATION_LEDGER_KEY,
    value: JSON.stringify(nextLedger),
  });

  // Atomically commit destination writes + ledger; rollback cleanly on any write failure
  const commitRes = commitStagedWritesAtomically(storage, stagedWrites);
  if (!commitRes.ok) {
    return {
      ...inspection,
      status: 'failed',
      migratedCount: 0,
      skippedCount: 0,
      claimedByUid: initialLedger.claimedByUid,
      error: commitRes.error,
    };
  }

  return {
    status: totalMigrated > 0 || conflicts.length > 0 ? 'migrated' : 'already_migrated',
    preservedCount: totalPreserved,
    migratedCount: totalMigrated,
    skippedCount: totalSkipped,
    requiresReviewCount: conflicts.length,
    legacyKeysFound: Object.keys(archived),
    claimedByUid: uid,
    targetUid: uid,
    details,
    ...(conflicts.length > 0 ? { conflicts } : {}),
    timestamp: nowIso,
  };
}
