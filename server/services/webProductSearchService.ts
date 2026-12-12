import type { GoogleGenAI } from '@google/genai';
import { normalizeAndValidateBarcode } from '../../src/shared/barcodeUtils';
import {
  isPlaceholderOrGenericLabel,
  normalizeIdentityText,
  verifyObfCandidateAgainstDetectedItem,
} from '../../src/shared/catalogMatcher';
import type {
  ExternalObfCandidate,
  OpenBeautyFactsIncompleteField,
  OpenBeautyFactsLicensingInfo,
  ShelfItemExternalDiscovery,
} from '../../src/shared/openBeautyFactsTypes';
import { parseQuotaOrRateLimitError } from '../advisorProviders';

export const DEFAULT_WEB_SEARCH_TIMEOUT_MS = 3000;
export const DEFAULT_WEB_SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
export const DEFAULT_WEB_SEARCH_CACHE_MAX_ENTRIES = 200;

export const WEB_SEARCH_ATTRIBUTION = 'Web Search Candidate (unverified external source)';
export const WEB_SEARCH_DISCLAIMER =
  'Candidate discovered via public web search (unverified). Please confirm identity carefully before saving; external search results are not part of the verified ZAWQ catalog and do not prove authenticity or availability.';

export const WEB_SEARCH_LICENSING: OpenBeautyFactsLicensingInfo = {
  dataLicense: 'Public Web Index (Candidate Only)',
  imageLicense: 'External product link only — no third-party images hotlinked or stored',
  attributionText: WEB_SEARCH_ATTRIBUTION,
  externalProductUrl: null,
};

export interface WebSearchRawResult {
  title: string;
  url: string;
  snippet?: string;
  productName?: string;
  brand?: string;
  variant?: string;
  quantity?: string;
  categories?: string[];
  barcode?: string;
}

export interface WebProductSearchExecutionResult {
  results: WebSearchRawResult[];
  rateLimited?: boolean;
  timedOut?: boolean;
  unavailable?: boolean;
}

export type WebProductSearchRunner = (params: {
  query: string;
  detectedItem: {
    name: string;
    brand?: string;
    variant?: string;
    size?: string;
    activeIngredient?: string;
    barcode?: string;
    normalizedBarcode?: string;
  };
  signal?: AbortSignal;
  timeoutMs: number;
}) => Promise<WebProductSearchExecutionResult>;

interface CachedWebSearchEntry {
  expiresAt: number;
  results: WebSearchRawResult[];
}

export class WebProductSearchCache {
  private readonly store = new Map<string, CachedWebSearchEntry>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(options?: { ttlMs?: number; maxEntries?: number }) {
    this.ttlMs =
      typeof options?.ttlMs === 'number' && options.ttlMs > 0
        ? options.ttlMs
        : DEFAULT_WEB_SEARCH_CACHE_TTL_MS;
    this.maxEntries =
      typeof options?.maxEntries === 'number' && options.maxEntries > 0
        ? options.maxEntries
        : DEFAULT_WEB_SEARCH_CACHE_MAX_ENTRIES;
  }

  get(normalizedQuery: string, nowMs: number): WebSearchRawResult[] | null {
    const entry = this.store.get(normalizedQuery);
    if (!entry) return null;
    if (nowMs >= entry.expiresAt) {
      this.store.delete(normalizedQuery);
      return null;
    }
    return entry.results;
  }

  set(normalizedQuery: string, results: WebSearchRawResult[], nowMs: number): void {
    if (this.store.size >= this.maxEntries && !this.store.has(normalizedQuery)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(normalizedQuery, {
      expiresAt: nowMs + this.ttlMs,
      results,
    });
  }

  clear(): void {
    this.store.clear();
  }
}

function stripHtmlAndControlChars(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeText(raw: unknown, maxLength: number): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = stripHtmlAndControlChars(raw);
  if (!cleaned) return null;
  return cleaned.slice(0, maxLength);
}

function isPrivateOrLocalHostname(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || !host.includes('.')) {
    return true;
  }
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const parts = host.split('.').map((n) => Number(n));
    if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    return false;
  }
  if (host.includes(':')) {
    return true;
  }
  return false;
}

/**
 * Allows only public HTTPS URLs for external web search citations.
 * Rejects HTTP, javascript:, data:, file:, relative paths, credentials, localhost, and private IPs.
 */
export function sanitizeExternalWebUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2000 || /[\u0000-\u0020]/.test(trimmed)) {
    return null;
  }
  if (!trimmed.toLowerCase().startsWith('https://')) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (isPrivateOrLocalHostname(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildWebProductSearchQuery(detectedItem: {
  name: string;
  brand?: string;
  variant?: string;
  size?: string;
  barcode?: string;
  normalizedBarcode?: string;
}): string {
  const cleanName =
    typeof detectedItem.name === 'string' && !isPlaceholderOrGenericLabel(detectedItem.name)
      ? detectedItem.name.trim()
      : '';
  const cleanBrand =
    typeof detectedItem.brand === 'string' && !isPlaceholderOrGenericLabel(detectedItem.brand)
      ? detectedItem.brand.trim()
      : '';
  const cleanVariant =
    typeof detectedItem.variant === 'string' && !isPlaceholderOrGenericLabel(detectedItem.variant)
      ? detectedItem.variant.trim()
      : '';

  const parts: string[] = [];
  if (cleanBrand) parts.push(cleanBrand);
  if (cleanName) {
    if (!cleanBrand || !normalizeIdentityText(cleanName).includes(normalizeIdentityText(cleanBrand))) {
      parts.push(cleanName);
    } else {
      parts[0] = cleanName;
      if (cleanBrand && !normalizeIdentityText(cleanName).includes(normalizeIdentityText(cleanBrand))) {
        parts.push(cleanBrand);
      }
    }
  }
  if (cleanVariant && !normalizeIdentityText(cleanName).includes(normalizeIdentityText(cleanVariant))) {
    parts.push(cleanVariant);
  }

  const combined = parts
    .join(' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const barcode =
    typeof detectedItem.normalizedBarcode === 'string' && detectedItem.normalizedBarcode.trim()
      ? detectedItem.normalizedBarcode.trim()
      : typeof detectedItem.barcode === 'string' && /^\d{8,14}$/.test(detectedItem.barcode.trim())
      ? detectedItem.barcode.trim()
      : '';

  if (!combined && barcode) return barcode;
  return [combined, barcode].filter(Boolean).join(' ').slice(0, 140).trim();
}

export interface WebSearchCooldownState {
  rateLimitedUntil: number;
}

const DEFAULT_WEB_SEARCH_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];

function extractGroundedUrls(
  response: unknown
): Array<{ uri: string; title: string }> {
  const out: Array<{ uri: string; title: string }> = [];
  const respObj = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{ web?: { uri?: unknown; title?: unknown } }>;
      };
    }>;
  } | null;

  const chunks = respObj?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return out;

  for (const chunk of chunks) {
    const uri = sanitizeExternalWebUrl(chunk?.web?.uri);
    if (!uri) continue;
    const title = sanitizeText(chunk?.web?.title, 180) || '';
    out.push({ uri, title });
  }
  return out;
}

function parseSearchJsonCandidates(
  rawText: string
): Array<Record<string, unknown>> {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  if (!cleaned) return [];

  const tryParse = (txt: string): unknown => {
    try {
      return JSON.parse(txt);
    } catch {
      return null;
    }
  };

  let parsed = tryParse(cleaned);
  if (!parsed) {
    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBracket >= 0 && lastBracket > firstBracket && (firstBrace === -1 || firstBracket < firstBrace)) {
      parsed = tryParse(cleaned.slice(firstBracket, lastBracket + 1));
    } else if (firstBrace >= 0 && lastBrace > firstBrace) {
      parsed = tryParse(cleaned.slice(firstBrace, lastBrace + 1));
    }
  }

  if (Array.isArray(parsed)) {
    return parsed.filter(
      (x): x is Record<string, unknown> => Boolean(x && typeof x === 'object' && !Array.isArray(x))
    );
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const list = Array.isArray(obj.candidates)
      ? obj.candidates
      : Array.isArray(obj.results)
      ? obj.results
      : Array.isArray(obj.products)
      ? obj.products
      : null;
    if (list) {
      return list.filter(
        (x): x is Record<string, unknown> => Boolean(x && typeof x === 'object' && !Array.isArray(x))
      );
    }
  }
  return [];
}

/**
 * Isolated Gemini Google-Search Grounding runner for non-catalog / non-OBF product discovery.
 * Uses its own independent rate-limit cooldown so search quota errors NEVER impact Shelf Vision.
 */
export function createGeminiWebSearchRunner(deps: {
  geminiClient: GoogleGenAI | null;
  cooldownState: WebSearchCooldownState;
  now?: () => number;
  models?: string[];
}): WebProductSearchRunner {
  const nowFn = deps.now ?? (() => Date.now());
  const models =
    Array.isArray(deps.models) && deps.models.length > 0
      ? deps.models
      : DEFAULT_WEB_SEARCH_MODELS;

  return async ({ query, signal, timeoutMs }): Promise<WebProductSearchExecutionResult> => {
    if (!deps.geminiClient || !query.trim()) {
      return { results: [], unavailable: true };
    }
    if (signal?.aborted) {
      return { results: [], timedOut: true };
    }
    if (nowFn() < deps.cooldownState.rateLimitedUntil) {
      return { results: [], rateLimited: true };
    }

    const searchController = new AbortController();
    let timerId: ReturnType<typeof setTimeout> | undefined;
    const onParentAbort = () => searchController.abort();
    if (signal) {
      if (signal.aborted) {
        searchController.abort();
      } else {
        signal.addEventListener('abort', onParentAbort, { once: true });
      }
    }

    const timeoutPromise = new Promise<never>((_, reject) => {
      timerId = setTimeout(() => {
        searchController.abort();
        const err = new Error('Web product search timed out');
        err.name = 'AbortError';
        reject(err);
      }, timeoutMs);
    });

    try {
      const prompt = `Search the web for cosmetic/skincare product information matching: "${query}".
Return ONLY a JSON array of up to 4 verified matching web results (or [] if none match), each object having:
{
  "title": "listing title",
  "productName": "exact product name",
  "brand": "brand or manufacturer name",
  "quantity": "size like 30 ml if clearly shown or null",
  "categories": ["category"],
  "snippet": "concise factual description from page (max 160 chars)",
  "url": "https source URL from search results"
}
Do not invent products or URLs not found in search results.`;

      let lastErr: unknown = null;
      for (const model of models) {
        if (searchController.signal.aborted) {
          return { results: [], timedOut: true };
        }
        try {
          const genPromise = deps.geminiClient.models.generateContent({
            model,
            contents: prompt,
            config: {
              abortSignal: searchController.signal,
              tools: [{ googleSearch: {} }],
            },
          });

          const response = await Promise.race([genPromise, timeoutPromise]);
          const groundedChunks = extractGroundedUrls(response);
          const jsonItems = parseSearchJsonCandidates(response?.text || '');
          const rawResults: WebSearchRawResult[] = [];

          for (let i = 0; i < jsonItems.length; i += 1) {
            const item = jsonItems[i];
            const directUrl = sanitizeExternalWebUrl(item.url);
            const groundedFallbackUrl = groundedChunks[i]?.uri ?? groundedChunks[0]?.uri ?? null;
            const resolvedUrl = directUrl || groundedFallbackUrl;
            const title =
              sanitizeText(item.title, 180) ||
              groundedChunks[i]?.title ||
              sanitizeText(item.productName, 180);
            if (!resolvedUrl || !title) continue;

            const categories = Array.isArray(item.categories)
              ? item.categories
                  .map((c) => sanitizeText(c, 50))
                  .filter((c): c is string => Boolean(c))
                  .slice(0, 6)
              : undefined;

            rawResults.push({
              title,
              url: resolvedUrl,
              ...(sanitizeText(item.snippet, 220) ? { snippet: sanitizeText(item.snippet, 220)! } : {}),
              ...(sanitizeText(item.productName, 160)
                ? { productName: sanitizeText(item.productName, 160)! }
                : {}),
              ...(sanitizeText(item.brand, 100) ? { brand: sanitizeText(item.brand, 100)! } : {}),
              ...(sanitizeText(item.variant, 60) ? { variant: sanitizeText(item.variant, 60)! } : {}),
              ...(sanitizeText(item.quantity, 48) ? { quantity: sanitizeText(item.quantity, 48)! } : {}),
              ...(categories && categories.length > 0 ? { categories } : {}),
              ...(sanitizeText(item.barcode, 32) ? { barcode: sanitizeText(item.barcode, 32)! } : {}),
            });
          }

          if (rawResults.length === 0 && groundedChunks.length > 0) {
            for (const chunk of groundedChunks.slice(0, 4)) {
              if (!chunk.title) continue;
              rawResults.push({
                title: chunk.title,
                url: chunk.uri,
                productName: chunk.title,
                ...(sanitizeText(response?.text, 200)
                  ? { snippet: sanitizeText(response?.text, 200)! }
                  : {}),
              });
            }
          }

          return { results: rawResults };
        } catch (err) {
          lastErr = err;
          const quotaParsed = parseQuotaOrRateLimitError(err);
          if (quotaParsed.isQuota) {
            deps.cooldownState.rateLimitedUntil =
              nowFn() + Math.min(300, Math.max(30, quotaParsed.retrySeconds || 60)) * 1000;
            return { results: [], rateLimited: true };
          }
          if (searchController.signal.aborted) {
            return { results: [], timedOut: true };
          }
          if (quotaParsed.isTransientDemand) {
            continue;
          }
        }
      }

      if (lastErr) {
        return { results: [], unavailable: true };
      }
      return { results: [] };
    } catch (err) {
      const isAbort =
        searchController.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError');
      return isAbort ? { results: [], timedOut: true } : { results: [], unavailable: true };
    } finally {
      if (timerId !== undefined) clearTimeout(timerId);
      if (signal) signal.removeEventListener('abort', onParentAbort);
    }
  };
}

function textContainsBrandPhrase(haystackRaw: string, brandRaw: string): boolean {
  const hayNorm = normalizeIdentityText(haystackRaw);
  const brandNorm = normalizeIdentityText(brandRaw).replace(/^the\s+/, '').trim();
  if (!hayNorm || !brandNorm) return false;
  if (hayNorm.includes(brandNorm)) return true;
  const brandWords = brandNorm.split(' ').filter((w) => w.length >= 3);
  if (brandWords.length === 0) return false;
  const hayTokens = new Set(hayNorm.split(' ').filter(Boolean));
  return brandWords.every((w) => hayTokens.has(w));
}

function computeCandidateIncompleteFields(params: {
  productName: string | null;
  brand: string | null;
  quantity: string | null;
  categories: string[];
}): OpenBeautyFactsIncompleteField[] {
  const missing: OpenBeautyFactsIncompleteField[] = [];
  if (!params.productName) missing.push('productName');
  missing.push('productNameAr');
  if (!params.brand) missing.push('brand');
  missing.push('imageUrl');
  missing.push('ingredients');
  if (!params.quantity) missing.push('quantity');
  if (params.categories.length === 0) missing.push('categories');
  return missing;
}

function sanitizeRawWebResultToCandidate(
  raw: WebSearchRawResult,
  detectedItem: { name: string; brand?: string; size?: string }
): { candidate: ExternalObfCandidate; verifierBrandOverride?: string; alignedManufacturer: boolean } | null {
  const safeUrl = sanitizeExternalWebUrl(raw.url);
  const safeTitle = sanitizeText(raw.title, 180);
  if (!safeUrl || !safeTitle) return null;

  const productName = sanitizeText(raw.productName, 180) || safeTitle;
  const rawBrand = sanitizeText(raw.brand, 100);
  const safeSnippet = sanitizeText(raw.snippet, 240);
  const safeQuantity = sanitizeText(raw.quantity, 48);
  const safeVariant = sanitizeText(raw.variant, 60);
  const safeCategories = Array.isArray(raw.categories)
    ? raw.categories
        .map((c) => sanitizeText(c, 50))
        .filter((c): c is string => Boolean(c))
        .slice(0, 8)
    : [];

  const detBrand =
    typeof detectedItem.brand === 'string' && !isPlaceholderOrGenericLabel(detectedItem.brand)
      ? detectedItem.brand.trim()
      : '';
  const combinedHaystack = `${safeTitle} ${productName} ${safeSnippet || ''}`;

  let resolvedBrand = rawBrand;
  if (!resolvedBrand && detBrand && textContainsBrandPhrase(combinedHaystack, detBrand)) {
    resolvedBrand = detBrand;
  }

  let verifierBrandOverride: string | undefined;
  let alignedManufacturer = false;
  if (
    detBrand &&
    resolvedBrand &&
    normalizeIdentityText(detBrand) !== normalizeIdentityText(resolvedBrand)
  ) {
    // Handles pharmacy/dermo-cosmetic labels where packaging puts manufacturer as brand (e.g. Lab Co)
    // and web listings index the product line name as brand while still citing the manufacturer.
    const lineAppearsInDetectedName = textContainsBrandPhrase(detectedItem.name, resolvedBrand);
    const manufacturerCitedInResult = textContainsBrandPhrase(combinedHaystack, detBrand);
    if (lineAppearsInDetectedName || manufacturerCitedInResult) {
      verifierBrandOverride = detBrand;
      alignedManufacturer = true;
    }
  }

  const barcodeValidation = raw.barcode
    ? normalizeAndValidateBarcode(raw.barcode)
    : { valid: false as const };
  const barcode =
    barcodeValidation.valid && barcodeValidation.normalizedBarcode
      ? barcodeValidation.normalizedBarcode
      : null;

  const candidate: ExternalObfCandidate = {
    source: 'web_search',
    barcode,
    gtinValid: Boolean(barcodeValidation.valid),
    productName,
    productNameAr: null,
    brand: resolvedBrand,
    variant: safeVariant,
    quantity: safeQuantity,
    categories: safeCategories,
    ingredients: [],
    ingredientsTextRaw: null,
    // Web search candidates do NOT hotlink unverified third-party image URLs
    imageUrl: null,
    imageLicense: null,
    externalProductUrl: safeUrl,
    sourceTitle: safeTitle,
    ...(safeSnippet ? { snippet: safeSnippet } : {}),
    incompleteFields: computeCandidateIncompleteFields({
      productName,
      brand: resolvedBrand,
      quantity: safeQuantity,
      categories: safeCategories,
    }),
    attribution: WEB_SEARCH_ATTRIBUTION,
    matchedVia: 'web_search',
  };

  return { candidate, verifierBrandOverride, alignedManufacturer };
}

export async function discoverExternalProductWithWebSearch(
  detectedItem: {
    name: string;
    brand?: string;
    variant?: string;
    size?: string;
    activeIngredient?: string;
    barcode?: string;
    normalizedBarcode?: string;
  },
  deps: {
    runner: WebProductSearchRunner;
    cache?: WebProductSearchCache | null;
    now?: () => number;
    timeoutMs?: number;
    signal?: AbortSignal;
    priorObfAttempted?: boolean;
  }
): Promise<{
  matchType: 'external_candidate' | 'recognized_not_in_catalog';
  externalDiscovery: ShelfItemExternalDiscovery;
}> {
  const lookupMethod: ShelfItemExternalDiscovery['lookupMethod'] = deps.priorObfAttempted
    ? 'barcode_then_name_search_then_web'
    : 'web_search';

  const query = buildWebProductSearchQuery(detectedItem);
  if (!query || deps.signal?.aborted) {
    return {
      matchType: 'recognized_not_in_catalog',
      externalDiscovery: {
        provider: 'web_search',
        lookupMethod: deps.signal?.aborted ? 'skipped' : lookupMethod,
        status: 'not_found',
        attribution: WEB_SEARCH_ATTRIBUTION,
        licensing: { ...WEB_SEARCH_LICENSING },
        disclaimer: WEB_SEARCH_DISCLAIMER,
        noteEn:
          'Detected from packaging text; not yet verified in ZAWQ catalog, Open Beauty Facts, or web search.',
        noteAr:
          'تم رصد المنتج من العبوة؛ لم يتم العثور على سجل مطابق في كتالوج ذوق أو Open Beauty Facts أو نتائج البحث.',
      },
    };
  }

  const nowFn = deps.now ?? (() => Date.now());
  const timeoutMs =
    typeof deps.timeoutMs === 'number' && deps.timeoutMs > 0
      ? deps.timeoutMs
      : DEFAULT_WEB_SEARCH_TIMEOUT_MS;
  const cacheKey = query.toLowerCase();

  let rawResults: WebSearchRawResult[] | null = deps.cache ? deps.cache.get(cacheKey, nowFn()) : null;
  let execResult: WebProductSearchExecutionResult | null = null;

  if (!rawResults) {
    execResult = await deps.runner({
      query,
      detectedItem,
      signal: deps.signal,
      timeoutMs,
    });
    rawResults = Array.isArray(execResult.results) ? execResult.results : [];
    if (
      deps.cache &&
      !execResult.rateLimited &&
      !execResult.timedOut &&
      !execResult.unavailable
    ) {
      deps.cache.set(cacheKey, rawResults, nowFn());
    }
  }

  const verified: Array<{ candidate: ExternalObfCandidate; score: number }> = [];
  const seenUrls = new Set<string>();

  for (const raw of rawResults) {
    const converted = sanitizeRawWebResultToCandidate(raw, detectedItem);
    if (!converted) continue;
    if (converted.candidate.externalProductUrl && seenUrls.has(converted.candidate.externalProductUrl)) {
      continue;
    }

    const verification = verifyObfCandidateAgainstDetectedItem(
      {
        name: detectedItem.name,
        brand: detectedItem.brand,
        variant: detectedItem.variant,
        size: detectedItem.size,
        activeIngredient: detectedItem.activeIngredient,
        normalizedBarcode: detectedItem.normalizedBarcode,
      },
      {
        barcode: converted.candidate.barcode,
        productName: converted.candidate.productName,
        brand: converted.verifierBrandOverride ?? converted.candidate.brand,
        variant: converted.candidate.variant,
        quantity: converted.candidate.quantity,
      },
      { matchedVia: 'name_search' }
    );

    if (verification.verdict === 'rejected') {
      continue;
    }

    const notes = [...verification.reasons];
    if (converted.alignedManufacturer) {
      notes.push('manufacturer_brand_aligned');
    }
    notes.push('web_candidate_requires_user_confirmation');
    converted.candidate.verificationNotes = notes;

    if (converted.candidate.externalProductUrl) {
      seenUrls.add(converted.candidate.externalProductUrl);
    }
    verified.push({ candidate: converted.candidate, score: verification.score });
  }

  verified.sort((a, b) => b.score - a.score);

  if (verified.length > 0) {
    const topCandidates = verified.slice(0, 4).map((v) => v.candidate);
    // CRITICAL INVARIANT: Web search results NEVER auto-confirm. Always remain external_candidate.
    return {
      matchType: 'external_candidate',
      externalDiscovery: {
        provider: 'web_search',
        lookupMethod,
        status: 'ambiguous_candidates',
        attribution: WEB_SEARCH_ATTRIBUTION,
        licensing: {
          ...WEB_SEARCH_LICENSING,
          externalProductUrl: topCandidates[0]?.externalProductUrl ?? null,
        },
        disclaimer: WEB_SEARCH_DISCLAIMER,
        candidates: topCandidates,
        noteEn:
          'Product not in ZAWQ catalog or Open Beauty Facts. Found external web search candidates for you to review and confirm.',
        noteAr:
          'المنتج غير مدرج في كتالوج ذوق أو Open Beauty Facts. تم العثور على نتائج بحث خارجية مرشحة لمراجعتكِ وتأكيدها.',
      },
    };
  }

  const isFallbackError = Boolean(
    execResult && (execResult.rateLimited || execResult.timedOut || execResult.unavailable)
  );
  return {
    matchType: 'recognized_not_in_catalog',
    externalDiscovery: {
      provider: 'web_search',
      lookupMethod: isFallbackError ? 'unavailable' : lookupMethod,
      status: isFallbackError ? 'error_fallback' : 'not_found',
      attribution: WEB_SEARCH_ATTRIBUTION,
      licensing: { ...WEB_SEARCH_LICENSING },
      disclaimer: WEB_SEARCH_DISCLAIMER,
      noteEn: isFallbackError
        ? 'Detected from packaging text; external web search was temporarily unavailable and visual recognition is preserved.'
        : 'Detected from packaging text; not yet verified in ZAWQ catalog, Open Beauty Facts, or web search.',
      noteAr: isFallbackError
        ? 'تم رصد المنتج من العبوة؛ تعذر البحث الخارجي مؤقتاً وتم الحفاظ على نتيجة التعرّف البصري.'
        : 'تم رصد المنتج من العبوة؛ لم يتم التحقق منه بعد في كتالوج ذوق أو Open Beauty Facts أو نتائج البحث.',
    },
  };
}
