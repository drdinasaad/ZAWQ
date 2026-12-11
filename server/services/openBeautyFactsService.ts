import {
  isExactNormalizedBarcodeMatch,
  normalizeAndValidateBarcode,
} from '../../src/shared/barcodeUtils';
import type {
  OpenBeautyFactsIncompleteField,
  OpenBeautyFactsLookupResult,
  OpenBeautyFactsProductMetadata,
} from '../../src/shared/openBeautyFactsTypes';
import { isVerifiedExternalUrl, sanitizeImageUrl } from '../../src/services/catalogSanitizer';
import { findBarcodeConflicts } from '../../src/services/productIdentity';
import type { Product } from '../../src/types';

export const OPEN_BEAUTY_FACTS_BASE_URL = 'https://world.openbeautyfacts.org';
export const OPEN_BEAUTY_FACTS_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'product_name_ar',
  'brands',
  'image_front_url',
  'image_url',
  'ingredients_text',
  'ingredients_text_en',
  'quantity',
  'categories',
  'categories_tags',
  'url',
  'lc',
].join(',');

export const DEFAULT_OBF_USER_AGENT =
  'ZAWQ-Beauty-Platform/1.0 (+https://zawq.app; support@zawq.app)';
export const DEFAULT_OBF_TIMEOUT_MS = 5000;
export const DEFAULT_OBF_CACHE_TTL_MS = 5 * 60 * 1000;
export const DEFAULT_OBF_CACHE_MAX_ENTRIES = 500;

export const OBF_LICENSING_NOTICE = {
  dataLicense: 'Open Database License (ODbL)',
  imageLicense:
    'Creative Commons Attribution-ShareAlike (CC-BY-SA) — external URL only, not copied into ZAWQ assets',
  attributionText:
    'Data © Open Beauty Facts contributors (ODbL); product images remain subject to Open Beauty Facts contributor CC-BY-SA terms.',
};

export const OBF_DISCLAIMER =
  'External community-sourced metadata (unverified). Review before applying to draft. Missing or incomplete records in Open Beauty Facts do NOT indicate that a product is counterfeit.';

interface CachedLookupEntry {
  expiresAt: number;
  payload: Omit<OpenBeautyFactsLookupResult, 'cached' | 'catalogConflicts'>;
}

export class OpenBeautyFactsCache {
  private readonly store = new Map<string, CachedLookupEntry>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(options?: { ttlMs?: number; maxEntries?: number }) {
    this.ttlMs =
      typeof options?.ttlMs === 'number' && options.ttlMs > 0
        ? options.ttlMs
        : DEFAULT_OBF_CACHE_TTL_MS;
    this.maxEntries =
      typeof options?.maxEntries === 'number' && options.maxEntries > 0
        ? options.maxEntries
        : DEFAULT_OBF_CACHE_MAX_ENTRIES;
  }

  get(
    normalizedBarcode: string,
    nowMs: number
  ): Omit<OpenBeautyFactsLookupResult, 'cached' | 'catalogConflicts'> | null {
    const entry = this.store.get(normalizedBarcode);
    if (!entry) return null;
    if (nowMs >= entry.expiresAt) {
      this.store.delete(normalizedBarcode);
      return null;
    }
    return entry.payload;
  }

  set(
    normalizedBarcode: string,
    payload: Omit<OpenBeautyFactsLookupResult, 'cached' | 'catalogConflicts'>,
    nowMs: number
  ): void {
    if (this.store.size >= this.maxEntries && !this.store.has(normalizedBarcode)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(normalizedBarcode, {
      expiresAt: nowMs + this.ttlMs,
      payload,
    });
  }

  clear(): void {
    this.store.clear();
  }
}

export interface OpenBeautyFactsLookupServiceDeps {
  fetchImpl?: typeof fetch;
  cache?: OpenBeautyFactsCache | null;
  now?: () => number;
  userAgent?: string;
  timeoutMs?: number;
  baseUrl?: string;
  trustedCatalog?: readonly Product[];
  excludeProductId?: string | null;
}

export type OpenBeautyFactsServiceResponse =
  | {
      ok: true;
      status: 200;
      body: OpenBeautyFactsLookupResult;
    }
  | {
      ok: false;
      status: 400 | 429 | 502 | 504;
      body: {
        error:
          | 'INVALID_BARCODE'
          | 'OBF_RATE_LIMITED'
          | 'OBF_TIMEOUT'
          | 'OBF_MALFORMED_RESPONSE'
          | 'OBF_UPSTREAM_ERROR'
          | 'OBF_UNAVAILABLE';
        messageEn: string;
        messageAr: string;
        retryAfterSeconds?: number;
      };
    };

function stripHtmlAndControlChars(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeExternalText(raw: unknown, maxLength: number): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = stripHtmlAndControlChars(raw);
  if (!cleaned) return null;
  return cleaned.slice(0, maxLength);
}

function sanitizeExternalHttpsImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.toLowerCase().startsWith('https://')) {
    return null;
  }
  const clean = sanitizeImageUrl(trimmed);
  return clean && clean.toLowerCase().startsWith('https://') ? clean : null;
}

function sanitizeExternalProductPageUrl(raw: unknown): string | null {
  if (!isVerifiedExternalUrl(raw)) return null;
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'world.openbeautyfacts.org' ||
      host.endsWith('.openbeautyfacts.org') ||
      host === 'openbeautyfacts.org'
    ) {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Splits comma/semicolon-separated INCI ingredients outside parentheses/brackets
 * so formulas like "Aqua (Water, Eau), Niacinamide" remain intact.
 */
export function parseExternalIngredients(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  const cleaned = stripHtmlAndControlChars(raw);
  if (!cleaned) return [];

  const tokens: string[] = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === '(' || ch === '[') {
      depth += 1;
      current += ch;
    } else if (ch === ')' || ch === ']') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if ((ch === ',' || ch === ';') && depth === 0) {
      tokens.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) {
    tokens.push(current);
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const token of tokens) {
    const normalized = token
      .replace(/^[*•·:\-\s]+/, '')
      .replace(/[*.\s]+$/, '')
      .trim()
      .slice(0, 120);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
    if (result.length >= 60) break;
  }

  return result;
}

function parseExternalCategories(rawCategories: unknown, rawTags: unknown): string[] {
  const candidates: string[] = [];

  if (typeof rawCategories === 'string' && rawCategories.trim()) {
    for (const part of rawCategories.split(',')) {
      const cleaned = stripHtmlAndControlChars(part);
      if (cleaned) candidates.push(cleaned);
    }
  }

  if (candidates.length === 0 && Array.isArray(rawTags)) {
    for (const tag of rawTags) {
      if (typeof tag !== 'string') continue;
      const withoutLang = tag.replace(/^[a-z]{2,3}:/i, '').replace(/-/g, ' ');
      const cleaned = stripHtmlAndControlChars(withoutLang);
      if (cleaned) candidates.push(cleaned);
    }
  }

  const seen = new Set<string>();
  const categories: string[] = [];
  for (const item of candidates) {
    const trimmed = item.slice(0, 64);
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    categories.push(trimmed);
    if (categories.length >= 15) break;
  }

  return categories;
}

function resolveConfiguredUserAgent(explicitUserAgent?: string): string {
  const fromOpt = typeof explicitUserAgent === 'string' ? explicitUserAgent.trim() : '';
  if (fromOpt) return fromOpt.slice(0, 200);
  const fromEnv =
    typeof process.env.OBF_USER_AGENT === 'string' ? process.env.OBF_USER_AGENT.trim() : '';
  if (fromEnv) return fromEnv.slice(0, 200);
  return DEFAULT_OBF_USER_AGENT;
}

function computeIncompleteFields(
  meta: OpenBeautyFactsProductMetadata
): OpenBeautyFactsIncompleteField[] {
  const missing: OpenBeautyFactsIncompleteField[] = [];
  if (!meta.productName) missing.push('productName');
  if (!meta.productNameAr) missing.push('productNameAr');
  if (!meta.brand) missing.push('brand');
  if (!meta.imageUrl) missing.push('imageUrl');
  if (meta.ingredients.length === 0) missing.push('ingredients');
  if (!meta.quantity) missing.push('quantity');
  if (meta.categories.length === 0) missing.push('categories');
  return missing;
}

function buildNotFoundPayload(params: {
  normalizedBarcode: string;
  gtinType: OpenBeautyFactsLookupResult['gtinType'];
  syncedAt: string;
  externalProductUrl?: string | null;
}): Omit<OpenBeautyFactsLookupResult, 'cached' | 'catalogConflicts'> {
  return {
    found: false,
    status: 'not_found',
    normalizedBarcode: params.normalizedBarcode,
    gtinType: params.gtinType,
    product: null,
    incompleteFields: [
      'productName',
      'productNameAr',
      'brand',
      'imageUrl',
      'ingredients',
      'quantity',
      'categories',
    ],
    externalMetadataSource: {
      provider: 'open_beauty_facts',
      externalId: params.normalizedBarcode,
      attribution: 'Open Beauty Facts (ODbL)',
      syncedAt: params.syncedAt,
    },
    licensing: {
      ...OBF_LICENSING_NOTICE,
      externalProductUrl: params.externalProductUrl ?? null,
    },
    disclaimer: OBF_DISCLAIMER,
    messageEn:
      'No Open Beauty Facts record was found for this exact barcode. Absence from Open Beauty Facts does NOT indicate a counterfeit product — community coverage varies across brands and regions.',
    messageAr:
      'لم يتم العثور على سجل لهذا الباركود في Open Beauty Facts. عدم وجود المنتج في قاعدة البيانات المجتمعية لا يعني مطلقاً أنه غير أصلي.',
  };
}

export async function lookupOpenBeautyFactsProduct(
  rawBarcode: unknown,
  deps: OpenBeautyFactsLookupServiceDeps = {}
): Promise<OpenBeautyFactsServiceResponse> {
  const validation = normalizeAndValidateBarcode(rawBarcode);
  if (!validation.valid || !validation.normalizedBarcode || !validation.gtinType) {
    return {
      ok: false,
      status: 400,
      body: {
        error: 'INVALID_BARCODE',
        messageEn:
          validation.reason ||
          'Please enter a valid GTIN-8, UPC-A (12), EAN-13, or GTIN-14 barcode.',
        messageAr:
          'يرجى إدخال باركود صحيح بصيغة GTIN-8 أو UPC-A أو EAN-13 أو GTIN-14.',
      },
    };
  }

  const normalizedBarcode = validation.normalizedBarcode;
  const gtinType = validation.gtinType;
  const nowFn = deps.now ?? (() => Date.now());
  const nowMs = nowFn();
  const catalogConflicts = findBarcodeConflicts(
    deps.trustedCatalog ?? [],
    normalizedBarcode,
    deps.excludeProductId
  );

  const cache = deps.cache === undefined ? null : deps.cache;
  if (cache) {
    const cachedPayload = cache.get(normalizedBarcode, nowMs);
    if (cachedPayload) {
      return {
        ok: true,
        status: 200,
        body: {
          ...cachedPayload,
          cached: true,
          catalogConflicts,
        },
      };
    }
  }

  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return {
      ok: false,
      status: 502,
      body: {
        error: 'OBF_UNAVAILABLE',
        messageEn: 'Fetch implementation is unavailable on this server.',
        messageAr: 'تعذر الاتصال بخدمة Open Beauty Facts من الخادم.',
      },
    };
  }

  const baseUrl = (deps.baseUrl || OPEN_BEAUTY_FACTS_BASE_URL).replace(/\/+$/, '');
  const endpointUrl = `${baseUrl}/api/v3/product/${encodeURIComponent(
    normalizedBarcode
  )}.json?fields=${OPEN_BEAUTY_FACTS_FIELDS}`;
  const userAgent = resolveConfiguredUserAgent(deps.userAgent);
  const timeoutMs =
    typeof deps.timeoutMs === 'number' && deps.timeoutMs > 0
      ? deps.timeoutMs
      : DEFAULT_OBF_TIMEOUT_MS;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(endpointUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': userAgent,
      },
      signal: controller.signal,
    });
  } catch (err) {
    const isAbort =
      controller.signal.aborted ||
      (err instanceof Error && err.name === 'AbortError');
    if (isAbort) {
      return {
        ok: false,
        status: 504,
        body: {
          error: 'OBF_TIMEOUT',
          messageEn:
            'Open Beauty Facts lookup timed out after 5 seconds. Your ZAWQ catalog was not changed.',
          messageAr:
            'انتهت مهلة الاتصال بـ Open Beauty Facts بعد 5 ثوانٍ. لم يتم تعديل بيانات الكتالوج.',
        },
      };
    }

    return {
      ok: false,
      status: 502,
      body: {
        error: 'OBF_UNAVAILABLE',
        messageEn:
          'Could not reach Open Beauty Facts right now. Please try again shortly or enter fields manually.',
        messageAr:
          'تعذر الوصول إلى Open Beauty Facts حالياً. يمكنكِ المحاولة لاحقاً أو إدخال البيانات يدوياً.',
      },
    };
  } finally {
    clearTimeout(timeoutId);
  }

  if (response.status === 429) {
    const retryAfterHeader = response.headers?.get?.('retry-after') ?? '';
    const parsedRetry = Number(retryAfterHeader);
    const retryAfterSeconds =
      Number.isFinite(parsedRetry) && parsedRetry > 0
        ? Math.min(3600, Math.ceil(parsedRetry))
        : undefined;

    return {
      ok: false,
      status: 429,
      body: {
        error: 'OBF_RATE_LIMITED',
        messageEn:
          'Open Beauty Facts temporarily rate-limited requests. Please wait before retrying.',
        messageAr:
          'تم تجاوز حد الطلبات المؤقت لدى Open Beauty Facts. يرجى الانتظار قبل إعادة المحاولة.',
        ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      },
    };
  }

  if (response.status === 404) {
    const syncedAt = new Date(nowFn()).toISOString();
    const notFoundPayload = buildNotFoundPayload({
      normalizedBarcode,
      gtinType,
      syncedAt,
    });
    if (cache) {
      cache.set(normalizedBarcode, notFoundPayload, nowFn());
    }
    return {
      ok: true,
      status: 200,
      body: {
        ...notFoundPayload,
        cached: false,
        catalogConflicts,
      },
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: 502,
      body: {
        error: 'OBF_UPSTREAM_ERROR',
        messageEn: `Open Beauty Facts returned HTTP ${response.status}. No catalog records were modified.`,
        messageAr: `أعاد Open Beauty Facts خطأ (${response.status}). لم يتم تعديل أي سجلات.`,
      },
    };
  }

  let parsedBody: unknown;
  try {
    const rawText = await response.text();
    if (!rawText || !rawText.trim()) {
      throw new Error('Empty JSON body');
    }
    parsedBody = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      status: 502,
      body: {
        error: 'OBF_MALFORMED_RESPONSE',
        messageEn:
          'Open Beauty Facts returned a malformed response. Please enter product details manually.',
        messageAr:
          'أعاد Open Beauty Facts استجابة غير صالحة. يرجى إدخال بيانات المنتج يدوياً.',
      },
    };
  }

  if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
    return {
      ok: false,
      status: 502,
      body: {
        error: 'OBF_MALFORMED_RESPONSE',
        messageEn: 'Unexpected payload structure from Open Beauty Facts.',
        messageAr: 'تنسيق الاستجابة الواردة من Open Beauty Facts غير متوقع.',
      },
    };
  }

  const envelope = parsedBody as Record<string, unknown>;
  const rawProduct =
    envelope.product && typeof envelope.product === 'object' && !Array.isArray(envelope.product)
      ? (envelope.product as Record<string, unknown>)
      : null;

  const isStatusFailure =
    envelope.status === 'failure' ||
    envelope.status === 0 ||
    envelope.status === 'product_not_found' ||
    envelope.result === 'product_not_found';

  if (isStatusFailure || !rawProduct) {
    const syncedAt = new Date(nowFn()).toISOString();
    const notFoundPayload = buildNotFoundPayload({
      normalizedBarcode,
      gtinType,
      syncedAt,
    });
    if (cache) {
      cache.set(normalizedBarcode, notFoundPayload, nowFn());
    }
    return {
      ok: true,
      status: 200,
      body: {
        ...notFoundPayload,
        cached: false,
        catalogConflicts,
      },
    };
  }

  // Exact barcode verification: reject mismatched returned codes if OBF provides one
  const returnedCode = rawProduct.code ?? envelope.code;
  if (typeof returnedCode === 'string' && returnedCode.trim()) {
    if (!isExactNormalizedBarcodeMatch(returnedCode, normalizedBarcode)) {
      const syncedAt = new Date(nowFn()).toISOString();
      const mismatchPayload = buildNotFoundPayload({
        normalizedBarcode,
        gtinType,
        syncedAt,
      });
      return {
        ok: true,
        status: 200,
        body: {
          ...mismatchPayload,
          cached: false,
          catalogConflicts,
        },
      };
    }
  }

  const productName =
    sanitizeExternalText(rawProduct.product_name_en, 200) ||
    sanitizeExternalText(rawProduct.product_name, 200);
  const productNameAr = sanitizeExternalText(rawProduct.product_name_ar, 200);
  const brand = sanitizeExternalText(rawProduct.brands, 120);
  const imageUrl =
    sanitizeExternalHttpsImageUrl(rawProduct.image_front_url) ||
    sanitizeExternalHttpsImageUrl(rawProduct.image_url);
  const ingredientsTextRaw =
    sanitizeExternalText(rawProduct.ingredients_text_en, 1500) ||
    sanitizeExternalText(rawProduct.ingredients_text, 1500);
  const ingredients = parseExternalIngredients(
    typeof rawProduct.ingredients_text_en === 'string' && rawProduct.ingredients_text_en.trim()
      ? rawProduct.ingredients_text_en
      : rawProduct.ingredients_text
  );
  const quantity = sanitizeExternalText(rawProduct.quantity, 64);
  const categories = parseExternalCategories(
    rawProduct.categories,
    rawProduct.categories_tags
  );
  const languageCode = sanitizeExternalText(rawProduct.lc, 16);
  const externalProductUrl = sanitizeExternalProductPageUrl(rawProduct.url);

  const metadata: OpenBeautyFactsProductMetadata = {
    productName,
    productNameAr,
    brand,
    imageUrl,
    ingredients,
    ingredientsTextRaw,
    quantity,
    categories,
    languageCode,
  };

  const incompleteFields = computeIncompleteFields(metadata);
  const hasAnyUsableField = Boolean(
    productName ||
      productNameAr ||
      brand ||
      imageUrl ||
      ingredients.length > 0 ||
      quantity ||
      categories.length > 0
  );

  const syncedAt = new Date(nowFn()).toISOString();

  if (!hasAnyUsableField) {
    const notFoundPayload = buildNotFoundPayload({
      normalizedBarcode,
      gtinType,
      syncedAt,
      externalProductUrl,
    });
    if (cache) {
      cache.set(normalizedBarcode, notFoundPayload, nowFn());
    }
    return {
      ok: true,
      status: 200,
      body: {
        ...notFoundPayload,
        cached: false,
        catalogConflicts,
      },
    };
  }

  const status: OpenBeautyFactsLookupResult['status'] =
    incompleteFields.length > 0 ? 'incomplete' : 'found';

  const successPayload: Omit<OpenBeautyFactsLookupResult, 'cached' | 'catalogConflicts'> = {
    found: true,
    status,
    normalizedBarcode,
    gtinType,
    product: metadata,
    incompleteFields,
    externalMetadataSource: {
      provider: 'open_beauty_facts',
      externalId: normalizedBarcode,
      attribution: 'Open Beauty Facts (ODbL)',
      syncedAt,
    },
    licensing: {
      ...OBF_LICENSING_NOTICE,
      externalProductUrl,
    },
    disclaimer: OBF_DISCLAIMER,
    messageEn:
      status === 'incomplete'
        ? `Found partial Open Beauty Facts record for ${normalizedBarcode}. Missing fields: ${incompleteFields.join(', ')}. Review and select fields before applying.`
        : `Found Open Beauty Facts record for ${normalizedBarcode}. Review external fields before applying to your draft.`,
    messageAr:
      status === 'incomplete'
        ? `تم العثور على سجل غير مكتمل في Open Beauty Facts للباركود ${normalizedBarcode}. راجعي الحقول المتاحة قبل التطبيق.`
        : `تم العثور على بيانات في Open Beauty Facts للباركود ${normalizedBarcode}. راجعي البيانات الخارجية قبل تطبيقها.`,
  };

  if (cache) {
    cache.set(normalizedBarcode, successPayload, nowFn());
  }

  return {
    ok: true,
    status: 200,
    body: {
      ...successPayload,
      cached: false,
      catalogConflicts,
    },
  };
}
