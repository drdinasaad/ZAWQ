import { Product, ProductStatus, SharedLibraryProfile } from '../types';
import { sanitizeImageUrl } from './catalogSanitizer';
import { isExactNormalizedBarcodeMatch, normalizeAndValidateBarcode } from '../shared/barcodeUtils';

/**
 * Primary legacy seed product IDs -> canonical 109-catalog product IDs.
 * Reversible, explicit mapping covering the 6 semantic duplicate pairs.
 */
export const LEGACY_TO_CANONICAL_PRODUCT_ID: Readonly<Record<string, string>> = Object.freeze({
  'lrp-effaclar': 'la-roche-posay-effaclar-ultra-concentrated-serum',
  'ordinary-niacinamide': 'the-ordinary-niacinamide-10-zinc-1',
  'ordinary-hyaluronic': 'the-ordinary-hyaluronic-acid-2-b5',
  'boj-glow-serum': 'beauty-of-joseon-glow-serum-propolis-niacinamide',
  'cosrx-snail-96': 'cosrx-advanced-snail-96-mucin-power-essence',
  'lrp-cicaplast-baume': 'la-roche-posay-cicaplast-baume-b5',
});

/**
 * Secondary community/feed shorthand IDs -> legacy seed IDs (resolving multi-hop to canonical).
 */
export const SHORTHAND_TO_LEGACY_PRODUCT_ID: Readonly<Record<string, string>> = Object.freeze({
  'ord-niacinamide': 'ordinary-niacinamide',
  'lrp-cicaplast': 'lrp-cicaplast-baume',
});

/**
 * Combined lookup mapping every known alias (legacy + shorthand) directly to its canonical ID.
 */
export const ALL_ALIAS_TO_CANONICAL_PRODUCT_ID: Readonly<Record<string, string>> = Object.freeze({
  ...LEGACY_TO_CANONICAL_PRODUCT_ID,
  ...Object.fromEntries(
    Object.entries(SHORTHAND_TO_LEGACY_PRODUCT_ID).map(([shorthand, legacy]) => [
      shorthand,
      LEGACY_TO_CANONICAL_PRODUCT_ID[legacy] || legacy,
    ])
  ),
});

/**
 * Reverse lookup mapping each canonical product ID to all known legacy/shorthand aliases.
 */
export const CANONICAL_TO_LEGACY_PRODUCT_IDS: Readonly<Record<string, readonly string[]>> = Object.freeze(
  (() => {
    const reverse: Record<string, string[]> = {};
    for (const [alias, canonical] of Object.entries(ALL_ALIAS_TO_CANONICAL_PRODUCT_ID)) {
      if (!reverse[canonical]) reverse[canonical] = [];
      if (!reverse[canonical].includes(alias)) reverse[canonical].push(alias);
    }
    return Object.fromEntries(
      Object.entries(reverse).map(([k, v]) => [k, Object.freeze(v)])
    );
  })()
);

export function resolveAliasChain(productId: string): string {
  if (typeof productId !== 'string' || !productId) return '';
  let current = productId;
  const visited = new Set<string>([current]);

  while (true) {
    const next =
      (Object.prototype.hasOwnProperty.call(SHORTHAND_TO_LEGACY_PRODUCT_ID, current)
        ? SHORTHAND_TO_LEGACY_PRODUCT_ID[current]
        : undefined) ??
      (Object.prototype.hasOwnProperty.call(LEGACY_TO_CANONICAL_PRODUCT_ID, current)
        ? LEGACY_TO_CANONICAL_PRODUCT_ID[current]
        : undefined);

    if (!next || visited.has(next)) {
      return current;
    }
    visited.add(next);
    current = next;
  }
}

export function resolveCanonicalProductId(productId: string): string {
  return resolveAliasChain(productId);
}

export function isLegacyProductIdAlias(productId: string): boolean {
  return (
    typeof productId === 'string' &&
    Object.prototype.hasOwnProperty.call(ALL_ALIAS_TO_CANONICAL_PRODUCT_ID, productId)
  );
}

export function getEquivalentProductIds(productId: string): string[] {
  if (typeof productId !== 'string' || !productId) return [];
  const canonical = resolveCanonicalProductId(productId);
  const aliases = CANONICAL_TO_LEGACY_PRODUCT_IDS[canonical] || [];
  const result = new Set<string>([canonical, ...aliases, productId]);
  return Array.from(result);
}

export function areEquivalentProductIds(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  if (a === b) return true;
  return resolveCanonicalProductId(a) === resolveCanonicalProductId(b);
}

export function findProductByIdOrAlias<T extends { id: string }>(
  products: readonly T[],
  productId: string | null | undefined
): T | undefined {
  if (!productId || !Array.isArray(products) || products.length === 0) return undefined;

  const exact = products.find((p) => p.id === productId);
  if (exact) return exact;

  const canonicalId = resolveCanonicalProductId(productId);
  if (canonicalId !== productId) {
    const canonicalMatch = products.find((p) => p.id === canonicalId);
    if (canonicalMatch) return canonicalMatch;
  }

  const equivalents = new Set(getEquivalentProductIds(productId));
  return products.find((p) => equivalents.has(p.id));
}

export function findRankByIdOrAlias(
  ranks: Record<string, ProductStatus> | null | undefined,
  productId: string | null | undefined
): ProductStatus | undefined {
  if (!ranks || !productId) return undefined;

  if (Object.prototype.hasOwnProperty.call(ranks, productId) && ranks[productId] !== 'unranked') {
    return ranks[productId];
  }

  const canonicalId = resolveCanonicalProductId(productId);
  if (Object.prototype.hasOwnProperty.call(ranks, canonicalId) && ranks[canonicalId] !== 'unranked') {
    return ranks[canonicalId];
  }

  for (const eqId of getEquivalentProductIds(productId)) {
    if (Object.prototype.hasOwnProperty.call(ranks, eqId) && ranks[eqId] !== 'unranked') {
      return ranks[eqId];
    }
  }

  if (Object.prototype.hasOwnProperty.call(ranks, productId)) return ranks[productId];
  if (Object.prototype.hasOwnProperty.call(ranks, canonicalId)) return ranks[canonicalId];
  for (const eqId of getEquivalentProductIds(productId)) {
    if (Object.prototype.hasOwnProperty.call(ranks, eqId)) return ranks[eqId];
  }
  return undefined;
}

export function isProductIdInListOrAlias(
  ids: readonly string[] | null | undefined,
  productId: string | null | undefined
): boolean {
  if (!Array.isArray(ids) || !productId) return false;
  const canonicalTarget = resolveCanonicalProductId(productId);
  return ids.some((id) => id === productId || resolveCanonicalProductId(id) === canonicalTarget);
}

export function deduplicateProductIdsCanonical(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const rawId of ids) {
    if (typeof rawId !== 'string' || !rawId.trim()) continue;
    const canonical = resolveCanonicalProductId(rawId);
    if (!seen.has(canonical)) {
      seen.add(canonical);
      result.push(canonical);
    }
  }
  return result;
}

export function deduplicateCatalogProducts<T extends { id: string }>(products: readonly T[]): T[] {
  const byCanonical = new Map<string, T>();
  const order: string[] = [];

  for (const product of products) {
    const canonical = resolveCanonicalProductId(product.id);
    const existing = byCanonical.get(canonical);
    if (!existing) {
      byCanonical.set(canonical, product);
      order.push(canonical);
    } else if (product.id === canonical && existing.id !== canonical) {
      // Prefer the canonical ID record as the representative card when both coexist
      byCanonical.set(canonical, product);
    }
  }

  return order.map((key) => byCanonical.get(key)!);
}

export function resolveProductsUniqueByIds<T extends { id: string }>(
  products: readonly T[],
  ids: readonly string[]
): T[] {
  const seenCanonical = new Set<string>();
  const resolved: T[] = [];
  for (const rawId of ids) {
    const product = findProductByIdOrAlias(products, rawId);
    if (!product) continue;
    const canonical = resolveCanonicalProductId(product.id);
    if (seenCanonical.has(canonical)) continue;
    seenCanonical.add(canonical);
    resolved.push(product);
  }
  return resolved;
}

export type ConflictDomain = 'ranks' | 'library_meta' | 'shared_library';

export interface ConflictingNoteEntry {
  sourceId: string;
  note: string;
  /** Original capture timestamp (ISO string) when known, or `null` when unavailable. */
  recordedAt: string | null;
}

export interface ProductConflictRecord {
  domain: ConflictDomain;
  canonicalId: string;
  legacyId: string;
  canonicalValue: unknown;
  legacyValue: unknown;
  policy: 'preserved_both_for_review';
  detectedAt: string;
}

const VALID_PRODUCT_STATUSES = new Set<ProductStatus>([
  'favorite',
  'recommend',
  'maybe',
  'skip',
  'wishlist',
  'unranked',
]);

/**
 * Normalizes rank records idempotently:
 * - Non-conflicting legacy/shorthand entries collapse cleanly to their canonical ID.
 * - Conflicting non-'unranked' entries across canonical & alias IDs preserve BOTH entries
 *   in place and return explicit conflict records (never silent overwriting/deletion).
 */
export function normalizeUserRanksWithReport(
  ranks: Record<string, ProductStatus> | null | undefined,
  detectedAt = new Date().toISOString()
): {
  ranks: Record<string, ProductStatus>;
  conflicts: ProductConflictRecord[];
} {
  const normalized: Record<string, ProductStatus> = {};
  const conflicts: ProductConflictRecord[] = [];
  if (!ranks || typeof ranks !== 'object' || Array.isArray(ranks)) {
    return { ranks: normalized, conflicts };
  }

  const grouped = new Map<string, Array<{ rawId: string; status: ProductStatus }>>();
  for (const [rawId, status] of Object.entries(ranks)) {
    if (!rawId || typeof status !== 'string' || !VALID_PRODUCT_STATUSES.has(status as ProductStatus)) {
      continue;
    }
    const canonicalId = resolveCanonicalProductId(rawId);
    const bucket = grouped.get(canonicalId) || [];
    bucket.push({ rawId, status: status as ProductStatus });
    grouped.set(canonicalId, bucket);
  }

  for (const [canonicalId, entries] of grouped.entries()) {
    const canonicalEntry = entries.find((e) => e.rawId === canonicalId);
    const aliasEntries = entries.filter((e) => e.rawId !== canonicalId);
    const rankedStatuses = new Set(
      entries.filter((e) => e.status !== 'unranked').map((e) => e.status)
    );

    if (rankedStatuses.size <= 1) {
      const winnerStatus =
        entries.find((e) => e.status !== 'unranked')?.status ??
        canonicalEntry?.status ??
        entries[0].status;
      normalized[canonicalId] = winnerStatus;
      continue;
    }

    // Conflict: differing non-'unranked' statuses coexist. Preserve both cleanly for review.
    const primaryStatus =
      canonicalEntry && canonicalEntry.status !== 'unranked'
        ? canonicalEntry.status
        : entries.find((e) => e.status !== 'unranked')?.status || 'unranked';

    if (canonicalEntry) {
      normalized[canonicalId] = canonicalEntry.status;
    }

    for (const alias of aliasEntries) {
      if (alias.status === 'unranked') continue;
      if (alias.status === canonicalEntry?.status) continue;
      normalized[alias.rawId] = alias.status;
      conflicts.push({
        domain: 'ranks',
        canonicalId,
        legacyId: alias.rawId,
        canonicalValue: canonicalEntry?.status ?? primaryStatus,
        legacyValue: alias.status,
        policy: 'preserved_both_for_review',
        detectedAt,
      });
    }

    if (!canonicalEntry) {
      // Ensure every non-unranked alias entry stays intact if canonical wasn't set
      for (const alias of aliasEntries) {
        if (alias.status !== 'unranked' && !normalized[alias.rawId]) {
          normalized[alias.rawId] = alias.status;
        }
      }
    }
  }

  return { ranks: normalized, conflicts };
}

export function normalizeUserRanks(
  ranks: Record<string, ProductStatus> | null | undefined
): Record<string, ProductStatus> {
  return normalizeUserRanksWithReport(ranks).ranks;
}

export interface GenericExperienceLog {
  id: string;
  text: string;
  date: string;
}

export interface GenericProductLibraryMeta {
  personalNote: string;
  experienceLogs: GenericExperienceLog[];
  alreadyOwned: boolean;
  updatedAt: string;
  conflictingNotes?: ConflictingNoteEntry[];
}

function normalizeNullableRecordedAt(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 64) : null;
}

export function normalizeLibraryMetadataMapWithReport<T extends GenericProductLibraryMeta>(
  metaMap: Record<string, T> | null | undefined,
  detectedAt = new Date().toISOString()
): {
  metaMap: Record<string, GenericProductLibraryMeta>;
  conflicts: ProductConflictRecord[];
} {
  const normalized: Record<string, GenericProductLibraryMeta> = {};
  const conflicts: ProductConflictRecord[] = [];
  if (!metaMap || typeof metaMap !== 'object' || Array.isArray(metaMap)) {
    return { metaMap: normalized, conflicts };
  }

  const grouped = new Map<string, Array<{ rawId: string; meta: T }>>();
  for (const [rawId, meta] of Object.entries(metaMap)) {
    if (!rawId || !meta || typeof meta !== 'object' || Array.isArray(meta)) continue;
    const canonicalId = resolveCanonicalProductId(rawId);
    const bucket = grouped.get(canonicalId) || [];
    bucket.push({ rawId, meta });
    grouped.set(canonicalId, bucket);
  }

  for (const [canonicalId, entries] of grouped.entries()) {
    const canonicalEntry = entries.find((e) => e.rawId === canonicalId);
    const orderedEntries = canonicalEntry
      ? [canonicalEntry, ...entries.filter((e) => e.rawId !== canonicalId)]
      : entries;

    // 1. Merge experience logs without duplication by log id
    const logsById = new Map<string, GenericExperienceLog>();
    for (const { meta } of orderedEntries) {
      if (!Array.isArray(meta.experienceLogs)) continue;
      for (const entry of meta.experienceLogs) {
        if (
          entry &&
          typeof entry === 'object' &&
          !Array.isArray(entry) &&
          typeof entry.id === 'string' &&
          entry.id.trim().length > 0 &&
          typeof entry.text === 'string' &&
          entry.text.trim().length > 0 &&
          typeof entry.date === 'string' &&
          entry.date.trim().length > 0 &&
          !logsById.has(entry.id)
        ) {
          logsById.set(entry.id, {
            id: entry.id.trim().slice(0, 128),
            text: entry.text.slice(0, 400),
            date: entry.date.trim().slice(0, 64),
          });
        }
      }
    }

    // 2. Merge ownership boolean (preserve true)
    const alreadyOwned = orderedEntries.some((e) => Boolean(e.meta.alreadyOwned));

    // 3. Pick latest updatedAt
    const updatedAt = orderedEntries
      .map((e) => (typeof e.meta.updatedAt === 'string' ? e.meta.updatedAt : ''))
      .filter(Boolean)
      .sort()
      .pop() || '';

    // 4. Merge personal notes non-destructively (preserve conflicts in conflictingNotes)
    const noteCandidates: ConflictingNoteEntry[] = [];
    const seenSourceAndNote = new Set<string>();
    const addCandidate = (sourceId: string, note: string, entryRecordedAt: string | null) => {
      const trimmedSource = sourceId.trim();
      const trimmed = note.trim();
      if (!trimmedSource || !trimmed) return;
      const dedupeKey = `${trimmedSource}::${trimmed}`;
      if (seenSourceAndNote.has(dedupeKey)) return;
      seenSourceAndNote.add(dedupeKey);
      noteCandidates.push({
        sourceId: trimmedSource.slice(0, 128),
        note: note.slice(0, 600),
        recordedAt: normalizeNullableRecordedAt(entryRecordedAt),
      });
    };

    for (const { rawId, meta } of orderedEntries) {
      if (typeof meta.personalNote === 'string' && meta.personalNote.trim()) {
        addCandidate(rawId, meta.personalNote, normalizeNullableRecordedAt(meta.updatedAt));
      }
      if (Array.isArray(meta.conflictingNotes)) {
        for (const existingConflict of meta.conflictingNotes) {
          if (
            existingConflict &&
            typeof existingConflict === 'object' &&
            !Array.isArray(existingConflict) &&
            typeof existingConflict.sourceId === 'string' &&
            existingConflict.sourceId.trim() &&
            typeof existingConflict.note === 'string' &&
            existingConflict.note.trim()
          ) {
            const legacyRaw = existingConflict as ConflictingNoteEntry & { updatedAt?: unknown };
            const recordedAt =
              legacyRaw.recordedAt !== undefined
                ? normalizeNullableRecordedAt(legacyRaw.recordedAt)
                : normalizeNullableRecordedAt(legacyRaw.updatedAt);
            addCandidate(existingConflict.sourceId, existingConflict.note, recordedAt);
          }
        }
      }
    }

    const canonicalDirectNote =
      canonicalEntry && typeof canonicalEntry.meta.personalNote === 'string' && canonicalEntry.meta.personalNote.trim()
        ? canonicalEntry.meta.personalNote
        : '';
    const primaryNote = canonicalDirectNote || (noteCandidates[0]?.note ?? '');

    // Deduplicate identical note texts when checking for true conflict
    const distinctTrimmedNotes = new Map<string, ConflictingNoteEntry>();
    for (const candidate of noteCandidates) {
      const key = candidate.note.trim();
      if (!distinctTrimmedNotes.has(key)) {
        distinctTrimmedNotes.set(key, candidate);
      }
    }

    let conflictingNotes: ConflictingNoteEntry[] | undefined;
    if (distinctTrimmedNotes.size > 1) {
      conflictingNotes = Array.from(distinctTrimmedNotes.values());
      for (const candidate of conflictingNotes) {
        if (candidate.note.trim() !== primaryNote.trim()) {
          conflicts.push({
            domain: 'library_meta',
            canonicalId,
            legacyId: candidate.sourceId,
            canonicalValue: primaryNote,
            legacyValue: candidate.note,
            policy: 'preserved_both_for_review',
            detectedAt,
          });
        }
      }
    }

    const mergedMeta: GenericProductLibraryMeta = {
      personalNote: primaryNote,
      experienceLogs: Array.from(logsById.values()),
      alreadyOwned,
      updatedAt,
      ...(conflictingNotes ? { conflictingNotes } : {}),
    };

    normalized[canonicalId] = mergedMeta;
  }

  return { metaMap: normalized, conflicts };
}

export function normalizeLibraryMetadataMap<T extends GenericProductLibraryMeta>(
  metaMap: Record<string, T> | null | undefined
): Record<string, GenericProductLibraryMeta> {
  return normalizeLibraryMetadataMapWithReport(metaMap).metaMap;
}

export function normalizeCustomShelves<
  T extends { id: string; productIds: string[]; coverImage?: string }
>(shelves: readonly T[]): T[] {
  if (!Array.isArray(shelves)) return [];
  const cleaned: T[] = [];
  for (const shelf of shelves) {
    if (!shelf || typeof shelf !== 'object' || Array.isArray(shelf)) continue;
    if (typeof shelf.id !== 'string' || !shelf.id.trim()) continue;
    const rawProductIds = Array.isArray(shelf.productIds)
      ? (shelf.productIds as unknown[]).filter(
          (id: unknown): id is string => typeof id === 'string' && id.trim().length > 0
        )
      : [];
    cleaned.push({
      ...shelf,
      id: shelf.id.trim().slice(0, 64),
      ...(typeof shelf.coverImage === 'string'
        ? { coverImage: sanitizeImageUrl(shelf.coverImage) }
        : {}),
      productIds: deduplicateProductIdsCanonical(rawProductIds),
    });
  }
  return cleaned;
}

export function normalizeLastViewedProductId(productId: string | null | undefined): string | null {
  if (typeof productId !== 'string' || !productId.trim()) return null;
  return resolveCanonicalProductId(productId.trim());
}

export function normalizeSharedLibraryProfile(profile: SharedLibraryProfile): SharedLibraryProfile {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    return {
      username: '',
      displayName: 'Zawq Member',
      isPublic: false,
      shareWishlist: false,
      shareShelves: false,
      ranks: {},
      updatedAt: '',
    };
  }
  const { ranks } = normalizeUserRanksWithReport(profile.ranks || {});
  const normalizedShelves = Array.isArray(profile.shelves)
    ? profile.shelves
        .filter(
          (shelf): shelf is NonNullable<SharedLibraryProfile['shelves']>[number] =>
            Boolean(shelf && typeof shelf === 'object' && !Array.isArray(shelf) && typeof shelf.id === 'string' && shelf.id.trim())
        )
        .slice(0, 25)
        .map((shelf) => ({
          id: shelf.id.trim().slice(0, 64),
          name: typeof shelf.name === 'string' && shelf.name.trim() ? shelf.name.slice(0, 80) : 'Shelf',
          description: typeof shelf.description === 'string' ? shelf.description.slice(0, 280) : '',
          coverImage: sanitizeImageUrl(typeof shelf.coverImage === 'string' ? shelf.coverImage : '').slice(0, 500),
          productIds: deduplicateProductIdsCanonical(
            Array.isArray(shelf.productIds)
              ? shelf.productIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, 100)
              : []
          ),
          createdAt: typeof shelf.createdAt === 'string' ? shelf.createdAt.slice(0, 64) : '',
        }))
    : undefined;

  return {
    ...profile,
    ...(typeof profile.ownerUid === 'string' ? { ownerUid: profile.ownerUid } : {}),
    username: typeof profile.username === 'string' ? profile.username : '',
    displayName: typeof profile.displayName === 'string' && profile.displayName.trim() ? profile.displayName : 'Zawq Member',
    ...(typeof profile.bio === 'string' ? { bio: profile.bio } : {}),
    ...(typeof profile.avatarUrl === 'string' ? { avatarUrl: sanitizeImageUrl(profile.avatarUrl) } : {}),
    isPublic: Boolean(profile.isPublic),
    shareWishlist: Boolean(profile.shareWishlist),
    shareShelves: Boolean(profile.shareShelves),
    ranks,
    ...(normalizedShelves !== undefined ? { shelves: normalizedShelves } : {}),
    ...(typeof profile.ecoPoints === 'number' && Number.isFinite(profile.ecoPoints)
      ? { ecoPoints: Math.max(0, profile.ecoPoints) }
      : {}),
    updatedAt: typeof profile.updatedAt === 'string' ? profile.updatedAt : '',
  };
}

export function hasProductMatchInCatalog(
  products: readonly Product[],
  productId: string | null | undefined
): boolean {
  return Boolean(findProductByIdOrAlias(products, productId));
}

export interface BarcodeConflict {
  id: string;
  canonicalId: string;
  name: string;
  brand: string;
  normalizedBarcode: string;
}

/**
 * Finds existing catalog products with an exact normalized barcode match,
 * excluding the target product ID (and its known canonical/legacy aliases).
 * Never uses fuzzy matching across variants or sizes.
 */
export function findBarcodeConflicts(
  products: readonly Product[],
  rawBarcode: unknown,
  excludeProductId?: string | null
): BarcodeConflict[] {
  const validated = normalizeAndValidateBarcode(rawBarcode);
  if (!validated.valid || !validated.normalizedBarcode) {
    return [];
  }

  const targetBarcode = validated.normalizedBarcode;
  const conflicts: BarcodeConflict[] = [];
  const seenCanonical = new Set<string>();

  for (const product of products) {
    if (!product || !product.id) continue;
    if (excludeProductId && areEquivalentProductIds(product.id, excludeProductId)) {
      continue;
    }

    const candidateBarcode = product.normalizedBarcode || product.barcode;
    if (!candidateBarcode) continue;

    if (isExactNormalizedBarcodeMatch(candidateBarcode, targetBarcode)) {
      const canonicalId = resolveCanonicalProductId(product.id) || product.id;
      if (seenCanonical.has(canonicalId)) continue;
      seenCanonical.add(canonicalId);
      conflicts.push({
        id: product.id,
        canonicalId,
        name: product.name,
        brand: product.brand,
        normalizedBarcode: targetBarcode,
      });
    }
  }

  return conflicts;
}

