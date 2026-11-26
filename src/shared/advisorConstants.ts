import type { Product } from '../types';

export type FallbackReason = 'quota_exhausted' | 'timeout' | 'unavailable' | null;
export type AdvisorSource = 'gemini' | 'openrouter' | 'groq' | 'advisor_engine';

export const STANDARD_ADVISOR_TOPICS = [
  'general_clarify',
  'general_clarify_alt',
  'general_clarify_examples',
  'product_disambiguation',
  'product_need_name',
  'product_goal_clarify',
  'product_goal_followup',
  'product_suitability',
  'product_suitability_scan_clarify',
  'comparison',
  'clarify_shine',
  'facial_shine_clarify',
  'facial_shine_after_wash_explained',
  'facial_shine_after_wash_recs',
  'skin_shine_guidance',
  'hair_shine',
  'clarify_gaps',
  'eyebrow_gaps',
  'eyebrow_gaps_options',
  'scalp_gaps',
  'acne_clarify',
  'acne_inflamed',
  'acne_comedonal',
  'acne_balanced_guidance',
  'routine_clarify_skintype',
  'routine_oily_combo',
  'routine_dry_sensitive',
  'routine_active_dryness',
  'pigmentation',
  'dryness_barrier',
  'haircare',
  'hair_scalp_flaking',
  'haircare_strands',
  'haircare_guidance',
  'sunscreen',
  'ingredient_compatibility',
  'ingredient_education',
  'skin_narrow_down',
  'medical_safety',
  'consultation',
] as const;

export type StandardAdvisorTopic = (typeof STANDARD_ADVISOR_TOPICS)[number];
export const STANDARD_ADVISOR_TOPIC_SET = new Set<string>(STANDARD_ADVISOR_TOPICS);

export const VALID_PENDING_CLARIFICATIONS = [
  'general_subject',
  'product_disambiguation',
  'product_name',
  'product_goal',
  'shine_subject',
  'facial_shine_detail',
  'gaps_area',
  'acne_type',
  'routine_skintype',
  'hair_area',
  'shelf_item',
] as const;

export type NonNullPendingClarificationType = (typeof VALID_PENDING_CLARIFICATIONS)[number];
export type PendingClarificationType = NonNullPendingClarificationType | null;
export const VALID_PENDING_CLARIFICATION_SET = new Set<string>(VALID_PENDING_CLARIFICATIONS);

export function normalizePendingClarification(raw: unknown): PendingClarificationType {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return VALID_PENDING_CLARIFICATION_SET.has(trimmed)
    ? (trimmed as NonNullPendingClarificationType)
    : null;
}

export interface AdvisorTurn {
  role: 'user' | 'assistant';
  text: string;
  timestamp?: string;
  topic?: string;
  needsClarification?: boolean;
  pendingClarification?: PendingClarificationType;
  recommendedProductIds?: string[];
  source?: AdvisorSource;
}

export interface ShelfScanContextItem {
  name: string;
  brand: string;
  category: string;
  activeIngredient?: string;
  matchedProductId?: string;
}

export interface ShelfScanContext {
  detectedItems: ShelfScanContextItem[];
  routineGaps?: Array<{ gap: string; reason: string; urgency: string }>;
  diagnosisSummary?: string;
}

export interface AdvisorRecommendation {
  productId: string;
  rationale: string;
}

export type AdvisorSubject = 'skin' | 'hair' | 'product' | 'ingredient' | 'routine' | null;

export interface AdvisorConversationState {
  subject: AdvisorSubject;
  activeConcern: string | null;
  skinType: string;
  shineZone: 't_zone' | 'whole_face' | null;
  afterWashing: boolean;
  tightnessAfterWash: boolean;
  hasFlaking: boolean;
  hairArea: 'scalp' | 'strands' | null;
  acneType: 'comedonal' | 'inflamed' | null;
  gapArea: 'scalp' | 'eyebrows' | null;
  gapTiming: 'gradual' | 'recent' | null;
  resolvedProduct: Product | null;
  previousProduct: Product | null;
  candidateProduct: Product | null;
  detectedBrands: string[];
  outsideProductHint?: string;
  lastPendingClarification: PendingClarificationType;
  askedTopics: string[];
}

export function detectTextLanguage(text: string, fallback: 'en' | 'ar'): 'en' | 'ar' {
  const hasArabic = /[\u0600-\u06FF]/.test(text);
  const hasLatin = /[a-zA-Z]{3,}/.test(text);
  if (hasArabic) return 'ar';
  if (hasLatin) return 'en';
  return fallback;
}

export function normalizeForMatch(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ڤ/g, 'ف')
    .replace(/پ/g, 'ب')
    .replace(/گ/g, 'ك')
    .replace(/[^\p{L}\p{N}\s+-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
