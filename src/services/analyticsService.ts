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

const EVENTS_KEY = 'zawq_analytics_events_v1';
const OPT_OUT_KEY = 'zawq_analytics_opt_out_v1';
const REMINDER_PREFS_KEY = 'zawq_reminder_prefs_v1';
const LAST_VIEWED_KEY = 'zawq_last_viewed_product_v1';

export function isAnalyticsOptedOut(): boolean {
  try {
    return localStorage.getItem(OPT_OUT_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAnalyticsOptedOut(optedOut: boolean): void {
  try {
    localStorage.setItem(OPT_OUT_KEY, optedOut ? 'true' : 'false');
  } catch {}
}

export function trackEvent(type: AnalyticsEventType, category?: string): void {
  if (isAnalyticsOptedOut()) return;
  try {
    const raw = localStorage.getItem(EVENTS_KEY);
    const existing: AnalyticsEventRecord[] = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(existing) ? existing : [];
    const next: AnalyticsEventRecord[] = [
      {
        type,
        timestamp: new Date().toISOString(),
        ...(category ? { category } : {}),
      },
      ...safeList,
    ].slice(0, 200);
    localStorage.setItem(EVENTS_KEY, JSON.stringify(next));
  } catch {}
}

export function getAnalyticsSummary(): AnalyticsSummary {
  try {
    const raw = localStorage.getItem(EVENTS_KEY);
    const events: AnalyticsEventRecord[] = raw ? JSON.parse(raw) : [];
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

export function clearAnalyticsEvents(): void {
  try {
    localStorage.removeItem(EVENTS_KEY);
  } catch {}
}

export function loadReminderPrefs(): ReminderPreferences {
  try {
    const raw = localStorage.getItem(REMINDER_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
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

export function saveReminderPrefs(prefs: ReminderPreferences): ReminderPreferences {
  try {
    localStorage.setItem(REMINDER_PREFS_KEY, JSON.stringify(prefs));
  } catch {}
  return prefs;
}

export function saveLastViewedProductId(productId: string): void {
  try {
    localStorage.setItem(LAST_VIEWED_KEY, productId);
  } catch {}
}

export function loadLastViewedProductId(): string | null {
  try {
    return localStorage.getItem(LAST_VIEWED_KEY);
  } catch {
    return null;
  }
}
