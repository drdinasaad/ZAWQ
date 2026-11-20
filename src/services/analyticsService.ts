import {
  StorageLike,
  StorageScope,
  USER_SCOPED_KEYS,
  getActiveStorageScope,
  getDefaultStorage,
  readScopedJson,
  readScopedString,
  removeScopedKey,
  writeScopedJson,
  writeScopedString,
} from './userStorage';

export type AnalyticsEventType =
  | 'session_visit'
  | 'discovery_view'
  | 'taste_dna_completed'
  | 'product_saved'
  | 'before_you_buy'
  | 'compare_used'
  | 'library_note_added'
  | 'owned_marked'
  | 'review_posted'
  | 'education_viewed'
  | 'affiliate_click'
  | 'sample_reservation';

export interface AnalyticsEventRecord {
  type: AnalyticsEventType;
  timestamp: string;
  category?: string;
}

export interface AnalyticsSummary {
  totalEvents: number;
  countsByType: Record<string, number>;
  lastEventAt: string | null;
  conversionTrackingNote: string;
}

export interface ReminderPreferences {
  weeklyRoutineCheckIn: boolean;
  discoveryDigest: boolean;
}

const EVENTS_KEY = USER_SCOPED_KEYS.ANALYTICS_EVENTS;
const OPT_OUT_KEY = USER_SCOPED_KEYS.ANALYTICS_OPT_OUT;
const REMINDER_PREFS_KEY = USER_SCOPED_KEYS.REMINDER_PREFS;
const LAST_VIEWED_KEY = USER_SCOPED_KEYS.LAST_VIEWED_PRODUCT;

export function isAnalyticsOptedOut(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  return readScopedString(scope, OPT_OUT_KEY, storage) === 'true';
}

export function setAnalyticsOptedOut(
  optedOut: boolean,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): void {
  writeScopedString(scope, OPT_OUT_KEY, optedOut ? 'true' : 'false', storage);
}

export function trackEvent(
  type: AnalyticsEventType,
  category?: string,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (isAnalyticsOptedOut(scope, storage)) return;
  try {
    const existing = readScopedJson<AnalyticsEventRecord[]>(scope, EVENTS_KEY, [], storage);
    const safeList = Array.isArray(existing) ? existing : [];
    const next: AnalyticsEventRecord[] = [
      {
        type,
        timestamp: new Date().toISOString(),
        ...(category ? { category } : {}),
      },
      ...safeList,
    ].slice(0, 200);
    writeScopedJson(scope, EVENTS_KEY, next, storage);
  } catch {}
}

export function getAnalyticsSummary(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): AnalyticsSummary {
  try {
    const events = readScopedJson<AnalyticsEventRecord[]>(scope, EVENTS_KEY, [], storage);
    const list = Array.isArray(events) ? events : [];
    const countsByType: Record<string, number> = {};
    for (const ev of list) {
      if (ev && typeof ev.type === 'string') {
        countsByType[ev.type] = (countsByType[ev.type] || 0) + 1;
      }
    }
    return {
      totalEvents: list.length,
      countsByType,
      lastEventAt: list[0]?.timestamp || null,
      conversionTrackingNote:
        'Outbound merchant conversions and completed orders beyond affiliate_click remain unavailable without an external merchant webhook.',
    };
  } catch {
    return {
      totalEvents: 0,
      countsByType: {},
      lastEventAt: null,
      conversionTrackingNote:
        'Outbound merchant conversions and completed orders beyond affiliate_click remain unavailable without an external merchant webhook.',
    };
  }
}

export function clearAnalyticsEvents(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): void {
  removeScopedKey(scope, EVENTS_KEY, storage);
}

export function loadReminderPrefs(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): ReminderPreferences {
  try {
    const parsed = readScopedJson<Partial<ReminderPreferences> | null>(
      scope,
      REMINDER_PREFS_KEY,
      null,
      storage
    );
    if (parsed && typeof parsed === 'object') {
      return {
        weeklyRoutineCheckIn: Boolean(parsed.weeklyRoutineCheckIn),
        discoveryDigest: Boolean(parsed.discoveryDigest),
      };
    }
  } catch {}
  return {
    weeklyRoutineCheckIn: false,
    discoveryDigest: false,
  };
}

export function saveReminderPrefs(
  prefs: ReminderPreferences,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): ReminderPreferences {
  writeScopedJson(scope, REMINDER_PREFS_KEY, prefs, storage);
  return prefs;
}

export function saveLastViewedProductId(
  productId: string,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): void {
  writeScopedString(scope, LAST_VIEWED_KEY, productId, storage);
}

export function loadLastViewedProductId(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): string | null {
  return readScopedString(scope, LAST_VIEWED_KEY, storage);
}
