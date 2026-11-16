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
}

export type LibraryMetadataMap = Record<string, ProductLibraryMeta>;

const STORAGE_KEY = 'zawq_library_meta_v1';

const EMPTY_META: ProductLibraryMeta = {
  personalNote: '',
  experienceLogs: [],
  alreadyOwned: false,
  updatedAt: '',
};

export function loadAllLibraryMeta(): LibraryMetadataMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const sanitized: LibraryMetadataMap = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (val && typeof val === 'object') {
        const v = val as Partial<ProductLibraryMeta>;
        sanitized[id] = {
          personalNote: typeof v.personalNote === 'string' ? v.personalNote : '',
          experienceLogs: Array.isArray(v.experienceLogs)
            ? v.experienceLogs.filter(
                (entry) =>
                  entry &&
                  typeof entry.id === 'string' &&
                  typeof entry.text === 'string' &&
                  typeof entry.date === 'string'
              )
            : [],
          alreadyOwned: Boolean(v.alreadyOwned),
          updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : '',
        };
      }
    }
    return sanitized;
  } catch {
    return {};
  }
}

function persistAllLibraryMeta(map: LibraryMetadataMap): LibraryMetadataMap {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn('Could not persist library metadata:', err);
  }
  return map;
}

export function getProductMeta(productId: string, map?: LibraryMetadataMap): ProductLibraryMeta {
  const source = map || loadAllLibraryMeta();
  return source[productId] || { ...EMPTY_META };
}

export function setPersonalNote(productId: string, note: string): LibraryMetadataMap {
  const map = loadAllLibraryMeta();
  const current = map[productId] || { ...EMPTY_META };
  const next: LibraryMetadataMap = {
    ...map,
    [productId]: {
      ...current,
      personalNote: note.slice(0, 600),
      updatedAt: new Date().toISOString(),
    },
  };
  return persistAllLibraryMeta(next);
}

export function addExperienceLog(productId: string, text: string): LibraryMetadataMap {
  const trimmed = text.trim().slice(0, 400);
  if (!trimmed) return loadAllLibraryMeta();
  const map = loadAllLibraryMeta();
  const current = map[productId] || { ...EMPTY_META };
  const entry: ExperienceLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: trimmed,
    date: new Date().toISOString().slice(0, 10),
  };
  const next: LibraryMetadataMap = {
    ...map,
    [productId]: {
      ...current,
      experienceLogs: [entry, ...current.experienceLogs].slice(0, 25),
      updatedAt: new Date().toISOString(),
    },
  };
  return persistAllLibraryMeta(next);
}

export function deleteExperienceLog(productId: string, logId: string): LibraryMetadataMap {
  const map = loadAllLibraryMeta();
  const current = map[productId];
  if (!current) return map;
  const next: LibraryMetadataMap = {
    ...map,
    [productId]: {
      ...current,
      experienceLogs: current.experienceLogs.filter((entry) => entry.id !== logId),
      updatedAt: new Date().toISOString(),
    },
  };
  return persistAllLibraryMeta(next);
}

export function toggleAlreadyOwned(productId: string, owned?: boolean): LibraryMetadataMap {
  const map = loadAllLibraryMeta();
  const current = map[productId] || { ...EMPTY_META };
  const nextOwned = typeof owned === 'boolean' ? owned : !current.alreadyOwned;
  const next: LibraryMetadataMap = {
    ...map,
    [productId]: {
      ...current,
      alreadyOwned: nextOwned,
      updatedAt: new Date().toISOString(),
    },
  };
  return persistAllLibraryMeta(next);
}

export function getOwnedProductIds(map?: LibraryMetadataMap): string[] {
  const source = map || loadAllLibraryMeta();
  return Object.entries(source)
    .filter(([, meta]) => Boolean(meta.alreadyOwned))
    .map(([id]) => id);
}
