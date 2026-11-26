import {
  ConflictingNoteEntry,
  getEquivalentProductIds,
  normalizeLibraryMetadataMap,
  resolveCanonicalProductId,
} from './productIdentity';
import {
  StorageLike,
  StorageScope,
  USER_SCOPED_KEYS,
  getActiveStorageScope,
  getDefaultStorage,
  readScopedJson,
  writeScopedJson,
} from './userStorage';

export interface ExperienceLogEntry {
  id: string;
  text: string;
  date: string;
}

export interface ProductLibraryMeta {
  personalNote: string;
  experienceLogs: ExperienceLogEntry[];
  alreadyOwned: boolean;
  updatedAt: string;
  conflictingNotes?: ConflictingNoteEntry[];
}

export type LibraryMetadataMap = Record<string, ProductLibraryMeta>;

const STORAGE_KEY = USER_SCOPED_KEYS.LIBRARY_META;

const EMPTY_META: ProductLibraryMeta = {
  personalNote: '',
  experienceLogs: [],
  alreadyOwned: false,
  updatedAt: '',
};

export function loadAllLibraryMeta(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): LibraryMetadataMap {
  try {
    const parsed = readScopedJson<unknown>(scope, STORAGE_KEY, null, storage);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const sanitized: LibraryMetadataMap = {};
    for (const [id, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (val && typeof val === 'object') {
        const v = val as Partial<ProductLibraryMeta>;
        const conflictingNotes = Array.isArray(v.conflictingNotes)
          ? v.conflictingNotes
              .map((raw): ConflictingNoteEntry | null => {
                if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
                const c = raw as Partial<ConflictingNoteEntry> & { updatedAt?: unknown };
                if (typeof c.sourceId !== 'string' || !c.sourceId.trim()) return null;
                if (typeof c.note !== 'string' || !c.note.trim()) return null;
                let recordedAt: string | null = null;
                if (c.recordedAt !== undefined) {
                  if (c.recordedAt === null) {
                    recordedAt = null;
                  } else if (typeof c.recordedAt === 'string' && c.recordedAt.trim().length > 0) {
                    recordedAt = c.recordedAt.trim().slice(0, 64);
                  } else {
                    return null;
                  }
                } else if (typeof c.updatedAt === 'string' && c.updatedAt.trim().length > 0) {
                  recordedAt = c.updatedAt.trim().slice(0, 64);
                } else if (c.updatedAt !== undefined && c.updatedAt !== null && typeof c.updatedAt !== 'string') {
                  return null;
                }
                return {
                  sourceId: c.sourceId.trim().slice(0, 128),
                  note: c.note.slice(0, 600),
                  recordedAt,
                };
              })
              .filter((entry): entry is ConflictingNoteEntry => entry !== null)
          : undefined;
        sanitized[id] = {
          personalNote: typeof v.personalNote === 'string' ? v.personalNote : '',
          experienceLogs: Array.isArray(v.experienceLogs)
            ? v.experienceLogs.filter(
                (entry) =>
                  Boolean(
                    entry &&
                      typeof entry === 'object' &&
                      !Array.isArray(entry) &&
                      typeof entry.id === 'string' &&
                      entry.id.trim().length > 0 &&
                      typeof entry.text === 'string' &&
                      entry.text.trim().length > 0 &&
                      typeof entry.date === 'string' &&
                      entry.date.trim().length > 0
                  )
              )
            : [],
          alreadyOwned: Boolean(v.alreadyOwned),
          updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : '',
          ...(conflictingNotes && conflictingNotes.length > 0 ? { conflictingNotes } : {}),
        };
      }
    }
    return normalizeLibraryMetadataMap(sanitized);
  } catch {
    return {};
  }
}

function persistAllLibraryMeta(
  map: LibraryMetadataMap,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): LibraryMetadataMap {
  const normalized = normalizeLibraryMetadataMap(map);
  writeScopedJson(scope, STORAGE_KEY, normalized, storage);
  return normalized;
}

export function getProductMeta(
  productId: string,
  map?: LibraryMetadataMap,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): ProductLibraryMeta {
  const source = map || loadAllLibraryMeta(scope, storage);
  if (source[productId]) return source[productId];
  const canonicalId = resolveCanonicalProductId(productId);
  if (source[canonicalId]) return source[canonicalId];
  for (const eqId of getEquivalentProductIds(productId)) {
    if (source[eqId]) return source[eqId];
  }
  return { ...EMPTY_META };
}

export function setPersonalNote(
  productId: string,
  note: string,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): LibraryMetadataMap {
  const map = loadAllLibraryMeta(scope, storage);
  const canonicalId = resolveCanonicalProductId(productId);
  const current = getProductMeta(canonicalId, map, scope, storage);
  const next: LibraryMetadataMap = {
    ...map,
    [canonicalId]: {
      ...current,
      personalNote: note.slice(0, 600),
      updatedAt: new Date().toISOString(),
    },
  };
  return persistAllLibraryMeta(next, scope, storage);
}

export function addExperienceLog(
  productId: string,
  text: string,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): LibraryMetadataMap {
  const trimmed = text.trim().slice(0, 400);
  if (!trimmed) return loadAllLibraryMeta(scope, storage);
  const map = loadAllLibraryMeta(scope, storage);
  const canonicalId = resolveCanonicalProductId(productId);
  const current = getProductMeta(canonicalId, map, scope, storage);
  const entry: ExperienceLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: trimmed,
    date: new Date().toISOString().slice(0, 10),
  };
  const next: LibraryMetadataMap = {
    ...map,
    [canonicalId]: {
      ...current,
      experienceLogs: [entry, ...current.experienceLogs].slice(0, 25),
      updatedAt: new Date().toISOString(),
    },
  };
  return persistAllLibraryMeta(next, scope, storage);
}

export function deleteExperienceLog(
  productId: string,
  logId: string,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): LibraryMetadataMap {
  const map = loadAllLibraryMeta(scope, storage);
  const canonicalId = resolveCanonicalProductId(productId);
  const current = map[canonicalId];
  if (!current) return map;
  const next: LibraryMetadataMap = {
    ...map,
    [canonicalId]: {
      ...current,
      experienceLogs: current.experienceLogs.filter((entry) => entry.id !== logId),
      updatedAt: new Date().toISOString(),
    },
  };
  return persistAllLibraryMeta(next, scope, storage);
}

export function toggleAlreadyOwned(
  productId: string,
  owned?: boolean,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): LibraryMetadataMap {
  const map = loadAllLibraryMeta(scope, storage);
  const canonicalId = resolveCanonicalProductId(productId);
  const current = getProductMeta(canonicalId, map, scope, storage);
  const nextOwned = typeof owned === 'boolean' ? owned : !current.alreadyOwned;
  const next: LibraryMetadataMap = {
    ...map,
    [canonicalId]: {
      ...current,
      alreadyOwned: nextOwned,
      updatedAt: new Date().toISOString(),
    },
  };
  return persistAllLibraryMeta(next, scope, storage);
}

export function getOwnedProductIds(
  map?: LibraryMetadataMap,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): string[] {
  const source = map || loadAllLibraryMeta(scope, storage);
  const owned = new Set<string>();
  for (const [id, meta] of Object.entries(source)) {
    if (meta.alreadyOwned) {
      owned.add(resolveCanonicalProductId(id));
    }
  }
  return Array.from(owned);
}
