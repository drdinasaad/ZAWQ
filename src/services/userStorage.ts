export type StorageScope = 'guest' | `uid:${string}`;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key?(index: number): string | null;
  readonly length?: number;
}

export const USER_SCOPED_KEYS = {
  USER_RANKS: 'zawq_user_ranks',
  CUSTOM_SHELVES: 'zawq_custom_shelves',
  LIBRARY_META: 'zawq_library_meta_v1',
  TASTE_DNA: 'zawq_taste_dna_v1',
  DAILY_DISCOVERY: 'zawq_daily_discovery_v1',
  RANK_BATCH_INDEX: 'zawq_rank_batch_index',
  RANK_SESSION_RANKS: 'zawq_rank_session_ranks',
  RANK_CURRENT_BATCH_IDS: 'zawq_rank_current_batch_ids',
  RANK_CYCLE_NUMBER: 'zawq_rank_cycle_number',
  MODERATED_POSTS: 'zawq_moderated_posts_v1',
  ANALYTICS_EVENTS: 'zawq_analytics_events_v1',
  ANALYTICS_OPT_OUT: 'zawq_analytics_opt_out_v1',
  REMINDER_PREFS: 'zawq_reminder_prefs_v1',
  LAST_VIEWED_PRODUCT: 'zawq_last_viewed_product_v1',
  ADVISOR_SESSIONS: 'zawq_advisor_sessions_v1',
  COD_CART: 'zawq_cod_cart_v1',
} as const;

export const SHARED_LIB_PREFIX = 'zawq_shared_lib_';
export const LEGACY_SKIN_ASSISTANT_HISTORY_KEY = 'zawq_skin_assistant_history_v1';

const SCOPED_UID_PREFIX = 'zawq_u_';
const SCOPED_GUEST_PREFIX = 'zawq_guest__';

let currentActiveScope: StorageScope = 'guest';

export function resolveUserScope(uid?: string | null): StorageScope {
  const clean = typeof uid === 'string' ? uid.trim() : '';
  return clean ? `uid:${clean}` : 'guest';
}

export function extractUidFromScope(scope: StorageScope): string | null {
  return scope.startsWith('uid:') ? scope.slice(4) : null;
}

export function getActiveStorageScope(): StorageScope {
  return currentActiveScope;
}

export function setActiveStorageScope(scope: StorageScope): void {
  currentActiveScope = scope;
}

export function getScopeStoragePrefix(scope: StorageScope): string {
  if (scope === 'guest') {
    return SCOPED_GUEST_PREFIX;
  }
  const uid = scope.slice(4).replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${SCOPED_UID_PREFIX}${uid}__`;
}

export function getScopedKey(scope: StorageScope, baseKey: string): string {
  return `${getScopeStoragePrefix(scope)}${baseKey}`;
}

export function getScopedSharedLibKey(scope: StorageScope, username: string): string {
  const clean = username.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
  return getScopedKey(scope, `${SHARED_LIB_PREFIX}${clean}`);
}

export function isScopedStorageKey(key: string): boolean {
  return key.startsWith(SCOPED_UID_PREFIX) || key.startsWith(SCOPED_GUEST_PREFIX);
}

export function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return null;
}

export function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump: () => Record<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

export function readScopedString(
  scope: StorageScope,
  baseKey: string,
  storage: StorageLike | null = getDefaultStorage()
): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(getScopedKey(scope, baseKey));
  } catch {
    return null;
  }
}

export function writeScopedString(
  scope: StorageScope,
  baseKey: string,
  value: string,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(getScopedKey(scope, baseKey), value);
  } catch {
    // Ignore quota / privacy mode errors
  }
}

export function removeScopedKey(
  scope: StorageScope,
  baseKey: string,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(getScopedKey(scope, baseKey));
  } catch {
    // Ignore storage errors
  }
}

export function readScopedJson<T>(
  scope: StorageScope,
  baseKey: string,
  fallback: T,
  storage: StorageLike | null = getDefaultStorage()
): T {
  const raw = readScopedString(scope, baseKey, storage);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeScopedJson<T>(
  scope: StorageScope,
  baseKey: string,
  value: T,
  storage: StorageLike | null = getDefaultStorage()
): void {
  try {
    writeScopedString(scope, baseKey, JSON.stringify(value), storage);
  } catch {
    // Ignore serialization errors
  }
}

export function listAllStorageKeys(storage: StorageLike | null = getDefaultStorage()): string[] {
  if (!storage) return [];
  const keys: string[] = [];
  if (typeof storage.length === 'number' && typeof storage.key === 'function') {
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k) keys.push(k);
    }
    return keys;
  }
  try {
    for (const k of Object.keys(storage)) {
      keys.push(k);
    }
  } catch {
    // Ignore
  }
  return keys;
}
