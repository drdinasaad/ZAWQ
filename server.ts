import express, { NextFunction, Request, Response } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import path from 'path';
import { fileURLToPath } from 'url';
import { INITIAL_PRODUCTS } from './src/data/products';
import { Product } from './src/types';
import { buildTrustedCatalogFromSources, RawCatalogProductRecord } from './src/services/catalogSanitizer';
import {
  areEquivalentProductIds,
  findProductByIdOrAlias,
  isProductIdInListOrAlias,
} from './src/services/productIdentity';
import {
  AdvisorConversationState,
  AdvisorTurn,
  detectTextLanguage,
  FallbackReason,
  PendingClarificationType,
  ShelfScanContext,
  STANDARD_ADVISOR_TOPICS,
} from './src/shared/advisorConstants';
import {
  extractConversationState,
  generateAdvisorReply,
  inferPendingClarificationFromAssistant,
  resolveProductMentions,
} from './src/services/beautyAdvisorEngine';
import {
  analyzeActiveConflicts,
  getMedicalRedFlagNotice,
  hasMedicalRedFlags,
} from './src/services/ingredientRules';
import {
  getProviderStatus,
  parseQuotaOrRateLimitError,
  runAdvisorProviderChain,
} from './server/advisorProviders';
import {
  AuthenticatedFirebaseUser,
  createFirebaseAuthMiddleware,
  FirebaseTokenVerifier,
} from './server/middleware/auth';
import { getFirebaseAdminFirestore, PRIMARY_ADMIN_EMAIL } from './server/firebaseAdmin';
import { createSecurityHeadersMiddleware } from './server/middleware/securityHeaders';
import {
  createRateLimitMiddleware,
  getSafeClientIp,
  InMemoryRateLimitStore,
  parseTrustProxyHops,
} from './server/middleware/rateLimit';
import {
  apiErrorHandler,
  apiNotFoundHandler,
  requireJsonContentType,
} from './server/middleware/errorHandler';
import {
  validateAdvisorBody,
  validateBeforeYouBuyBody,
  validateCompareBody,
  validateEducateBody,
  validateRoutineBody,
  validateScanShelfBody,
  validateSkinAssistantBody,
} from './server/validation/aiSchemas';
import {
  AdminCleanupBackend,
  cleanupOrphanedFeedSubcollections,
  deleteAccountServerSide,
  deleteFeedPostRecursively,
  isStarterTierIamLimitationError,
} from './server/services/accountAndPostCleanupService';
import {
  createCodOrderServerSide,
  getShippingConfigServerSide,
  listAdminCodOrdersServerSide,
  listMyCodOrdersServerSide,
  OrderBackend,
  updateAdminCodOrderStatusServerSide,
  updateAdminShippingConfigServerSide,
} from './server/services/orderService';
import {
  createAdminSupplierServerSide,
  getAdminSupplierDetailServerSide,
  listAdminSuppliersServerSide,
  SupplierBackend,
  updateAdminSupplierServerSide,
  verifyAdminSupplierServerSide,
} from './server/services/supplierService';
import {
  adjustAdminBatchStockServerSide,
  createAdminReturnInspectionServerSide,
  decideAdminReturnInspectionServerSide,
  getAdminInventoryOverviewServerSide,
  inspectAdminBatchServerSide,
  InventoryBackend,
  listAdminInventoryBatchesServerSide,
  listAdminInventoryMovementsServerSide,
  listAdminInventoryReservationsServerSide,
  listAdminReturnInspectionsServerSide,
  listPublicInventoryAvailabilityServerSide,
  receiveAdminStockBatchServerSide,
  releaseExpiredReservationsAdminServerSide,
  releaseExpiredReservationsServerSide,
} from './server/services/inventoryService';
import {
  lookupOpenBeautyFactsProduct,
  OpenBeautyFactsCache,
  OpenBeautyFactsSearchCache,
} from './server/services/openBeautyFactsService';
import {
  CatalogAuditBackend,
  createFirestoreCatalogAuditBackend,
  InMemoryCatalogAuditStore,
  listCatalogAuditServerSide,
  recordCatalogAuditServerSide,
} from './server/services/catalogAuditService';
import {
  buildShelfVisionCandidateModels,
  classifyShelfScanError,
  DEFAULT_GEMINI_VISION_MODEL,
  enrichShelfItemsWithExternalDiscovery,
  FALLBACK_GEMINI_VISION_MODEL,
  isTransientVisionDemandError,
  logShelfScanDiagnostic,
  parseAndSanitizeShelfModelOutput,
  resolveConfiguredGeminiApiKey,
  resolveShelfVisionModel,
  ShelfScanTaggedError,
  sleepWithAbort,
} from './server/services/shelfScanAi';
import {
  createGeminiWebSearchRunner,
  WebProductSearchCache,
  WebProductSearchRunner,
  WebSearchCooldownState,
} from './server/services/webProductSearchService';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AI_MODEL = DEFAULT_GEMINI_VISION_MODEL;

const QUERY_ARABIC_ALIAS_MAP: Array<[RegExp, string[]]> = [
  [/لاروش|بوزيه|بوزاي/, ['la roche-posay', 'cicaplast', 'effaclar', 'hyalu', 'anthelios', 'toleriane']],
  [/سيرافي/, ['cerave', 'cleanser', 'moisturizing', 'retinol', 'hyaluronic']],
  [/اورديناري|اوريناري/, ['the ordinary', 'niacinamide', 'hyaluronic']],
  [/بيوديرما/, ['bioderma', 'sensibio']],
  [/كوسركس|كوزركس/, ['cosrx', 'snail']],
  [/جوسون/, ['beauty of joseon', 'propolis', 'relief sun']],
  [/يوسيرين/, ['eucerin']],
  [/سيكابلاست|سيكالافات/, ['cicaplast']],
  [/ايفاكلار|افاكلار/, ['effaclar']],
  [/غسول/, ['cleanser', 'foaming', 'hydrating', 'gel']],
  [/سيروم/, ['serum']],
  [/كريم|مرطب/, ['cream', 'balm', 'baume', 'moisturizing']],
  [/واقي|شمس/, ['sun', 'spf', 'anthelios']],
  [/شعر|فروه/, ['hair', 'scalp', 'olaplex', 'mielle', 'kerastase']],
];

const CONCERN_CATALOG_KEYWORDS: Record<string, string[]> = {
  pigmentation: ['vitamin c', 'arbutin', 'niacinamide', 'glow', 'ferulic', 'glycolic', 'bright', 'mela'],
  dryness_barrier: ['ceramide', 'cicaplast', 'hyaluronic', 'snail', 'baume', 'hydrat', 'panthenol', 'barrier'],
  routine_active_dryness: ['ceramide', 'cicaplast', 'hyaluronic', 'panthenol', 'barrier', 'snail', 'salicylic'],
  facial_shine: ['niacinamide', 'zinc', 'effaclar', 'gel', 'salicylic', 'cleanser', 'foaming'],
  hair_shine: ['hair', 'olaplex', 'kerastase', 'serum', 'smooth', 'argan'],
  scalp_gaps: ['hair', 'rosemary', 'peptide', 'scalp', 'mielle', 'kerastase'],
  haircare: ['hair', 'rosemary', 'peptide', 'scalp', 'olaplex', 'kerastase', 'mielle'],
  acne_inflamed: ['cicaplast', 'niacinamide', 'effaclar', 'panthenol', 'ceramide', 'cleanser'],
  acne_comedonal: ['salicylic', 'effaclar', 'niacinamide', 'zinc', 'blemish', 'cleanser'],
  acne_general: ['salicylic', 'effaclar', 'niacinamide', 'zinc', 'cleanser'],
  sunscreen: ['sun', 'spf', 'uv', 'anthelios', 'relief'],
  routine: ['cleanser', 'niacinamide', 'hyaluronic', 'ceramide', 'sun', 'spf'],
};

// Build trusted server-side catalog from static seed + canonical JSON using the shared client/server sanitizer
function buildTrustedCatalog(): Product[] {
  let rawRecords: RawCatalogProductRecord[] = [];
  try {
    const jsonPath = path.join(
      __dirname,
      'public',
      'assets',
      'aistudio',
      'products_images_real_updated_final_c05f38d7.json'
    );
    if (fs.existsSync(jsonPath)) {
      const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
      if (Array.isArray(parsed)) {
        rawRecords = parsed as RawCatalogProductRecord[];
      }
    }
  } catch (err) {
    console.warn('Could not load extended JSON catalog on server:', err);
  }

  return buildTrustedCatalogFromSources(INITIAL_PRODUCTS, rawRecords);
}

function aiUnavailablePayload(
  errorCode: 'GEMINI_API_KEY_MISSING' | 'AI_SERVICE_ERROR',
  language: 'en' | 'ar'
) {
  return {
    aiUnavailable: true,
    error: errorCode,
    messageEn:
      errorCode === 'GEMINI_API_KEY_MISSING'
        ? 'AI analysis is currently unavailable because the server Gemini API key is not configured.'
        : 'AI analysis could not be completed right now. Please try again shortly.',
    messageAr:
      errorCode === 'GEMINI_API_KEY_MISSING'
        ? 'خدمة الذكاء الاصطناعي غير متاحة حالياً لأن مفتاح Gemini API غير مفعّل على الخادم.'
        : 'تعذر إتمام التحليل بالذكاء الاصطناعي حالياً. يرجى المحاولة بعد قليل.',
    language,
  };
}

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

export interface CreateServerAppOptions {
  verifyIdToken?: FirebaseTokenVerifier;
  now?: () => number;
  rateLimitStore?: InMemoryRateLimitStore;
  trustProxyHops?: number | false;
  isProduction?: boolean;
  geminiClient?: GoogleGenAI | null;
  openrouterApiKey?: string;
  groqApiKey?: string;
  advisorChainRunner?: typeof runAdvisorProviderChain;
  trustedCatalog?: Product[];
  adminCleanupBackend?: AdminCleanupBackend;
  orderBackend?: OrderBackend;
  supplierBackend?: SupplierBackend;
  inventoryBackend?: InventoryBackend;
  shippingFeeEnvOverride?: string;
  notificationWebhookUrl?: string;
  fetchImpl?: typeof fetch;
  obfFetchImpl?: typeof fetch;
  obfCache?: OpenBeautyFactsCache | null;
  obfSearchCache?: OpenBeautyFactsSearchCache | null;
  obfUserAgent?: string;
  obfTimeoutMs?: number;
  obfBaseUrl?: string;
  obfEnabled?: boolean;
  webSearchRunner?: WebProductSearchRunner | null;
  webSearchEnabled?: boolean;
  webSearchCache?: WebProductSearchCache | null;
  webSearchTimeoutMs?: number;
  isAdminUser?: (auth: AuthenticatedFirebaseUser) => Promise<boolean>;
  catalogAuditBackend?: CatalogAuditBackend;
  geminiVisionModel?: string;
  scanShelfTimeoutMs?: number;
  scanShelfRetryDelayMs?: number;
}

export function createApp(options: CreateServerAppOptions = {}) {
  const expressApp = express();
  const isProduction = options.isProduction ?? process.env.NODE_ENV === 'production';
  const trustProxySetting =
    options.trustProxyHops !== undefined ? options.trustProxyHops : parseTrustProxyHops();

  expressApp.disable('x-powered-by');
  expressApp.set('trust proxy', trustProxySetting);

  // 1. Global HTTP security headers (compatible with AI Studio iframe & camera=(self))
  expressApp.use(
    createSecurityHeadersMiddleware({
      isProduction,
      trustProxyEnabled: Boolean(trustProxySetting),
    })
  );

  // Initialize server-side Gemini AI client (unless injected for tests)
  const apiKey = resolveConfiguredGeminiApiKey(process.env.GEMINI_API_KEY);
  const ai: GoogleGenAI | null =
    options.geminiClient !== undefined
      ? options.geminiClient
      : apiKey
      ? new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        })
      : null;

  const openrouterApiKey =
    options.openrouterApiKey !== undefined
      ? options.openrouterApiKey.trim()
      : (process.env.OPENROUTER_API_KEY || '').trim();
  const groqApiKey =
    options.groqApiKey !== undefined
      ? options.groqApiKey.trim()
      : (process.env.GROQ_API_KEY || '').trim();
  const advisorChain = options.advisorChainRunner ?? runAdvisorProviderChain;

  const TRUSTED_CATALOG: Product[] = options.trustedCatalog ?? buildTrustedCatalog();
  const TRUSTED_CATALOG_MAP = new Map<string, Product>(TRUSTED_CATALOG.map((p) => [p.id, p]));
  const obfCache =
    options.obfCache !== undefined ? options.obfCache : new OpenBeautyFactsCache();
  const obfSearchCache =
    options.obfSearchCache !== undefined ? options.obfSearchCache : new OpenBeautyFactsSearchCache();
  const obfFetchImpl = options.obfFetchImpl ?? options.fetchImpl;
  const shouldRunShelfObfDiscovery =
    options.obfEnabled !== undefined
      ? options.obfEnabled
      : options.geminiClient === undefined || Boolean(obfFetchImpl);
  const webSearchCache =
    options.webSearchCache !== undefined ? options.webSearchCache : new WebProductSearchCache();
  const webSearchCooldownState: WebSearchCooldownState = { rateLimitedUntil: 0 };
  const activeWebSearchRunner: WebProductSearchRunner | null =
    options.webSearchRunner !== undefined
      ? options.webSearchRunner
      : ai
      ? createGeminiWebSearchRunner({
          geminiClient: ai,
          cooldownState: webSearchCooldownState,
          now: () => Date.now(),
        })
      : null;
  const shouldRunShelfWebSearch =
    options.webSearchEnabled !== undefined
      ? options.webSearchEnabled
      : Boolean(options.webSearchRunner) ||
        (options.geminiClient === undefined && Boolean(activeWebSearchRunner));
  const catalogAuditBackend =
    options.catalogAuditBackend ??
    createFirestoreCatalogAuditBackend(new InMemoryCatalogAuditStore());

  const rateLimitStore = options.rateLimitStore ?? new InMemoryRateLimitStore();
  const now = options.now ?? (() => Date.now());
  const authMiddleware = createFirebaseAuthMiddleware(
    options.verifyIdToken ? { verifyIdToken: options.verifyIdToken } : undefined
  );

  const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
  const ONE_MINUTE_MS = 60 * 1000;
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  const ipKey = (req: Request) => getSafeClientIp(req);
  const uidKey = (req: Request) => req.auth?.uid || 'anonymous';

  const makeIpLimiter = (bucket: string, windowMs: number, max: number) =>
    createRateLimitMiddleware({ bucketPrefix: `ip:${bucket}`, windowMs, max, keyGenerator: ipKey, store: rateLimitStore, now });

  const makeUidLimiter = (bucket: string, windowMs: number, max: number) =>
    createRateLimitMiddleware({ bucketPrefix: `uid:${bucket}`, windowMs, max, keyGenerator: uidKey, store: rateLimitStore, now });

  // Quota & transient-demand cooldown circuit-breakers to avoid 429/503 retry storms
  let geminiQuotaCooldownUntil = 0;
  let geminiVisionPrimaryTransientCooldownUntil = 0;
  const VISION_TRANSIENT_COOLDOWN_MS = 45_000;

  function recordGeminiFailure(context: string, err: unknown): void {
    const { isQuota, retrySeconds, safeSummary } = parseQuotaOrRateLimitError(err);
    if (isQuota) {
      const wasInCooldown = now() < geminiQuotaCooldownUntil;
      geminiQuotaCooldownUntil = now() + retrySeconds * 1000;
      if (!wasInCooldown) {
        console.info(
          `[AI] ${context} gemini quota_cooldown=${retrySeconds}s (${safeSummary}); using fallback.`
        );
      }
      return;
    }
    console.info(`[AI] ${context} gemini unavailable (${safeSummary}); switching to fallback.`);
  }

  function isGeminiAvailable(): boolean {
    if (options.geminiClient !== undefined) {
      return Boolean(ai) && now() >= geminiQuotaCooldownUntil;
    }
    return Boolean(ai) && now() >= geminiQuotaCooldownUntil && getProviderStatus('gemini', Boolean(ai)).available;
  }

  function buildCatalogSummary(maxItems = 60, queryHint = ''): string {
    const coreIds = new Set(INITIAL_PRODUCTS.map((p) => p.id));
    const hintLower = queryHint.toLowerCase();
    const tokens = hintLower
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3);

    for (const [rx, aliases] of QUERY_ARABIC_ALIAS_MAP) {
      if (rx.test(hintLower)) {
        tokens.push(...aliases);
      }
    }
    const uniqueTokens = Array.from(new Set(tokens));

    const extended = TRUSTED_CATALOG.filter((p) => !coreIds.has(p.id));
    const scoredExtended = extended
      .map((p, index) => {
        const hay = `${p.name} ${p.brand} ${p.category} ${p.id}`.toLowerCase();
        let score = 0;
        for (const tok of uniqueTokens) {
          if (hay.includes(tok)) score += 3;
        }
        return { product: p, score, index };
      })
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index))
      .map((x) => x.product);

    const sorted = [
      ...INITIAL_PRODUCTS,
      ...scoredExtended.slice(0, Math.max(0, maxItems - INITIAL_PRODUCTS.length)),
    ];

    return sorted
      .map((p, idx) => {
        const priceLabel = typeof p.priceEgp === 'number' && p.priceEgp > 0 ? `Est. ${p.priceEgp} EGP` : 'Price unavailable';
        const ingLabel = p.ingredients && p.ingredients.length > 0 ? p.ingredients.slice(0, 5).join(', ') : 'Ingredients unavailable';
        return `${idx + 1}. id: "${p.id}" | ${p.brand} - ${p.name} (${p.category}; ${p.size || 'Standard'}; ${priceLabel}; skin: ${p.skinTypes.join('/')}; actives: ${ingLabel})`;
      })
      .join('\n');
  }

  function buildFocusedAdvisorCatalog(params: {
    messages: AdvisorTurn[];
    advisorState: AdvisorConversationState;
    ownedProductIds: string[];
    avoidIngredients: string[];
    lastShelfScan: ShelfScanContext | null;
    maxItems?: number;
  }): { summary: string; itemCount: number; pinnedIds: string[] } {
    const { messages, advisorState, ownedProductIds, avoidIngredients, lastShelfScan, maxItems = 18 } = params;
    const pinnedSet = new Set<string>();

    if (advisorState.resolvedProduct) pinnedSet.add(advisorState.resolvedProduct.id);
    if (advisorState.previousProduct) pinnedSet.add(advisorState.previousProduct.id);
    if (advisorState.candidateProduct) pinnedSet.add(advisorState.candidateProduct.id);

    for (const m of messages) {
      if (Array.isArray(m.recommendedProductIds)) {
        for (const pid of m.recommendedProductIds) {
          if (TRUSTED_CATALOG_MAP.has(pid)) pinnedSet.add(pid);
        }
      }
      if (m.role === 'user') {
        const mentioned = resolveProductMentions(m.text, TRUSTED_CATALOG);
        for (const p of mentioned.exactProducts.slice(0, 2)) pinnedSet.add(p.id);
        for (const p of mentioned.candidateProducts.slice(0, 2)) pinnedSet.add(p.id);
      }
    }

    for (const it of lastShelfScan?.detectedItems || []) {
      if (it.matchedProductId && TRUSTED_CATALOG_MAP.has(it.matchedProductId)) {
        pinnedSet.add(it.matchedProductId);
      }
    }
    for (const oid of ownedProductIds.slice(0, 4)) {
      if (TRUSTED_CATALOG_MAP.has(oid)) pinnedSet.add(oid);
    }

    const allText = messages.map((m) => m.text).join(' ').toLowerCase();
    const tokens = allText
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    for (const [rx, aliases] of QUERY_ARABIC_ALIAS_MAP) {
      if (rx.test(allText)) tokens.push(...aliases);
    }
    for (const brand of advisorState.detectedBrands) {
      tokens.push(brand.toLowerCase());
    }
    if (advisorState.activeConcern && CONCERN_CATALOG_KEYWORDS[advisorState.activeConcern]) {
      tokens.push(...CONCERN_CATALOG_KEYWORDS[advisorState.activeConcern]);
    }
    const uniqueTokens = Array.from(new Set(tokens));
    const avoidLower = avoidIngredients.map((a) => a.toLowerCase());
    const coreIds = new Set(INITIAL_PRODUCTS.map((p) => p.id));

    const pinnedProducts = Array.from(pinnedSet)
      .map((id) => TRUSTED_CATALOG_MAP.get(id))
      .filter((p): p is Product => Boolean(p));

    const remaining = TRUSTED_CATALOG.filter((p) => !pinnedSet.has(p.id))
      .map((p, index) => {
        const hay = `${p.name} ${p.brand} ${p.category} ${p.id} ${(p.ingredients || []).join(' ')}`.toLowerCase();
        let score = coreIds.has(p.id) ? 2 : 0;
        for (const tok of uniqueTokens) {
          if (hay.includes(tok)) score += 4;
        }
        if (advisorState.skinType !== 'All') {
          if (p.skinTypes.includes(advisorState.skinType as any)) score += 3;
          else if (p.skinTypes.includes('All')) score += 1;
        }
        if (avoidLower.some((av) => hay.includes(av))) score -= 6;
        if (typeof p.rating === 'number') score += p.rating * 0.3;
        return { product: p, score, index };
      })
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index))
      .map((x) => x.product);

    const slotsForRemaining = Math.max(4, maxItems - pinnedProducts.length);
    const selected = [...pinnedProducts, ...remaining.slice(0, slotsForRemaining)];

    const summary = selected
      .map((p, idx) => {
        const priceLabel = typeof p.priceEgp === 'number' && p.priceEgp > 0 ? `Est. ${p.priceEgp} EGP` : 'Price unavailable';
        const ingLabel = p.ingredients && p.ingredients.length > 0 ? p.ingredients.slice(0, 4).join(', ') : 'Ingredients unavailable';
        const sizeLabel = p.size ? `; ${p.size}` : '';
        return `${idx + 1}. id:"${p.id}" | ${p.brand} - ${p.name} (${p.category}${sizeLabel}; ${priceLabel}; skin:${p.skinTypes.join('/')}; actives:${ingLabel})`;
      })
      .join('\n');

    return { summary, itemCount: selected.length, pinnedIds: Array.from(pinnedSet) };
  }

  // Public Sanitized AI Readiness Status Endpoint (NO model names, provider names, key flags, or quota timers)
  expressApp.get(
    '/api/ai/status',
    makeIpLimiter('status', ONE_MINUTE_MS, 60),
    (_req, res) => {
      const geminiPrimaryAvailable = isGeminiAvailable();
      const openrouterAvailable =
        options.openrouterApiKey !== undefined
          ? Boolean(openrouterApiKey)
          : getProviderStatus('openrouter', Boolean(openrouterApiKey)).available;
      const groqAvailable =
        options.groqApiKey !== undefined
          ? Boolean(groqApiKey)
          : getProviderStatus('groq', Boolean(groqApiKey)).available;

      const fallbackLlmAvailable = openrouterAvailable || groqAvailable;
      const status: 'ready' | 'degraded' | 'unavailable' = geminiPrimaryAvailable
        ? 'ready'
        : fallbackLlmAvailable
        ? 'degraded'
        : 'unavailable';

      return res.json({
        available: status === 'ready' || status === 'degraded',
        status,
      });
    }
  );

  // 1. AI Routine & Sampling Endpoint
  expressApp.post(
    '/api/ai/routine',
    makeIpLimiter('routine', FIFTEEN_MINUTES_MS, 30),
    authMiddleware,
    makeUidLimiter('routine', FIFTEEN_MINUTES_MS, 15),
    express.json({ limit: '32kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      const validation = validateRoutineBody(req.body);
      if (!validation.ok) {
        return res.status(validation.status).json({
          error: validation.error,
          messageEn: validation.messageEn,
          messageAr: validation.messageAr,
        });
      }
      const { language, prompt } = validation.data;

      try {
        if (!ai) {
          return res.status(503).json(aiUnavailablePayload('GEMINI_API_KEY_MISSING', language));
        }
        if (!isGeminiAvailable()) {
          return res.status(503).json(aiUnavailablePayload('AI_SERVICE_ERROR', language));
        }

        const catalogSummary = buildCatalogSummary();
        const systemInstruction = `You are the Zawq (ذوق) AI Beauty Concierge for users in Egypt.
Recommend ONLY products from the trusted catalog below by their exact "id". Never invent prices, products, or IDs.
Catalog:
${catalogSummary}

Instructions:
- Respond in ${language === 'ar' ? 'Arabic' : 'English'} (max 3 concise sentences).
- Recommend 2 to 3 matching product IDs strictly from the catalog above.
- Do not make medical diagnoses or cure claims.`;

        const response = await ai.models.generateContent({
          model: AI_MODEL,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                recommendedProductIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['text', 'recommendedProductIds'],
            },
          },
        });

        const parsed = JSON.parse(response.text || '{}');
        const safeIds = Array.isArray(parsed.recommendedProductIds)
          ? parsed.recommendedProductIds
              .filter((id: unknown): id is string => typeof id === 'string' && TRUSTED_CATALOG_MAP.has(id))
              .slice(0, 4)
          : [];

        return res.json({
          text:
            typeof parsed.text === 'string' && parsed.text.trim()
              ? parsed.text.trim()
              : language === 'ar'
              ? 'إليكِ ترشيحات من الكتالوج الموثق.'
              : 'Here are matching picks from our catalog:',
          recommendedProductIds: safeIds,
        });
      } catch (err) {
        recordGeminiFailure('/api/ai/routine', err);
        return res.status(502).json(aiUnavailablePayload('AI_SERVICE_ERROR', language));
      }
    })
  );

  // 2. Bathroom Shelf AI Scanner Endpoint (authenticated BEFORE parsing 8MB envelope; 6MB decoded + magic-byte checked)
  expressApp.post(
    '/api/ai/scan-shelf',
    makeIpLimiter('scan-shelf', FIFTEEN_MINUTES_MS, 20),
    authMiddleware,
    makeUidLimiter('scan-shelf-15m', FIFTEEN_MINUTES_MS, 10),
    makeUidLimiter('scan-shelf-daily', ONE_DAY_MS, 30),
    express.json({ limit: '8mb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      const validation = validateScanShelfBody(req.body);
      if (!validation.ok) {
        return res.status(validation.status).json({
          error: validation.error,
          messageEn: validation.messageEn,
          messageAr: validation.messageAr,
        });
      }

      const { language, mimeType, cleanBase64 } = validation.data;
      const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
      const startedAt = now();
      const modelResolution = resolveShelfVisionModel(options.geminiVisionModel);
      const activeModelLabel = modelResolution.model || AI_MODEL;

      if (!ai) {
        logShelfScanDiagnostic({
          level: 'warn',
          event: 'missing_api_key',
          model: activeModelLabel,
          mimeType,
          approxBytes,
          latencyMs: now() - startedAt,
          httpStatus: 503,
          errorCode: 'GEMINI_API_KEY_MISSING',
          detail: 'GEMINI_API_KEY not configured or placeholder value present',
        });
        return res.status(503).json(aiUnavailablePayload('GEMINI_API_KEY_MISSING', language));
      }

      if (now() < geminiQuotaCooldownUntil) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((geminiQuotaCooldownUntil - now()) / 1000)
        );
        res.setHeader('Retry-After', String(retryAfterSeconds));
        logShelfScanDiagnostic({
          level: 'info',
          event: 'quota_cooldown_active',
          model: activeModelLabel,
          mimeType,
          approxBytes,
          latencyMs: now() - startedAt,
          httpStatus: 429,
          errorCode: 'AI_QUOTA_EXCEEDED',
          detail: `cooldown_remaining=${retryAfterSeconds}s`,
        });
        return res.status(429).json({
          aiUnavailable: true,
          error: 'AI_QUOTA_EXCEEDED',
          messageEn:
            'AI vision capacity is temporarily rate-limited. Please wait a moment and try again, or add your items manually.',
          messageAr:
            'تم بلوغ الحد المؤقت لطلبات تحليل الصور بالذكاء الاصطناعي. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.',
          language,
          retryable: true,
          retryAfterSeconds,
        });
      }

      if (!modelResolution.ok) {
        const classifiedModelErr = classifyShelfScanError(
          new ShelfScanTaggedError(
            'AI_MODEL_UNAVAILABLE',
            modelResolution.reason || 'invalid_vision_model'
          )
        );
        logShelfScanDiagnostic({
          level: 'warn',
          event: 'invalid_model_config',
          model: modelResolution.model || 'empty',
          mimeType,
          approxBytes,
          latencyMs: now() - startedAt,
          httpStatus: classifiedModelErr.httpStatus,
          errorCode: classifiedModelErr.errorCode,
          detail: classifiedModelErr.safeDetail,
        });
        return res.status(classifiedModelErr.httpStatus).json({
          aiUnavailable: true,
          error: classifiedModelErr.errorCode,
          messageEn: classifiedModelErr.messageEn,
          messageAr: classifiedModelErr.messageAr,
          language,
          retryable: classifiedModelErr.retryable,
        });
      }

      const visionModel = modelResolution.model;
      const timeoutMs =
        typeof options.scanShelfTimeoutMs === 'number' && options.scanShelfTimeoutMs > 0
          ? options.scanShelfTimeoutMs
          : 45_000;
      const retryDelayMs =
        typeof options.scanShelfRetryDelayMs === 'number' && options.scanShelfRetryDelayMs >= 0
          ? options.scanShelfRetryDelayMs
          : 800;
      const allowFallbackModel = options.geminiVisionModel === undefined;
      const preferFallbackFirst =
        allowFallbackModel &&
        visionModel !== FALLBACK_GEMINI_VISION_MODEL &&
        now() < geminiVisionPrimaryTransientCooldownUntil;
      const candidateModels = buildShelfVisionCandidateModels(
        visionModel,
        allowFallbackModel,
        preferFallbackFirst
      );
      const controller = new AbortController();
      const onClientClose = () => {
        if (!res.writableEnded && !controller.signal.aborted) {
          controller.abort();
        }
      };
      res.on('close', onClientClose);
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      let activeModelUsed = visionModel;
      let attemptsTried = 0;
      const triedModels: string[] = [];

      try {
        const catalogSummary = buildCatalogSummary(25);
        const systemInstruction = `You are the Zawq (ذوق) Shelf Vision Assistant.
Analyze the skincare/beauty/pharmacy shelf image carefully.
Rules:
1. Extract EVERY product whose packaging name or distinctive label text is legible (including regional, local, pharmacy, and unfamiliar brands not in ZAWQ's catalog). Score confidenceScore strictly on packaging text readability (0.60 to 1.00 when the product name on the bottle/box is readable), NOT on brand fame or catalog membership.
2. Put the full visible product line name in "name" (e.g. "Melano Free Cream", "CeraVe Foaming Facial Cleanser" — never leave "name" as only a generic word like "Face Cream" while hiding the line name in "variant"). If the brand/manufacturer is printed, put it in "brand"; if the brand is genuinely not readable while the product name is readable, set brand = "Unknown Brand".
3. Omit blurry/unreadable bottles (< 0.60 confidenceScore) from detectedItems. An empty detectedItems array ([]) is valid ONLY when no product label can be reliably read.
4. NEVER fabricate product names, brands, sizes, barcodes, GTINs, or catalog IDs. Never label an unfamiliar or unreadable product as counterfeit.
5. Count physical objects once: set additionalUnidentifiedCount to the exact count of blurry/unreadable physical items NOT included in detectedItems (0 if none), and unidentifiedCount to the same total. Never put the same physical bottle in both detectedItems and additionalUnidentifiedCount. Keep unidentifiedNotes descriptive only.
6. Consistency rules:
   - If detectedItems is non-empty and additionalUnidentifiedCount == 0: set analysisStatus = "MATCHES_FOUND" (even when products are NOT in the ZAWQ catalog!).
   - If detectedItems is non-empty and additionalUnidentifiedCount > 0: set analysisStatus = "PARTIAL_MATCHES".
   - If detectedItems is []: set analysisStatus = "NO_MATCHES".
7. Visually recognized products that are NOT in the trusted catalog MUST still be returned in detectedItems with matchedProductId = "". Never assign a wrong catalog ID or match by brand alone. Include variant (e.g. "B5+", "SPF 50"), label size (e.g. "30ml"), activeIngredient (e.g. "Niacinamide 10%"), and exact barcode/GTIN digits ONLY when clearly printed and readable — omit if unreadable or uncertain.
8. Set recommendedProductIds ONLY from the trusted catalog IDs below (or [] if none match):
${catalogSummary}

Respond in ${language === 'ar' ? 'Arabic' : 'English'} concisely.`;

        const abortPromise = new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(() => {
            controller.abort();
            const timeoutErr = new Error('Shelf vision analysis request timed out');
            timeoutErr.name = 'AbortError';
            reject(timeoutErr);
          }, timeoutMs);
        });

        const responseSchema = {
          type: Type.OBJECT,
          properties: {
            analysisStatus: { type: Type.STRING },
            detectedItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  brand: { type: Type.STRING },
                  category: { type: Type.STRING },
                  variant: { type: Type.STRING },
                  size: { type: Type.STRING },
                  activeIngredient: { type: Type.STRING },
                  barcode: { type: Type.STRING },
                  confidence: { type: Type.STRING },
                  confidenceScore: { type: Type.NUMBER },
                  matchedProductId: { type: Type.STRING },
                },
                required: ['name', 'brand', 'category', 'confidenceScore'],
              },
            },
            unidentifiedCount: { type: Type.INTEGER },
            additionalUnidentifiedCount: { type: Type.INTEGER },
            unidentifiedNotes: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            routineGaps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  gap: { type: Type.STRING },
                  reason: { type: Type.STRING },
                  urgency: { type: Type.STRING },
                },
                required: ['gap', 'reason', 'urgency'],
              },
            },
            diagnosisSummary: { type: Type.STRING },
            recommendedProductIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['analysisStatus', 'detectedItems', 'routineGaps', 'diagnosisSummary', 'recommendedProductIds'],
        };

        let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
        let primaryTransientErr: unknown = null;

        for (let i = 0; i < candidateModels.length; i += 1) {
          const candidateModel = candidateModels[i];
          activeModelUsed = candidateModel;
          attemptsTried = i + 1;
          triedModels.push(candidateModel);
          const isGemini4Series = /^gemini-4-/i.test(candidateModel);

          try {
            const generatePromise = ai.models.generateContent({
              model: candidateModel,
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType,
                      data: cleanBase64,
                    },
                  },
                  {
                    text: `Analyze this skincare shelf photo and return detected items, routine gaps, a concise summary, and matching trusted catalog IDs in ${
                      language === 'ar' ? 'Arabic' : 'English'
                    }.`,
                  },
                ],
              },
              config: {
                abortSignal: controller.signal,
                systemInstruction,
                ...(isGemini4Series
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
                responseMimeType: 'application/json',
                responseSchema,
              },
            });

            response = await Promise.race([generatePromise, abortPromise]);
            if (candidateModel === visionModel) {
              geminiVisionPrimaryTransientCooldownUntil = 0;
            }
            break;
          } catch (attemptErr) {
            if (controller.signal.aborted) {
              throw attemptErr;
            }
            if (isTransientVisionDemandError(attemptErr)) {
              if (candidateModel === visionModel) {
                geminiVisionPrimaryTransientCooldownUntil = now() + VISION_TRANSIENT_COOLDOWN_MS;
              }
              if (primaryTransientErr === null) {
                primaryTransientErr = attemptErr;
              }
              if (i < candidateModels.length - 1) {
                const backoffMs =
                  retryDelayMs > 0 ? Math.min(2500, retryDelayMs * (i + 1)) : 0;
                if (backoffMs > 0) {
                  await Promise.race([
                    sleepWithAbort(backoffMs, controller.signal),
                    abortPromise,
                  ]);
                }
                continue;
              }
              activeModelUsed = candidateModel;
              throw primaryTransientErr;
            }
            if (
              primaryTransientErr !== null &&
              candidateModel !== visionModel &&
              classifyShelfScanError(attemptErr).errorCode === 'AI_MODEL_UNAVAILABLE'
            ) {
              activeModelUsed = visionModel;
              throw primaryTransientErr;
            }
            throw attemptErr;
          }
        }

        let sanitizedPayload = parseAndSanitizeShelfModelOutput(
          response,
          TRUSTED_CATALOG_MAP,
          language
        );

        if (
          (shouldRunShelfObfDiscovery || shouldRunShelfWebSearch) &&
          !controller.signal.aborted
        ) {
          const remainingMs = Math.max(500, timeoutMs - (now() - startedAt));
          const obfStepTimeoutMs = Math.min(options.obfTimeoutMs ?? 3500, remainingMs);
          const webSearchTimeoutMs = Math.min(options.webSearchTimeoutMs ?? 3000, remainingMs);
          try {
            sanitizedPayload = await enrichShelfItemsWithExternalDiscovery(sanitizedPayload, {
              fetchImpl: obfFetchImpl,
              cache: obfCache,
              searchCache: obfSearchCache,
              now,
              userAgent: options.obfUserAgent,
              timeoutMs: obfStepTimeoutMs,
              baseUrl: options.obfBaseUrl,
              signal: controller.signal,
              obfEnabled: shouldRunShelfObfDiscovery,
              webSearchEnabled: shouldRunShelfWebSearch,
              webSearchRunner: activeWebSearchRunner,
              webSearchCache,
              webSearchTimeoutMs,
            });
          } catch {
            // External discovery errors are strictly isolated from Gemini shelf scan results
          }
        }

        const catalogMatchedCount = sanitizedPayload.detectedItems.filter(
          (it) => it.matchType === 'catalog_match'
        ).length;
        const obfMatchedCount = sanitizedPayload.detectedItems.filter(
          (it) => it.matchType === 'external_match'
        ).length;
        const obfCandidateCount = sanitizedPayload.detectedItems.filter(
          (it) =>
            it.matchType === 'external_candidate' &&
            it.externalDiscovery?.provider === 'open_beauty_facts'
        ).length;
        const webCandidateCount = sanitizedPayload.detectedItems.filter(
          (it) =>
            it.matchType === 'external_candidate' &&
            it.externalDiscovery?.provider === 'web_search'
        ).length;
        const unverifiedVisualCount = sanitizedPayload.detectedItems.filter(
          (it) => it.verificationStatus === 'unverified_visual_detection'
        ).length;

        logShelfScanDiagnostic({
          level: 'info',
          event: 'success',
          model: activeModelUsed,
          mimeType,
          approxBytes,
          latencyMs: now() - startedAt,
          httpStatus: 200,
          detail: `outcome=${sanitizedPayload.analysisStatus} detected=${sanitizedPayload.detectedItems.length} unknown=${sanitizedPayload.unidentifiedCount} catalog=${catalogMatchedCount} obfMatched=${obfMatchedCount} obfCandidates=${obfCandidateCount} webCandidates=${webCandidateCount} unverifiedVisual=${unverifiedVisualCount} recs=${sanitizedPayload.recommendedProductIds.length} attempts=${attemptsTried}`,
        });

        return res.json(sanitizedPayload);
      } catch (err) {
        const classified = classifyShelfScanError(err, {
          timedOut: controller.signal.aborted,
        });
        if (classified.isQuota) {
          recordGeminiFailure('/api/ai/scan-shelf', err);
        }
        if (classified.retryAfterSeconds) {
          res.setHeader('Retry-After', String(classified.retryAfterSeconds));
        }
        logShelfScanDiagnostic({
          level: 'warn',
          event: 'failed',
          model: activeModelUsed,
          mimeType,
          approxBytes,
          latencyMs: now() - startedAt,
          httpStatus: classified.httpStatus,
          errorCode: classified.errorCode,
          detail: `${classified.safeDetail} attempts=${attemptsTried}${
            triedModels.length > 0 ? ` chain=${triedModels.join('>')}` : ''
          }`,
        });
        return res.status(classified.httpStatus).json({
          aiUnavailable: true,
          error: classified.errorCode,
          messageEn: classified.messageEn,
          messageAr: classified.messageAr,
          language,
          retryable: classified.retryable,
          ...(classified.retryAfterSeconds
            ? { retryAfterSeconds: classified.retryAfterSeconds }
            : {}),
        });
      } finally {
        res.off('close', onClientClose);
        if (timeoutHandle !== undefined) {
          clearTimeout(timeoutHandle);
        }
      }
    })
  );

  // 3. Before You Buy Decision Endpoint ("Should I buy this?")
  expressApp.post(
    '/api/ai/before-you-buy',
    makeIpLimiter('before-you-buy', FIFTEEN_MINUTES_MS, 60),
    authMiddleware,
    makeUidLimiter('before-you-buy', FIFTEEN_MINUTES_MS, 30),
    express.json({ limit: '32kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      const validation = validateBeforeYouBuyBody(req.body, TRUSTED_CATALOG);
      if (!validation.ok) {
        return res.status(validation.status).json({
          error: validation.error,
          messageEn: validation.messageEn,
          messageAr: validation.messageAr,
        });
      }

      const { language, product, tasteDna, ownedProductIds } = validation.data;
      const { skinType, budgetMaxEgp, avoidIngredients } = tasteDna;

      const searchable = [
        product.name,
        product.brand,
        product.description || '',
        product.texture || '',
        product.fragranceProfile || '',
        ...(product.ingredients || []),
      ]
        .join(' ')
        .toLowerCase();

      const pros: string[] = [];
      const limitations: string[] = [];
      const missingInfo: string[] = [];

      if (!product.ingredients || product.ingredients.length === 0) {
        missingInfo.push(language === 'ar' ? 'قائمة المكونات غير متوفرة' : 'Full ingredient list unavailable');
      }
      if (typeof product.priceEgp !== 'number') {
        missingInfo.push(language === 'ar' ? 'سعر الحجم الكامل غير متوفر' : 'Full-size price unavailable');
      }
      if (typeof product.samplePriceEgp !== 'number') {
        missingInfo.push(language === 'ar' ? 'سعر العينة غير متوفر' : 'Sample price unavailable');
      }
      if (product.availabilityStatus === 'unavailable' && product.inStock !== true) {
        missingInfo.push(language === 'ar' ? 'حالة التوفر بالمتاجر غير مؤكدة' : 'Live store stock unverified');
      }

      if (skinType !== 'All' && product.category !== 'Fragrance') {
        if (product.skinTypes.includes(skinType as any) || product.skinTypes.includes('All')) {
          pros.push(
            language === 'ar'
              ? `مناسب لنوع بشرتكِ المختار (${skinType})`
              : `Listed as suitable for your selected skin type (${skinType})`
          );
        } else {
          limitations.push(
            language === 'ar'
              ? `مخصص في الكتالوج لأنواع بشرة: ${product.skinTypes.join('، ')}`
              : `Catalog lists other skin types (${product.skinTypes.join(', ')}) rather than ${skinType}`
          );
        }
      }

      const avoidedHits = avoidIngredients.filter((ing) => searchable.includes(ing.toLowerCase()));
      if (avoidedHits.length > 0) {
        limitations.push(
          language === 'ar'
            ? `يحتوي على مكون تفضلين تجنبه: ${avoidedHits.join('، ')}`
            : `Contains ingredient/trait from your avoid list: ${avoidedHits.join(', ')}`
        );
      }

      if (typeof product.rating === 'number' && product.rating >= 4.4) {
        pros.push(
          language === 'ar'
            ? `تقييم مرتفع مسجل (${product.rating.toFixed(1)}★${typeof product.reviewsCount === 'number' ? ` من ${product.reviewsCount} مراجعة` : ''})`
            : `Strong catalog rating (${product.rating.toFixed(1)}★${typeof product.reviewsCount === 'number' ? ` across ${product.reviewsCount} reviews` : ''})`
        );
      }
      if (Array.isArray(product.benefits) && product.benefits.length > 0) {
        pros.push(product.benefits.slice(0, 2).map((b) => b.title).join(' · '));
      }
      if (Array.isArray(product.limitations) && product.limitations.length > 0) {
        limitations.push(...product.limitations.slice(0, 2));
      }

      if (budgetMaxEgp !== null && typeof product.priceEgp === 'number') {
        if (product.priceEgp <= budgetMaxEgp) {
          pros.push(
            language === 'ar'
              ? `السعر التقديري للحجم الكامل (${product.priceEgp} ج.م) ضمن ميزانيتكِ (${budgetMaxEgp} ج.م)`
              : `Estimated full-size price (${product.priceEgp} EGP) fits within your ${budgetMaxEgp} EGP budget`
          );
        } else {
          limitations.push(
            language === 'ar'
              ? `السعر التقديري للحجم الكامل (${product.priceEgp} ج.م) يتجاوز ميزانيتكِ المحددة (${budgetMaxEgp} ج.م)`
              : `Estimated full-size price (${product.priceEgp} EGP) exceeds your ${budgetMaxEgp} EGP budget`
          );
        }
      }

      let duplicateWarning: string | null = null;
      if (isProductIdInListOrAlias(ownedProductIds, product.id)) {
        duplicateWarning =
          language === 'ar'
            ? 'هذا المنتج مسجل بالفعل ضمن مقتنياتكِ الحالية.'
            : 'You already marked this exact product as owned in your library.';
        limitations.push(duplicateWarning);
      } else if (ownedProductIds.length > 0 && product.ingredients && product.ingredients.length > 0) {
        const targetIngs = new Set(product.ingredients.map((i) => i.toLowerCase()));
        for (const oid of ownedProductIds) {
          const ownedProd = findProductByIdOrAlias(TRUSTED_CATALOG, oid);
          if (!ownedProd || ownedProd.category !== product.category || !ownedProd.ingredients) continue;
          const overlap = ownedProd.ingredients.find((i) => targetIngs.has(i.toLowerCase()));
          if (overlap) {
            duplicateWarning =
              language === 'ar'
                ? `لديكِ بالفعل "${ownedProd.name}" في نفس الفئة ويشارك مكون (${overlap}).`
                : `You already own "${ownedProd.name}" in ${product.category} sharing ${overlap}.`;
            limitations.push(duplicateWarning);
            break;
          }
        }
      }

      const sameCategoryPeers = TRUSTED_CATALOG.filter(
        (p) => !areEquivalentProductIds(p.id, product.id) && p.category === product.category
      );
      const alternatives = sameCategoryPeers
        .filter((p) => {
          const text = `${p.name} ${(p.ingredients || []).join(' ')}`.toLowerCase();
          return !avoidIngredients.some((av) => text.includes(av.toLowerCase()));
        })
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
        .slice(0, 3);

      const peerPrices = sameCategoryPeers
        .map((p) => p.priceEgp)
        .filter((n): n is number => typeof n === 'number' && n > 0)
        .sort((a, b) => a - b);
      const categoryMedianEgp =
        peerPrices.length > 0 ? peerPrices[Math.floor(peerPrices.length / 2)] : null;

      let verdict: 'worth_considering' | 'consider_carefully' | 'probably_not_best_match' = 'worth_considering';
      if (avoidedHits.length > 0 || (limitations.length >= 2 && pros.length === 0)) {
        verdict = 'probably_not_best_match';
      } else if (limitations.length > 0 || missingInfo.length >= 3) {
        verdict = 'consider_carefully';
      }

      let summary =
        verdict === 'worth_considering'
          ? language === 'ar'
            ? 'يبدو متوافقاً مع تفضيلاتكِ ومعطيات الكتالوج المتوفرة، وتظل العينة خياراً آمناً للاختبار أولاً.'
            : 'Aligns well with available catalog attributes and your profile; starting with a small sample helps confirm texture and tolerance.'
          : verdict === 'consider_carefully'
          ? language === 'ar'
            ? 'توجد بعض النقاط التي تستحق المراجعة (مثل الميزانية أو التشابه أو نقص بعض البيانات) قبل الشراء الكامل.'
            : 'Worth reviewing carefully due to potential overlap, budget bounds, or missing catalog specs before buying full size.'
          : language === 'ar'
          ? 'قد لا يكون الخيار الأنسب حالياً لتعارضه مع قيود أو مكونات تفضلين تجنبها.'
          : 'May not be the strongest match right now based on your avoided ingredients or skin preferences.';

      let aiEnriched = false;
      if (ai && isGeminiAvailable()) {
        try {
          const aiRes = await ai.models.generateContent({
            model: AI_MODEL,
            contents: `Evaluate "${product.brand} - ${product.name}" (${product.category}) objectively in ${
              language === 'ar' ? 'Arabic' : 'English'
            }. Verdict: ${verdict}. Pros: ${pros.join('; ') || 'None noted'}. Limitations: ${
              limitations.join('; ') || 'None noted'
            }. Missing catalog data: ${missingInfo.join('; ') || 'None'}. Write 2 concise balanced sentences without hype or medical claims.`,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                },
                required: ['summary'],
              },
            },
          });
          const parsed = JSON.parse(aiRes.text || '{}');
          if (typeof parsed.summary === 'string' && parsed.summary.trim()) {
            summary = parsed.summary.trim();
            aiEnriched = true;
          }
        } catch (aiErr) {
          recordGeminiFailure('/api/ai/before-you-buy', aiErr);
        }
      }

      return res.json({
        verdict,
        summary,
        pros,
        limitations,
        duplicateWarning,
        missingInfo,
        priceComparison: {
          productPriceEgp: typeof product.priceEgp === 'number' ? product.priceEgp : null,
          samplePriceEgp: typeof product.samplePriceEgp === 'number' ? product.samplePriceEgp : null,
          categoryMedianEgp,
        },
        alternativeIds: alternatives.map((a) => a.id),
        aiEnriched,
      });
    })
  );

  // 4. Smart 2-3 Product Comparison Summary Endpoint
  expressApp.post(
    '/api/ai/compare',
    makeIpLimiter('compare', FIFTEEN_MINUTES_MS, 60),
    authMiddleware,
    makeUidLimiter('compare', FIFTEEN_MINUTES_MS, 30),
    express.json({ limit: '16kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      const validation = validateCompareBody(req.body, TRUSTED_CATALOG);
      if (!validation.ok) {
        return res.status(validation.status).json({
          error: validation.error,
          messageEn: validation.messageEn,
          messageAr: validation.messageAr,
        });
      }

      const { language, items } = validation.data;
      const categories = new Set(items.map((p) => p.category));
      const mode =
        categories.size === 1 && categories.has('Fragrance')
          ? 'fragrance'
          : categories.has('Skincare') || categories.has('Haircare')
          ? 'skincare'
          : 'general';

      let summary =
        language === 'ar'
          ? `مقارنة موضوعية بين ${items.map((p) => p.name).join(' و')} من حيث السعر التقديري والمكونات وملاءمة البشرة.`
          : `Objective side-by-side comparison across ${items.map((p) => p.name).join(', ')} based on catalog specs and estimated prices.`;

      const highlights = items.map((p) => ({
        productId: p.id,
        bestFor:
          language === 'ar'
            ? `${p.skinTypes.join(' / ')} · ${p.ingredients?.slice(0, 2).join('، ') || p.category}`
            : `Best suited for ${p.skinTypes.join('/')} · ${p.ingredients?.slice(0, 2).join(', ') || p.category}`,
      }));

      let aiEnriched = false;
      if (ai && isGeminiAvailable()) {
        try {
          const detailsPrompt = items
            .map(
              (p) =>
                `- id "${p.id}": ${p.brand} ${p.name} (${p.category}), estimatedPrice=${p.priceEgp ?? 'unavailable'} EGP, estimatedSample=${
                  p.samplePriceEgp ?? 'unavailable'
                } EGP, skinTypes=${p.skinTypes.join('/')}, ingredients=${(p.ingredients || []).join(', ') || 'unavailable'}`
            )
            .join('\n');

          const aiRes = await ai.models.generateContent({
            model: AI_MODEL,
            contents: `Compare these ${items.length} products neutrally in ${
              language === 'ar' ? 'Arabic' : 'English'
            } without inventing missing prices or claims:\n${detailsPrompt}`,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  highlights: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        productId: { type: Type.STRING },
                        bestFor: { type: Type.STRING },
                      },
                      required: ['productId', 'bestFor'],
                    },
                  },
                },
                required: ['summary', 'highlights'],
              },
            },
          });
          const parsed = JSON.parse(aiRes.text || '{}');
          if (typeof parsed.summary === 'string' && parsed.summary.trim()) {
            summary = parsed.summary.trim();
            aiEnriched = true;
          }
          if (Array.isArray(parsed.highlights) && parsed.highlights.length > 0) {
            for (const h of parsed.highlights) {
              const idx = highlights.findIndex((x) => x.productId === h.productId);
              if (idx >= 0 && typeof h.bestFor === 'string' && h.bestFor.trim()) {
                highlights[idx].bestFor = h.bestFor.trim();
              }
            }
          }
        } catch (aiErr) {
          recordGeminiFailure('/api/ai/compare', aiErr);
        }
      }

      return res.json({
        mode,
        summary,
        highlights,
        aiEnriched,
      });
    })
  );

  // 5. Evidence-Based Beauty Education Q&A Endpoint
  expressApp.post(
    '/api/ai/educate',
    makeIpLimiter('educate', FIFTEEN_MINUTES_MS, 40),
    authMiddleware,
    makeUidLimiter('educate', FIFTEEN_MINUTES_MS, 20),
    express.json({ limit: '32kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      const validation = validateEducateBody(req.body, TRUSTED_CATALOG);
      if (!validation.ok) {
        return res.status(validation.status).json({
          error: validation.error,
          messageEn: validation.messageEn,
          messageAr: validation.messageAr,
        });
      }

      const { language, topic, question, focusProduct } = validation.data;

      try {
        if (!ai) {
          return res.status(503).json(aiUnavailablePayload('GEMINI_API_KEY_MISSING', language));
        }
        if (!isGeminiAvailable()) {
          return res.status(503).json(aiUnavailablePayload('AI_SERVICE_ERROR', language));
        }

        const catalogSummary = buildCatalogSummary(25);
        const focusContext = focusProduct
          ? `\nFocused product context: id="${focusProduct.id}" | ${focusProduct.brand} ${focusProduct.name} | actives: ${(focusProduct.ingredients || []).join(', ') || 'unavailable'}`
          : '';

        const systemInstruction = `You are a cosmetic formulation educator for Zawq in Egypt.
Respond in ${language === 'ar' ? 'clear Arabic' : 'clear, friendly English'}.
Rules:
- Explain beauty science, ingredient mechanisms, UV filters, fragrance concentrations, or formulation textures in plain, accurate language.
- NEVER provide medical diagnoses, prescribe treatments, or claim cosmetics cure diseases.
- When suggesting related examples, ONLY return exact "id" values present in the verified catalog below.
Catalog:
${catalogSummary}${focusContext}`;

        const aiRes = await ai.models.generateContent({
          model: AI_MODEL,
          contents: `Topic: ${topic}\nUser question: ${question}`,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                answer: { type: Type.STRING },
                keyTakeaways: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                relatedCatalogIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['answer', 'keyTakeaways', 'relatedCatalogIds'],
            },
          },
        });

        const parsed = JSON.parse(aiRes.text || '{}');
        const safeIds: string[] = Array.isArray(parsed.relatedCatalogIds)
          ? parsed.relatedCatalogIds
              .filter((id: unknown): id is string => typeof id === 'string' && TRUSTED_CATALOG_MAP.has(id.trim()))
              .map((id: string) => id.trim())
              .slice(0, 3)
          : [];

        const disclaimer =
          language === 'ar'
            ? 'معلومات تثقيفية تجميلية فقط — استشيري طبيب الجلدية للحالات الطبية أو التحسس الشديد.'
            : 'Cosmetic education only — consult a board-certified dermatologist for medical skin conditions.';

        return res.json({
          answer: typeof parsed.answer === 'string' ? parsed.answer.trim() : '',
          keyTakeaways: Array.isArray(parsed.keyTakeaways)
            ? parsed.keyTakeaways
                .filter((s: unknown): s is string => typeof s === 'string' && Boolean(s.trim()))
                .map((s: string) => s.trim().slice(0, 240))
                .slice(0, 4)
            : [],
          relatedCatalogIds: safeIds,
          disclaimer,
        });
      } catch (err) {
        recordGeminiFailure('/api/ai/educate', err);
        return res.status(502).json(aiUnavailablePayload('AI_SERVICE_ERROR', language));
      }
    })
  );

  // 6. Legacy Progressive AI Skin Assistant Endpoint (retained + protected + rate-limited + validated)
  expressApp.post(
    '/api/ai/skin-assistant',
    makeIpLimiter('skin-assistant', FIFTEEN_MINUTES_MS, 30),
    authMiddleware,
    makeUidLimiter('skin-assistant', FIFTEEN_MINUTES_MS, 15),
    express.json({ limit: '32kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      const validation = validateSkinAssistantBody(req.body, TRUSTED_CATALOG);
      if (!validation.ok) {
        return res.status(validation.status).json({
          error: validation.error,
          messageEn: validation.messageEn,
          messageAr: validation.messageAr,
        });
      }

      const {
        language,
        concern,
        skinType,
        sensitivities,
        budgetMaxEgp,
        ownedProductIds,
        freeQuestion,
      } = validation.data;

      try {
        if (!ai) {
          return res.status(503).json(aiUnavailablePayload('GEMINI_API_KEY_MISSING', language));
        }
        if (!isGeminiAvailable()) {
          return res.status(503).json(aiUnavailablePayload('AI_SERVICE_ERROR', language));
        }

        const ownedNames = ownedProductIds
          .map((id) => TRUSTED_CATALOG_MAP.get(id))
          .filter((p): p is Product => Boolean(p))
          .map((p) => `${p.brand} ${p.name} (id: ${p.id})`)
          .join(', ');

        const budgetPromptLabel =
          budgetMaxEgp !== null && budgetMaxEgp !== undefined ? `${budgetMaxEgp} EGP` : 'flexible';
        const catalogSummary = buildCatalogSummary(35);
        const systemInstruction = `You are the Zawq (ذوق) Cosmetic Skin Routine Assistant in Egypt.
Rules:
- Respond in ${language === 'ar' ? 'Arabic' : 'English'}.
- Build a gentle cosmetic AM/PM guidance plan strictly referencing ONLY verified catalog product IDs below.
- Respect user sensitivities/ingredients to avoid (${sensitivities.join(', ') || 'none listed'}) and budget ceiling (${budgetPromptLabel}).
- Factor in already owned products (${ownedNames || 'none reported'}) so the user avoids redundant purchases.
- NEVER diagnose diseases, prescribe medication, or recommend exceeding safe exfoliant usage.
Trusted Catalog:
${catalogSummary}`;

        const userPrompt = `Primary cosmetic focus: ${concern || 'General skincare balance'}
Skin type: ${skinType}
Sensitivities/avoid: ${sensitivities.join(', ') || 'None specified'}
Budget ceiling: ${budgetMaxEgp !== null && budgetMaxEgp !== undefined ? `${budgetMaxEgp} EGP` : 'No cap specified'}
Owned items: ${ownedNames || 'None'}
Additional note: ${freeQuestion || 'None'}`;

        const aiRes = await ai.models.generateContent({
          model: AI_MODEL,
          contents: userPrompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                amSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
                pmSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
                cautions: { type: Type.ARRAY, items: { type: Type.STRING } },
                recommendedProductIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['summary', 'amSteps', 'pmSteps', 'cautions', 'recommendedProductIds'],
            },
          },
        });

        const parsed = JSON.parse(aiRes.text || '{}');
        const validIds: string[] = Array.isArray(parsed.recommendedProductIds)
          ? parsed.recommendedProductIds
              .filter((id: unknown): id is string => typeof id === 'string' && TRUSTED_CATALOG_MAP.has(id.trim()))
              .map((id: string) => id.trim())
              .slice(0, 4)
          : [];

        const recommendedProducts = validIds
          .map((id) => TRUSTED_CATALOG_MAP.get(id))
          .filter((p): p is Product => Boolean(p));

        return res.json({
          summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
          amSteps: Array.isArray(parsed.amSteps) ? parsed.amSteps.slice(0, 4) : [],
          pmSteps: Array.isArray(parsed.pmSteps) ? parsed.pmSteps.slice(0, 4) : [],
          cautions: Array.isArray(parsed.cautions) ? parsed.cautions.slice(0, 4) : [],
          recommendedProducts,
          disclaimer:
            language === 'ar'
              ? 'توجيه تجميلي للعناية اليومية فقط — لا يُعد تشخيصاً طبياً. راجعي طبيب الجلدية لأي التهاب حاد أو أعراض مقلقة.'
              : 'Cosmetic skincare guidance only — not a medical diagnosis. Consult a dermatologist for persistent or severe skin symptoms.',
        });
      } catch (err) {
        recordGeminiFailure('/api/ai/skin-assistant', err);
        return res.status(502).json(aiUnavailablePayload('AI_SERVICE_ERROR', language));
      }
    })
  );

  // 7. Unified Multi-Turn Conversational Beauty Advisor Endpoint
  expressApp.post(
    '/api/ai/advisor',
    makeIpLimiter('advisor', FIFTEEN_MINUTES_MS, 60),
    authMiddleware,
    makeUidLimiter('advisor', FIFTEEN_MINUTES_MS, 30),
    express.json({ limit: '128kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      const validation = validateAdvisorBody(req.body, TRUSTED_CATALOG);
      if (!validation.ok) {
        return res.status(validation.status).json({
          error: validation.error,
          messageEn: validation.messageEn,
          messageAr: validation.messageAr,
        });
      }

      const { uiLanguage, messages, tasteDna, ownedProductIds, lastShelfScan } = validation.data;
      const { skinType, avoidIngredients, skinConcerns, budgetMaxEgp } = tasteDna;

      const latestUserText = messages[messages.length - 1].text;
      const replyLang = detectTextLanguage(latestUserText, uiLanguage);

      if (hasMedicalRedFlags(latestUserText)) {
        const notice = getMedicalRedFlagNotice(replyLang);
        return res.json({
          reply: notice.message,
          detectedLanguage: replyLang,
          recommendedProducts: [],
          conflictNotices: [],
          redFlag: true,
          redFlagTitle: notice.title,
          needsClarification: false,
          topic: 'medical_safety',
          pendingClarification: null,
          source: 'advisor_engine',
          fallbackReason: null,
        });
      }

      const advisorState = extractConversationState({
        messages,
        catalog: TRUSTED_CATALOG,
        tasteDna: {
          skinType: skinType as any,
          avoidIngredients,
          skinConcerns,
          budgetMaxEgp,
        },
        ownedProductIds,
        lastShelfScan,
      });

      const ownedProds = ownedProductIds
        .map((id) => TRUSTED_CATALOG_MAP.get(id))
        .filter((p): p is Product => Boolean(p));
      const conflictNotices = analyzeActiveConflicts({
        items: [
          { name: latestUserText, ingredients: [latestUserText] },
          ...(advisorState.resolvedProduct
            ? [
                {
                  name: `${advisorState.resolvedProduct.brand} ${advisorState.resolvedProduct.name}`,
                  ingredients: advisorState.resolvedProduct.ingredients,
                },
              ]
            : []),
          ...ownedProds.map((p) => ({ name: `${p.brand} ${p.name}`, ingredients: p.ingredients })),
          ...(lastShelfScan?.detectedItems || []).map((it) => ({
            name: `${it.brand} ${it.name}`,
            ingredients: it.activeIngredient ? [it.activeIngredient] : [],
          })),
        ],
        skinType: advisorState.skinType,
        avoidIngredients,
      });

      const ownedNames = ownedProds.map((p) => `${p.brand} ${p.name} (id: ${p.id})`).join(', ');
      const scanParts: string[] = [];
      if (lastShelfScan?.detectedItems && lastShelfScan.detectedItems.length > 0) {
        scanParts.push(
          `Detected shelf items: ${lastShelfScan.detectedItems
            .map((it) => `${it.brand} ${it.name}${it.activeIngredient ? ` [${it.activeIngredient}]` : ''}`)
            .join('; ')}`
        );
      }
      if (lastShelfScan?.routineGaps && lastShelfScan.routineGaps.length > 0) {
        scanParts.push(
          `Identified routine gaps: ${lastShelfScan.routineGaps
            .map((g) => `${g.gap} (${g.urgency}): ${g.reason}`)
            .join('; ')}`
        );
      }
      if (lastShelfScan?.diagnosisSummary) {
        scanParts.push(`Shelf scan summary: ${lastShelfScan.diagnosisSummary}`);
      }
      const scanContextStr = scanParts.length > 0 ? `\n${scanParts.join('\n')}` : '';

      const focusedCatalog = buildFocusedAdvisorCatalog({
        messages,
        advisorState,
        ownedProductIds,
        avoidIngredients,
        lastShelfScan,
        maxItems: 18,
      });

      const stateSummaryLines = [
        `- Identified subject: ${advisorState.subject || 'Not narrowed yet'}`,
        `- Active concern: ${advisorState.activeConcern || 'None yet'}`,
        `- Confirmed product in conversation: ${
          advisorState.resolvedProduct
            ? `${advisorState.resolvedProduct.brand} ${advisorState.resolvedProduct.name} (id: ${advisorState.resolvedProduct.id})`
            : 'None confirmed yet'
        }`,
        advisorState.previousProduct
          ? `- Previously discussed product (for comparison/swap): ${advisorState.previousProduct.brand} ${advisorState.previousProduct.name} (id: ${advisorState.previousProduct.id})`
          : null,
        advisorState.detectedBrands.length > 0
          ? `- Mentioned brands: ${advisorState.detectedBrands.join(', ')}`
          : null,
        advisorState.candidateProduct
          ? `- Possible phonetic/uncertain product candidate: ${advisorState.candidateProduct.brand} ${advisorState.candidateProduct.name} (id: ${advisorState.candidateProduct.id})`
          : null,
        advisorState.hasFlaking ? '- User reported flaking/peeling' : null,
        advisorState.hairArea ? `- Hair/scalp focus area: ${advisorState.hairArea}` : null,
        advisorState.afterWashing ? '- User timing detail: Appears right after washing (consider barrier stripping / rebound oiliness)' : null,
        advisorState.shineZone ? `- Facial zone detail: ${advisorState.shineZone}` : null,
        `- Last pending clarification type: ${advisorState.lastPendingClarification || 'None'}`,
        `- Already asked topics (DO NOT REPEAT): ${advisorState.askedTopics.join(', ') || 'None'}`,
      ]
        .filter(Boolean)
        .join('\n');

      const systemInstruction = `You are "خبيرة زوق | Zawq Beauty Advisor", a calm, knowledgeable, natural cosmetic skincare and haircare advisor in Egypt.

CRITICAL CONVERSATIONAL RULES:
1. Read the FULL multi-turn conversation history together with EXTRACTED CONVERSATION STATE below.
2. Understand colloquial Egyptian Arabic, spelling mistakes, phonetic Arabized brand/product names (e.g. "فيشي سيكالافات" or "لاروش سيكالافات" -> La Roche-Posay Cicaplast vs Avène Cicalfate), and Arabic-English mixed messages.
3. Interpret short replies ("منتج", "أيوه", "لا", "للوجه", "بشرتي دهنية") strictly inside the existing conversation context, and honor explicit user corrections overriding earlier assumptions.
4. NEVER repeat a question already asked or ask broad questions like "Are you talking about skin, hair, ingredients, or a product?" once a subject, concern, or product has already been identified!
5. Handle genuine ambiguity by asking ONLY ONE specific, relevant clarifying question. If the product was just identified, ask what the user wants to know about it (suitability, usage, ingredients).
6. Standardized metadata:
   - Set "topic" to the closest standardized value from: ${STANDARD_ADVISOR_TOPICS.join(', ')}.
   - Set "pendingClarification" to one of: general_subject, product_disambiguation, product_name, product_goal, shine_subject, facial_shine_detail, gaps_area, acne_type, routine_skintype, hair_area, shelf_item, or "" if no clarification is needed.
7. Product grounding:
   - Recommend ONLY exact "id" values from the Verified Catalog below.
   - Never invent prices, ratings, availability, or ingredients. If an entry says "Ingredients unavailable" or "Price unavailable", state that honestly. Never claim certainty when a product mention is ambiguous.
8. Medical safety: Cosmetic guidance only—never diagnose diseases or claim cosmetics cure medical conditions.

EXTRACTED CONVERSATION STATE:
${stateSummaryLines}

SAVED USER CONTEXT:
- Known skin type: ${advisorState.skinType === 'All' ? 'Not specified yet' : advisorState.skinType}
- Concerns: ${skinConcerns.join(', ') || 'None specified'}
- Ingredients/traits to avoid: ${avoidIngredients.join(', ') || 'None specified'}
- Budget ceiling: ${budgetMaxEgp !== null && budgetMaxEgp !== undefined ? `${budgetMaxEgp} EGP` : 'Flexible'}
- Already owned products: ${ownedNames || 'None reported'}${scanContextStr}

VERIFIED FOCUSED CATALOG (${focusedCatalog.itemCount} relevant entries):
${focusedCatalog.summary}

Respond naturally and concisely in ${replyLang === 'ar' ? 'Arabic (warm Egyptian/clear Arabic matching the user tone)' : 'English'}.`;

      const structuredContents = messages.map((m) => ({
        role: (m.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
        parts: [{ text: m.text }],
      }));

      const lastAssistantText = [...messages].reverse().find((m) => m.role === 'assistant')?.text || '';
      const geminiBypassedForLegacyCooldown = Boolean(ai) && now() < geminiQuotaCooldownUntil;

      const chainResult = await advisorChain({
        geminiClient: geminiBypassedForLegacyCooldown ? null : ai,
        geminiModel: AI_MODEL,
        openrouterApiKey,
        openrouterModel: process.env.OPENROUTER_ADVISOR_MODEL,
        groqApiKey,
        groqModel: process.env.GROQ_ADVISOR_MODEL,
        systemInstruction,
        structuredContents,
        trustedCatalogMap: TRUSTED_CATALOG_MAP,
        advisorState,
        lastAssistantText,
        replyLang,
        budgetMaxEgp,
        appUrl: process.env.APP_URL,
      });

      if (chainResult.handled && chainResult.output && chainResult.source) {
        return res.json({
          reply: chainResult.output.reply,
          detectedLanguage: replyLang,
          recommendedProducts: chainResult.output.recommendedProducts,
          conflictNotices,
          redFlag: false,
          needsClarification: chainResult.output.needsClarification,
          topic: chainResult.output.topic,
          pendingClarification: chainResult.output.pendingClarification,
          source: chainResult.source,
          fallbackReason: chainResult.safetyRefusal ? null : chainResult.fallbackReason,
        });
      }

      const fallbackReason: FallbackReason = chainResult.fallbackReason ?? 'unavailable';

      const engineResult = generateAdvisorReply({
        messages,
        language: uiLanguage,
        catalog: TRUSTED_CATALOG,
        tasteDna: {
          skinType: skinType as any,
          avoidIngredients,
          skinConcerns,
          budgetMaxEgp,
        },
        ownedProductIds,
        lastShelfScan,
      });

      return res.json({
        ...engineResult,
        pendingClarification:
          engineResult.pendingClarification ??
          inferPendingClarificationFromAssistant(
            engineResult.reply,
            engineResult.topic,
            undefined,
            engineResult.needsClarification
          ),
        fallbackReason: engineResult.redFlag ? null : (fallbackReason ?? 'unavailable'),
      });
    })
  );

  // 8. Authoritative Server-Side Account Deletion & Orphaned Feed Subcollection Cleanup Routes
  expressApp.delete(
    '/api/feed-posts/:postId',
    makeIpLimiter('delete-feed-post', FIFTEEN_MINUTES_MS, 30),
    authMiddleware,
    makeUidLimiter('delete-feed-post', FIFTEEN_MINUTES_MS, 20),
    asyncHandler(async (req, res) => {
      if (!req.auth) {
        return res.status(401).json({ error: 'AUTH_REQUIRED' });
      }
      const postId = typeof req.params.postId === 'string' ? req.params.postId : '';
      const result = await deleteFeedPostRecursively({
        postId,
        auth: req.auth,
        backend: options.adminCleanupBackend,
      });
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.post(
    '/api/admin/cleanup-orphans',
    makeIpLimiter('admin-cleanup-orphans', FIFTEEN_MINUTES_MS, 15),
    authMiddleware,
    makeUidLimiter('admin-cleanup-orphans', FIFTEEN_MINUTES_MS, 10),
    express.json({ limit: '4kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) {
        return res.status(401).json({ error: 'AUTH_REQUIRED' });
      }
      const body =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const dryRun = body.dryRun === true;
      const limitNum = typeof body.limit === 'number' ? body.limit : undefined;
      const result = await cleanupOrphanedFeedSubcollections({
        auth: req.auth,
        dryRun,
        limit: limitNum,
        backend: options.adminCleanupBackend,
      });
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.post(
    '/api/account/delete',
    makeIpLimiter('account-delete', FIFTEEN_MINUTES_MS, 10),
    authMiddleware,
    makeUidLimiter('account-delete', FIFTEEN_MINUTES_MS, 5),
    express.json({ limit: '4kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) {
        return res.status(401).json({ error: 'AUTH_REQUIRED' });
      }
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({
          error: 'INVALID_REQUEST_BODY',
          messageEn: 'Account deletion request body must be a JSON object.',
          messageAr: 'تنسيق طلب حذف الحساب غير صالح.',
        });
      }
      const bodyRecord = req.body as Record<string, unknown>;
      const forbiddenUidFields = [
        'uid',
        'targetUid',
        'userId',
        'targetUserId',
        'accountUid',
        'ownerUid',
      ];
      if (
        forbiddenUidFields.some(
          (field) =>
            Object.prototype.hasOwnProperty.call(bodyRecord, field) &&
            bodyRecord[field] !== undefined
        )
      ) {
        return res.status(400).json({
          error: 'TARGET_UID_NOT_ALLOWED',
          messageEn: 'Account deletion identity is derived exclusively from your verified session token.',
          messageAr: 'يتم تحديد الحساب للحذف حصرياً من رمز الجلسة الموثق.',
        });
      }
      const result = await deleteAccountServerSide({
        auth: req.auth,
        backend: options.adminCleanupBackend,
        nowMs: now,
      });
      return res.status(result.status).json(result.body);
    })
  );

  // 9. Cash-on-Delivery (COD) Full-Size Ordering & Admin Order Management Routes
  const optionalAuthMiddleware = (req: Request, res: Response, next: NextFunction): void => {
    const authHeader = req.headers?.authorization;
    if (typeof authHeader !== 'string' || !authHeader.trim()) {
      req.auth = undefined;
      next();
      return;
    }
    void authMiddleware(req, res, next);
  };

  expressApp.get(
    '/api/orders/shipping-config',
    makeIpLimiter('orders-shipping-config', FIFTEEN_MINUTES_MS, 120),
    asyncHandler(async (_req, res) => {
      const result = await getShippingConfigServerSide({
        backend: options.orderBackend,
        shippingFeeEnvOverride: options.shippingFeeEnvOverride,
        isProduction,
      });
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.post(
    '/api/orders',
    makeIpLimiter('create-order', FIFTEEN_MINUTES_MS, 25),
    optionalAuthMiddleware,
    makeUidLimiter('create-order', FIFTEEN_MINUTES_MS, 20),
    express.json({ limit: '32kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      const result = await createCodOrderServerSide(
        {
          body: req.body,
          auth: req.auth,
        },
        {
          backend: options.orderBackend,
          trustedCatalogMap: TRUSTED_CATALOG_MAP,
          now,
          isProduction,
          shippingFeeEnvOverride: options.shippingFeeEnvOverride,
          notificationWebhookUrl: options.notificationWebhookUrl,
          fetchImpl: options.fetchImpl,
        }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.get(
    '/api/orders/my',
    makeIpLimiter('my-orders', FIFTEEN_MINUTES_MS, 60),
    authMiddleware,
    makeUidLimiter('my-orders', FIFTEEN_MINUTES_MS, 40),
    asyncHandler(async (req, res) => {
      if (!req.auth) {
        return res.status(401).json({ error: 'AUTH_REQUIRED' });
      }
      const result = await listMyCodOrdersServerSide(req.auth, {
        backend: options.orderBackend,
      });
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.get(
    '/api/admin/orders',
    makeIpLimiter('admin-orders-list', FIFTEEN_MINUTES_MS, 90),
    authMiddleware,
    makeUidLimiter('admin-orders-list', FIFTEEN_MINUTES_MS, 60),
    asyncHandler(async (req, res) => {
      if (!req.auth) {
        return res.status(401).json({ error: 'AUTH_REQUIRED' });
      }
      const result = await listAdminCodOrdersServerSide(req.auth, {
        backend: options.orderBackend,
      });
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.patch(
    '/api/admin/orders/:orderId/status',
    makeIpLimiter('admin-order-status', FIFTEEN_MINUTES_MS, 60),
    authMiddleware,
    makeUidLimiter('admin-order-status', FIFTEEN_MINUTES_MS, 45),
    express.json({ limit: '8kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) {
        return res.status(401).json({ error: 'AUTH_REQUIRED' });
      }
      const orderId = typeof req.params.orderId === 'string' ? req.params.orderId : '';
      const result = await updateAdminCodOrderStatusServerSide(
        {
          auth: req.auth,
          orderId,
          body: req.body,
        },
        {
          backend: options.orderBackend,
          now,
        }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.patch(
    '/api/admin/shipping-config',
    makeIpLimiter('admin-shipping-config', FIFTEEN_MINUTES_MS, 20),
    authMiddleware,
    makeUidLimiter('admin-shipping-config', FIFTEEN_MINUTES_MS, 15),
    express.json({ limit: '4kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) {
        return res.status(401).json({ error: 'AUTH_REQUIRED' });
      }
      const result = await updateAdminShippingConfigServerSide(
        {
          auth: req.auth,
          body: req.body,
        },
        {
          backend: options.orderBackend,
          now,
        }
      );
      return res.status(result.status).json(result.body);
    })
  );

  // 10. Supplier & Batch Inventory Routes (public sanitized availability + admin management)
  expressApp.get(
    '/api/inventory/availability',
    makeIpLimiter('public-inventory-availability', FIFTEEN_MINUTES_MS, 180),
    asyncHandler(async (_req, res) => {
      const result = await listPublicInventoryAvailabilityServerSide({
        backend: options.inventoryBackend,
        now,
      });
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.get(
    '/api/admin/suppliers',
    makeIpLimiter('admin-suppliers-list', FIFTEEN_MINUTES_MS, 90),
    authMiddleware,
    makeUidLimiter('admin-suppliers-list', FIFTEEN_MINUTES_MS, 60),
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const result = await listAdminSuppliersServerSide(req.auth, {
        backend: options.supplierBackend,
        now,
      });
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.get(
    '/api/admin/suppliers/:supplierId',
    makeIpLimiter('admin-supplier-detail', FIFTEEN_MINUTES_MS, 90),
    authMiddleware,
    makeUidLimiter('admin-supplier-detail', FIFTEEN_MINUTES_MS, 60),
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const supplierId = typeof req.params.supplierId === 'string' ? req.params.supplierId : '';
      const result = await getAdminSupplierDetailServerSide(req.auth, supplierId, {
        backend: options.supplierBackend,
        now,
      });
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.post(
    '/api/admin/suppliers',
    makeIpLimiter('admin-suppliers-create', FIFTEEN_MINUTES_MS, 40),
    authMiddleware,
    makeUidLimiter('admin-suppliers-create', FIFTEEN_MINUTES_MS, 30),
    express.json({ limit: '32kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const result = await createAdminSupplierServerSide(
        { auth: req.auth, body: req.body },
        { backend: options.supplierBackend, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.patch(
    '/api/admin/suppliers/:supplierId',
    makeIpLimiter('admin-suppliers-update', FIFTEEN_MINUTES_MS, 60),
    authMiddleware,
    makeUidLimiter('admin-suppliers-update', FIFTEEN_MINUTES_MS, 45),
    express.json({ limit: '32kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const supplierId = typeof req.params.supplierId === 'string' ? req.params.supplierId : '';
      const result = await updateAdminSupplierServerSide(
        { auth: req.auth, supplierId, body: req.body },
        { backend: options.supplierBackend, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.post(
    '/api/admin/suppliers/:supplierId/verify',
    makeIpLimiter('admin-suppliers-verify', FIFTEEN_MINUTES_MS, 40),
    authMiddleware,
    makeUidLimiter('admin-suppliers-verify', FIFTEEN_MINUTES_MS, 30),
    express.json({ limit: '8kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const supplierId = typeof req.params.supplierId === 'string' ? req.params.supplierId : '';
      const result = await verifyAdminSupplierServerSide(
        { auth: req.auth, supplierId, body: req.body },
        { backend: options.supplierBackend, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.get(
    '/api/admin/inventory/overview',
    makeIpLimiter('admin-inventory-overview', FIFTEEN_MINUTES_MS, 90),
    authMiddleware,
    makeUidLimiter('admin-inventory-overview', FIFTEEN_MINUTES_MS, 60),
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const result = await getAdminInventoryOverviewServerSide(req.auth, {
        backend: options.inventoryBackend,
        trustedCatalogMap: TRUSTED_CATALOG_MAP,
        now,
      });
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.get(
    '/api/admin/inventory/batches',
    makeIpLimiter('admin-inventory-batches', FIFTEEN_MINUTES_MS, 90),
    authMiddleware,
    makeUidLimiter('admin-inventory-batches', FIFTEEN_MINUTES_MS, 60),
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const result = await listAdminInventoryBatchesServerSide(
        req.auth,
        (req.query || {}) as Record<string, unknown>,
        { backend: options.inventoryBackend, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.post(
    '/api/admin/inventory/batches/receive',
    makeIpLimiter('admin-inventory-receive', FIFTEEN_MINUTES_MS, 60),
    authMiddleware,
    makeUidLimiter('admin-inventory-receive', FIFTEEN_MINUTES_MS, 45),
    express.json({ limit: '16kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const result = await receiveAdminStockBatchServerSide(
        { auth: req.auth, body: req.body },
        { backend: options.inventoryBackend, trustedCatalogMap: TRUSTED_CATALOG_MAP, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.post(
    '/api/admin/inventory/batches/:batchId/inspect',
    makeIpLimiter('admin-inventory-inspect', FIFTEEN_MINUTES_MS, 60),
    authMiddleware,
    makeUidLimiter('admin-inventory-inspect', FIFTEEN_MINUTES_MS, 45),
    express.json({ limit: '8kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const batchId = typeof req.params.batchId === 'string' ? req.params.batchId : '';
      const result = await inspectAdminBatchServerSide(
        { auth: req.auth, batchId, body: req.body },
        { backend: options.inventoryBackend, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.post(
    '/api/admin/inventory/batches/:batchId/adjust',
    makeIpLimiter('admin-inventory-adjust', FIFTEEN_MINUTES_MS, 60),
    authMiddleware,
    makeUidLimiter('admin-inventory-adjust', FIFTEEN_MINUTES_MS, 45),
    express.json({ limit: '8kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const batchId = typeof req.params.batchId === 'string' ? req.params.batchId : '';
      const result = await adjustAdminBatchStockServerSide(
        { auth: req.auth, batchId, body: req.body },
        { backend: options.inventoryBackend, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.get(
    '/api/admin/inventory/movements',
    makeIpLimiter('admin-inventory-movements', FIFTEEN_MINUTES_MS, 90),
    authMiddleware,
    makeUidLimiter('admin-inventory-movements', FIFTEEN_MINUTES_MS, 60),
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const result = await listAdminInventoryMovementsServerSide(
        req.auth,
        (req.query || {}) as Record<string, unknown>,
        { backend: options.inventoryBackend, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.get(
    '/api/admin/inventory/reservations',
    makeIpLimiter('admin-inventory-reservations', FIFTEEN_MINUTES_MS, 90),
    authMiddleware,
    makeUidLimiter('admin-inventory-reservations', FIFTEEN_MINUTES_MS, 60),
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const result = await listAdminInventoryReservationsServerSide(
        req.auth,
        (req.query || {}) as Record<string, unknown>,
        { backend: options.inventoryBackend, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.post(
    '/api/admin/inventory/reservations/release-expired',
    makeIpLimiter('admin-inventory-release-expired', FIFTEEN_MINUTES_MS, 30),
    authMiddleware,
    makeUidLimiter('admin-inventory-release-expired', FIFTEEN_MINUTES_MS, 20),
    express.json({ limit: '4kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const result = await releaseExpiredReservationsAdminServerSide(req.auth, {
        backend: options.inventoryBackend,
        now,
      });
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.get(
    '/api/admin/inventory/returns',
    makeIpLimiter('admin-inventory-returns-list', FIFTEEN_MINUTES_MS, 90),
    authMiddleware,
    makeUidLimiter('admin-inventory-returns-list', FIFTEEN_MINUTES_MS, 60),
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const result = await listAdminReturnInspectionsServerSide(req.auth, {
        backend: options.inventoryBackend,
        now,
      });
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.post(
    '/api/admin/inventory/returns',
    makeIpLimiter('admin-inventory-returns-create', FIFTEEN_MINUTES_MS, 45),
    authMiddleware,
    makeUidLimiter('admin-inventory-returns-create', FIFTEEN_MINUTES_MS, 30),
    express.json({ limit: '8kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const result = await createAdminReturnInspectionServerSide(
        { auth: req.auth, body: req.body },
        { backend: options.inventoryBackend, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.patch(
    '/api/admin/inventory/returns/:inspectionId',
    makeIpLimiter('admin-inventory-returns-decide', FIFTEEN_MINUTES_MS, 45),
    authMiddleware,
    makeUidLimiter('admin-inventory-returns-decide', FIFTEEN_MINUTES_MS, 30),
    express.json({ limit: '8kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) return res.status(401).json({ error: 'AUTH_REQUIRED' });
      const inspectionId =
        typeof req.params.inspectionId === 'string' ? req.params.inspectionId : '';
      const result = await decideAdminReturnInspectionServerSide(
        { auth: req.auth, inspectionId, body: req.body },
        { backend: options.inventoryBackend, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  // 11. Authenticated Admin-Only Open Beauty Facts Barcode Lookup Proxy
  expressApp.get(
    '/api/admin/catalog/open-beauty-facts/:barcode',
    makeIpLimiter('admin-obf-lookup', FIFTEEN_MINUTES_MS, 60),
    authMiddleware,
    makeUidLimiter('admin-obf-lookup', FIFTEEN_MINUTES_MS, 30),
    asyncHandler(async (req, res) => {
      if (!req.auth) {
        return res.status(401).json({ error: 'AUTH_REQUIRED' });
      }

      let isAdmin = false;
      try {
        if (options.isAdminUser) {
          isAdmin = await options.isAdminUser(req.auth);
        } else if (options.supplierBackend) {
          isAdmin = await options.supplierBackend.isAdminUser(req.auth);
        } else if (options.inventoryBackend) {
          isAdmin = await options.inventoryBackend.isAdminUser(req.auth);
        } else if (req.auth.emailVerified) {
          if (req.auth.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) {
            isAdmin = true;
          } else {
            const snap = await getFirebaseAdminFirestore()
              .collection('admins')
              .doc(req.auth.uid)
              .get();
            isAdmin = Boolean(snap.exists && snap.data()?.role === 'admin');
          }
        }
      } catch (err) {
        if (isStarterTierIamLimitationError(err)) {
          return res.status(503).json({
            error: 'ADMIN_VERIFICATION_UNAVAILABLE',
            iamLimitation: true,
            messageEn:
              'Admin role verification requires Firestore Admin IAM permissions unavailable in this runtime.',
            messageAr: 'تعذر التحقق من صلاحية المدير بسبب قيود صلاحيات الخادم.',
          });
        }
        throw err;
      }

      if (!isAdmin) {
        return res.status(403).json({
          error: 'ADMIN_REQUIRED',
          messageEn: 'Verified administrator access is required.',
          messageAr: 'يلزم صلاحية مدير موثق للبحث عن بيانات المنتجات.',
        });
      }

      const rawBarcode = typeof req.params.barcode === 'string' ? req.params.barcode : '';
      const excludeProductId =
        typeof req.query.excludeProductId === 'string'
          ? req.query.excludeProductId.trim().slice(0, 128)
          : undefined;

      const result = await lookupOpenBeautyFactsProduct(rawBarcode, {
        fetchImpl: options.fetchImpl,
        cache: obfCache,
        now,
        userAgent: options.obfUserAgent,
        timeoutMs: options.obfTimeoutMs,
        trustedCatalog: TRUSTED_CATALOG,
        excludeProductId,
      });

      return res.status(result.status).json(result.body);
    })
  );

  // 12. Authenticated Admin-Only Catalog Persistence & Enrichment Audit Log Routes
  expressApp.post(
    '/api/admin/catalog/audit-log',
    makeIpLimiter('admin-catalog-audit-write', FIFTEEN_MINUTES_MS, 180),
    authMiddleware,
    makeUidLimiter('admin-catalog-audit-write', FIFTEEN_MINUTES_MS, 150),
    express.json({ limit: '16kb' }),
    requireJsonContentType,
    asyncHandler(async (req, res) => {
      if (!req.auth) {
        return res.status(401).json({ error: 'AUTH_REQUIRED' });
      }
      const result = await recordCatalogAuditServerSide(
        { auth: req.auth, body: req.body },
        { backend: catalogAuditBackend, now }
      );
      return res.status(result.status).json(result.body);
    })
  );

  expressApp.get(
    '/api/admin/catalog/audit-log',
    makeIpLimiter('admin-catalog-audit-list', FIFTEEN_MINUTES_MS, 90),
    authMiddleware,
    makeUidLimiter('admin-catalog-audit-list', FIFTEEN_MINUTES_MS, 60),
    asyncHandler(async (req, res) => {
      if (!req.auth) {
        return res.status(401).json({ error: 'AUTH_REQUIRED' });
      }
      const rawLimit = Number(req.query.limit);
      const limit = Number.isFinite(rawLimit) ? rawLimit : 50;
      const result = await listCatalogAuditServerSide(
        { auth: req.auth, limit },
        { backend: catalogAuditBackend }
      );
      return res.status(result.status).json(result.body);
    })
  );

  // Unknown /api/* routes return JSON 404 (never Vite or SPA index.html)
  expressApp.use('/api', apiNotFoundHandler);

  // Sanitized JSON error handling for /api/* routes (400, 413, 415, 429, 500)
  expressApp.use('/api', apiErrorHandler);

  return expressApp;
}

export const app = createApp();

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution && process.env.NODE_ENV !== 'test') {
  const port = process.env.PORT || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.use(apiErrorHandler);

  // Periodic background sweep for expired COD reservations (releases abandoned holds cleanly)
  const EXPIRY_SWEEP_INTERVAL_MS = 15 * 60 * 1000;
  setInterval(() => {
    void releaseExpiredReservationsServerSide().catch(() => {
      // Quietly tolerate Starter Tier IAM limitation or transient offline preview runtimes
    });
  }, EXPIRY_SWEEP_INTERVAL_MS).unref();

  app.listen(port, () => {
    console.log(`Zawq app listening on port ${port}`);
  });
}
