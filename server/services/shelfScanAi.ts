import { Product } from '../../src/types';
import { parseQuotaOrRateLimitError } from '../advisorProviders';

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

export function buildShelfVisionCandidateModels(
  primaryModel: string,
  allowFallback = true
): string[] {
  const candidates = [primaryModel, primaryModel];
  if (allowFallback && primaryModel !== FALLBACK_GEMINI_VISION_MODEL) {
    candidates.push(FALLBACK_GEMINI_VISION_MODEL);
  }
  return candidates;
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

export const MIN_SHELF_ITEM_CONFIDENCE_SCORE = 0.6;

export interface SanitizedShelfDetectedItem {
  name: string;
  brand: string;
  category: string;
  activeIngredient?: string;
  confidence?: 'high' | 'medium';
  confidenceScore?: number;
  inCatalog: boolean;
  matchedProductId?: string;
  matchType: 'catalog_match' | 'recognized_not_in_catalog';
}

export interface SanitizedShelfScanResponsePayload {
  analysisStatus: ShelfScanAnalysisStatus;
  detectedItems: SanitizedShelfDetectedItem[];
  products: SanitizedShelfDetectedItem[];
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

const PLACEHOLDER_ITEM_LABEL_REGEX =
  /^(unknown(\s+(product|brand|item|bottle|label))?|unidentified(\s+(product|brand|item|bottle))?|unreadable(\s+(product|brand|item|bottle|label))?|unclear(\s+(product|brand|item|bottle|label))?|generic|none|n\/?a|\?+|غير معروف[ةه]?|غير محدد[ةه]?|منتج غير معروف|ماركة غير معروفة)$/i;

function isPlaceholderLabel(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return PLACEHOLDER_ITEM_LABEL_REGEX.test(trimmed);
}

function normalizeMatchText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function hasMeaningfulNameOverlap(itemName: string, catalogName: string, catalogNameAr?: string): boolean {
  const normItem = normalizeMatchText(itemName);
  const normCat = normalizeMatchText(catalogName);
  const normCatAr = normalizeMatchText(catalogNameAr);
  if (!normItem) return false;
  if (normItem === normCat || (normCatAr && normItem === normCatAr)) return true;

  const stopWords = new Set(['the', 'and', 'with', 'for', 'serum', 'cream', 'cleanser', 'gel', 'lotion', 'spf']);
  const itemTokens = normItem.split(' ').filter((t) => t.length >= 3 && !stopWords.has(t));
  const catText = `${normCat} ${normCatAr}`.trim();
  const catTokens = new Set(catText.split(' ').filter((t) => t.length >= 3 && !stopWords.has(t)));

  if (itemTokens.length === 0) {
    return normCat.includes(normItem) || normItem.includes(normCat);
  }
  return itemTokens.some((t) => catTokens.has(t));
}

function findVerifiedCatalogProduct(
  name: string,
  brand: string,
  rawMatchedId: unknown,
  trustedCatalogMap: ReadonlyMap<string, Product>
): Product | undefined {
  if (typeof rawMatchedId === 'string' && rawMatchedId.trim()) {
    const direct = trustedCatalogMap.get(rawMatchedId.trim());
    if (direct && hasMeaningfulNameOverlap(name, direct.name, direct.nameAr)) {
      return direct;
    }
  }

  const normItemName = normalizeMatchText(name);
  if (!normItemName || isPlaceholderLabel(name)) return undefined;
  const normItemBrand = isPlaceholderLabel(brand) ? '' : normalizeMatchText(brand);

  for (const prod of trustedCatalogMap.values()) {
    const normProdName = normalizeMatchText(prod.name);
    const normProdNameAr = normalizeMatchText(prod.nameAr);
    const normProdBrand = normalizeMatchText(prod.brand);

    const nameMatches =
      normProdName === normItemName ||
      (Boolean(normProdNameAr) && normProdNameAr === normItemName) ||
      (normItemName.length >= 6 &&
        normProdName.length >= 6 &&
        (normProdName.includes(normItemName) || normItemName.includes(normProdName)));

    if (!nameMatches) continue;

    if (normItemBrand && normProdBrand) {
      const brandMatches =
        normProdBrand === normItemBrand ||
        normProdBrand.includes(normItemBrand) ||
        normItemBrand.includes(normProdBrand);
      if (!brandMatches) continue;
    }

    return prod;
  }

  return undefined;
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
  const hasDetectedArray = Array.isArray(parsed.detectedItems);
  const hasProductsArray = Array.isArray(parsed.products);
  const hasAnalysisStatus =
    parsed.analysisStatus === 'MATCHES_FOUND' ||
    parsed.analysisStatus === 'NO_MATCHES' ||
    parsed.analysisStatus === 'PARTIAL_MATCHES';
  const hasGapsArray = Array.isArray(parsed.routineGaps);
  const hasRecsArray = Array.isArray(parsed.recommendedProductIds);
  const hasSummary =
    typeof parsed.diagnosisSummary === 'string' && parsed.diagnosisSummary.trim().length > 0;

  if (
    !hasDetectedArray &&
    !hasProductsArray &&
    !hasAnalysisStatus &&
    !hasGapsArray &&
    !hasRecsArray &&
    !hasSummary
  ) {
    throw new ShelfScanTaggedError('AI_INVALID_RESPONSE', 'missing_expected_schema_fields');
  }

  const safeRecommendedIds = Array.isArray(parsed.recommendedProductIds)
    ? parsed.recommendedProductIds
        .filter((id: unknown): id is string => typeof id === 'string' && trustedCatalogMap.has(id))
        .slice(0, 4)
    : [];

  const rawItemsSource = hasDetectedArray
    ? (parsed.detectedItems as unknown[])
    : hasProductsArray
    ? (parsed.products as unknown[])
    : [];

  let filteredUnidentifiedCount = 0;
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

    const rawConfidence =
      typeof item.confidence === 'string' ? item.confidence.trim().toLowerCase() : '';
    const rawConfidenceScore =
      typeof item.confidenceScore === 'number' && Number.isFinite(item.confidenceScore)
        ? Math.max(0, Math.min(1, item.confidenceScore))
        : undefined;

    const belowConfidenceThreshold =
      item.recognized === false ||
      rawConfidence === 'low' ||
      (rawConfidenceScore !== undefined && rawConfidenceScore < MIN_SHELF_ITEM_CONFIDENCE_SCORE);

    const isUnknownPlaceholder = isPlaceholderLabel(rawName);

    if (belowConfidenceThreshold || isUnknownPlaceholder) {
      filteredUnidentifiedCount += 1;
      continue;
    }

    const sanitizedName = rawName.slice(0, 120);
    const sanitizedBrand = !isPlaceholderLabel(rawBrand) ? rawBrand.slice(0, 80) : 'Unknown Brand';
    const sanitizedCategory =
      typeof item.category === 'string' && item.category.trim()
        ? item.category.trim().slice(0, 60)
        : 'Skincare';

    const matchedCatalogProd = findVerifiedCatalogProduct(
      sanitizedName,
      sanitizedBrand,
      item.matchedProductId,
      trustedCatalogMap
    );

    safeDetectedItems.push({
      name: sanitizedName,
      brand: sanitizedBrand,
      category: sanitizedCategory,
      ...(typeof item.activeIngredient === 'string' && item.activeIngredient.trim()
        ? { activeIngredient: item.activeIngredient.trim().slice(0, 100) }
        : {}),
      ...(rawConfidence === 'high' || rawConfidence === 'medium'
        ? { confidence: rawConfidence as 'high' | 'medium' }
        : {}),
      ...(rawConfidenceScore !== undefined ? { confidenceScore: rawConfidenceScore } : {}),
      inCatalog: Boolean(matchedCatalogProd),
      ...(matchedCatalogProd ? { matchedProductId: matchedCatalogProd.id } : {}),
      matchType: matchedCatalogProd ? 'catalog_match' : 'recognized_not_in_catalog',
    });

    if (safeDetectedItems.length >= 15) {
      break;
    }
  }

  const parsedUnidentifiedCount =
    typeof parsed.unidentifiedCount === 'number' && Number.isFinite(parsed.unidentifiedCount)
      ? Math.max(0, Math.min(20, Math.floor(parsed.unidentifiedCount)))
      : 0;

  const safeUnidentifiedNotes = Array.isArray(parsed.unidentifiedNotes)
    ? parsed.unidentifiedNotes
        .filter((n: unknown): n is string => typeof n === 'string' && n.trim().length > 0)
        .map((n) => n.trim().slice(0, 160))
        .slice(0, 6)
    : [];

  let unidentifiedCount = Math.max(
    parsedUnidentifiedCount + filteredUnidentifiedCount,
    safeUnidentifiedNotes.length > 0 && parsedUnidentifiedCount === 0 && filteredUnidentifiedCount === 0
      ? safeUnidentifiedNotes.length
      : 0
  );

  if (
    parsed.analysisStatus === 'PARTIAL_MATCHES' &&
    safeDetectedItems.length > 0 &&
    unidentifiedCount === 0
  ) {
    unidentifiedCount = 1;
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
