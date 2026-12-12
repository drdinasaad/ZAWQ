import { Product } from '../../src/types';
import { normalizeAndValidateBarcode } from '../../src/shared/barcodeUtils';
import type {
  ShelfDetectionSource,
  ShelfItemExternalDiscovery,
  ShelfProductMatchType,
  ShelfVerificationStatus,
} from '../../src/shared/openBeautyFactsTypes';
import {
  evaluateShelfConfidencePolicy,
  findStrictCatalogMatch,
  isPlaceholderOrGenericLabel,
  MIN_SHELF_ITEM_CONFIDENCE_SCORE,
  normalizeIdentityText,
} from '../../src/shared/catalogMatcher';
import { parseQuotaOrRateLimitError } from '../advisorProviders';
import {
  createScanObfDiscoveryContext,
  discoverExternalProductWithObf,
  OpenBeautyFactsCache,
  OpenBeautyFactsSearchCache,
} from './openBeautyFactsService';
import {
  discoverExternalProductWithWebSearch,
  WebProductSearchCache,
  WebProductSearchRunner,
} from './webProductSearchService';

export { MIN_SHELF_ITEM_CONFIDENCE_SCORE };
export const DEFAULT_GEMINI_VISION_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_VISION_MODEL = 'gemini-3.5-flash-lite';

const DEPRECATED_OR_UNSUPPORTED_VISION_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

const PLACEHOLDER_API_KEYS = new Set([
  'my_gemini_api_key',
  'your_gemini_api_key',
  'change_me',
  'undefined',
  'null',
]);

export type ShelfScanAiErrorCode =
  | 'GEMINI_API_KEY_MISSING'
  | 'AI_AUTH_ERROR'
  | 'AI_MODEL_UNAVAILABLE'
  | 'AI_QUOTA_EXCEEDED'
  | 'AI_SERVICE_UNAVAILABLE'
  | 'AI_TIMEOUT'
  | 'AI_NETWORK_ERROR'
  | 'AI_SAFETY_BLOCKED'
  | 'AI_INVALID_RESPONSE'
  | 'AI_SERVICE_ERROR';

export interface ClassifiedShelfAiError {
  httpStatus: number;
  errorCode: ShelfScanAiErrorCode;
  messageEn: string;
  messageAr: string;
  retryable: boolean;
  isQuota: boolean;
  retryAfterSeconds?: number;
  safeDetail: string;
}

export function resolveConfiguredGeminiApiKey(
  rawKey: unknown = process.env.GEMINI_API_KEY
): string {
  if (typeof rawKey !== 'string') return '';
  const trimmed = rawKey.trim();
  if (!trimmed) return '';
  if (PLACEHOLDER_API_KEYS.has(trimmed.toLowerCase())) {
    return '';
  }
  return trimmed;
}

export function resolveShelfVisionModel(overrideModel?: string): {
  ok: boolean;
  model: string;
  reason?: string;
} {
  const candidateRaw =
    overrideModel !== undefined
      ? overrideModel
      : process.env.GEMINI_VISION_MODEL ?? process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_VISION_MODEL;
  const trimmed = typeof candidateRaw === 'string' ? candidateRaw.trim() : '';

  if (!trimmed) {
    return {
      ok: false,
      model: '',
      reason: 'empty_model_name',
    };
  }

  const normalized = trimmed.replace(/^models\//i, '');
  if (DEPRECATED_OR_UNSUPPORTED_VISION_MODELS.has(normalized.toLowerCase())) {
    return {
      ok: false,
      model: normalized,
      reason: `deprecated_model:${normalized}`,
    };
  }

  if (!/^[a-z0-9._-]{3,80}$/i.test(normalized)) {
    return {
      ok: false,
      model: normalized.slice(0, 80),
      reason: 'invalid_model_identifier',
    };
  }

  return {
    ok: true,
    model: normalized,
  };
}

/**
 * Bounded candidate execution plan for transient 503 high-demand vision failures:
 * - Normal order: 2 attempts on primaryModel, then 2 attempts on FALLBACK_GEMINI_VISION_MODEL
 * - During active primary transient-demand cooldown (`preferFallbackFirst = true`):
 *   2 attempts on FALLBACK_GEMINI_VISION_MODEL first, then 1 attempt on primaryModel
 * Non-transient errors (429 quota, 401/403 auth, 404, safety block, invalid response, timeout)
 * short-circuit immediately on attempt 1 without retries.
 */
export function buildShelfVisionCandidateModels(
  primaryModel: string,
  allowFallback = true,
  preferFallbackFirst = false
): string[] {
  const cleanPrimary = typeof primaryModel === 'string' ? primaryModel.trim() : '';
  if (!cleanPrimary) return [];
  if (allowFallback && cleanPrimary !== FALLBACK_GEMINI_VISION_MODEL) {
    return preferFallbackFirst
      ? [FALLBACK_GEMINI_VISION_MODEL, FALLBACK_GEMINI_VISION_MODEL, cleanPrimary]
      : [cleanPrimary, cleanPrimary, FALLBACK_GEMINI_VISION_MODEL, FALLBACK_GEMINI_VISION_MODEL];
  }
  return [cleanPrimary, cleanPrimary];
}

export function isTransientVisionDemandError(err: unknown): boolean {
  if (err instanceof ShelfScanTaggedError) {
    return false;
  }
  const errObj = err as { name?: unknown; code?: unknown } | null;
  if (errObj?.name === 'AbortError' || errObj?.code === 'DEADLINE_EXCEEDED') {
    return false;
  }
  return parseQuotaOrRateLimitError(err).isTransientDemand;
}

export function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) {
    if (signal.aborted) {
      const err = new Error('Shelf vision analysis request timed out');
      err.name = 'AbortError';
      return Promise.reject(err);
    }
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      const err = new Error('Shelf vision analysis request timed out');
      err.name = 'AbortError';
      reject(err);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error('Shelf vision analysis request timed out');
      err.name = 'AbortError';
      reject(err);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function sanitizeDiagnosticSummary(raw: unknown, maxLen = 180): string {
  const text =
    raw instanceof Error
      ? `${raw.name}: ${raw.message}`
      : typeof raw === 'object' && raw !== null
      ? (() => {
          try {
            return JSON.stringify(raw);
          } catch {
            return String(raw);
          }
        })()
      : String(raw || '');

  return text
    .replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\r\n\s]+/gi, '[IMAGE_DATA_REDACTED]')
    .replace(/AIza[0-9A-Za-z_-]{12,}/g, '[API_KEY_REDACTED]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/\b(sk|or|gsk)_[A-Za-z0-9_-]{8,}\b/gi, '[SECRET_REDACTED]')
    .replace(/(api[_-]?key|token|secret)\s*[:=]\s*["']?[^\s"',}]+/gi, '$1=[REDACTED]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export class ShelfScanTaggedError extends Error {
  public readonly code: ShelfScanAiErrorCode;

  constructor(code: ShelfScanAiErrorCode, message: string) {
    super(message);
    this.name = 'ShelfScanTaggedError';
    this.code = code;
  }
}

export function classifyShelfScanError(
  err: unknown,
  opts: { timedOut?: boolean } = {}
): ClassifiedShelfAiError {
  if (err instanceof ShelfScanTaggedError) {
    if (err.code === 'AI_SAFETY_BLOCKED') {
      return {
        httpStatus: 422,
        errorCode: 'AI_SAFETY_BLOCKED',
        messageEn:
          'This photo could not be analyzed by safety filters. Please upload a clearer photo focused only on skincare bottles.',
        messageAr:
          'تعذر تحليل هذه الصورة بسبب فلاتر الأمان. يرجى التقاط أو رفع صورة أوضح لعبوات العناية بالبشرة فقط.',
        retryable: false,
        isQuota: false,
        safeDetail: sanitizeDiagnosticSummary(err.message),
      };
    }
    if (err.code === 'AI_INVALID_RESPONSE') {
      return {
        httpStatus: 502,
        errorCode: 'AI_INVALID_RESPONSE',
        messageEn:
          'The vision model returned an unreadable analysis format. Please try again with a clearer shelf photo.',
        messageAr:
          'أرجع نموذج تحليل الصور صيغة غير قابلة للقراءة. يرجى المحاولة مرة أخرى بصورة أوضح.',
        retryable: true,
        isQuota: false,
        safeDetail: sanitizeDiagnosticSummary(err.message),
      };
    }
    if (err.code === 'AI_MODEL_UNAVAILABLE') {
      return {
        httpStatus: 502,
        errorCode: 'AI_MODEL_UNAVAILABLE',
        messageEn:
          'The configured vision AI model is currently unavailable or unsupported. Please try again later or add products manually.',
        messageAr:
          'نموذج تحليل الصور المفعّل غير متاح أو غير مدعوم حالياً. يمكنكِ المحاولة لاحقاً أو إضافة المنتجات يدوياً.',
        retryable: false,
        isQuota: false,
        safeDetail: sanitizeDiagnosticSummary(err.message),
      };
    }
  }

  const errObj = err as { status?: unknown; code?: unknown; name?: unknown; message?: unknown; cause?: unknown } | null;
  const errName = typeof errObj?.name === 'string' ? errObj.name : '';
  const errCode = typeof errObj?.code === 'string' ? errObj.code : '';
  const causeCode =
    errObj?.cause && typeof errObj.cause === 'object' && 'code' in errObj.cause
      ? String((errObj.cause as { code?: unknown }).code || '')
      : '';
  const rawMessage = typeof errObj?.message === 'string' ? errObj.message : String(err || '');
  const combined = `${errName} ${errCode} ${causeCode} ${rawMessage}`;
  const quotaParsed = parseQuotaOrRateLimitError(err);
  const statusCode = quotaParsed.statusCode;

  if (
    opts.timedOut ||
    errName === 'AbortError' ||
    errCode === 'DEADLINE_EXCEEDED' ||
    errCode === 'ETIMEDOUT' ||
    /\b(timeout|timed out|aborted|DEADLINE_EXCEEDED)\b/i.test(combined)
  ) {
    return {
      httpStatus: 504,
      errorCode: 'AI_TIMEOUT',
      messageEn:
        'Vision AI analysis timed out while inspecting the photo. Please retry or upload a smaller, well-lit image.',
      messageAr:
        'انتهت مهلة تحليل الصورة بالذكاء الاصطناعي. يرجى إعادة المحاولة أو رفع صورة بإضاءة أوضح وحجم أصغر.',
      retryable: true,
      isQuota: false,
      safeDetail: sanitizeDiagnosticSummary(combined),
    };
  }

  if (quotaParsed.isQuota) {
    return {
      httpStatus: 429,
      errorCode: 'AI_QUOTA_EXCEEDED',
      messageEn:
        'AI vision capacity is temporarily rate-limited. Please wait a moment and try again, or add your items manually.',
      messageAr:
        'تم بلوغ الحد المؤقت لطلبات تحليل الصور بالذكاء الاصطناعي. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.',
      retryable: true,
      isQuota: true,
      retryAfterSeconds: quotaParsed.retrySeconds,
      safeDetail: quotaParsed.safeSummary,
    };
  }

  if (quotaParsed.isTransientDemand) {
    return {
      httpStatus: 503,
      errorCode: 'AI_SERVICE_UNAVAILABLE',
      messageEn:
        'The AI vision service is experiencing temporary high demand. Please wait a few seconds and try again, or add products manually.',
      messageAr:
        'تشهد خدمة تحليل الصور بالذكاء الاصطناعي ضغطاً مؤقتاً حالياً. يرجى الانتظار بضع ثوانٍ ثم المحاولة مرة أخرى، أو إضافة المنتجات يدوياً.',
      retryable: true,
      isQuota: false,
      retryAfterSeconds: 10,
      safeDetail: quotaParsed.safeSummary || sanitizeDiagnosticSummary(combined),
    };
  }

  if (
    statusCode === 404 ||
    /\bNOT_FOUND\b/i.test(combined) ||
    /models\/[^\s]+.*(not found|not supported|does not exist)|unsupported model|invalid model/i.test(
      combined
    )
  ) {
    return {
      httpStatus: 502,
      errorCode: 'AI_MODEL_UNAVAILABLE',
      messageEn:
        'The configured vision AI model is unavailable or unsupported. Please try again later or add products manually.',
      messageAr:
        'نموذج تحليل الصور المفعّل غير متاح أو غير مدعوم حالياً. يرجى المحاولة لاحقاً أو إضافة المنتجات يدوياً.',
      retryable: false,
      isQuota: false,
      safeDetail: sanitizeDiagnosticSummary(combined),
    };
  }

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    /\b(PERMISSION_DENIED|UNAUTHENTICATED|API_KEY_INVALID)\b/i.test(combined) ||
    /api[_\s-]?key.*(invalid|expired|missing|denied|unauthorized)/i.test(combined)
  ) {
    return {
      httpStatus: 502,
      errorCode: 'AI_AUTH_ERROR',
      messageEn:
        'Vision AI authentication failed on the server. Please try again later or add products directly in your Library.',
      messageAr:
        'تعذر التحقق من صلاحية خدمة تحليل الصور على الخادم. يرجى المحاولة لاحقاً أو إضافة المنتجات مباشرة من المكتبة.',
      retryable: false,
      isQuota: false,
      safeDetail: sanitizeDiagnosticSummary(combined),
    };
  }

  if (
    ['ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'].includes(
      errCode
    ) ||
    ['ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'].includes(
      causeCode
    ) ||
    /fetch failed|network\s*error|socket hang up|getaddrinfo|connection refused/i.test(combined)
  ) {
    return {
      httpStatus: 503,
      errorCode: 'AI_NETWORK_ERROR',
      messageEn:
        'Could not reach the Vision AI upstream service due to a temporary network issue. Please try again shortly.',
      messageAr:
        'تعذر الاتصال بخدمة تحليل الصور حالياً بسبب مشكلة مؤقتة في الشبكة. يرجى المحاولة مرة أخرى بعد قليل.',
      retryable: true,
      isQuota: false,
      safeDetail: sanitizeDiagnosticSummary(combined),
    };
  }

  if (err instanceof SyntaxError) {
    return {
      httpStatus: 502,
      errorCode: 'AI_INVALID_RESPONSE',
      messageEn:
        'The vision model returned a malformed response. Please try again with a clearer shelf photo.',
      messageAr:
        'أرجع نموذج تحليل الصور استجابة غير صالحة. يرجى المحاولة مرة أخرى بصورة أوضح.',
      retryable: true,
      isQuota: false,
      safeDetail: sanitizeDiagnosticSummary(combined),
    };
  }

  return {
    httpStatus: 502,
    errorCode: 'AI_SERVICE_ERROR',
    messageEn: 'AI shelf image analysis could not be completed right now. Please try again shortly.',
    messageAr: 'تعذر إتمام تحليل صورة الرف بالذكاء الاصطناعي حالياً. يرجى المحاولة بعد قليل.',
    retryable: true,
    isQuota: false,
    safeDetail: quotaParsed.safeSummary || sanitizeDiagnosticSummary(combined),
  };
}

export type ShelfScanAnalysisStatus = 'MATCHES_FOUND' | 'NO_MATCHES' | 'PARTIAL_MATCHES';

const VALID_ANALYSIS_STATUSES = new Set<ShelfScanAnalysisStatus>([
  'MATCHES_FOUND',
  'NO_MATCHES',
  'PARTIAL_MATCHES',
]);

export interface SanitizedShelfDetectedItem {
  name: string;
  brand: string;
  category: string;
  variant?: string;
  size?: string;
  activeIngredient?: string;
  barcode?: string;
  normalizedBarcode?: string;
  confidence?: 'high' | 'medium';
  confidenceScore: number;
  detectionSource: ShelfDetectionSource;
  verificationStatus: ShelfVerificationStatus;
  inCatalog: boolean;
  matchedProductId?: string;
  matchType: ShelfProductMatchType;
  externalDiscovery?: ShelfItemExternalDiscovery;
}

const GENERIC_PRODUCT_TYPE_WORDS = new Set([
  'skin',
  'skincare',
  'face',
  'facial',
  'eye',
  'eyes',
  'body',
  'hand',
  'hands',
  'foot',
  'lip',
  'lips',
  'hair',
  'scalp',
  'sun',
  'daily',
  'night',
  'day',
  'anti',
  'aging',
  'age',
  'repair',
  'repairing',
  'brightening',
  'whitening',
  'hydrating',
  'moisturizing',
  'moisturising',
  'soothing',
  'calming',
  'purifying',
  'care',
  'cream',
  'creme',
  'gel',
  'lotion',
  'serum',
  'cleanser',
  'wash',
  'toner',
  'mist',
  'balm',
  'baume',
  'oil',
  'mask',
  'scrub',
  'peel',
  'fluid',
  'emulsion',
  'essence',
  'treatment',
  'solution',
  'foam',
  'bar',
  'soap',
  'sunscreen',
  'sunblock',
  'ointment',
  'moisturizer',
  'كريم',
  'غسول',
  'سيروم',
  'لوشن',
  'مرطب',
  'جل',
  'واقي',
  'شمس',
  'للبشرة',
  'للوجه',
]);

/**
 * When Gemini puts only a generic descriptor in `name` (e.g. "Face Cream") and places
 * the distinctive product line name in `variant`, promote the distinctive `variant` token
 * into `name` so downstream catalog/OBF/web matching and UI preserve full identity.
 */
export function promoteGenericNameWithVariant(rawName: string, rawVariant?: string): string {
  const cleanName = rawName.trim();
  const cleanVariant = typeof rawVariant === 'string' ? rawVariant.trim() : '';
  if (!cleanName || !cleanVariant || isPlaceholderOrGenericLabel(cleanVariant)) {
    return cleanName;
  }

  const nameTokens = normalizeIdentityText(cleanName).split(' ').filter(Boolean);
  if (nameTokens.length === 0) return cleanName;
  const isPurelyGenericType = nameTokens.every((t) => GENERIC_PRODUCT_TYPE_WORDS.has(t));
  if (!isPurelyGenericType) {
    return cleanName;
  }

  const variantNorm = normalizeIdentityText(cleanVariant);
  if (!variantNorm || normalizeIdentityText(cleanName).includes(variantNorm)) {
    return cleanName;
  }
  const hasDistinctiveLetters = /[a-z\u0600-\u06ff]{2,}/i.test(cleanVariant);
  const variantTokens = variantNorm.split(' ').filter(Boolean);
  const hasNonGenericVariantToken = variantTokens.some((t) => !GENERIC_PRODUCT_TYPE_WORDS.has(t));
  if (!hasDistinctiveLetters || !hasNonGenericVariantToken) {
    return cleanName;
  }

  return `${cleanVariant} ${cleanName}`.slice(0, 120);
}

export interface SanitizedShelfScanResponsePayload {
  analysisStatus: ShelfScanAnalysisStatus;
  detectedItems: SanitizedShelfDetectedItem[];
  products: SanitizedShelfDetectedItem[];
  /**
   * Total count of distinct physical objects visible in the photo that could not be
   * reliably identified (either below confidence threshold or omitted/unreadable).
   * Never double-counts objects represented in both item-level array and summary counts,
   * and never derives a count from `unidentifiedNotes.length`.
   */
  unidentifiedCount: number;
  unidentifiedNotes?: string[];
  routineGaps: Array<{
    gap: string;
    reason: string;
    urgency: 'High' | 'Medium';
  }>;
  diagnosisSummary: string;
  recommendedProductIds: string[];
}

function validateOptionalNonNegativeInt(
  raw: unknown,
  fieldName: string,
  maxVal = 50
): number | undefined {
  if (raw === undefined) return undefined;
  if (
    typeof raw !== 'number' ||
    !Number.isFinite(raw) ||
    !Number.isInteger(raw) ||
    raw < 0 ||
    raw > maxVal
  ) {
    throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', `invalid_${fieldName}`);
  }
  return raw;
}

export function parseAndSanitizeShelfModelOutput(
  aiResponse: {
    text?: string;
    promptFeedback?: { blockReason?: unknown };
    candidates?: Array<{ finishReason?: unknown }>;
  } | null | undefined,
  trustedCatalogMap: ReadonlyMap<string, Product>,
  language: 'en' | 'ar' = 'en'
): SanitizedShelfScanResponsePayload {
  const blockReason = aiResponse?.promptFeedback?.blockReason;
  const finishReason = aiResponse?.candidates?.[0]?.finishReason;
  if (blockReason || finishReason === 'SAFETY') {
    throw new ShelfScanTaggedError(
      'AI_SAFETY_BLOCKED',
      `safety_blocked:${String(blockReason || finishReason)}`
    );
  }

  const rawText = typeof aiResponse?.text === 'string' ? aiResponse.text : '';
  const cleanedText = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();

  if (!cleanedText) {
    throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'empty_model_response');
  }

  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(cleanedText);
  } catch {
    const firstBrace = cleanedText.indexOf('{');
    const lastBrace = cleanedText.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        rawParsed = JSON.parse(cleanedText.slice(firstBrace, lastBrace + 1));
      } catch {
        throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'malformed_json_response');
      }
    } else {
      throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'non_json_response');
    }
  }

  if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
    throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'non_object_json_response');
  }

  const parsed = rawParsed as Record<string, unknown>;
  const hasDetectedKey = Object.prototype.hasOwnProperty.call(parsed, 'detectedItems');
  const hasProductsKey = Object.prototype.hasOwnProperty.call(parsed, 'products');
  const hasStatusKey = Object.prototype.hasOwnProperty.call(parsed, 'analysisStatus');

  if (hasStatusKey) {
    if (
      typeof parsed.analysisStatus !== 'string' ||
      !VALID_ANALYSIS_STATUSES.has(parsed.analysisStatus as ShelfScanAnalysisStatus)
    ) {
      throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'invalid_analysis_status');
    }
  }

  // Validate shared optional field types strictly before branching
  if (parsed.routineGaps !== undefined && !Array.isArray(parsed.routineGaps)) {
    throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'invalid_routine_gaps_type');
  }
  if (parsed.recommendedProductIds !== undefined && !Array.isArray(parsed.recommendedProductIds)) {
    throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'invalid_recommended_ids_type');
  }
  if (parsed.unidentifiedNotes !== undefined && !Array.isArray(parsed.unidentifiedNotes)) {
    throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'invalid_unidentified_notes_type');
  }
  if (parsed.diagnosisSummary !== undefined && typeof parsed.diagnosisSummary !== 'string') {
    throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'invalid_diagnosis_summary_type');
  }

  const parsedUnidentifiedCount = validateOptionalNonNegativeInt(
    parsed.unidentifiedCount,
    'unidentifiedCount'
  );
  const parsedAdditionalUnidentifiedCount = validateOptionalNonNegativeInt(
    parsed.additionalUnidentifiedCount,
    'additionalUnidentifiedCount'
  );

  // Documented explicit backward-compatibility NO_MATCHES alias:
  // `{ products: [] }` (strictly an empty array, with `detectedItems` omitted and
  // `analysisStatus` either omitted or `'NO_MATCHES'`) is safe because it explicitly declares
  // zero detected products without inventing items or accepting arbitrary partial objects
  // such as `{ routineGaps: [] }` or `{ diagnosisSummary: "..." }`.
  const isLegacyEmptyProductsCompat =
    !hasDetectedKey &&
    hasProductsKey &&
    Array.isArray(parsed.products) &&
    parsed.products.length === 0 &&
    (parsed.analysisStatus === undefined || parsed.analysisStatus === 'NO_MATCHES');

  let declaredStatus: ShelfScanAnalysisStatus;
  let rawItemsSource: unknown[];

  if (isLegacyEmptyProductsCompat) {
    declaredStatus = 'NO_MATCHES';
    rawItemsSource = [];
  } else {
    if (!hasStatusKey) {
      throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'missing_analysis_status');
    }
    if (!hasDetectedKey || !Array.isArray(parsed.detectedItems)) {
      throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'missing_or_invalid_detected_items');
    }
    declaredStatus = parsed.analysisStatus as ShelfScanAnalysisStatus;
    rawItemsSource = parsed.detectedItems as unknown[];
  }

  // Cross-field contradiction checks on empty arrays
  if (declaredStatus === 'MATCHES_FOUND' && rawItemsSource.length === 0) {
    throw new ShelfScanTaggedError(
      'AI_INVALID_RESPONSE',
      'contradictory_matches_found_empty_items'
    );
  }
  if (declaredStatus === 'PARTIAL_MATCHES' && rawItemsSource.length === 0) {
    throw new ShelfScanTaggedError(
      'AI_INVALID_RESPONSE',
      'contradictory_partial_matches_empty_items'
    );
  }

  const safeRecommendedIds = Array.isArray(parsed.recommendedProductIds)
    ? parsed.recommendedProductIds
        .filter((id: unknown): id is string => typeof id === 'string' && trustedCatalogMap.has(id))
        .slice(0, 4)
    : [];

  let filteredLowConfidenceCount = 0;
  const safeDetectedItems: SanitizedShelfDetectedItem[] = [];

  for (const rawItem of rawItemsSource) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      continue;
    }
    const item = rawItem as Record<string, unknown>;
    const rawName = typeof item.name === 'string' ? item.name.trim() : '';
    const rawBrand = typeof item.brand === 'string' ? item.brand.trim() : '';

    if (!rawName && !rawBrand) {
      continue;
    }

    const confidenceCheck = evaluateShelfConfidencePolicy(
      item.confidenceScore,
      item.confidence,
      item.recognized
    );
    const isUnknownPlaceholder = isPlaceholderOrGenericLabel(rawName);

    if (!confidenceCheck.validForRecognition || isUnknownPlaceholder) {
      filteredLowConfidenceCount += 1;
      continue;
    }

    const rawVariant =
      typeof item.variant === 'string' &&
      item.variant.trim() &&
      !isPlaceholderOrGenericLabel(item.variant)
        ? item.variant.trim().slice(0, 60)
        : undefined;
    const sanitizedName = promoteGenericNameWithVariant(rawName, rawVariant).slice(0, 120);
    const sanitizedBrand = !isPlaceholderOrGenericLabel(rawBrand)
      ? rawBrand.slice(0, 80)
      : 'Unknown Brand';
    const sanitizedCategory =
      typeof item.category === 'string' && item.category.trim()
        ? item.category.trim().slice(0, 60)
        : 'Skincare';
    const sanitizedVariant = rawVariant;
    const sanitizedSize =
      typeof item.size === 'string' && item.size.trim()
        ? item.size.trim().slice(0, 40)
        : undefined;
    const rawBarcode =
      typeof item.barcode === 'string' && item.barcode.trim()
        ? item.barcode.trim().slice(0, 32)
        : typeof item.gtin === 'string' && item.gtin.trim()
        ? item.gtin.trim().slice(0, 32)
        : undefined;
    const barcodeValidation = rawBarcode
      ? normalizeAndValidateBarcode(rawBarcode)
      : { valid: false as const };
    const validatedNormalizedBarcode =
      barcodeValidation.valid && barcodeValidation.normalizedBarcode
        ? barcodeValidation.normalizedBarcode
        : undefined;

    // Strict catalog verification: treats item.matchedProductId ONLY as an untrusted hint.
    // Missing brand, weak overlap, variant/size conflict, or ambiguity stays unmatched.
    const matchedCatalogProd = findStrictCatalogMatch(
      {
        name: sanitizedName,
        brand: sanitizedBrand,
        variant: sanitizedVariant,
        size: sanitizedSize,
        matchedProductId: item.matchedProductId,
      },
      trustedCatalogMap
    );

    safeDetectedItems.push({
      name: sanitizedName,
      brand: sanitizedBrand,
      category: sanitizedCategory,
      ...(sanitizedVariant ? { variant: sanitizedVariant } : {}),
      ...(sanitizedSize ? { size: sanitizedSize } : {}),
      ...(typeof item.activeIngredient === 'string' && item.activeIngredient.trim()
        ? { activeIngredient: item.activeIngredient.trim().slice(0, 100) }
        : {}),
      ...(rawBarcode ? { barcode: rawBarcode } : {}),
      ...(validatedNormalizedBarcode ? { normalizedBarcode: validatedNormalizedBarcode } : {}),
      confidence: confidenceCheck.normalizedLabel,
      confidenceScore: confidenceCheck.normalizedScore!,
      detectionSource: 'image_ocr',
      verificationStatus: matchedCatalogProd ? 'verified_catalog' : 'unverified_visual_detection',
      inCatalog: Boolean(matchedCatalogProd),
      ...(matchedCatalogProd ? { matchedProductId: matchedCatalogProd.id } : {}),
      matchType: matchedCatalogProd ? 'catalog_match' : 'recognized_not_in_catalog',
    });

    if (safeDetectedItems.length >= 15) {
      break;
    }
  }

  // Contradiction: model explicitly declared NO_MATCHES yet also emitted trusted catalog items.
  // NOTE: When Gemini mistakenly emits `analysisStatus: "NO_MATCHES"` solely because a clearly read
  // non-catalog product is absent from ZAWQ's catalog, preserve the extracted item and normalize
  // `analysisStatus` below instead of throwing or erasing the detection.
  if (declaredStatus === 'NO_MATCHES' && safeDetectedItems.some((item) => item.inCatalog)) {
    throw new ShelfScanTaggedError(
      'AI_INVALID_RESPONSE',
      'contradictory_no_matches_with_detected_items'
    );
  }

  const safeUnidentifiedNotes = Array.isArray(parsed.unidentifiedNotes)
    ? parsed.unidentifiedNotes
        .filter((n: unknown): n is string => typeof n === 'string' && n.trim().length > 0)
        .map((n) => n.trim().slice(0, 160))
        .slice(0, 6)
    : [];

  // Physical unidentified object counting rule (prevents double counting & never reads count from notes):
  // 1. If `additionalUnidentifiedCount` is supplied, by schema it represents objects NOT in `detectedItems`,
  //    so total unidentified physical objects = additionalUnidentifiedCount + filteredLowConfidenceCount
  //    (respecting Math.max with legacy `unidentifiedCount` if provided so already-inclusive totals don't double-add).
  // 2. If only legacy `unidentifiedCount` is supplied, treat it as total unidentified objects on the shelf
  //    and take Math.max(parsedUnidentifiedCount, filteredLowConfidenceCount) so filtered items in `detectedItems`
  //    are NEVER double-counted on top of a total count.
  const unidentifiedCount = Math.min(
    50,
    parsedAdditionalUnidentifiedCount !== undefined
      ? Math.max(
          parsedAdditionalUnidentifiedCount + filteredLowConfidenceCount,
          parsedUnidentifiedCount ?? 0
        )
      : Math.max(parsedUnidentifiedCount ?? 0, filteredLowConfidenceCount)
  );

  // Contradiction: model explicitly declared PARTIAL_MATCHES with recognized items yet 0 unidentified objects
  if (declaredStatus === 'PARTIAL_MATCHES' && safeDetectedItems.length > 0 && unidentifiedCount === 0) {
    throw new ShelfScanTaggedError(
      'AI_INVALID_RESPONSE',
      'contradictory_partial_matches_zero_unidentified'
    );
  }

  let analysisStatus: ShelfScanAnalysisStatus;
  if (safeDetectedItems.length === 0) {
    analysisStatus = 'NO_MATCHES';
  } else if (unidentifiedCount > 0) {
    analysisStatus = 'PARTIAL_MATCHES';
  } else {
    analysisStatus = 'MATCHES_FOUND';
  }

  const safeRoutineGaps = Array.isArray(parsed.routineGaps)
    ? parsed.routineGaps
        .filter(
          (g: unknown): g is Record<string, unknown> =>
            Boolean(g && typeof g === 'object' && !Array.isArray(g))
        )
        .map((g) => ({
          gap: typeof g.gap === 'string' ? g.gap.trim().slice(0, 140) : '',
          reason: typeof g.reason === 'string' ? g.reason.trim().slice(0, 320) : '',
          urgency: (g.urgency === 'High' ? 'High' : 'Medium') as 'High' | 'Medium',
        }))
        .filter((g) => g.gap.length > 0 || g.reason.length > 0)
        .slice(0, 8)
    : [];

  const rawSummary =
    typeof parsed.diagnosisSummary === 'string' ? parsed.diagnosisSummary.trim().slice(0, 1200) : '';
  const defaultNoMatchSummary =
    language === 'ar'
      ? 'لم نتمكن من التعرّف على منتجات معروفة في الصورة.'
      : "We couldn't identify known products in this photo.";

  return {
    analysisStatus,
    detectedItems: safeDetectedItems,
    products: safeDetectedItems,
    unidentifiedCount,
    ...(safeUnidentifiedNotes.length > 0 ? { unidentifiedNotes: safeUnidentifiedNotes } : {}),
    routineGaps: safeRoutineGaps,
    diagnosisSummary:
      rawSummary || (analysisStatus === 'NO_MATCHES' ? defaultNoMatchSummary : ''),
    recommendedProductIds: safeRecommendedIds,
  };
}

export interface ShelfExternalDiscoveryDeps {
  fetchImpl?: typeof fetch;
  cache?: OpenBeautyFactsCache | null;
  searchCache?: OpenBeautyFactsSearchCache | null;
  now?: () => number;
  userAgent?: string;
  timeoutMs?: number;
  baseUrl?: string;
  signal?: AbortSignal;
  maxLookups?: number;
  obfEnabled?: boolean;
  webSearchEnabled?: boolean;
  webSearchRunner?: WebProductSearchRunner | null;
  webSearchCache?: WebProductSearchCache | null;
  webSearchTimeoutMs?: number;
  maxWebSearches?: number;
}

export async function enrichShelfItemsWithOpenBeautyFacts(
  payload: SanitizedShelfScanResponsePayload,
  deps: ShelfExternalDiscoveryDeps = {}
): Promise<SanitizedShelfScanResponsePayload> {
  if (!payload || !Array.isArray(payload.detectedItems) || payload.detectedItems.length === 0) {
    return payload;
  }

  const hasNonCatalogItems = payload.detectedItems.some(
    (item) => !item.inCatalog && item.matchType !== 'catalog_match'
  );
  if (!hasNonCatalogItems) {
    return payload;
  }

  const runObf = deps.obfEnabled !== false;
  const runWebSearch = Boolean(deps.webSearchEnabled && deps.webSearchRunner);
  if (!runObf && !runWebSearch) {
    return payload;
  }

  const ctx = createScanObfDiscoveryContext({
    fetchImpl: deps.fetchImpl,
    cache: deps.cache,
    searchCache: deps.searchCache,
    now: deps.now,
    userAgent: deps.userAgent,
    timeoutMs: deps.timeoutMs,
    baseUrl: deps.baseUrl,
    signal: deps.signal,
    maxLookups: deps.maxLookups,
  });

  const maxWebSearches =
    typeof deps.maxWebSearches === 'number' && deps.maxWebSearches > 0
      ? deps.maxWebSearches
      : 4;
  let webSearchesUsed = 0;

  const enrichedItems: SanitizedShelfDetectedItem[] = [];
  for (const item of payload.detectedItems) {
    if (item.inCatalog || item.matchType === 'catalog_match') {
      enrichedItems.push({
        ...item,
        detectionSource: 'image_ocr',
        verificationStatus: 'verified_catalog',
      });
      continue;
    }

    let finalMatchType: ShelfProductMatchType = 'recognized_not_in_catalog';
    let finalVerificationStatus: ShelfVerificationStatus = 'unverified_visual_detection';
    let finalDiscovery: ShelfItemExternalDiscovery | undefined;

    if (runObf) {
      try {
        const discovery = await discoverExternalProductWithObf(
          {
            name: item.name,
            brand: item.brand,
            variant: item.variant,
            size: item.size,
            activeIngredient: item.activeIngredient,
            barcode: item.barcode,
            normalizedBarcode: item.normalizedBarcode,
          },
          ctx
        );
        finalMatchType = discovery.matchType;
        finalDiscovery = discovery.externalDiscovery;
        if (discovery.matchType === 'external_match') {
          finalVerificationStatus = 'verified_external_database';
        } else if (discovery.matchType === 'external_candidate') {
          finalVerificationStatus = 'external_candidate_pending';
        }
      } catch {
        finalMatchType = 'recognized_not_in_catalog';
        finalVerificationStatus = 'unverified_visual_detection';
      }
    }

    // Fallback to web search ONLY when ZAWQ catalog & Open Beauty Facts did not yield a match or candidate
    if (
      finalMatchType === 'recognized_not_in_catalog' &&
      runWebSearch &&
      deps.webSearchRunner &&
      !deps.signal?.aborted &&
      webSearchesUsed < maxWebSearches
    ) {
      webSearchesUsed += 1;
      try {
        const webDiscovery = await discoverExternalProductWithWebSearch(
          {
            name: item.name,
            brand: item.brand,
            variant: item.variant,
            size: item.size,
            activeIngredient: item.activeIngredient,
            barcode: item.barcode,
            normalizedBarcode: item.normalizedBarcode,
          },
          {
            runner: deps.webSearchRunner,
            cache: deps.webSearchCache,
            now: deps.now,
            timeoutMs: deps.webSearchTimeoutMs,
            signal: deps.signal,
            priorObfAttempted: runObf,
          }
        );

        finalMatchType = webDiscovery.matchType;
        finalDiscovery = webDiscovery.externalDiscovery;
        if (webDiscovery.matchType === 'external_candidate') {
          finalVerificationStatus = 'external_candidate_pending';
        } else {
          finalVerificationStatus = 'unverified_visual_detection';
        }
      } catch {
        // Keep visual OCR recognition intact if web search fails unexpectedly
      }
    }

    enrichedItems.push({
      ...item,
      detectionSource: 'image_ocr',
      verificationStatus: finalVerificationStatus,
      inCatalog: false,
      matchedProductId: undefined,
      matchType: finalMatchType,
      ...(finalDiscovery ? { externalDiscovery: finalDiscovery } : {}),
    });
  }

  return {
    ...payload,
    detectedItems: enrichedItems,
    products: enrichedItems,
  };
}

export const enrichShelfItemsWithExternalDiscovery = enrichShelfItemsWithOpenBeautyFacts;

export function logShelfScanDiagnostic(params: {
  level: 'info' | 'warn';
  event: string;
  model: string;
  mimeType: string;
  approxBytes: number;
  latencyMs: number;
  errorCode?: ShelfScanAiErrorCode;
  httpStatus?: number;
  detail?: string;
}): void {
  const safeDetail = params.detail ? sanitizeDiagnosticSummary(params.detail, 140) : '';
  const line = [
    `[AI] /api/ai/scan-shelf`,
    `event=${params.event}`,
    `model=${params.model || 'none'}`,
    `mime=${params.mimeType}`,
    `bytes=${params.approxBytes}`,
    `latencyMs=${Math.max(0, Math.round(params.latencyMs))}`,
    params.httpStatus ? `status=${params.httpStatus}` : '',
    params.errorCode ? `errorCode=${params.errorCode}` : '',
    safeDetail ? `detail="${safeDetail}"` : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (params.level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}
