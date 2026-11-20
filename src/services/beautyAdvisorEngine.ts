import { Product } from '../types';
import {
  ActiveConflictNotice,
  analyzeActiveConflicts,
  getMedicalRedFlagNotice,
  hasMedicalRedFlags,
} from './ingredientRules';
import { TasteDNAProfile } from './tasteDnaService';
import {
  areEquivalentProductIds,
  deduplicateCatalogProducts,
  findProductByIdOrAlias,
  isProductIdInListOrAlias,
  resolveCanonicalProductId,
} from './productIdentity';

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

export interface AdvisorResult {
  reply: string;
  detectedLanguage: 'en' | 'ar';
  recommendedProducts: AdvisorRecommendation[];
  conflictNotices: ActiveConflictNotice[];
  redFlag: boolean;
  redFlagTitle?: string;
  needsClarification: boolean;
  topic: string;
  pendingClarification?: PendingClarificationType;
  source: AdvisorSource;
  fallbackReason?: FallbackReason;
}

export interface ProductMentionResolution {
  exactProducts: Product[];
  candidateProducts: Product[];
  detectedBrands: string[];
  outsideBrand?: string;
  outsideProductHint?: string;
  hasUncertainty: boolean;
  rawTerm?: string;
}

export type AdvisorSubject = 'skin' | 'hair' | 'product' | 'ingredient' | 'routine' | null;

export type PendingClarificationType =
  | 'general_subject'
  | 'product_disambiguation'
  | 'product_name'
  | 'product_goal'
  | 'shine_subject'
  | 'facial_shine_detail'
  | 'gaps_area'
  | 'acne_type'
  | 'routine_skintype'
  | 'hair_area'
  | 'shelf_item'
  | null;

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

function arabicWordToPhonetic(word: string): string {
  const map: Record<string, string> = {
    ا: 'a',
    ب: 'b',
    ت: 't',
    ث: 's',
    ج: 'g',
    ح: 'h',
    خ: 'kh',
    د: 'd',
    ض: 'd',
    ذ: 'z',
    ز: 'z',
    ظ: 'z',
    ر: 'r',
    س: 's',
    ص: 's',
    ش: 'sh',
    ط: 't',
    ع: 'a',
    غ: 'gh',
    ف: 'f',
    ق: 'k',
    ك: 'k',
    ل: 'l',
    م: 'm',
    ن: 'n',
    ه: 'h',
    و: 'o',
    ي: 'i',
  };
  let out = '';
  for (const ch of word) {
    if (map[ch]) out += map[ch];
    else if (/[a-z0-9]/.test(ch)) out += ch;
  }
  return out;
}

function toPhoneticCanonical(word: string): string {
  const base = /[\u0600-\u06FF]/.test(word) ? arabicWordToPhonetic(word) : word.toLowerCase();
  return base
    .replace(/ph/g, 'f')
    .replace(/sh/g, 'x')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/q/g, 'k')
    .replace(/[pv]/g, 'f')
    .replace(/b/g, 'f')
    .replace(/(.)\1+/g, '$1');
}

function consonantSkeleton(s: string): string {
  return toPhoneticCanonical(s).replace(/[aeiouy]/g, '');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

function phoneticSimilarity(tokenA: string, tokenB: string): number {
  const cA = toPhoneticCanonical(tokenA);
  const cB = toPhoneticCanonical(tokenB);
  if (!cA || !cB) return 0;
  if (cA === cB) return 1;
  const maxLen = Math.max(cA.length, cB.length);
  const fullScore = 1 - levenshtein(cA, cB) / maxLen;

  const sA = consonantSkeleton(tokenA);
  const sB = consonantSkeleton(tokenB);
  const skelMax = Math.max(sA.length, sB.length, 1);
  const skelScore = sA && sB ? 1 - levenshtein(sA, sB) / skelMax : 0;

  return Math.max(fullScore, skelScore * 0.95);
}

interface BrandPattern {
  canonical: string;
  inCatalog: boolean;
  regex: RegExp;
}

const KNOWN_BRAND_PATTERNS: BrandPattern[] = [
  { canonical: 'La Roche-Posay', inCatalog: true, regex: /(la\s*roche|laroche|لاروش|لا\s*روش|بوزيه|بوزاي)/ },
  { canonical: 'The Ordinary', inCatalog: true, regex: /(ordinary|اورديناري|اوريناري|ارديناري|ذ[ا]?\s*اورديناري)/ },
  { canonical: 'CeraVe', inCatalog: true, regex: /(cerave|سيرافي|سيرا\s*في)/ },
  { canonical: 'Bioderma', inCatalog: true, regex: /(bioderma|بيوديرما|بايوديرما)/ },
  { canonical: 'COSRX', inCatalog: true, regex: /(cosrx|كوسركس|كوس\s*ار\s*اكس)/ },
  { canonical: 'Beauty of Joseon', inCatalog: true, regex: /(joseon|جوسون|جوسين)/ },
  { canonical: 'SkinCeuticals', inCatalog: true, regex: /(skinceuticals|سكنسوتيكالز|سكينسوتيكالز)/ },
  { canonical: "L'Oréal Paris", inCatalog: true, regex: /(loreal|لوريال)/ },
  { canonical: 'Eucerin', inCatalog: true, regex: /(eucerin|يوسيرين|اوسيرين)/ },
  { canonical: 'SKIN1004', inCatalog: true, regex: /(skin1004|سكن\s*1004)/ },
  { canonical: 'Mielle', inCatalog: true, regex: /(mielle|ميلي)/ },
  { canonical: 'Olaplex', inCatalog: true, regex: /(olaplex|اولابلكس|اولابليكس)/ },
  { canonical: 'Kérastase', inCatalog: true, regex: /(kerastase|كيراستاس)/ },
  { canonical: 'Vichy', inCatalog: false, regex: /(vichy|فيشي)/ },
  { canonical: 'Avène', inCatalog: false, regex: /(avene|افين)/ },
  { canonical: 'Garnier', inCatalog: false, regex: /(garnier|غارنييه|جارنييه)/ },
  { canonical: 'Neutrogena', inCatalog: false, regex: /(neutrogena|نيتروجينا|نيوتروجينا)/ },
];

interface ProductAliasEntry {
  productId: string;
  brand: string;
  exactRegex: RegExp;
  fuzzyLatinTargets: string[];
  uncertainPhoneticRegex?: RegExp;
}

const PRODUCT_ALIAS_ENTRIES: ProductAliasEntry[] = [
  {
    productId: 'lrp-cicaplast-baume',
    brand: 'La Roche-Posay',
    exactRegex: /(سيكابلاست|سيكا\s*بلاست|cicaplast)/,
    fuzzyLatinTargets: ['cicaplast', 'baume'],
    uncertainPhoneticRegex: /(سيكالافات|سيكالافيت|سيكالفيت|سيكافيت|سيكا\s*لافات|cicalfate|sikalafat)/,
  },
  {
    productId: 'lrp-effaclar',
    brand: 'La Roche-Posay',
    exactRegex: /(ايفاكلار|افاكلار|effaclar)/,
    fuzzyLatinTargets: ['effaclar'],
  },
  {
    productId: 'ordinary-niacinamide',
    brand: 'The Ordinary',
    exactRegex: /(نياسيناميد|niacinamide)/,
    fuzzyLatinTargets: ['niacinamide'],
  },
  {
    productId: 'ordinary-hyaluronic',
    brand: 'The Ordinary',
    exactRegex: /(هيالورونيك|hyaluronic)/,
    fuzzyLatinTargets: ['hyaluronic'],
  },
  {
    productId: 'boj-glow-serum',
    brand: 'Beauty of Joseon',
    exactRegex: /(بروبوليس|عكبر|جلو\s*سيروم|propolis|glow\s*serum)/,
    fuzzyLatinTargets: ['propolis', 'joseon'],
  },
  {
    productId: 'cosrx-snail-96',
    brand: 'COSRX',
    exactRegex: /(حلزون|snail|mucin)/,
    fuzzyLatinTargets: ['snail', 'mucin', 'cosrx'],
  },
  {
    productId: 'skinceuticals-ce-ferulic',
    brand: 'SkinCeuticals',
    exactRegex: /(فيروليك|ferulic|ce\s*ferulic)/,
    fuzzyLatinTargets: ['ferulic', 'skinceuticals'],
  },
  {
    productId: 'bioderma-sensibio',
    brand: 'Bioderma',
    exactRegex: /(سينسيبيو|ميسيلار|sensibio|micellar)/,
    fuzzyLatinTargets: ['sensibio', 'micellar', 'bioderma'],
  },
  {
    productId: 'cerave-hydrating-serum',
    brand: 'CeraVe',
    exactRegex: /(سيرافي.*هيالورونيك|cerave.*hyaluronic)/,
    fuzzyLatinTargets: [],
  },
  {
    productId: 'loreal-revitalift-filler',
    brand: "L'Oréal Paris",
    exactRegex: /(ريفايتاليفت|ريفايتلاليفت|revitalift)/,
    fuzzyLatinTargets: ['revitalift'],
  },
];

export function resolveProductMentions(text: string, catalog: Product[]): ProductMentionResolution {
  const norm = normalizeForMatch(text);
  if (!norm) {
    return { exactProducts: [], candidateProducts: [], detectedBrands: [], hasUncertainty: false };
  }

  const detectedBrandEntries = KNOWN_BRAND_PATTERNS.filter((b) => b.regex.test(norm));
  const detectedBrands = detectedBrandEntries.map((b) => b.canonical);
  const outsideBrandEntry = detectedBrandEntries.find((b) => !b.inCatalog);
  const inCatalogBrands = detectedBrandEntries.filter((b) => b.inCatalog).map((b) => b.canonical);

  const exactScores = new Map<string, number>();
  const candidateScores = new Map<string, { score: number; rawTerm: string }>();

  // 1. Direct name / Arabic name / token match across full catalog
  for (const p of catalog) {
    let score = 0;
    const pName = normalizeForMatch(p.name);
    const pNameAr = normalizeForMatch(p.nameAr || '');
    const pBrand = normalizeForMatch(p.brand);

    if (pName && pName.length >= 4 && norm.includes(pName)) score += 12;
    if (pNameAr && pNameAr.length >= 4 && norm.includes(pNameAr)) score += 12;

    const nameTokens = pName.split(/\s+/).filter((t) => t.length >= 4);
    const hitTokens = nameTokens.filter((t) => norm.includes(t));
    if (hitTokens.length >= 2) score += 7 + hitTokens.length;
    else if (hitTokens.length === 1 && pBrand && norm.includes(pBrand)) score += 7;

    if (score >= 6) {
      exactScores.set(p.id, Math.max(exactScores.get(p.id) || 0, score));
    }
  }

  // 2. Bilingual exact & fuzzy phonetic alias matching (handles typos like "سيكالافات")
  const words = norm.split(/\s+/).filter((w) => w.length >= 4);
  for (const alias of PRODUCT_ALIAS_ENTRIES) {
    const product = findProductByIdOrAlias(catalog, alias.productId);
    if (!product) continue;

    const brandMatches = detectedBrands.includes(alias.brand);
    const conflictingBrand = detectedBrands.length > 0 && !brandMatches;

    if (alias.exactRegex.test(norm)) {
      if (conflictingBrand) {
        candidateScores.set(product.id, { score: 8, rawTerm: norm });
      } else {
        // Note: generic ingredient words like "niacinamide" or "hyaluronic" alone should not treat as full product unless paired with brand or "product"
        const isGenericIngredientToken =
          (alias.productId === 'ordinary-niacinamide' || alias.productId === 'ordinary-hyaluronic') &&
          !brandMatches &&
          !/(اورديناري|اوريناري|ordinary|زنك|zinc|b5|بي\s*5)/.test(norm);
        if (!isGenericIngredientToken) {
          exactScores.set(product.id, Math.max(exactScores.get(product.id) || 0, brandMatches ? 12 : 8));
        }
      }
      continue;
    }

    // Explicit phonetic/cross-brand spelling match (e.g. "سيكالافات" between Cicaplast and Cicalfate):
    // When paired with La Roche-Posay -> resolves confidently to Cicaplast; otherwise -> candidate with uncertainty!
    if (alias.uncertainPhoneticRegex && alias.uncertainPhoneticRegex.test(norm)) {
      if (brandMatches) {
        exactScores.set(product.id, Math.max(exactScores.get(product.id) || 0, 11));
      } else {
        candidateScores.set(product.id, { score: 9, rawTerm: norm });
      }
      continue;
    }

    // Phonetic fuzzy match for misspellings like "سيكالافات" (Cicaplast / Cicalfate), "ايفاكلير" (Effaclar)
    let bestSim = 0;
    let matchedWord = '';
    for (const w of words) {
      for (const target of alias.fuzzyLatinTargets) {
        const sim = phoneticSimilarity(w, target);
        if (sim > bestSim) {
          bestSim = sim;
          matchedWord = w;
        }
      }
    }

    if (bestSim >= 0.72) {
      if (brandMatches) {
        // Brand confirmed + close phonetic match => confident identification!
        exactScores.set(product.id, Math.max(exactScores.get(product.id) || 0, 10));
      } else if (conflictingBrand || bestSim < 0.92) {
        // Conflicting brand (e.g. "فيشي سيكالافات") or uncertain spelling without brand
        candidateScores.set(product.id, { score: Math.round(bestSim * 10), rawTerm: matchedWord });
      } else {
        exactScores.set(product.id, Math.max(exactScores.get(product.id) || 0, 7));
      }
    }
  }

  // Also check if user mentioned an in-catalog brand + a distinctive product name word in extended catalog
  const GENERIC_FORM_TOKENS = new Set([
    'serum', 'cream', 'cleanser', 'foaming', 'hydrating', 'moisturizing', 'lotion', 'balm', 'baume',
    'fluide', 'fluid', 'water', 'essence', 'booster', 'concentrated', 'ultra', 'purifying', 'sensitive',
    'سيروم', 'السيروم', 'كريم', 'الكريم', 'غسول', 'الغسول', 'مرطب', 'المرطب', 'لوشن', 'بلسم', 'واقي', 'شمس',
  ]);
  if (inCatalogBrands.length > 0 && exactScores.size === 0) {
    for (const p of catalog) {
      if (!inCatalogBrands.some((b) => normalizeForMatch(p.brand).includes(normalizeForMatch(b)) || normalizeForMatch(b).includes(normalizeForMatch(p.brand)))) {
        continue;
      }
      const pWords = normalizeForMatch(p.name)
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !GENERIC_FORM_TOKENS.has(w));
      for (const uw of words) {
        if (GENERIC_FORM_TOKENS.has(uw)) continue;
        for (const pw of pWords) {
          if (phoneticSimilarity(uw, pw) >= 0.76) {
            exactScores.set(p.id, Math.max(exactScores.get(p.id) || 0, 9));
          }
        }
      }
    }
  }

  // 3. When an in-catalog brand is mentioned with product type or bottle-color cues (e.g., "غسول سيرافي الأخضر", "السيروم الأزرق بتاع لاروش")
  if (inCatalogBrands.length > 0 && exactScores.size === 0) {
    const wantsCleanser = /(غسول|منظف|فوم|جل\s*تنظيف|cleanser|wash|foaming|gel)/.test(norm);
    const wantsSerum = /(سيروم|ايسنس|امبول|serum|essence)/.test(norm);
    const wantsCream = /(كريم|مرطب|بلسم|لوشن|cream|balm|baume|moisturiz|fluide|lotion)/.test(norm);
    const wantsSunscreen = /(واقي|شمس|صن\s*بلوك|sun|spf|uv|anthelios)/.test(norm);
    const mentionsBlue = /(ازرق|الازرق|زرقاء|blue)/.test(norm);
    const mentionsGreen = /(اخضر|الاخضر|خضراء|green)/.test(norm);

    for (const p of catalog) {
      const pBrandNorm = normalizeForMatch(p.brand);
      const matchesCatalogBrand = inCatalogBrands.some(
        (b) => pBrandNorm.includes(normalizeForMatch(b)) || normalizeForMatch(b).includes(pBrandNorm)
      );
      if (!matchesCatalogBrand) continue;

      const pNameLow = p.name.toLowerCase();
      let matchScore = 0;

      if (wantsCleanser && /(cleanser|foaming|gel|wash|micellar)/.test(pNameLow)) matchScore += 6;
      if (wantsSerum && /(serum|essence|booster)/.test(pNameLow)) matchScore += 6;
      if (wantsCream && /(cream|balm|baume|fluide|lotion)/.test(pNameLow)) matchScore += 6;
      if (wantsSunscreen && /(sun|spf|uv|anthelios)/.test(pNameLow)) matchScore += 6;

      if (mentionsBlue && /hyalu b5|effaclar|anthelios|salicylic/.test(pNameLow)) matchScore += 4;
      if (mentionsGreen && /foaming cleanser|hydrating cleanser|blemish/.test(pNameLow)) matchScore += 4;

      if (matchScore >= 6) {
        candidateScores.set(p.id, {
          score: Math.max(candidateScores.get(p.id)?.score || 0, matchScore),
          rawTerm: norm,
        });
      }
    }
  }

  const exactProducts = deduplicateCatalogProducts(
    Array.from(exactScores.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => findProductByIdOrAlias(catalog, id))
      .filter((p): p is Product => Boolean(p))
  );

  const exactCanonicalIds = new Set(exactProducts.map((p) => resolveCanonicalProductId(p.id)));
  const candidateProducts = deduplicateCatalogProducts(
    Array.from(candidateScores.entries())
      .filter(([id]) => !exactScores.has(id) && !exactCanonicalIds.has(resolveCanonicalProductId(id)))
      .sort((a, b) => b[1].score - a[1].score)
      .map(([id]) => findProductByIdOrAlias(catalog, id))
      .filter((p): p is Product => Boolean(p))
  );

  // Detect Cicalfate specifically if phonetically close to "cicalfate" or "سيكالافات"
  let outsideProductHint: string | undefined;
  const mentionsCicalfatePhonetic =
    /(سيكالافات|سيكالافيت|سيكالفيت|سيكافيت|سيكا\s*لافات|cicalfate|sikalafat)/.test(norm) ||
    words.some((w) => phoneticSimilarity(w, 'cicalfate') >= 0.72);
  if (mentionsCicalfatePhonetic && !detectedBrands.includes('La Roche-Posay')) {
    outsideProductHint = 'Avène Cicalfate';
  }

  const firstCandidateEntry = Array.from(candidateScores.values())[0];

  return {
    exactProducts,
    candidateProducts,
    detectedBrands,
    outsideBrand: outsideBrandEntry?.canonical,
    outsideProductHint,
    hasUncertainty:
      exactProducts.length === 0 &&
      (candidateProducts.length > 0 || Boolean(outsideBrandEntry) || inCatalogBrands.length > 0),
    rawTerm: firstCandidateEntry?.rawTerm,
  };
}

export function findCatalogProductsInText(text: string, catalog: Product[]): Product[] {
  const res = resolveProductMentions(text, catalog);
  return res.exactProducts.length > 0 ? res.exactProducts : res.candidateProducts;
}

function extractSkinTypeFromText(text: string): TasteDNAProfile['skinType'] | null {
  const norm = normalizeForMatch(text);
  if (/(بشره دهنيه|وشي دهني|وش دهني|الوش الدهني|الدهنيه|الدهني|دهنيه|دهني|تزيت|بتزيت|oily)/.test(norm)) return 'Oily';
  if (/(بشره جافه|وشي جاف|وش جاف|الوش الجاف|الجافه|الجاف|جافه|جاف|جفاف|قشور|dry)/.test(norm)) return 'Dry';
  if (/(مختلطه|مختلط|تي زون|combination|t-zone|tzone)/.test(norm)) return 'Combination';
  if (/(حساسه|حساس|تحسس|بتحمر|تتهيج|sensitive)/.test(norm)) return 'Sensitive';
  if (/(عاديه|عادي|متوازنه|normal)/.test(norm)) return 'Normal';
  return null;
}

function skinTypeLabelAr(skinType?: string): string {
  switch (skinType) {
    case 'Oily':
      return 'الدهنية';
    case 'Dry':
      return 'الجافة';
    case 'Combination':
      return 'المختلطة';
    case 'Sensitive':
      return 'الحساسة';
    case 'Normal':
      return 'العادية';
    default:
      return '';
  }
}

export function inferPendingClarificationFromAssistant(
  text: string,
  topic?: string,
  explicitPending?: PendingClarificationType,
  needsClarification?: boolean
): PendingClarificationType {
  if (explicitPending) return explicitPending;
  if (topic === 'general_clarify' || topic === 'general_clarify_alt') return 'general_subject';
  if (topic === 'product_disambiguation') return 'product_disambiguation';
  if (topic === 'product_need_name') return 'product_name';
  if (topic === 'product_goal_clarify' || topic === 'product_goal_followup') return 'product_goal';
  if (topic === 'clarify_shine') return 'shine_subject';
  if (topic === 'facial_shine_clarify' || topic === 'skin_shine_followup') return 'facial_shine_detail';
  if (topic === 'clarify_gaps') return 'gaps_area';
  if (topic === 'acne_clarify') return 'acne_type';
  if (topic === 'routine_clarify_skintype') return 'routine_skintype';
  if (topic === 'haircare') return 'hair_area';
  if (topic === 'product_suitability_scan_clarify') return 'shelf_item';

  const n = normalizeForMatch(text);
  if (/(البشره.*الشعر.*مكون.*منتج|skin.*hair.*ingredient.*product)/.test(n)) {
    return 'general_subject';
  }
  if (/(تقصد[ي]? لاروش|did you mean la roche|قريب من.*سيكابلاست|أي منتج تحديدا تقصديه|which .* product did you mean)/.test(n)) {
    return 'product_disambiguation';
  }
  if (/(اكتبيلي اسم المنتج|اسم المنتج والبراند|share the product name|full product name)/.test(n)) {
    return 'product_name';
  }
  if (/(حابه تعرفي عنه ايه|تقصد[ي]? تسالي هل يناسب|what would you like to know about)/.test(n)) {
    return 'product_goal';
  }
  if (/(فروه الراس ولا الحواجب|scalp or your eyebrows)/.test(n)) {
    return 'gaps_area';
  }
  if (/(لمعان البشره.*ولا لمعان الشعر|excess facial shine.*or hair shine)/.test(n)) {
    return 'shine_subject';
  }
  if (/(منطقه الانف والجبهه.*ولا في الوجه كله|forehead and nose.*whole face|تي زون|t-zone)/.test(n)) {
    return 'facial_shine_detail';
  }
  if (/((?:رووس|رءوس) سوداء وبيضاء.*ولا حبوب ملتهبه|blackheads and whiteheads.*or red, inflamed)/.test(n)) {
    return 'acne_type';
  }
  if (/(ايه نوع بشرتك|نوع بشرتك|what is your skin type|skin type)/.test(n) && needsClarification !== false) {
    return 'routine_skintype';
  }
  if (/(الفروه.*ولا.*الخصلات|scalp.*or.*strands)/.test(n) && needsClarification !== false) {
    return 'hair_area';
  }
  return null;
}

function isShortAffirmation(norm: string): boolean {
  return /^(ايوه|ايوة|ايوا|نعم|اه|آه|تمام|صح|بالظبط|مظبوط|yes|yeah|yep|yup|correct|exactly|ok|okay)$/.test(norm);
}

function isShortNegationOrCorrection(norm: string): boolean {
  return /^(لا|لأ|مش|غلط|no|nope|not really)/.test(norm) || /(مش قصدي|قصدي|اقصد|i meant|no i mean)/.test(norm);
}

type ProductIntentType =
  | 'suitability'
  | 'usage'
  | 'am_spf'
  | 'purging'
  | 'texture'
  | 'ingredients'
  | 'price'
  | 'compare'
  | 'swap'
  | null;

function detectProductIntent(norm: string): ProductIntentType {
  if (/(ابدل|بديل|استبدل|اغيره|مكانه|instead of|replace|swap)/.test(norm)) return 'swap';
  if (/(قارن|الفرق|احسن|افضل|compare|vs|difference)/.test(norm)) return 'compare';
  if (/(بيعمل حبوب|يطلع حبوب|حبوب في الاول|بيرجع حبوب|تطهير|purge|purging|cause breakouts|breakouts at first)/.test(norm)) {
    return 'purging';
  }
  if (/(الصبح|صباحا|قبل الشمس|تحت واقي|تحت الصن|قبل النزول|morning|before sun|under spf|sunscreen|daytime)/.test(norm)) {
    return 'am_spf';
  }
  if (/(تقيل|ثقيل|خفيف|بيلزق|لزج|ملمس|قوام|دهني|heavy|sticky|greasy|lightweight|texture)/.test(norm)) {
    return 'texture';
  }
  if (/(يناسب|ينفع|مناسب|تناسب|suit|good for|fit my|worth)/.test(norm)) return 'suitability';
  if (/(استخدم|طريقة|ازاي|كيف|امتي|بالليل|how to use|apply|when to use)/.test(norm)) return 'usage';
  if (/(مكون|مكونات|يحتوي|فيه ايه|ingredients|contain|formula)/.test(norm)) return 'ingredients';
  if (/(سعر|بكام|كام|تمنه|price|cost|egp)/.test(norm)) return 'price';
  return null;
}

function wantsRecommendationCue(norm: string): boolean {
  return /(استخدم ايه|اجيب ايه|اشتري ايه|ترشحي|تنصحيني|ايه المناسب|اعمل ايه|اختار ايه|علاجه ايه|الحل ايه|what should i use|recommend|suggest|what to use|which product)/.test(
    norm
  );
}

export function extractConversationState(params: {
  messages: AdvisorTurn[];
  catalog: Product[];
  tasteDna?: Partial<TasteDNAProfile>;
  ownedProductIds?: string[];
  lastShelfScan?: ShelfScanContext | null;
}): AdvisorConversationState {
  const { messages, catalog, tasteDna } = params;

  const state: AdvisorConversationState = {
    subject: null,
    activeConcern: null,
    skinType: tasteDna?.skinType && tasteDna.skinType !== 'All' ? tasteDna.skinType : 'All',
    shineZone: null,
    afterWashing: false,
    tightnessAfterWash: false,
    hasFlaking: false,
    hairArea: null,
    acneType: null,
    gapArea: null,
    gapTiming: null,
    resolvedProduct: null,
    previousProduct: null,
    candidateProduct: null,
    detectedBrands: [],
    outsideProductHint: undefined,
    lastPendingClarification: null,
    askedTopics: [],
  };

  for (let i = 0; i < messages.length; i++) {
    const turn = messages[i];
    if (turn.role === 'assistant') {
      if (turn.topic) state.askedTopics.push(turn.topic);
      const pending = inferPendingClarificationFromAssistant(
        turn.text,
        turn.topic,
        turn.pendingClarification,
        turn.needsClarification
      );
      state.lastPendingClarification = pending;
      // Preserve single non-ambiguous recommended product from Gemini/assistant turn if no resolvedProduct set yet
      if (
        !state.resolvedProduct &&
        pending !== 'product_disambiguation' &&
        turn.topic !== 'product_disambiguation' &&
        Array.isArray(turn.recommendedProductIds) &&
        turn.recommendedProductIds.length === 1
      ) {
        const match = catalog.find((p) => p.id === turn.recommendedProductIds![0]);
        if (match) {
          state.resolvedProduct = match;
        }
      }
      continue;
    }

    const norm = normalizeForMatch(turn.text);
    const isLatestTurn = i === messages.length - 1;

    // 1. Skin type & flaking / hair area extraction across turns
    const explicitSkin = extractSkinTypeFromText(turn.text);
    const turnProductIntent = detectProductIntent(norm);
    const turnAsksProductFollowupWithSkin =
      (turnProductIntent === 'suitability' || turnProductIntent === 'price' || turnProductIntent === 'ingredients' || turnProductIntent === 'usage') &&
      Boolean(state.resolvedProduct || state.candidateProduct);

    if (explicitSkin) {
      state.skinType = explicitSkin;
      if (!state.subject) state.subject = 'skin';
    }
    if (/(تقشر|بتقشر|بيقشر|قشور|قشره|flak|peel|dandruff)/.test(norm)) {
      state.hasFlaking = true;
    }
    if (/(فروه|راس|راسي|scalp)/.test(norm)) {
      state.hairArea = 'scalp';
    } else if (/(اطراف|خصل|هيشان|تقصف|strands|ends|frizz)/.test(norm)) {
      state.hairArea = 'strands';
    }

    // 2. Subject & explicit correction detection (check explicit negations/corrections first!)
    const correctsToHair = /(مش بشرتي|مش وشي|مش للوش|مش في وشي|قصدي شعري|قصدي الشعر|قصدي فروه|في فروه راسي مش|طلع في فروه|طلع في راسي|طلع في شعري|not my face|meant my scalp|meant my hair)/.test(norm);
    const correctsToSkin = /(مش شعري|مش للشعر|مش فروه|مش في شعري|قصدي بشرتي|قصدي وشي|قصدي البشره|not my hair|meant my skin|meant my face)/.test(norm);
    const correctsAwayFromProduct = /(مش قصدي المنتج|مش عن منتج|مش بتكلم عن منتج|سيبك من المنتج|مش المنتج ده|not about that product|nevermind the product|forget the product)/.test(norm);

    if (correctsAwayFromProduct) {
      state.resolvedProduct = null;
      state.candidateProduct = null;
      state.outsideProductHint = undefined;
      if (state.subject === 'product') state.subject = null;
    }

    if (correctsToHair) {
      state.subject = 'hair';
      state.resolvedProduct = null;
      state.candidateProduct = null;
      state.outsideProductHint = undefined;
      state.acneType = null;
      if (state.activeConcern === 'facial_shine' || state.activeConcern === 'ambiguous_shine') {
        state.activeConcern = 'hair_shine';
      } else if (state.activeConcern !== 'scalp_gaps' && state.activeConcern !== 'eyebrow_gaps') {
        state.activeConcern = 'haircare';
      }
    } else if (correctsToSkin) {
      state.subject = 'skin';
      state.resolvedProduct = null;
      state.candidateProduct = null;
      state.outsideProductHint = undefined;
      state.hairArea = null;
      if (state.activeConcern === 'haircare' || state.activeConcern === 'hair_shine' || state.activeConcern === 'scalp_gaps') {
        state.activeConcern = state.hasFlaking ? 'dryness_barrier' : 'facial_shine';
      }
    } else if (
      !turnAsksProductFollowupWithSkin &&
      /(للبشره|للوجه|للوش|وشي|وش|بشرتي|بشره|وجه|مناخير|خدود|جبهه|skin|face)/.test(norm)
    ) {
      state.subject = 'skin';
    } else if (/(للشعر|شعري|شعر|فروه|حواجب|hair|scalp|eyebrow)/.test(norm)) {
      state.subject = 'hair';
    }

    // 3. Product resolution across turns
    const prodRes = resolveProductMentions(turn.text, catalog);
    if (prodRes.detectedBrands.length > 0) {
      state.detectedBrands = Array.from(new Set([...state.detectedBrands, ...prodRes.detectedBrands]));
    }
    if (prodRes.exactProducts.length > 0) {
      const nextProd = prodRes.exactProducts[0];
      if (state.resolvedProduct && state.resolvedProduct.id !== nextProd.id) {
        state.previousProduct = state.resolvedProduct;
      }
      state.resolvedProduct = nextProd;
      state.candidateProduct = null;
      state.outsideProductHint = undefined;
      state.subject = 'product';
    } else if (prodRes.candidateProducts.length > 0) {
      if (correctsAwayFromProduct || isShortNegationOrCorrection(norm)) {
        state.resolvedProduct = null;
      }
      state.candidateProduct = prodRes.candidateProducts[0];
      state.outsideProductHint = prodRes.outsideProductHint;
      state.subject = 'product';
    } else if (state.lastPendingClarification === 'product_disambiguation' && isShortAffirmation(norm) && state.candidateProduct) {
      if (state.resolvedProduct && state.resolvedProduct.id !== state.candidateProduct.id) {
        state.previousProduct = state.resolvedProduct;
      }
      state.resolvedProduct = state.candidateProduct;
      state.candidateProduct = null;
      state.subject = 'product';
    } else if (state.lastPendingClarification === 'product_disambiguation' && isShortNegationOrCorrection(norm)) {
      state.candidateProduct = null;
      state.resolvedProduct = null;
    }

    // Any explicit "منتج / product" mention or brand mention updates subject to 'product' while preserving resolvedProduct/candidateProduct
    if (
      !correctsAwayFromProduct &&
      (/(^|\s)(منتج|المنتج|منتجات|product|a product|this product)(\s|$)/.test(norm) ||
        prodRes.detectedBrands.length > 0)
    ) {
      state.subject = 'product';
    }

    // 4. Concern tracking & progressive slot filling
    if (/(لمعان|بتلمع|بيلمع|تزييت|بيزيت|تزيت|shine|shiny|oily look)/.test(norm)) {
      if (state.subject === 'hair' || /(شعر|خصل|hair)/.test(norm)) {
        state.activeConcern = 'hair_shine';
      } else if (state.subject === 'skin' || /(بشره|وش|وجه|دهون|انف|جبهه|تي زون|skin|face|t-zone)/.test(norm)) {
        state.subject = 'skin';
        state.activeConcern = 'facial_shine';
      } else if (!state.activeConcern) {
        state.activeConcern = 'ambiguous_shine';
      }
    }

    if (/(تي زون|t-zone|tzone|انف|مناخير|جبهه)/.test(norm)) {
      state.shineZone = 't_zone';
      if (state.activeConcern === 'ambiguous_shine') {
        state.subject = 'skin';
        state.activeConcern = 'facial_shine';
      }
    }
    if (/(الوجه كله|وش كله|كل وشي|whole face|all over)/.test(norm)) {
      state.shineZone = 'whole_face';
      if (state.activeConcern === 'ambiguous_shine' || !state.activeConcern) {
        state.subject = 'skin';
        state.activeConcern = 'facial_shine';
      }
    }
    if (/(بعد الغسيل|بعد الغسول|بعد ما بغسل|لما اغسل|after washing|after cleansing|after wash)/.test(norm)) {
      state.afterWashing = true;
    }
    if (/(شد|مشدود|ناشف|جاف بعد|tight|stripped|dry after)/.test(norm)) {
      state.tightnessAfterWash = true;
    }

    if (/(فراغات|فراغ|sparse|thinning spots)/.test(norm)) {
      if (/(حواجب|حاجب|eyebrow|brow)/.test(norm)) {
        state.subject = 'hair';
        state.gapArea = 'eyebrows';
        state.activeConcern = 'eyebrow_gaps';
      } else if (/(فروه|راس|شعر|scalp|hair)/.test(norm)) {
        state.subject = 'hair';
        state.gapArea = 'scalp';
        state.activeConcern = 'scalp_gaps';
      } else if (!state.activeConcern) {
        state.activeConcern = 'ambiguous_gaps';
      }
    }
    if (state.activeConcern === 'ambiguous_gaps' || state.lastPendingClarification === 'gaps_area') {
      if (/(حواجب|حاجب|eyebrow|brow)/.test(norm)) {
        state.gapArea = 'eyebrows';
        state.activeConcern = 'eyebrow_gaps';
        state.subject = 'hair';
      } else if (/(فروه|راس|شعر|scalp|hair)/.test(norm)) {
        state.gapArea = 'scalp';
        state.activeConcern = 'scalp_gaps';
        state.subject = 'hair';
      }
      if (/(تدريج|شويه بشويه|gradual)/.test(norm)) state.gapTiming = 'gradual';
      if (/(فجاه|مؤخرا|جديد|sudden|recent)/.test(norm)) state.gapTiming = 'recent';
    }

    if (/(حبوب|بثور|حبايه|رووس سودا|رووس بيضا|acne|pimple|breakout|blemish)/.test(norm)) {
      state.subject = 'skin';
      if (/(ملتهب|حمرا|حمر|بتوجع|inflamed|red|painful|cystic)/.test(norm)) {
        state.acneType = 'inflamed';
        state.activeConcern = 'acne_inflamed';
      } else if (/(سودا|بيضا|رووس|مسام|blackhead|whitehead|clogged|comedone)/.test(norm)) {
        state.acneType = 'comedonal';
        state.activeConcern = 'acne_comedonal';
      } else {
        state.activeConcern = 'acne_general';
      }
    } else if (state.activeConcern === 'acne_general' || state.lastPendingClarification === 'acne_type') {
      if (/(ملتهب|حمرا|حمر|بتوجع|inflamed|red|painful|cystic)/.test(norm)) {
        state.acneType = 'inflamed';
        state.activeConcern = 'acne_inflamed';
      } else if (/(سودا|بيضا|رووس|مسام|blackhead|whitehead|clogged|comedone)/.test(norm)) {
        state.acneType = 'comedonal';
        state.activeConcern = 'acne_comedonal';
      }
    }

    // Multi-part active + dryness check MUST precede standalone dryness/sunscreen checks
    const turnMentionsActive = /(فيتامين سي|فيتامين c|ساليسيليك|ريتينول|جليكوليك|احماض|مقشر|vitamin c|salicylic|retinol|glycolic|aha|bha|exfoli)/.test(norm);
    const turnMentionsDryIrritation = /(جفاف|تقشر|حرقان|لسعه|شد|تهيج|حساسيه|قشور|dry|sting|burn|tight|irritat)/.test(norm);
    const turnMentionsPigmentation = /(تصبغ|بقع|كلف|اثار|تفتيح|نضاره|بهتان|باهت|مطفي|pigment|dark spot|bright|dull)/.test(norm);
    const turnMentionsExplicitSunscreen = /(واقي شمس|واقي للشمس|صن بلوك|صن سكرين|حمايه من الشمس|sunscreen|sunblock|spf)/.test(norm);

    if (turnMentionsActive && turnMentionsDryIrritation && state.subject !== 'hair') {
      state.subject = 'skin';
      state.activeConcern = 'routine_active_dryness';
    } else if (turnMentionsPigmentation && state.subject !== 'hair') {
      state.subject = 'skin';
      state.activeConcern = 'pigmentation';
    } else if (/(جفاف|تقشر|حاجز البشره|حاجز|ترطيب|dryness|flak|barrier|dehydrat)/.test(norm) && state.subject !== 'hair') {
      state.subject = 'skin';
      state.activeConcern = 'dryness_barrier';
    } else if (turnMentionsExplicitSunscreen || (/(واقي|شمس|sunscreen|spf|uv)/.test(norm) && !turnMentionsPigmentation && !turnMentionsActive)) {
      state.subject = 'skin';
      state.activeConcern = 'sunscreen';
    }

    if (/(روتين|routine|خطوات|عنايه يوميه)/.test(norm) && state.activeConcern !== 'routine_active_dryness') {
      state.activeConcern = 'routine';
    }
    if (/(شعر|فروه|قشره|تساقط|هيشان|تقصف|hair|scalp|dandruff|shedding|frizz)/.test(norm) && state.subject !== 'skin') {
      state.subject = 'hair';
      if (!state.activeConcern || state.activeConcern === 'dryness_barrier') {
        state.activeConcern = 'haircare';
      }
    }

    // Resolve shine_subject on ANY follow-up turn (including latest turn)
    if (state.lastPendingClarification === 'shine_subject' || state.activeConcern === 'ambiguous_shine') {
      if (state.subject === 'skin') {
        state.activeConcern = 'facial_shine';
      } else if (state.subject === 'hair') {
        state.activeConcern = 'hair_shine';
      }
    }
    void isLatestTurn;
  }

  return state;
}

function selectCatalogMatches(params: {
  catalog: Product[];
  category?: Product['category'];
  keywords: string[];
  skinType?: string;
  avoidIngredients?: string[];
  budgetMaxEgp?: number | null;
  ownedProductIds?: string[];
  limit?: number;
  lang: 'en' | 'ar';
  whyEn: (p: Product) => string;
  whyAr: (p: Product) => string;
}): AdvisorRecommendation[] {
  const avoid = (params.avoidIngredients || []).map((a) => a.toLowerCase());
  const dedupedCatalog = deduplicateCatalogProducts(params.catalog);

  const scored = dedupedCatalog
    .filter((p) => !params.category || p.category === params.category)
    .filter((p) => {
      if (avoid.length === 0) return true;
      const hay = `${p.name} ${p.description || ''} ${(p.ingredients || []).join(' ')}`.toLowerCase();
      return !avoid.some((av) => hay.includes(av));
    })
    .filter((p) => {
      if (typeof params.budgetMaxEgp === 'number' && typeof p.priceEgp === 'number') {
        return p.priceEgp <= params.budgetMaxEgp;
      }
      return true;
    })
    .map((p) => {
      let score = 0;
      const hay = `${p.name} ${p.brand} ${p.description || ''} ${(p.ingredients || []).join(' ')} ${(p.benefits || []).map((b) => `${b.title} ${b.subtitle}`).join(' ')}`.toLowerCase();
      for (const kw of params.keywords) {
        if (hay.includes(kw.toLowerCase())) score += 4;
      }
      if (params.skinType && params.skinType !== 'All') {
        if (p.skinTypes.includes(params.skinType as any)) score += 3;
        else if (p.skinTypes.includes('All')) score += 1;
        else score -= 3;
      }
      if (typeof p.rating === 'number') score += p.rating * 0.5;
      if (isProductIdInListOrAlias(params.ownedProductIds, p.id)) score -= 5;
      return { product: p, score };
    })
    .filter((x) => x.score > 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, params.limit ?? 2);

  return scored.map(({ product }) => ({
    productId: product.id,
    rationale: params.lang === 'ar' ? params.whyAr(product) : params.whyEn(product),
  }));
}

function evaluateProductForProfile(params: {
  product: Product;
  lang: 'en' | 'ar';
  skinType: string;
  avoidIngredients: string[];
  ownedProductIds: string[];
  budgetMaxEgp: number | null;
  catalog: Product[];
  specificIntent?: ProductIntentType;
}): { reply: string; conflictNotices: ActiveConflictNotice[] } {
  const { product, lang, skinType, avoidIngredients, ownedProductIds, budgetMaxEgp, catalog, specificIntent } = params;

  const ownedProducts = catalog.filter((p) => isProductIdInListOrAlias(ownedProductIds, p.id));
  const conflictNotices = analyzeActiveConflicts({
    items: [
      { name: `${product.brand} ${product.name}`, ingredients: product.ingredients },
      ...ownedProducts.map((p) => ({ name: `${p.brand} ${p.name}`, ingredients: p.ingredients })),
    ],
    skinType,
    avoidIngredients,
  });

  const searchable = `${product.name} ${product.description || ''} ${(product.ingredients || []).join(' ')} ${product.fragranceProfile || ''}`.toLowerCase();
  const avoidedHits = avoidIngredients.filter((av) => searchable.includes(av.toLowerCase()));
  const skinMatch =
    skinType === 'All' ||
    product.category === 'Fragrance' ||
    product.skinTypes.includes('All') ||
    product.skinTypes.includes(skinType as any);

  const hasRichOcclusives = /(shea butter|butyrospermum|petrolatum|mineral oil|dimethicone)/.test(searchable);
  const hasStrongExfoliantOrRetinol = /(salicylic|glycolic|lactic|aha|bha|retinol|retinoid|lha)/.test(searchable);
  const isPhotosensitizing = /(retinol|retinoid|glycolic|lactic|aha|bha|salicylic)/.test(searchable);
  const hasIngredients = Array.isArray(product.ingredients) && product.ingredients.length > 0;
  const priceText =
    typeof product.priceEgp === 'number' && product.priceEgp > 0
      ? `${product.priceEgp.toLocaleString()} EGP${product.priceVerified ? '' : lang === 'ar' ? ' (تقديري)' : ' (est.)'}`
      : lang === 'ar'
      ? 'غير متوفر حالياً في الكتالوج'
      : 'Currently unavailable in catalog';

  if (specificIntent === 'am_spf') {
    if (hasStrongExfoliantOrRetinol) {
      return {
        reply:
          lang === 'ar'
            ? `بالنسبة لاستخدام **${product.brand} — ${product.nameAr || product.name}** صباحاً قبل الشمس:\n• هذا المنتج يحتوي على أحماض مقشرة أو مشتق ريتينول، لذا **الأفضل تركه لروتين المساء** وليس الصباح قبل الخروج في الشمس مباشرة، لتقليل احتمالية التحسس من الأشعة فوق البنفسجية.\n• في الصباح اكتفي بغسول لطيف + مرطب خفيف + واقي شمس SPF 50+، وإذا تم استخدامه في أي وقت التزمي بواقي شمس كل ساعتين عند التعرض المباشر للشمس.`
            : `About using **${product.brand} — ${product.name}** in the morning before sun exposure:\n• Since it includes exfoliating acids or retinol-family actives, **it is safest kept for evening use** rather than directly before morning sun.\n• Stick to a gentle cleanser, light moisturizer, and broad-spectrum SPF 50+ during the day.`,
        conflictNotices,
      };
    }
    return {
      reply:
        lang === 'ar'
          ? `نعم، يمكن استخدام **${product.brand} — ${product.nameAr || product.name}** في روتين الصباح قبل واقي الشمس طالما لا يحتوي على مقشرات قوية أو ريتينول:\n• ضعيه على بشرة نظيفة وجافة نسبياً (أو شبه رطبة لو كان مرطباً)، انتظري دقيقة ليمتص تماماً، ثم ضعي فوقه **واقي الشمس SPF 50+** كآخر خطوة قبل النزول.${
              isPhotosensitizing ? '\n• تنبيه: راجعي مكونات العبوة للتأكد من خلوها من المقشرات القوية نهاراً.' : ''
            }`
          : `Yes—**${product.brand} — ${product.name}** can generally be layered in your morning routine before sunscreen:\n• Apply onto clean skin, let it absorb for a minute so it does not pill, and always finish with **broad-spectrum SPF 50+** before heading into the sun.`,
      conflictNotices,
    };
  }

  if (specificIntent === 'purging') {
    if (hasStrongExfoliantOrRetinol) {
      return {
        reply:
          lang === 'ar'
            ? `بخصوص ظهور الحبوب في بداية استخدام **${product.brand} — ${product.nameAr || product.name}**:\n• المكونات الفعالة المقشرة أو المجددة للخلايا (مثل أحماض AHA/BHA أو الريتينول) قد تسبب أحياناً فترة **تطهير مؤقت (Purging)** في الأماكن اللي بتطلع فيها حبوب عادةً خلال أول 2–4 أسابيع.\n• **متى نوقف المنتج؟** لو ظهرت حبوب في مناطق جديدة تماماً، أو حصل حرقان مستمر، احمرار شديد، أو تهيّج متزايد—وقفي الاستخدام فوراً واكتفي بمرطب مهدئ.`
            : `Regarding breakouts when starting **${product.brand} — ${product.name}**:\n• Active cell-turnover ingredients (AHA/BHA acids or Retinol) can occasionally trigger mild **purging** for 2–4 weeks in your usual breakout-prone spots.\n• However, if bumps appear in new areas or are accompanied by burning, stinging, or persistent redness, pause use immediately—that points to irritation rather than purging.`,
        conflictNotices,
      };
    }
    return {
      reply:
        lang === 'ar'
          ? `بخصوص **${product.brand} — ${product.nameAr || product.name}**:\n• المكونات المرطبة أو المهدئة (مثل النياسيناميد، الهيالورونيك، البانثينول، أو الميوسين) **لا تسبب تطهيراً (Purging)** لأنها لا تسرّع تقشير الخلايا.\n• لو ظهرت حبوب بعد استخدامه، فده غالباً **تحسس أو عدم ملاءمة للقوام/مكون معين** لبشرتكِ (مثل زيادة الدهون أو الغلق على المسام)—جربي تقليل الكمية أو التوقف وملاحظة تحسن البشرة.`
          : `About breakouts with **${product.brand} — ${product.name}**:\n• Hydrating, soothing, or barrier ingredients (such as Niacinamide, Hyaluronic Acid, Panthenol, or Snail Mucin) **do not cause purging**.\n• If breakouts appear after starting it, that usually means sensitivity or that the texture is slightly too rich/occlusive for your skin—pause and patch-check rather than waiting for purging to pass.`,
      conflictNotices,
    };
  }

  if (specificIntent === 'texture') {
    return {
      reply:
        lang === 'ar'
          ? `من حيث القوام والملمس لـ **${product.brand} — ${product.nameAr || product.name}**:\n• ${
              hasRichOcclusives || /cream|balm|baume/i.test(product.name)
                ? 'قوامه غني نسبياً ومناسب أكتر للبشرة الجافة أو الحساسة (ولو بشرتكِ دهنية، الأفضل كمية صغيرة جداً ليلاً أو على مناطق الجفاف فقط).'
                : /essence|snail/i.test(product.name)
                ? 'قوامه جل/إيسنس انسيابي يمتص أفضل عند وضعه بكمية معتدلة على بشرة شبه رطبة؛ لو بيلزق، قللي الكمية لـ 1–2 ضغطة فقط واتركيه 30 ثانية قبل المرطب.'
                : 'قوامه خفيف إلى متوسط ومناسب للامتصاص التدريجي على بشرة نظيفة.'
            }${
              knownSkinNote(product, skinType, lang)
            }`
          : `Regarding the texture of **${product.brand} — ${product.name}**:\n• ${
              hasRichOcclusives || /cream|balm|baume/i.test(product.name)
                ? 'It has a richer, barrier-cushioning texture—great for dry/sensitized patches, while oily skin usually prefers a thin evening layer only.'
                : 'Apply a small amount onto slightly damp skin and allow ~30 seconds to settle to minimize tackiness.'
            }`,
      conflictNotices,
    };
  }

  if (specificIntent === 'usage') {
    if (areEquivalentProductIds(product.id, 'lrp-cicaplast-baume')) {
      return {
        reply:
          lang === 'ar'
            ? `طريقة استخدام **${product.brand} — ${product.nameAr || product.name}** في الروتين:\n• يُستخدم كآخر خطوة لترميم وتهدئة البشرة (يفضّل ليلاً أو على المناطق المتهيجة/الجافة فقط).\n• خذي كمية صغيرة جداً بحجم حبة البازلاء وطبطبيها بلطف على بشرة نظيفة أو فوق السيروم المهدئ.\n• تجنبي وضعه فوق مقشرات قوية في نفس اللحظة إذا كانت البشرة حساسة، ولو بشرتكِ دهنية فالأفضل استخدامه موضعياً على أماكن الجفاف أو التهيج فقط.`
            : `How to use **${product.brand} — ${product.name}**:\n• Apply as a thin sealing step at night or specifically over dry, flaky, or sensitized areas.\n• A pea-sized amount is usually enough—press gently onto clean skin or after a gentle serum.\n• If your skin is oily or congestion-prone, spot-apply on compromised patches rather than using a thick full-face layer.`,
        conflictNotices,
      };
    }
    return {
      reply:
        lang === 'ar'
          ? `طريقة استخدام **${product.brand} — ${product.nameAr || product.name}** بشكل عام:\n• يوضع على بشرة نظيفة بعد الغسول (مع ترطيب مناسب وواقي شمس SPF 50+ صباحاً).${
              hasStrongExfoliantOrRetinol
                ? '\n• نظراً لوجود مكونات فعالة مقشرة/مجددة، يفضّل البدء به 2–3 ليالٍ أسبوعياً ليلاً فقط ومراقبة راحة البشرة.'
                : '\n• يمكن البدء بكمية بسيطة يومياً والتدرج حسب راحة البشرة مع اختبار الحساسية على جزء صغير أولاً.'
            }`
          : `How to apply **${product.brand} — ${product.name}**:\n• Apply onto clean skin after cleansing, followed by moisturizer (and daily SPF 50+ in the morning).${
              hasStrongExfoliantOrRetinol
                ? '\n• Because it contains exfoliating/renewal actives, introduce it 2–3 evenings per week first.'
                : ''
            }`,
      conflictNotices,
    };
  }

  if (specificIntent === 'ingredients') {
    return {
      reply:
        lang === 'ar'
          ? `مكونات **${product.brand} — ${product.nameAr || product.name}** المسجلة في الكتالوج:\n${
              hasIngredients
                ? `• ${product.ingredients.join('، ')}`
                : '• قائمة المكونات التفصيلية غير مسجلة بالكامل في الكتالوج الحالي—راجعي العبوة قبل الاستخدام.'
            }${product.descriptionAr ? `\n• الوظيفة الأساسية: ${product.descriptionAr}` : ''}`
          : `Catalog ingredients for **${product.brand} — ${product.name}**:\n${
              hasIngredients
                ? `• ${product.ingredients.join(', ')}`
                : '• Full ingredient list is unavailable in the current catalog—check packaging before use.'
            }${product.description ? `\n• Primary cosmetic role: ${product.description}` : ''}`,
      conflictNotices,
    };
  }

  if (specificIntent === 'price') {
    return {
      reply:
        lang === 'ar'
          ? `السعر التقديري لـ **${product.brand} — ${product.nameAr || product.name}** في كتالوج زوق: **${priceText}**${
              product.size ? ` (الحجم: ${product.size})` : ''
            }.`
          : `Estimated catalog price for **${product.brand} — ${product.name}**: **${priceText}**${
              product.size ? ` (${product.size})` : ''
            }.`,
      conflictNotices,
    };
  }

  if (lang === 'ar') {
    const parts: string[] = [];
    parts.push(`راجعت **${product.brand} — ${product.nameAr || product.name}** بناءً على بيانات الكتالوج المتاحة:`);
    if (skinType !== 'All') {
      if (skinType === 'Oily' && hasRichOcclusives && areEquivalentProductIds(product.id, 'lrp-cicaplast-baume')) {
        parts.push(
          `• **ملاءمة نوع البشرة:** بشرتكِ **${skinTypeLabelAr(skinType)}**؛ هذا البلسم غني بزبدة الشيا وقوامه ثقيل نسبياً، لذا يناسب البشرة الدهنية كاستخدام موضعي أو ليلي خفيف لتهدئة التهيج فقط وليس كمرطب يومي ثقيل على كامل الوجه.`
        );
      } else {
        parts.push(
          skinMatch
            ? `• **ملاءمة نوع البشرة:** مناسب لبشرتكِ ${skinTypeLabelAr(skinType)} (مُسجل في الكتالوج لـ: ${product.skinTypes.join('، ')}).`
            : `• **ملاحظة نوع البشرة:** الكتالوج يرشحه أكثر لـ (${product.skinTypes.join('، ')}) وليس خصيصاً للبشرة ${skinTypeLabelAr(skinType)}.`
        );
      }
    } else {
      parts.push(`• **أنواع البشرة المسجلة:** ${product.skinTypes.join('، ')}. (لو أخبرتِني بنوع بشرتكِ أؤكد لكِ التوافق بدقة).`);
    }

    if (avoidedHits.length > 0) {
      parts.push(`• **تنبيه مكونات:** يحتوي على (${avoidedHits.join('، ')}) وهي ضمن المكونات التي تفضلين تجنبها.`);
    } else if (hasIngredients) {
      parts.push(`• **المكونات الأساسية المسجلة:** ${product.ingredients.slice(0, 5).join('، ')}.`);
    } else {
      parts.push(`• **قائمة المكونات:** غير متوفرة بالتفصيل في الكتالوج، لذا يُفضل مراجعة العبوة قبل الاستخدام.`);
    }

    if (typeof budgetMaxEgp === 'number' && typeof product.priceEgp === 'number') {
      parts.push(
        product.priceEgp <= budgetMaxEgp
          ? `• **السعر التقديري بالكتالوج:** ${priceText} (ضمن ميزانيتكِ مبدئياً).`
          : `• **السعر التقديري بالكتالوج:** ${priceText} (يتجاوز مبدئياً سقف ميزانيتكِ ${budgetMaxEgp} ج.م).`
      );
    } else {
      parts.push(`• **السعر التقديري بالكتالوج:** ${priceText}.`);
    }

    if (isProductIdInListOrAlias(ownedProductIds, product.id)) {
      parts.push(`• **ملاحظة مكتبتكِ:** هذا المنتج مسجل بالفعل ضمن مقتنياتكِ الحالية.`);
    }

    return { reply: parts.join('\n'), conflictNotices };
  }

  const parts: string[] = [];
  parts.push(`I checked **${product.brand} — ${product.name}** against catalog specs:`);
  if (skinType !== 'All') {
    if (skinType === 'Oily' && hasRichOcclusives && areEquivalentProductIds(product.id, 'lrp-cicaplast-baume')) {
      parts.push(
        `• **Skin type note:** Since you have **${skinType}** skin and this balm contains rich Shea Butter, it works best as a light spot treatment or targeted night barrier layer rather than a heavy daily all-over cream.`
      );
    } else {
      parts.push(
        skinMatch
          ? `• **Skin type fit:** Listed as suitable for your ${skinType} skin (catalog lists: ${product.skinTypes.join(', ')}).`
          : `• **Skin type note:** Catalog lists it primarily for ${product.skinTypes.join(', ')} rather than ${skinType}.`
      );
    }
  } else {
    parts.push(`• **Listed skin types:** ${product.skinTypes.join(', ')}. (Share your skin type if you'd like a tighter check.)`);
  }
  if (avoidedHits.length > 0) {
    parts.push(`• **Ingredient caution:** Matches items on your avoid list (${avoidedHits.join(', ')}).`);
  } else if (hasIngredients) {
    parts.push(`• **Key listed ingredients:** ${product.ingredients.slice(0, 5).join(', ')}.`);
  } else {
    parts.push(`• **Ingredients:** Full ingredient list is currently unavailable in the catalog; double-check the label if sensitive.`);
  }
  parts.push(`• **Estimated catalog price:** ${priceText}.`);
  if (isProductIdInListOrAlias(ownedProductIds, product.id)) {
    parts.push(`• **Library note:** You already have this marked as owned.`);
  }

  return { reply: parts.join('\n'), conflictNotices };
}

function knownSkinNote(product: Product, skinType: string, lang: 'en' | 'ar'): string {
  if (skinType === 'All') return '';
  const fits = product.skinTypes.includes('All') || product.skinTypes.includes(skinType as any);
  if (lang === 'ar') {
    return fits
      ? `\n• متوافق في الكتالوج مع بشرتكِ ${skinTypeLabelAr(skinType)}.`
      : `\n• الكتالوج يصنفه أساساً لـ (${product.skinTypes.join('، ')}) وليس خصيصاً لـ ${skinTypeLabelAr(skinType)}.`;
  }
  return fits
    ? `\n• Listed in the catalog as compatible with ${skinType} skin.`
    : `\n• Catalog lists it primarily for ${product.skinTypes.join('/')} rather than ${skinType}.`;
}

function buildFacialShineRecommendationReply(params: {
  lang: 'en' | 'ar';
  state: AdvisorConversationState;
  catalog: Product[];
  avoidIngredients: string[];
  budgetMaxEgp: number | null;
  ownedProductIds: string[];
}): AdvisorResult {
  const { lang, state, catalog, avoidIngredients, budgetMaxEgp, ownedProductIds } = params;
  const effectiveSkin = state.skinType !== 'All' ? state.skinType : state.shineZone === 't_zone' ? 'Combination' : 'Oily';

  // If shine appears right after washing, prioritize gentle sebum balance + hydration (not harsh stripping acids)
  const keywords = state.afterWashing
    ? ['niacinamide', 'propolis', 'hyaluronic', 'zinc', 'ceramide', 'gentle']
    : ['niacinamide', 'zinc', 'effaclar', 'gel', 'sebum', 'salicylic'];

  const filteredCatalog = state.afterWashing
    ? catalog.filter((p) => !areEquivalentProductIds(p.id, 'lrp-effaclar'))
    : catalog;

  const recs = selectCatalogMatches({
    catalog: filteredCatalog,
    category: 'Skincare',
    keywords,
    skinType: effectiveSkin,
    avoidIngredients,
    budgetMaxEgp,
    ownedProductIds,
    limit: 2,
    lang,
    whyEn: () =>
      state.afterWashing
        ? 'Supports hydration and gentle oil balance after cleansing without over-stripping the skin barrier.'
        : 'Helps regulate excess surface sebum while keeping pores clear.',
    whyAr: () =>
      state.afterWashing
        ? 'يساعد على توازن الدهون والترطيب الخفيف بعد الغسول بدون إجهاد أو تجفيف قاسي لحاجز البشرة.'
        : 'يساعد على توازن إفراز الدهون وتقليل اللمعان الزائد بدون تجفيف قاسي.',
  });

  if (state.afterWashing) {
    return {
      reply:
        lang === 'ar'
          ? `بما إن اللمعان بيظهر **بعد الغسيل**، فالأفضل التركيز على روتين يهدّئ إفراز الدهون الارتدادي ويعيد توازن الترطيب:\n• **غسول جل لطيف** خالٍ من الكبريتات القاسية أو الصابون (اغسلي بماء فاتر مرة صباحاً ومرة مساءً فقط).\n• **سيروم نياسيناميد بتركيز معتدل (أو نياسيناميد + ترطيب خفيف)** على بشرة شبه رطبة لتنظيم الزهم وتقوية الحاجز.\n• **مرطب جل خفيف (Oil-free Gel)** بعد الغسول مباشرةً عشان البشرة ما تعوّضش الجفاف بدهون زيادة، مع واقي شمس غير دهني صباحاً.\n\nرشحت لكِ خيارات مطابقة من الكتالوج:`
          : `Since the shine appears **right after washing**, focus on calming rebound sebum and restoring light hydration:\n• Switch to a **gentle, non-stripping gel cleanser** with lukewarm water (morning and night only).\n• Apply a **Niacinamide + light hydrating serum** onto slightly damp skin to balance oil and support the barrier.\n• Seal immediately with a **lightweight oil-free gel moisturizer** (plus non-greasy SPF in the morning) so skin does not overproduce oil to compensate for dryness.\n\nHere are matching verified catalog options:`,
      detectedLanguage: lang,
      recommendedProducts: recs,
      conflictNotices: [],
      redFlag: false,
      needsClarification: false,
      topic: 'facial_shine_after_wash_recs',
      source: 'advisor_engine',
    };
  }

  return {
    reply:
      lang === 'ar'
        ? `لتقليل لمعان البشرة خلال اليوم بدون إجهاد الحاجز:\n• استخدمي غسول جل لطيف (بدون تجفيف مبالغ فيه لأن الجفاف بيزيد إفراز الدهون كرد فعل).\n• **النياسيناميد** بيساعد جداً في تنظيم الزهم وتقليل مظهر المسام.\n• مع مرطب جل خفيف القوام وواقي شمس غير دهني صباحاً.`
        : `To balance daytime facial shine without stripping your skin:\n• Use a gentle gel cleanser (over-stripping triggers rebound oil).\n• **Niacinamide** helps regulate sebum visibility and refine pores.\n• Pair with a lightweight gel moisturizer and non-greasy morning SPF.`,
    detectedLanguage: lang,
    recommendedProducts: recs,
    conflictNotices: [],
    redFlag: false,
    needsClarification: false,
    topic: 'skin_shine_guidance',
    source: 'advisor_engine',
  };
}

export function generateAdvisorReply(params: {
  messages: AdvisorTurn[];
  language: 'en' | 'ar';
  catalog: Product[];
  tasteDna?: Partial<TasteDNAProfile>;
  ownedProductIds?: string[];
  lastShelfScan?: ShelfScanContext | null;
}): AdvisorResult {
  const { messages, language, catalog, tasteDna, ownedProductIds = [], lastShelfScan } = params;
  const userTurns = messages.filter((m) => m.role === 'user');
  const latestUserText = (userTurns[userTurns.length - 1]?.text || '').trim();
  const assistantTurns = messages.filter((m) => m.role === 'assistant');
  const lastAssistantText = (assistantTurns[assistantTurns.length - 1]?.text || '').trim();

  const lang = detectTextLanguage(latestUserText, language);
  const norm = normalizeForMatch(latestUserText);

  // 0. Medical Red-Flag Safety Check (highest priority)
  if (hasMedicalRedFlags(latestUserText)) {
    const notice = getMedicalRedFlagNotice(lang);
    return {
      reply: notice.message,
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices: [],
      redFlag: true,
      redFlagTitle: notice.title,
      needsClarification: false,
      topic: 'medical_safety',
      source: 'advisor_engine',
    };
  }

  const avoidIngredients = Array.isArray(tasteDna?.avoidIngredients) ? tasteDna!.avoidIngredients : [];
  const budgetMaxEgp = typeof tasteDna?.budgetMaxEgp === 'number' ? tasteDna.budgetMaxEgp : null;

  const state = extractConversationState({
    messages,
    catalog,
    tasteDna,
    ownedProductIds,
    lastShelfScan,
  });

  const knownSkinType = state.skinType;
  const latestProdRes = resolveProductMentions(latestUserText, catalog);
  const latestProdIntent = detectProductIntent(norm);
  const latestWantsRecs = wantsRecommendationCue(norm);

  const conflictNotices = analyzeActiveConflicts({
    items: [
      { name: latestUserText, ingredients: [latestUserText] },
      ...(state.resolvedProduct
        ? [{ name: `${state.resolvedProduct.brand} ${state.resolvedProduct.name}`, ingredients: state.resolvedProduct.ingredients }]
        : []),
    ],
    skinType: knownSkinType,
    avoidIngredients,
  });

  // ------------------------------------------------------------------
  // 1. PRODUCT IDENTIFICATION, DISAMBIGUATION & FOLLOW-UPS
  // ------------------------------------------------------------------

  // 1A. Current turn mentions an uncertain / brand-mismatched / misspelled product (e.g., "فيشي سيكالافات", "غسول سيرافي الأخضر", "السيروم الأزرق بتاع لاروش")
  if (latestProdRes.hasUncertainty) {
    const dedupedCandidates: Product[] = [];
    const seenKeys = new Set<string>();
    for (const c of latestProdRes.candidateProducts) {
      const coreWords = normalizeForMatch(c.name).split(/\s+/).slice(0, 2).join(' ');
      const key = `${normalizeForMatch(c.brand)}::${coreWords}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      dedupedCandidates.push(c);
      if (dedupedCandidates.length >= 3) break;
    }
    const candidates = dedupedCandidates;
    const cand = candidates[0];
    const outsideBrand = latestProdRes.outsideBrand;
    const outsideHint = latestProdRes.outsideProductHint;

    if (cand && outsideBrand) {
      return {
        reply:
          lang === 'ar'
            ? `أهلاً بيكي! الاسم قريب من **${cand.brand} ${cand.nameAr || cand.name} (سيكابلاست)**${
                outsideHint ? ` أو **${outsideHint} (سيكالفيت)**` : ''
              }؛ لأن علامة **${outsideBrand}** ما عندهاش منتج بالاسم ده.\n\nهل تقصدِي **${cand.brand} ${cand.name}**؟ ولو أيوه، حابة تسألي عن ملاءمته لبشرتكِ، مكوناته، ولا طريقة استخدامه؟`
            : `Got it! That sounds very close to **${cand.brand} ${cand.name}**${
                outsideHint ? ` (or **${outsideHint}**)` : ''
              }, as **${outsideBrand}** doesn't make a product with that name.\n\nDid you mean **${cand.brand} ${cand.name}**? If so, what would you like to know about it (skin fit, ingredients, or how to use it)?`,
        detectedLanguage: lang,
        recommendedProducts: [],
        conflictNotices: [],
        redFlag: false,
        needsClarification: true,
        topic: 'product_disambiguation',
        source: 'advisor_engine',
      };
    }

    if (candidates.length >= 2) {
      const listLabel = candidates
        .map((c) => `**${c.brand} — ${c.nameAr || c.name}**`)
        .join(lang === 'ar' ? ' أو ' : ' or ');
      return {
        reply:
          lang === 'ar'
            ? `عشان أؤكد لكِ الاختيار بدقة بدون تخمين، أي منتج تحديداً تقصديه من منتجات **${cand.brand}** التالية:\n• ${candidates
                .map(
                  (c) =>
                    `**${c.nameAr || c.name}**${
                      typeof c.priceEgp === 'number'
                        ? ` (${c.priceEgp.toLocaleString()} EGP${c.priceVerified ? '' : ' (تقديري)'})`
                        : ''
                    }`
                )
                .join('\n• ')}\n\nاكتبي اسم المنتج الأقرب وقوليلي حابة تعرفي إيه عنه (هل يناسب بشرتكِ أم طريقة استخدامه)؟`
            : `To make sure we're looking at the exact bottle, which **${cand.brand}** product did you mean: ${listLabel}? Share which one and what you'd like to check about it.`,
        detectedLanguage: lang,
        recommendedProducts: candidates.map((c) => ({
          productId: c.id,
          rationale:
            lang === 'ar'
              ? `خيار محتمل من ${c.brand} في الكتالوج الموثق للمراجعة.`
              : `Possible ${c.brand} match from the verified catalog.`,
        })),
        conflictNotices: [],
        redFlag: false,
        needsClarification: true,
        topic: 'product_disambiguation',
        source: 'advisor_engine',
      };
    }

    if (cand) {
      return {
        reply:
          lang === 'ar'
            ? `قصدِك منتج **${cand.brand} — ${cand.nameAr || cand.name}**؟ لو ده المنتج المقصود، تحبّي تعرفي هل يناسب بشرتكِ، طريقة استخدامه، ولا مكوناته؟`
            : `Did you mean **${cand.brand} — ${cand.name}**? If yes, would you like to check whether it suits your skin, how to use it, or its ingredients?`,
        detectedLanguage: lang,
        recommendedProducts: [],
        conflictNotices: [],
        redFlag: false,
        needsClarification: true,
        topic: 'product_disambiguation',
        source: 'advisor_engine',
      };
    }

    if (outsideBrand) {
      return {
        reply:
          lang === 'ar'
            ? `فهمتِك، تقصدِي منتج من علامة **${outsideBrand}**. اكتبيلي اسم المنتج بالكامل وإيه اللي حابة تتأكدي منه (هل يناسب نوع بشرتك، مكوناته، ولا ترتيب استخدامه)؟`
            : `Got it—you're asking about a **${outsideBrand}** product. Could you share the full product name and what you'd like to check about it (skin suitability, ingredients, or routine order)?`,
        detectedLanguage: lang,
        recommendedProducts: [],
        conflictNotices: [],
        redFlag: false,
        needsClarification: true,
        topic: 'product_name',
        source: 'advisor_engine',
      };
    }

    if (latestProdRes.detectedBrands.length > 0) {
      const brandLabel = latestProdRes.detectedBrands[0];
      const brandItems = catalog
        .filter((p) => normalizeForMatch(p.brand) === normalizeForMatch(brandLabel))
        .slice(0, 3);
      return {
        reply:
          lang === 'ar'
            ? `فهمتِك، تقصدِي منتج من علامة **${brandLabel}**${
                brandItems.length > 0
                  ? ` (مثل: ${brandItems.map((b) => b.nameAr || b.name).join(' أو ')})`
                  : ''
              }. اكتبيلي اسم المنتج بالكامل عشان أقدر أتحقق من بياناته بدقة بدون تخمين.`
            : `Got it—you're asking about a **${brandLabel}** product${
                brandItems.length > 0 ? ` (for example: ${brandItems.map((b) => b.name).join(', ')})` : ''
              }. Share the exact product name so I can check it accurately without guessing.`,
        detectedLanguage: lang,
        recommendedProducts: [],
        conflictNotices: [],
        redFlag: false,
        needsClarification: true,
        topic: 'product_disambiguation',
        source: 'advisor_engine',
      };
    }
  }

  // 1B. User asks a follow-up or replies shortly while a product is ALREADY resolved in conversation state!
  if (state.resolvedProduct) {
    const target = state.resolvedProduct;
    const isJustClarifyingNameOrProductWord =
      latestProdRes.exactProducts.length > 0 &&
      !latestProdIntent &&
      !/(تعارض|مع|ريتينول|احماض|مقشر|combine|layer)/.test(norm);
    const isShortProductReply = /^(منتج|المنتج|عن منتج|ايوه|نعم|تمام|product|this product|yes)$/.test(norm);

    // Swap / Compare between two distinct catalog products mentioned together OR between state.previousProduct and state.resolvedProduct
    const distinctExactPair: Product[] = [];
    const seenCompareKeys = new Set<string>();
    for (const p of latestProdRes.exactProducts) {
      const coreWords = normalizeForMatch(p.name).split(/\s+/).slice(0, 2).join(' ');
      const key = `${normalizeForMatch(p.brand)}::${coreWords}`;
      if (seenCompareKeys.has(key)) continue;
      seenCompareKeys.add(key);
      distinctExactPair.push(p);
      if (distinctExactPair.length >= 2) break;
    }

    const pairToCompare: [Product, Product] | null =
      state.previousProduct &&
      state.resolvedProduct &&
      state.previousProduct.id !== state.resolvedProduct.id &&
      (latestProdIntent === 'swap' || (latestProdIntent === 'compare' && distinctExactPair.length < 2))
        ? [state.previousProduct, state.resolvedProduct]
        : distinctExactPair.length >= 2 && (latestProdIntent === 'compare' || latestProdIntent === 'swap')
        ? [distinctExactPair[0], distinctExactPair[1]]
        : null;

    if (pairToCompare) {
      const [p1, p2] = pairToCompare;
      const p1Price =
        typeof p1.priceEgp === 'number'
          ? `${p1.priceEgp.toLocaleString()} EGP${p1.priceVerified ? '' : lang === 'ar' ? ' (تقديري)' : ' (est.)'}`
          : lang === 'ar'
          ? 'السعر غير متوفر'
          : 'Price unavailable';
      const p2Price =
        typeof p2.priceEgp === 'number'
          ? `${p2.priceEgp.toLocaleString()} EGP${p2.priceVerified ? '' : lang === 'ar' ? ' (تقديري)' : ' (est.)'}`
          : lang === 'ar'
          ? 'السعر غير متوفر'
          : 'Price unavailable';
      const p1Ings = p1.ingredients && p1.ingredients.length > 0 ? p1.ingredients.slice(0, 3).join('، ') : lang === 'ar' ? 'المكونات غير مسجلة بالتفصيل' : 'Ingredients unlisted';
      const p2Ings = p2.ingredients && p2.ingredients.length > 0 ? p2.ingredients.slice(0, 3).join('، ') : lang === 'ar' ? 'المكونات غير مسجلة بالتفصيل' : 'Ingredients unlisted';
      return {
        reply:
          lang === 'ar'
            ? `مقارنة من بيانات الكتالوج بين المنتجين:\n• **${p1.brand} — ${p1.nameAr || p1.name}**: الفئة (${p1.category}) · لأنواع البشرة (${p1.skinTypes.join('، ')}) · ${p1Ings} · السعر التقديري: ${p1Price}.\n• **${p2.brand} — ${p2.nameAr || p2.name}**: الفئة (${p2.category}) · لأنواع البشرة (${p2.skinTypes.join('، ')}) · ${p2Ings} · السعر التقديري: ${p2Price}.\n\n**الخلاصة:** التبديل بينهما يعتمد على هدفكِ؛ كل واحد يخدم وظيفة ومكونات مختلفة (الترطيب/الترميم مقابل تنظيم الدهون/المسام) حسب حاجة بشرتكِ الحالية.`
            : `Catalog comparison between the two products:\n• **${p1.brand} — ${p1.name}**: ${p1.category} · Skin types: ${p1.skinTypes.join('/')} · ${p1Ings} · Estimated price: ${p1Price}.\n• **${p2.brand} — ${p2.name}**: ${p2.category} · Skin types: ${p2.skinTypes.join('/')} · ${p2Ings} · Estimated price: ${p2Price}.\n\nSwapping them depends on whether you want to prioritize hydration/soothing vs oil/pore targeting—they serve different roles rather than being identical substitutes.`,
        detectedLanguage: lang,
        recommendedProducts: [
          { productId: p1.id, rationale: lang === 'ar' ? 'المنتج السابق في المقارنة.' : 'First product compared.' },
          { productId: p2.id, rationale: lang === 'ar' ? 'المنتج البديل المقترح للمقارنة.' : 'Second product compared.' },
        ],
        conflictNotices: [],
        redFlag: false,
        needsClarification: false,
        topic: 'comparison',
        source: 'advisor_engine',
      };
    }

    // Check active conflict if user asked about layering with another active
    const mentionsRetinol = /(ريتينول|ريتينويد|ادابالين|تريتينوين|retinol|retinoid|adapalene|tretinoin)/.test(norm);
    const mentionsAcids = /(احماض|تقشير|ساليسيليك|جليكوليك|لاكتيك|aha|bha|salicylic|glycolic|acid|exfoli)/.test(norm);
    if ((mentionsRetinol || mentionsAcids) && /(ينفع|مع|تعارض|نفس|اخلط|layer|with|together|combine)/.test(norm)) {
      // Let section 3 handle active-layering questions if both actives are present or Effaclar + Retinol
      if (areEquivalentProductIds(target.id, 'lrp-effaclar') && mentionsRetinol) {
        const alsoMentionsCicaplast = latestProdRes.exactProducts.some((p) =>
          areEquivalentProductIds(p.id, 'lrp-cicaplast-baume')
        );
        const cicaProduct = findProductByIdOrAlias(catalog, 'lrp-cicaplast-baume');
        return {
          reply:
            lang === 'ar'
              ? `${
                  alsoMentionsCicaplast
                    ? `نعم، مع ظهور جفاف أثناء استخدام **${target.brand} ${target.nameAr || target.name}**، الأفضل تأجيل **الريتينول** مؤقتاً واستخدام **La Roche-Posay Cicaplast Baume B5+** لتهدئة وترميم الحاجز!\n\n• `
                    : ''
                }بما إن **${target.brand} ${target.nameAr || target.name}** يحتوي بالفعل على أحماض تقشير (**جليكوليك + ساليسيليك + LHA**)، لا يُنصح بوضعه مع **الريتينول** في نفس الليلة لأن ده يرفع جداً احتمال التحسس والجفاف.\n• استخدمي كل منهما في ليالٍ متبادلة، مع مرطب مهدئ${alsoMentionsCicaplast ? ' (مثل سيكابلاست بوم B5+)' : ''} وواقي شمس SPF 50+ صباحاً.`
              : `${
                  alsoMentionsCicaplast
                    ? `If you're already feeling dryness with **${target.brand} ${target.name}**, choose **La Roche-Posay Cicaplast Baume B5+** to calm and repair your barrier instead of adding **Retinol** right now.\n\n• `
                    : ''
                }Because **${target.brand} ${target.name}** already contains exfoliating **Glycolic + Salicylic + LHA** acids, avoid layering it on the same evening as **Retinol**.\n• Alternate them on separate nights and pair with a calming barrier moisturizer and daily SPF 50+.`,
          detectedLanguage: lang,
          recommendedProducts: [
            { productId: target.id, rationale: lang === 'ar' ? 'المنتج النشط المذكور في روتينكِ.' : 'Active product in your current routine.' },
            ...(alsoMentionsCicaplast && cicaProduct
              ? [{ productId: cicaProduct.id, rationale: lang === 'ar' ? 'خيار مهدئ ومرمم للحاجز بدلاً من إضافة ريتينول وقت الجفاف.' : 'Soothing barrier-repair option instead of adding retinol while dry.' }]
              : []),
          ],
          conflictNotices: conflictNotices.length > 0 ? conflictNotices : analyzeActiveConflicts({ items: [{ name: `${target.brand} ${target.name}`, ingredients: target.ingredients }, { name: 'Retinol', ingredients: ['Retinol'] }], skinType: knownSkinType }),
          redFlag: false,
          needsClarification: false,
          topic: 'ingredient_compatibility',
          source: 'advisor_engine',
        };
      }
      if (areEquivalentProductIds(target.id, 'lrp-cicaplast-baume') && (mentionsRetinol || mentionsAcids)) {
        return {
          reply:
            lang === 'ar'
              ? `نعم، **${target.brand} ${target.nameAr || target.name}** خيار ممتاز جداً لتهدئة وترميم البشرة في الروتين اللي فيه **ريتينول** أو **أحماض تقشير** (بفضل 5% بانثينول وماديكاسوسايد).\n• يُفضّل وضعه كطبقة مهدئة في ليالي الراحة من المقشر أو بعد امتصاص الريتينول لتقليل التهيج والجفاف (وبكمية خفيفة لو بشرتكِ دهنية).`
              : `Yes—**${target.brand} ${target.name}** pairs very well as a soothing barrier step in routines with **Retinol** or exfoliating acids thanks to 5% Panthenol and Madecassoside.\n• Apply it on recovery nights or lightly over dry patches after Retinol absorbs (keep it thin/targeted if your skin is oily).`,
          detectedLanguage: lang,
          recommendedProducts: [{ productId: target.id, rationale: lang === 'ar' ? 'بلسم مرمم ومهدئ مناسب مع الروتين النشط.' : 'Barrier-soothing balm compatible with active routines.' }],
          conflictNotices,
          redFlag: false,
          needsClarification: false,
          topic: 'ingredient_compatibility',
          source: 'advisor_engine',
        };
      }
    }

    // If user just clarified the product name (e.g., "منتج لاروش سيكالافات") or replied just "منتج" without a specific question yet:
    if (isJustClarifyingNameOrProductWord || isShortProductReply) {
      const alreadyAskedGoal = state.askedTopics.includes('product_goal_clarify');
      if (isShortProductReply && alreadyAskedGoal) {
        // User replied "منتج" after we already identified Cicaplast & asked what they want to know:
        // Vary the response naturally, keep the product pinned, and give concise helpful entrypoints!
        return {
          reply:
            lang === 'ar'
              ? `تمام، إحنا مكملين كلامنا عن **${target.brand} — ${target.nameAr || target.name}**.\nاكتبيلي بس إيه النقطة اللي تهمكِ فيه دلوقتي:\n• هل يناسب نوع بشرتكِ${knownSkinType !== 'All' ? ` (${skinTypeLabelAr(knownSkinType)})` : ''}؟\n• طريقة استخدامه الصحيحة في الروتين؟\n• أو مكوناته وسعره في الكتالوج؟`
              : `Got it—we're focusing on **${target.brand} — ${target.name}**.\nLet me know which part you'd like to check:\n• Whether it suits your skin type${knownSkinType !== 'All' ? ` (${knownSkinType})` : ''}\n• How to apply it in your routine\n• Or its ingredients and catalog price`,
          detectedLanguage: lang,
          recommendedProducts: [
            {
              productId: target.id,
              rationale: lang === 'ar' ? 'المنتج المحدد في المحادثة من الكتالوج الموثق.' : 'Confirmed product in your current conversation.',
            },
          ],
          conflictNotices,
          redFlag: false,
          needsClarification: true,
          topic: 'product_goal_followup',
          source: 'advisor_engine',
        };
      }

      if (latestProdRes.exactProducts.length > 0 && !latestProdIntent) {
        const verifiedDetailsAr: string[] = [];
        const verifiedDetailsEn: string[] = [];
        if (target.category) {
          verifiedDetailsAr.push(target.category);
          verifiedDetailsEn.push(target.category);
        }
        if (target.size) {
          verifiedDetailsAr.push(target.size);
          verifiedDetailsEn.push(target.size);
        }
        if (Array.isArray(target.ingredients) && target.ingredients.length > 0) {
          verifiedDetailsAr.push(`المكونات الأساسية: ${target.ingredients.slice(0, 3).join('، ')}`);
          verifiedDetailsEn.push(`key actives: ${target.ingredients.slice(0, 3).join(', ')}`);
        }
        if (typeof target.priceEgp === 'number' && target.priceEgp > 0) {
          verifiedDetailsAr.push(`السعر التقديري ${target.priceEgp} EGP`);
          verifiedDetailsEn.push(`est. ${target.priceEgp} EGP`);
        }

        const specParenAr = verifiedDetailsAr.length > 0 ? ` (${verifiedDetailsAr.join(' · ')})` : '';
        const specParenEn = verifiedDetailsEn.length > 0 ? ` (${verifiedDetailsEn.join(' · ')})` : '';

        return {
          reply:
            lang === 'ar'
              ? `تمام، فهمتكِ — تقصدِي **${target.brand} — ${target.nameAr || target.name}**${specParenAr}.\n\nتحبّي تعرفي عنه إيه تحديداً: هل يناسب نوع بشرتكِ، طريقة استخدامه، ولا مكوناته؟`
              : `Got it—you mean **${target.brand} — ${target.name}**${specParenEn}.\n\nWhat would you like to know about it: whether it suits your skin type, how to use it, or its ingredients?`,
          detectedLanguage: lang,
          recommendedProducts: [
            {
              productId: target.id,
              rationale: lang === 'ar' ? 'تم تحديد المنتج من كتالوج زوق الموثق.' : 'Identified from the verified Zawq catalog.',
            },
          ],
          conflictNotices,
          redFlag: false,
          needsClarification: true,
          topic: 'product_goal_clarify',
          source: 'advisor_engine',
        };
      }
    }

    // If user asked a specific intent (suitability, usage, ingredients, price) OR named a product with a clear intent:
    if (latestProdIntent || latestProdRes.exactProducts.length === 1) {
      const evalRes = evaluateProductForProfile({
        product: target,
        lang,
        skinType: knownSkinType,
        avoidIngredients,
        ownedProductIds,
        budgetMaxEgp,
        catalog,
        specificIntent: latestProdIntent,
      });
      return {
        reply: evalRes.reply,
        detectedLanguage: lang,
        recommendedProducts: [
          {
            productId: target.id,
            rationale:
              lang === 'ar'
                ? 'بطاقة المنتج من كتالوج زوق الموثق للمراجعة السريعة.'
                : 'Verified catalog entry referenced for your question.',
          },
        ],
        conflictNotices: evalRes.conflictNotices,
        redFlag: false,
        needsClarification: false,
        topic: 'product_suitability',
        source: 'advisor_engine',
      };
    }
  }

  // ------------------------------------------------------------------
  // 2. CONTEXTUAL CONTINUATIONS FOR ESTABLISHED CONCERNS (NO RESET!)
  // ------------------------------------------------------------------

  // 2A. Facial Shine multi-turn chain ("عندي لمعان في وشي" -> "وبيظهر بعد الغسيل" -> "طب أستخدم إيه؟")
  if (state.activeConcern === 'facial_shine') {
    const isInitialTurnOnConcern =
      userTurns.length === 1 ||
      /(لمعان|بتلمع|بيلمع|shine|shiny)/.test(norm) ||
      state.lastPendingClarification === 'shine_subject';

    // Turn 3 or direct recommendation request: "طب أستخدم إيه؟" / "منتج" / "ترشحيلي إيه؟"
    if (latestWantsRecs || /^(منتج|ممكن ترشيح|عايزه منتج|product|recommend)$/.test(norm)) {
      return buildFacialShineRecommendationReply({
        lang,
        state,
        catalog,
        avoidIngredients,
        budgetMaxEgp,
        ownedProductIds,
      });
    }

    // Turn 2: User provided timing ("وبيظهر بعد الغسيل") or zone ("تي زون" / "الوجه كله")
    if (state.afterWashing && !isInitialTurnOnConcern) {
      return {
        reply:
          lang === 'ar'
            ? `معلومة مهمة جداً! ظهور اللمعان **بعد الغسيل** مباشرةً غالباً سببه إن الغسول الحالي بينشّف البشرة بزيادة أو بينزع طبقة الترطيب الطبيعية، فالبشرة بتردّ بإفراز دهون سريعة لتعويض الجفاف (Rebound oiliness).\n\n• **الخطوة الصح دلوقتي:** استخدمي غسول جل لطيف بماء فاتر بدون فرك قاسي، وبعده فوراً سيروم نياسيناميد أو ترطيب جل خفيف على بشرة شبه رطبة.\n• تحبّي أرشحلك منتجات مناسبة للروتين ده من الكتالوج؟`
            : `That timing is a really helpful clue! Shine appearing **right after washing** usually means your cleanser is stripping surface moisture too harshly, triggering rebound oil production.\n\n• **Best adjustment:** Switch to a gentle, non-stripping gel cleanser with lukewarm water, followed immediately by lightweight hydration or Niacinamide on slightly damp skin.\n• Would you like specific product picks from our catalog for this?`,
        detectedLanguage: lang,
        recommendedProducts: [],
        conflictNotices: [],
        redFlag: false,
        needsClarification: false,
        topic: 'facial_shine_after_wash_explained',
        source: 'advisor_engine',
      };
    }

    if (state.shineZone && !isInitialTurnOnConcern) {
      return buildFacialShineRecommendationReply({
        lang,
        state,
        catalog,
        avoidIngredients,
        budgetMaxEgp,
        ownedProductIds,
      });
    }

    // Turn 1: User already gave facial context ("عندي لمعان في وشي") -> NEVER ask "skin or hair?"!
    if (isInitialTurnOnConcern) {
      if (state.afterWashing) {
        return buildFacialShineRecommendationReply({
          lang,
          state,
          catalog,
          avoidIngredients,
          budgetMaxEgp,
          ownedProductIds,
        });
      }
      return {
        reply:
          lang === 'ar'
            ? `فهمتكِ—لمعان الوجه غالباً يرتبط إما بزيادة إفراز الدهون في منطقة معينة أو بفقدان الترطيب بعد التنظيف.\n\nعشان أحددلك الأنسب بدقة: هل اللمعان بيتركز في منطقة الأنف والجبهة (T-Zone) ولا في الوجه كله، وإمتى بتلاحظيه أكتر؟`
            : `Got it—facial shine is usually tied either to excess sebum in specific zones or dehydration rebound.\n\nTo narrow down the best fix: is the shine mostly in your T-zone (forehead/nose) or across your whole face, and when do you notice it most?`,
        detectedLanguage: lang,
        recommendedProducts: [],
        conflictNotices: [],
        redFlag: false,
        needsClarification: true,
        topic: 'facial_shine_clarify',
        source: 'advisor_engine',
      };
    }
  }

  // 2B. Ambiguous "لمعان" WITHOUT skin/hair context yet -> ask once (skin vs hair)
  if (state.activeConcern === 'ambiguous_shine') {
    return {
      reply:
        lang === 'ar'
          ? 'تقصدِي لمعان البشرة وظهور الدهون خلال اليوم، ولا لمعان الشعر؟'
          : 'Do you mean excess facial shine and oiliness during the day, or hair shine and gloss?',
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices: [],
      redFlag: false,
      needsClarification: true,
      topic: 'clarify_shine',
      source: 'advisor_engine',
    };
  }

  if (state.activeConcern === 'hair_shine') {
    const hairRecs = selectCatalogMatches({
      catalog,
      category: 'Haircare',
      keywords: ['serum', 'shine', 'smooth', 'argan', 'keratin', 'olaplex', 'hydrate'],
      avoidIngredients,
      budgetMaxEgp,
      ownedProductIds,
      limit: 2,
      lang,
      whyEn: () => 'Smooths the hair cuticle for natural light-reflecting gloss without heaviness.',
      whyAr: () => 'يساعد على تنعيم سطح الشعرة لمنح لمعان طبيعي بدون إثقال.',
    });
    return {
      reply:
        lang === 'ar'
          ? `ممتاز! لمعان الشعر الصحي يعتمد على ترطيب الأطراف وتنعيم الطبقة الخارجية للشعرة بدون تراكم زيوت ثقيلة على الفروة.\nاستخدمي بلسم مرطب على الأطراف فقط، وسيروم خفيف بعد التجفيف لحماية الشعرة.`
          : `Got it—for healthy hair shine and gloss, focus on smoothing the cuticle with lightweight conditioning on mid-lengths and ends rather than heavy oils near the roots.`,
      detectedLanguage: lang,
      recommendedProducts: hairRecs,
      conflictNotices: [],
      redFlag: false,
      needsClarification: false,
      topic: 'hair_shine',
      source: 'advisor_engine',
    };
  }

  // 2C. "فراغات" — Clarify once if area unknown; otherwise answer scalp vs eyebrows directly
  if (state.activeConcern === 'ambiguous_gaps') {
    return {
      reply:
        lang === 'ar'
          ? 'تقصدِي فراغات في فروة الرأس ولا الحواجب؟ وهل ظهرت تدريجيًا ولا لاحظتيها مؤخرًا؟'
          : 'Do you mean sparse areas on your scalp or your eyebrows? And did they appear gradually or did you notice them recently?',
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices: [],
      redFlag: false,
      needsClarification: true,
      topic: 'clarify_gaps',
      source: 'advisor_engine',
    };
  }

  if (state.activeConcern === 'eyebrow_gaps') {
    if (state.askedTopics.includes('eyebrow_gaps') || latestWantsRecs) {
      return {
        reply:
          lang === 'ar'
            ? `بالنسبة لاختيارات العناية التجميلية لفراغات الحواجب:\n• ابحثي في الصيدلية عن **سيروم حواجب غني بالببتيدات (Peptides) والبانثينول أو البيوتين** خالٍ من العطور الثقيلة، أو لمسة خفيفة من زيت الخروع النقي بالفرشاة قبل النوم بدون ملامسة الجلد الحساس بكثرة.\n• لو الفراغات حديثة أو غير متماثلة، زيارة طبيب الجلدية تساعد في استبعاد أي سبب طبي.\n\n(ملاحظة: الكتالوج الحالي لا يضم سيروم حواجب موثق، لذا لم أضف منتجاً غير مطابق).`
            : `For cosmetic eyebrow care options:\n• Look for a fragrance-free **peptide + panthenol brow serum** used consistently at night.\n• If sparse patches appeared suddenly, a dermatologist check is still recommended.\n\n(Transparency note: our current catalog does not include a dedicated brow serum, so I'm not recommending an unrelated item.)`,
        detectedLanguage: lang,
        recommendedProducts: [],
        conflictNotices: [],
        redFlag: false,
        needsClarification: false,
        topic: 'eyebrow_gaps_options',
        source: 'advisor_engine',
      };
    }

    return {
      reply:
        lang === 'ar'
          ? `فهمتكِ. بالنسبة لفراغات الحواجب${state.gapTiming === 'recent' ? ' التي ظهرت مؤخراً' : ''}:\n• على المستوى التجميلي اليومي، يفيد ترطيب الشعيرات بلطف بسيرومات الببتيدات أو بانثينول خفيف ليلاً وتجنب الشمع أو جل الحواجب الثقيل اللي يسد المسام.\n• لو لاحظتِ أن الفراغات دائرية أو ظهرت فجأة وبشكل ملحوظ، يُفضّل استشارة طبيب جلدية للاطمئنان على السبب.\n\nملاحظة بشفافية: الكتالوج الحالي لا يضم سيروم مخصص للحواجب، لكن لو حابة نراجع مكونات منتج حواجب عندك، اكتبي اسمه هنا.`
          : `Got it—for sparse areas in the eyebrows${state.gapTiming === 'recent' ? ' appearing recently' : ''}:\n• Cosmetically, gentle conditioning peptides or lightweight panthenol care at night—plus avoiding heavy pore-clogging brow waxes—helps support brow hair feel.\n• If patches appeared suddenly or in distinct spots, checking with a dermatologist is the safest step.\n\nTransparency note: our current verified catalog does not include a dedicated brow serum, though you can share any product name you're considering and I'll review its ingredients.`,
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices: [],
      redFlag: false,
      needsClarification: false,
      topic: 'eyebrow_gaps',
      source: 'advisor_engine',
    };
  }

  if (state.activeConcern === 'scalp_gaps') {
    const hairRecs = selectCatalogMatches({
      catalog,
      category: 'Haircare',
      keywords: ['rosemary', 'peptide', 'scalp', 'caffeine', 'hair', 'shampoo', 'strengthen'],
      avoidIngredients,
      budgetMaxEgp,
      ownedProductIds,
      limit: 2,
      lang,
      whyEn: () => 'Selected from verified Haircare catalog to support gentle scalp & root care.',
      whyAr: () => 'مختار من كتالوج العناية بالشعر الموثق لدعم نظافة الفروة وتقوية مظهر الجذور.',
    });

    return {
      reply:
        lang === 'ar'
          ? `شكراً للتوضيح. لفراغات فروة الرأس${state.gapTiming === 'recent' ? ' خصوصاً لو ظهرت مؤخراً' : ' التي تظهر تدريجياً'}:\n• في الروتين التجميلي، التركيز يكون على بيئة فروة صحية ونظيفة بدون تراكم زيوت ثقيلة، مع تدليك لطيف بمكونات داعمة لمظهر الكثافة مثل مستخلص الروزماري والكافيين أو الببتيدات، وشامبو لطيف لا يجفف الفروة.\n• لو الفراغات مصحوبة بتساقط مفاجئ سريع أو حكة والتهاب، مهم جداً تراجعي طبيب جلدية لإجراء الفحص المناسب.${
              hairRecs.length > 0 ? '\n\nرشحت لكِ خيارات متوفرة في الكتالوج ممكن تناسب خطوة العناية بالشعر:' : ''
            }`
          : `Thank you for clarifying. For scalp thinning or sparse areas${state.gapTiming === 'recent' ? ' (especially if recent)' : ''}:\n• Cosmetically, focus on keeping the scalp clean without heavy oil buildup, paired with gentle massaging tonics containing rosemary, caffeine, or peptides.\n• If hair loss feels sudden, patchy, or accompanied by itching/scaling, a dermatologist evaluation is recommended.${
              hairRecs.length > 0 ? '\n\nHere are relevant Haircare options from the verified catalog:' : ''
            }`,
      detectedLanguage: lang,
      recommendedProducts: hairRecs,
      conflictNotices: [],
      redFlag: false,
      needsClarification: false,
      topic: 'scalp_gaps',
      source: 'advisor_engine',
    };
  }

  // 2D. Acne multi-turn continuation
  if (state.activeConcern === 'acne_inflamed') {
    const recs = selectCatalogMatches({
      catalog,
      category: 'Skincare',
      keywords: ['cicaplast', 'niacinamide', 'effaclar', 'soothing', 'barrier', 'ceramide', 'panthenol'],
      skinType: knownSkinType !== 'All' ? knownSkinType : 'Sensitive',
      avoidIngredients,
      budgetMaxEgp,
      ownedProductIds,
      limit: 2,
      lang,
      whyEn: () => 'Gentle, barrier-respecting option suited for calming blemish-prone skin without harsh scrubbing.',
      whyAr: () => 'خيار لطيف يحترم حاجز البشرة ويساعد على تهدئة المظهر المتهيج بدون تقشير قاسٍ.',
    });

    return {
      reply:
        lang === 'ar'
          ? `فهمتكِ. مع الحبوب الملتهبة والحمراء الأولوية لتهدئة البشرة وحماية الحاجز قبل أي تقشير قوي:\n• ابتعدي تماماً عن الصنفرة الخشنة أو وضع أحماض كثيرة في نفس الوقت.\n• اكتفي بغسول لطيف، وترطيب مهدئ بالبانثينول أو النياسيناميد الخفيف، وواقي شمس صباحاً.\n• لو الحبوب مؤلمة أو عميقة ومستمرة، استشارة طبيب الجلدية هي الخطوة الأصح لتحديد علاج مخصص.`
          : `Understood. With red, inflamed breakouts, calming and barrier protection come before aggressive exfoliation:\n• Avoid harsh scrubs or layering multiple strong acids at once.\n• Stick to a gentle cleanser, soothing panthenol or mild niacinamide, and daily SPF.\n• If breakouts are deep, painful, or persistent, a dermatologist can guide targeted treatment.`,
      detectedLanguage: lang,
      recommendedProducts: recs,
      conflictNotices: [],
      redFlag: false,
      needsClarification: false,
      topic: 'acne_inflamed',
      source: 'advisor_engine',
    };
  }

  if (state.activeConcern === 'acne_comedonal') {
    const recs = selectCatalogMatches({
      catalog,
      category: 'Skincare',
      keywords: ['salicylic', 'effaclar', 'niacinamide', 'bha', 'zinc', 'pore'],
      skinType: knownSkinType !== 'All' ? knownSkinType : 'Oily',
      avoidIngredients,
      budgetMaxEgp,
      ownedProductIds,
      limit: 2,
      lang,
      whyEn: () => 'Targets excess sebum and congested pores gently for clearer texture.',
      whyAr: () => 'يستهدف الدهون داخل المسام والرؤوس السوداء بلطف بدون تجفيف قاسٍ.',
    });

    return {
      reply:
        lang === 'ar'
          ? `تمام! مع الرؤوس السوداء والبيضاء وانسداد المسام، **حمض الساليسيليك (BHA)** و**النياسيناميد** من أنجح المكونات التجميلية لأن الساليسيليك يذوب في الدهون وينظف المسام من الداخل.\n• ابدئي بمستحضر ساليسيليك لطيف 2–3 ليالٍ في الأسبوع فقط مع مرطب خفيف غير ساد للمسام وواقي شمس صباحاً${
              knownSkinType !== 'All' ? ` (متوافق مع بشرتكِ ${skinTypeLabelAr(knownSkinType)})` : ''
            }.`
          : `Got it! For blackheads, whiteheads, and congested pores, **Salicylic Acid (BHA)** and **Niacinamide** are great cosmetic options because BHA is oil-soluble and clears inside the pore.\n• Start slowly (2–3 evenings/week), pair with a non-comedogenic moisturizer, and apply SPF every morning.`,
      detectedLanguage: lang,
      recommendedProducts: recs,
      conflictNotices: [],
      redFlag: false,
      needsClarification: false,
      topic: 'acne_comedonal',
      source: 'advisor_engine',
    };
  }

  if (state.activeConcern === 'acne_general') {
    // If user asks "طب أستخدم إيه؟" directly or already clarified previously without picking subtype, provide balanced guidance instead of looping!
    if (state.askedTopics.includes('acne_clarify') || latestWantsRecs) {
      const recs = selectCatalogMatches({
        catalog,
        category: 'Skincare',
        keywords: ['salicylic', 'effaclar', 'niacinamide', 'zinc', 'propolis'],
        skinType: knownSkinType !== 'All' ? knownSkinType : 'Oily',
        avoidIngredients,
        budgetMaxEgp,
        ownedProductIds,
        limit: 2,
        lang,
        whyEn: () => 'Balances blemish-prone pores while helping calm surface redness.',
        whyAr: () => 'يساعد على تنقية المسام وتهدئة مظهر الحبوب بدون قسوة.',
      });
      return {
        reply:
          lang === 'ar'
            ? `للعناية التجميلية بالبشرة المعرضة للحبوب بشكل متوازن:\n• **الأساس:** غسول لطيف + مرطب خفيف غير كوميدوجينيك + واقي شمس صباحاً.\n• **للمسام والرؤوس السوداء:** النياسيناميد أو حمض الساليسيليك 2–3 ليالٍ أسبوعياً بالتدريج.\n• **لو في التهاب أو احمرار:** الأولوية للتهدئة وتجنب الجمع بين أكتر من مقشر.`
            : `For balanced cosmetic care of breakout-prone skin:\n• **Core steps:** Gentle cleanser + non-comedogenic moisturizer + morning SPF.\n• **For clogged pores:** Niacinamide or gentle Salicylic Acid 2–3 nights/week.\n• **If red/inflamed:** Focus on soothing hydration and avoid stacking harsh acids.`,
        detectedLanguage: lang,
        recommendedProducts: recs,
        conflictNotices: [],
        redFlag: false,
        needsClarification: false,
        topic: 'acne_balanced_guidance',
        source: 'advisor_engine',
      };
    }

    return {
      reply:
        lang === 'ar'
          ? 'أكيد، خلينا نفهم نوع الحبوب الأول عشان أرشحلك المناسب. الحبوب عندك أغلبها رؤوس سوداء وبيضاء، ولا حبوب ملتهبة وحمراء؟'
          : 'Of course—let us understand the breakouts first. Are they mostly blackheads and whiteheads, or red, inflamed bumps?',
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices: [],
      redFlag: false,
      needsClarification: true,
      topic: 'acne_clarify',
      source: 'advisor_engine',
    };
  }

  // ------------------------------------------------------------------
  // 3. DIRECT INGREDIENT COMPATIBILITY & EDUCATION
  // ------------------------------------------------------------------
  const mentionsRetinol = /(ريتينول|ريتينويد|ادابالين|تريتينوين|retinol|retinoid|adapalene|tretinoin)/.test(norm);
  const mentionsAcids = /(احماض|تقشير|ساليسيليك|جليكوليك|لاكتيك|aha|bha|salicylic|glycolic|acid|exfoli)/.test(norm);
  const mentionsVitC = /(فيتامين سي|فيتامين c|vitamin c|vit c|ascorbic)/.test(norm);
  const mentionsNiacinamide = /(نياسيناميد|niacinamide)/.test(norm);
  const asksCompat = /(ينفع|تعارض|مع بعض|نفس الوقت|نفس الليله|اخلط|دمج|معاه|معها|combine|layer|together|mix|compatible)/.test(norm);

  if (mentionsRetinol && mentionsAcids) {
    return {
      reply:
        lang === 'ar'
          ? `لا يُنصح بوضع **الريتينول** مع **أحماض التقشير (AHA/BHA مثل الجليكوليك أو الساليسيليك)** في نفس الروتين المسائي مباشرةً، لأن الجمع بينهما يرفع احتمالية الجفاف، اللسعة، وتهيج حاجز البشرة.\n\n**الطريقة الآمنة للاستخدام:**\n• خصصي ليلتين في الأسبوع لأحماض التقشير فقط.\n• وفي ليالٍ منفصلة (2–3 مرات أسبوعياً) استخدمي الريتينول.\n• احرصي على مرطب داعم للحاجز (بالسيراميد أو البانثينول) وواقي شمس SPF 50+ كل صباح.${
              knownSkinType === 'Sensitive' || knownSkinType === 'Dry'
                ? `\n• وبما إن بشرتكِ ${skinTypeLabelAr(knownSkinType)}، يفضّل تطبيق طريقة "الساندويتش" (مرطب خفيف قبل وبعد الريتينول).`
                : ''
            }`
          : `It is best **not** to layer **Retinol** and **exfoliating acids (AHA/BHA such as Glycolic or Salicylic)** in the same evening routine—combining them significantly increases barrier dryness, stinging, and irritation.\n\n**Safe Cosmetic Approach:**\n• Use your exfoliating acid on 1–2 separate nights per week.\n• Use Retinol on alternate evenings (2–3x/week).\n• Buffer with a ceramide moisturizer and apply broad-spectrum SPF 50+ every morning.`,
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices,
      redFlag: false,
      needsClarification: false,
      topic: 'ingredient_compatibility',
      source: 'advisor_engine',
    };
  }

  if (mentionsRetinol && mentionsNiacinamide && asksCompat) {
    return {
      reply:
        lang === 'ar'
          ? `نعم، **الريتينول** و**النياسيناميد** ثنائي متوافق جداً في الروتين المسائي!\n• النياسيناميد يساعد في تهدئة البشرة ودعم حاجز الرطوبة، مما يقلل من جفاف أو تحسس الريتينول.\n• يمكنكِ وضع سيروم نياسيناميد خفيف أولاً (أو في الصباح والريتينول مساءً لو بشرتكِ شديدة الحساسية)، مع مرطب وواقي شمس صباحاً.`
          : `Yes—**Retinol** and **Niacinamide** pair very well together!\n• Niacinamide helps reinforce the moisture barrier and calm redness, which often makes Retinol easier to tolerate.\n• Apply Niacinamide before Retinol at night (or in the morning if you are extra sensitive), followed by moisturizer and morning SPF.`,
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices,
      redFlag: false,
      needsClarification: false,
      topic: 'ingredient_compatibility',
      source: 'advisor_engine',
    };
  }

  if ((mentionsRetinol || mentionsAcids) && mentionsVitC && asksCompat) {
    return {
      reply:
        lang === 'ar'
          ? `يفضّل فصل **فيتامين سي** عن **الريتينول أو أحماض التقشير**:\n• استخدمي فيتامين سي في **روتين الصباح** تحت واقي الشمس لدعم الإشراقة والحماية من الأكسدة.\n• واتركي الريتينول أو المقشرات **لروتين المساء** في أيام متبادلة لتفادي التهيج والحفاظ على فعالية التركيبتين.`
          : `It works best to separate **Vitamin C** from **Retinol or exfoliating acids**:\n• Apply Vitamin C in the **morning** under SPF for antioxidant glow.\n• Keep Retinol or exfoliating acids for **evening** use on alternate nights to minimize irritation.`,
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices,
      redFlag: false,
      needsClarification: false,
      topic: 'ingredient_compatibility',
      source: 'advisor_engine',
    };
  }

  if (mentionsVitC && mentionsNiacinamide && asksCompat) {
    return {
      reply:
        lang === 'ar'
          ? `في التركيبات التجميلية الحديثة، يمكن غالباً استخدام **النياسيناميد** مع **فيتامين سي** بأمان (أو وضع فيتامين سي صباحاً والنياسيناميد مساءً لو بشرتكِ حساسة وتميل للاحمرار). الأهم دائماً اختبار مساحة صغيرة ومراقبة راحة البشرة.`
          : `In modern cosmetic formulations, **Niacinamide** and **Vitamin C** can usually be paired safely—though if your skin is sensitive, using Vitamin C in the morning and Niacinamide at night is an easy, gentle way to avoid tingling.`,
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices,
      redFlag: false,
      needsClarification: false,
      topic: 'ingredient_compatibility',
      source: 'advisor_engine',
    };
  }

  // ------------------------------------------------------------------
  // 4. ROUTINE & SHELF-SCAN GAP REQUESTS (Uses saved/conversational skinType + routineGaps)
  // ------------------------------------------------------------------
  const asksAboutShelfGaps =
    Boolean(lastShelfScan) &&
    /(الرف|صوره الرف|مسح الرف|ناقص|فجوات|gaps|shelf|scan|detect)/.test(norm);

  if (asksAboutShelfGaps && lastShelfScan) {
    const scanItemsLabel =
      lastShelfScan.detectedItems.length > 0
        ? lastShelfScan.detectedItems.map((i) => `${i.brand} ${i.name}`).join('، ')
        : '';
    const gapsList = Array.isArray(lastShelfScan.routineGaps) ? lastShelfScan.routineGaps.slice(0, 4) : [];
    const gapKeywords = gapsList.flatMap((g) => g.gap.toLowerCase().split(/\s+/)).filter((w) => w.length >= 3);
    const recs = selectCatalogMatches({
      catalog,
      category: 'Skincare',
      keywords: gapKeywords.length > 0 ? [...gapKeywords, 'sun', 'spf', 'ceramide', 'moistur'] : ['sun', 'spf', 'ceramide', 'hyaluronic'],
      skinType: knownSkinType,
      avoidIngredients,
      budgetMaxEgp,
      ownedProductIds,
      limit: 3,
      lang,
      whyEn: () => 'Selected to fill an identified gap from your latest shelf scan.',
      whyAr: () => 'مختار لسد النقص المرصود في تحليل رف المنتجات الأخير.',
    });

    if (lang === 'ar') {
      const parts: string[] = [];
      parts.push(`بناءً على تحليل رف المنتجات الأخير${knownSkinType !== 'All' ? ` وبشرتكِ ${skinTypeLabelAr(knownSkinType)}` : ''}:`);
      if (scanItemsLabel) parts.push(`• **المنتجات المرصودة حالياً:** ${scanItemsLabel}.`);
      if (lastShelfScan.diagnosisSummary) parts.push(`• **ملخص التحليل:** ${lastShelfScan.diagnosisSummary}`);
      if (gapsList.length > 0) {
        parts.push(`• **الخطوات الناقصة في روتينكِ:**\n${gapsList.map((g) => `  - **${g.gap}** (${g.urgency === 'High' ? 'أولوية عالية' : 'أولوية متوسطة'}): ${g.reason}`).join('\n')}`);
      }
      return {
        reply: parts.join('\n'),
        detectedLanguage: lang,
        recommendedProducts: recs,
        conflictNotices,
        redFlag: false,
        needsClarification: false,
        topic: 'routine_oily_combo',
        source: 'advisor_engine',
      };
    }

    const partsEn: string[] = [];
    partsEn.push(`Based on your latest shelf scan${knownSkinType !== 'All' ? ` and ${knownSkinType} profile` : ''}:`);
    if (scanItemsLabel) partsEn.push(`• **Detected items:** ${scanItemsLabel}.`);
    if (lastShelfScan.diagnosisSummary) partsEn.push(`• **Scan summary:** ${lastShelfScan.diagnosisSummary}`);
    if (gapsList.length > 0) {
      partsEn.push(`• **Identified routine gaps:**\n${gapsList.map((g) => `  - **${g.gap}** (${g.urgency}): ${g.reason}`).join('\n')}`);
    }
    return {
      reply: partsEn.join('\n'),
      detectedLanguage: lang,
      recommendedProducts: recs,
      conflictNotices,
      redFlag: false,
      needsClarification: false,
      topic: 'routine_oily_combo',
      source: 'advisor_engine',
    };
  }

  if (state.activeConcern === 'routine' || /(روتين|routine|خطوات|عنايه يوميه)/.test(norm)) {
    const activeSkin = knownSkinType !== 'All' ? knownSkinType : null;

    if (!activeSkin) {
      return {
        reply:
          lang === 'ar'
            ? 'أكيد! عشان أرتب لكِ روتين بسيط ومناسب فعلاً، إيه نوع بشرتكِ الحالي (دهنية، جافة، مختلطة، ولا حساسة)؟'
            : 'I would be happy to build a simple routine for you! What is your skin type right now (oily, dry, combination, or sensitive)?',
        detectedLanguage: lang,
        recommendedProducts: [],
        conflictNotices: [],
        redFlag: false,
        needsClarification: true,
        topic: 'routine_clarify_skintype',
        source: 'advisor_engine',
      };
    }

    if (activeSkin === 'Oily' || activeSkin === 'Combination') {
      const recs = selectCatalogMatches({
        catalog,
        category: 'Skincare',
        keywords: ['effaclar', 'niacinamide', 'salicylic', 'gel', 'sun', 'relief'],
        skinType: activeSkin,
        avoidIngredients,
        budgetMaxEgp,
        ownedProductIds,
        limit: 3,
        lang,
        whyEn: () => `Fits ${activeSkin.toLowerCase()} skin with a lightweight, non-greasy profile.`,
        whyAr: () => `يناسب البشرة ${skinTypeLabelAr(activeSkin)} بقوام خفيف يساعد على توازن الدهون.`,
      });

      return {
        reply:
          lang === 'ar'
            ? `إليكِ روتين بسيط وعملي من 3–4 خطوات للبشرة **${skinTypeLabelAr(activeSkin)}**:\n\n**صباحاً (AM):**\n1. غسول جل لطيف ينظف الدهون بدون شد.\n2. سيروم متوازن (مثل النياسيناميد) لتقليل اللمعان.\n3. واقي شمس خفيف غير كوميدوجينيك (SPF 50+).\n\n**مساءً (PM):**\n1. نفس الغسول اللطيف.\n2. مرطب جل خفيف للحفاظ على توازن الماء والدهون (وممكن إضافة مقشر لطيف بالساليسيليك مرتين أسبوعياً فقط لو في مسام مسدودة).\n\nمرفق ترشيحات مطابقة من كتالوج زوق:`
            : `Here is a simple, balanced 3–4 step routine for **${activeSkin}** skin:\n\n**Morning (AM):**\n1. Gentle gel cleanser (never over-stripping).\n2. Balancing Niacinamide serum for shine & pore visibility.\n3. Lightweight, non-comedogenic broad-spectrum SPF 50+.\n\n**Evening (PM):**\n1. Gentle cleanser.\n2. Lightweight oil-free / gel moisturizer (optionally a gentle Salicylic BHA 2x/week if pores feel congested).\n\nHere are matching picks from the verified Zawq catalog:`,
        detectedLanguage: lang,
        recommendedProducts: recs,
        conflictNotices: [],
        redFlag: false,
        needsClarification: false,
        topic: 'routine_oily_combo',
        source: 'advisor_engine',
      };
    }

    const recs = selectCatalogMatches({
      catalog,
      category: 'Skincare',
      keywords: ['ceramide', 'hyaluronic', 'cicaplast', 'snail', 'hydrat', 'moistur', 'sun'],
      skinType: activeSkin,
      avoidIngredients,
      budgetMaxEgp,
      ownedProductIds,
      limit: 3,
      lang,
      whyEn: () => `Supports barrier moisture and comfort for ${activeSkin.toLowerCase()} skin.`,
      whyAr: () => `يدعم حاجز الترطيب والراحة للبشرة ${skinTypeLabelAr(activeSkin)}.`,
    });

    return {
      reply:
        lang === 'ar'
          ? `إليكِ روتين هادئ وبسيط للبشرة **${skinTypeLabelAr(activeSkin)}**:\n\n**صباحاً (AM):**\n1. غسول كريمي لطيف خالٍ من الصابون القاسي.\n2. مرطب غني بالسيراميد أو الهيالورونيك على بشرة رطبة.\n3. واقي شمس مرطب SPF 50+.\n\n**مساءً (PM):**\n1. غسول لطيف لإزالة بقايا واقي الشمس.\n2. سيروم مهدئ أو مرطب مرمم للحاجز لحبس الرطوبة طوال الليل.`
          : `Here is a calm, barrier-first simple routine for **${activeSkin}** skin:\n\n**Morning (AM):**\n1. Gentle non-foaming cleanser.\n2. Hydrating Hyaluronic / Ceramide moisturizer on slightly damp skin.\n3. Moisturizing broad-spectrum SPF 50+.\n\n**Evening (PM):**\n1. Gentle cleanser.\n2. Soothing barrier cream to lock in moisture overnight.`,
      detectedLanguage: lang,
      recommendedProducts: recs,
      conflictNotices: [],
      redFlag: false,
      needsClarification: false,
      topic: 'routine_dry_sensitive',
      source: 'advisor_engine',
    };
  }

  // ------------------------------------------------------------------
  // 5. PIGMENTATION / DRYNESS / HAIRCARE / SUNSCREEN / INGREDIENTS
  // ------------------------------------------------------------------
  if (state.activeConcern === 'pigmentation') {
    const recs = selectCatalogMatches({
      catalog,
      category: 'Skincare',
      keywords: ['vitamin c', 'arbutin', 'niacinamide', 'glow', 'ferulic', 'glycolic', 'bright'],
      skinType: knownSkinType,
      avoidIngredients,
      budgetMaxEgp,
      ownedProductIds,
      limit: 2,
      lang,
      whyEn: () => 'Contains brightening cosmetic actives that help visibly even skin tone.',
      whyAr: () => 'يحتوي على مكونات إشراقة تساعد على توحيد المظهر وتقليل بهتان البشرة.',
    });

    return {
      reply:
        lang === 'ar'
          ? `للتعامل التجميلي مع التصبغات والبقع السطحية، النتيجة تعتمد على خطوتين أساسيتين:\n1. **واقي شمس SPF 50+ كل صباح** (بدون حماية من الشمس تعود البقع بسرعة).\n2. مكون موحد للون مثل **ألفا أربوتين، فيتامين سي، أو النياسيناميد** تدريجياً.\n\nهل البقع عندك آثار حبوب قديمة أم اسمرار بسبب الشمس؟`
          : `For cosmetic brightening and dark spots, two pillars matter most:\n1. **Daily broad-spectrum SPF 50+** (UV exposure immediately darkens existing spots).\n2. A steady tone-evening active such as **Alpha Arbutin, Vitamin C, or Niacinamide**.\n\nAre your spots mostly post-blemish marks or sun-induced uneven tone?`,
      detectedLanguage: lang,
      recommendedProducts: recs,
      conflictNotices: [],
      redFlag: false,
      needsClarification: false,
      topic: 'pigmentation',
      source: 'advisor_engine',
    };
  }

  if (state.activeConcern === 'routine_active_dryness') {
    const recs = selectCatalogMatches({
      catalog,
      category: 'Skincare',
      keywords: ['ceramide', 'cicaplast', 'hyaluronic', 'panthenol', 'barrier', 'snail'],
      skinType: knownSkinType !== 'All' ? knownSkinType : 'Sensitive',
      avoidIngredients,
      budgetMaxEgp,
      ownedProductIds,
      limit: 2,
      lang,
      whyEn: () => 'Helps soothe barrier dryness while spacing out strong actives.',
      whyAr: () => 'يدعم ترطيب وتهدئة الحاجز عند استخدام المواد الفعالة أو ظهور الجفاف.',
    });

    return {
      reply:
        lang === 'ar'
          ? `ما دام ظهر **جفاف** في الفترة الأخيرة مع روتين فيه **فيتامين سي** ونية لإضافة **الساليسيليك**:\n1. **الأولوية الآن لتهدئة الجفاف أولاً:** أجّلي إدخال حمض الساليسيليك لمدة أسبوعين أو حتى يهدأ الشد والقشور، وركزي على غسول لطيف ومرطب بالسيراميد أو البانثينول.\n2. **بعد استقرار البشرة:** اتركي **فيتامين سي صباحاً** تحت واقي الشمس، وابدئي **الساليسيليك مساءً مرتين أسبوعياً فقط** (وليس كل ليلة) لتجنب إجهاد الحاجز.\n3. تجنبي الجمع بين مقشر قوي وفيتامين سي في نفس اللحظة إذا كانت البشرة حساسة.`
          : `Since you're noticing **dryness** alongside **Vitamin C** and thinking about adding **Salicylic Acid**:\n1. **Stabilize the barrier first:** Hold off on starting Salicylic Acid for 1–2 weeks until dryness/tightness settles, focusing on a gentle cleanser and ceramide/panthenol moisturizer.\n2. **When re-introducing:** Keep **Vitamin C in the morning** under SPF, and introduce **Salicylic Acid only 1–2 evenings per week** on separate nights from any irritating actives.`,
      detectedLanguage: lang,
      recommendedProducts: recs,
      conflictNotices,
      redFlag: false,
      needsClarification: false,
      topic: 'routine_active_dryness',
      source: 'advisor_engine',
    };
  }

  if (state.activeConcern === 'dryness_barrier') {
    const recs = selectCatalogMatches({
      catalog,
      category: 'Skincare',
      keywords: ['ceramide', 'cicaplast', 'hyaluronic', 'snail', 'baume', 'hydrat', 'barrier'],
      skinType: knownSkinType !== 'All' ? knownSkinType : 'Dry',
      avoidIngredients,
      budgetMaxEgp,
      ownedProductIds,
      limit: 2,
      lang,
      whyEn: () => 'Rich in soothing barrier-supporting humectants and lipids.',
      whyAr: () => 'غني بمكونات داعمة لحاجز الرطوبة وتهدئة الإحساس بالشد.',
    });

    return {
      reply:
        lang === 'ar'
          ? `عندما يضعف حاجز البشرة أو يزيد الجفاف، الأفضل إيقاف أي مقشرات مؤقتاً والتركيز على **السيراميد، البانثينول، وحمض الهيالورونيك** على بشرة رطبة مباشرة بعد الغسول لحبس الماء داخل الجلد.`
          : `When your moisture barrier feels dry, tight, or flaky, pause strong exfoliants temporarily and focus on **Ceramides, Panthenol, and Hyaluronic Acid** applied onto slightly damp skin to lock in hydration.`,
      detectedLanguage: lang,
      recommendedProducts: recs,
      conflictNotices: [],
      redFlag: false,
      needsClarification: false,
      topic: 'dryness_barrier',
      source: 'advisor_engine',
    };
  }

  if (state.activeConcern === 'haircare' || state.subject === 'hair') {
    const recs = selectCatalogMatches({
      catalog,
      category: 'Haircare',
      keywords: ['rosemary', 'peptide', 'scalp', 'olaplex', 'shampoo', 'hair', 'repair'],
      avoidIngredients,
      budgetMaxEgp,
      ownedProductIds,
      limit: 2,
      lang,
      whyEn: () => 'Selected from verified Haircare formulas for scalp & strand support.',
      whyAr: () => 'مختار من مستحضرات العناية بالشعر لدعم صحة الفروة والخصلات.',
    });

    // If user explicitly mentioned scalp (especially with flaking/peeling from earlier context), answer scalp directly!
    if (state.hairArea === 'scalp' || (state.hasFlaking && state.hairArea !== 'strands')) {
      return {
        reply:
          lang === 'ar'
            ? `فهمتِك، التركيز الآن على **تقشر فروة الرأس** بدلاً من بشرة الوجه:\n• استخدمي شامبو لطيفاً متوازناً (أو مخصصاً للقشرة/تهدئة الفروة عند الحاجة) مع تدليك لطيف بأطراف الأصابع بدون أظافر.\n• تجنبي وضع البلسم أو الزيوت الثقيلة مباشرةً على الفروة لأنها قد تزيد التراكم والقشور؛ اكتفي بترطيب الأطراف فقط.\n• لو القشور مصحوبة بحكة شديدة، احمرار واضح، أو قشور سميكة مستمرة، يُنصح بمراجعة طبيب الجلدية للتقييم.`
            : `Got it—focusing on **scalp flaking** rather than facial skin:\n• Use a gentle balancing shampoo (or targeted anti-flake wash) with light fingertip massage rather than scratching.\n• Keep heavy conditioners and thick oils on hair ends only so they do not worsen scalp buildup.\n• If flaking comes with persistent itching, redness, or thick scales, consult a dermatologist.`,
        detectedLanguage: lang,
        recommendedProducts: recs,
        conflictNotices: [],
        redFlag: false,
        needsClarification: false,
        topic: 'hair_scalp_flaking',
        source: 'advisor_engine',
      };
    }

    if (state.hairArea === 'strands') {
      return {
        reply:
          lang === 'ar'
            ? `للعناية بـ **خصلات وأطراف الشعر**:\n• ركزي على بلسم مرطب + ماسك أو سيروم مرمم على منتصف الشعر والأطراف فقط مع تقليل الحرارة واستخدام واقي حرارة قبل التصفيف.`
            : `For **strand & end care**, apply a hydrating conditioner/mask to mid-lengths and ends and minimize direct heat styling.`,
        detectedLanguage: lang,
        recommendedProducts: recs,
        conflictNotices: [],
        redFlag: false,
        needsClarification: false,
        topic: 'haircare_strands',
        source: 'advisor_engine',
      };
    }

    const alreadyAskedHair = state.askedTopics.includes('haircare');
    if (alreadyAskedHair || latestWantsRecs) {
      return {
        reply:
          lang === 'ar'
            ? `للعناية بالشعر وفروة الرأس بشكل عملي:\n• لو التركيز على **الأطراف والهيشان**: بلسم مرطب + سيروم أو ماسك مرمم على الأطراف مع تقليل الحرارة.\n• لو التركيز على **الفروة**: شامبو لطيف ومنتجات تدليك خفيفة بالروزماري أو الببتيدات بدون تراكم دهني.`
            : `For practical hair & scalp care:\n• For **ends & frizz**: use a hydrating conditioner/mask on mid-lengths and ends and minimize heat.\n• For **scalp support**: pair a gentle cleanser with lightweight rosemary or peptide scalp tonics.`,
        detectedLanguage: lang,
        recommendedProducts: recs,
        conflictNotices: [],
        redFlag: false,
        needsClarification: false,
        topic: 'haircare_guidance',
        source: 'advisor_engine',
      };
    }

    return {
      reply:
        lang === 'ar'
          ? `أكيد! للعناية بالشعر وفروة الرأس يفرق جداً هل الشكوى الأساسية في **الفروة** (تساقط، قشرة، أو دهون) أم في **جودة الخصلات والأطراف** (هيشان، جفاف، أو تقصف)؟`
          : `Happy to help with haircare! Is your main concern focused on the **scalp** (shedding, oiliness, flakes) or the **strands/ends** (frizz, dryness, breakage)?`,
      detectedLanguage: lang,
      recommendedProducts: recs,
      conflictNotices: [],
      redFlag: false,
      needsClarification: true,
      topic: 'haircare',
      source: 'advisor_engine',
    };
  }

  if (state.activeConcern === 'sunscreen') {
    const recs = selectCatalogMatches({
      catalog,
      category: 'Skincare',
      keywords: ['sun', 'spf', 'relief', 'anthelios', 'uv'],
      skinType: knownSkinType,
      avoidIngredients,
      budgetMaxEgp,
      ownedProductIds,
      limit: 2,
      lang,
      whyEn: () => 'Daily UV protection option in the verified catalog.',
      whyAr: () => 'خيار حماية يومية من الشمس متاح في الكتالوج الموثق.',
    });
    return {
      reply:
        lang === 'ar'
          ? `واقي الشمس SPF 50+ خطوة أساسية يومياً في مصر لحماية البشرة من التصبغات وفقدان الكولاجين. اختاري قواماً خفيفاً (Fluid/Gel) للبشرة الدهنية والمختلطة، وقواماً كريمياً مرطباً للبشرة الجافة، مع إعادة التجديد كل ساعتين عند التعرض المباشر للشمس.`
          : `Broad-spectrum SPF 50+ is the single most impactful daily step—preventing spots and supporting every other active in your routine. Pick a fluid/gel texture for oily skin or a creamier finish for dry skin, and reapply every 2 hours in direct sun.`,
      detectedLanguage: lang,
      recommendedProducts: recs,
      conflictNotices: [],
      redFlag: false,
      needsClarification: false,
      topic: 'sunscreen',
      source: 'advisor_engine',
    };
  }

  if (/(مكون|نياسيناميد|هيالورونيك|سيراميد|ساليسيليك|ريتينول|فيتامين سي|ingredient|niacinamide|hyaluronic|ceramide|salicylic|retinol|vitamin c)/.test(norm)) {
    const explained: string[] = [];
    if (mentionsNiacinamide) {
      explained.push(
        lang === 'ar'
          ? '• **النياسيناميد (فيتامين B3):** يساعد في توازن الدهون وتقليل مظهر المسام وتهدئة الاحمرار ودعم حاجز البشرة.'
          : '• **Niacinamide (Vitamin B3):** Helps balance excess sebum, refine pore appearance, and reinforce the skin barrier.'
      );
    }
    if (/(هيالورونيك|hyaluronic)/.test(norm)) {
      explained.push(
        lang === 'ar'
          ? '• **حمض الهيالورونيك:** مرطب جاذب للماء (Humectant) يمنح امتلاءً وترطيباً فورياً خاصة عند وضعه على بشرة رطبة قبل الكريم المرطب.'
          : '• **Hyaluronic Acid:** A water-binding humectant that hydrates best when applied to damp skin and sealed with a moisturizer.'
      );
    }
    if (/(سيراميد|ceramide)/.test(norm)) {
      explained.push(
        lang === 'ar'
          ? '• **السيراميد:** دهون طبيعية ترمم الطبقة الواقية للبشرة وتقلل الجفاف والتحسس.'
          : '• **Ceramides:** Skin-identical lipids that restore the protective barrier and calm dryness.'
      );
    }
    if (mentionsRetinol) {
      explained.push(
        lang === 'ar'
          ? '• **الريتينول:** مشتق فيتامين A يدعم تجدد الخلايا ومظهر الخطوط والآثار؛ يُستخدم ليلاً بالتدريج (2–3 مرات أسبوعياً) مع واقي شمس صباحاً.'
          : '• **Retinol:** Vitamin A derivative supporting cellular turnover and smoother texture; introduce slowly at night (2–3x/week) with daily SPF.'
      );
    }
    if (mentionsVitC) {
      explained.push(
        lang === 'ar'
          ? '• **فيتامين سي:** مضاد أكسدة يعزز الإشراقة ويساعد على تفتيح التصبغات السطحية، والأفضل استخدامه صباحاً قبل واقي الشمس.'
          : '• **Vitamin C:** Antioxidant that boosts radiance and helps fade surface spots; ideal in the morning under SPF.'
      );
    }
    if (/(ساليسيليك|salicylic|bha)/.test(norm)) {
      explained.push(
        lang === 'ar'
          ? '• **حمض الساليسيليك (BHA):** مقشر ذائب في الدهون ينظف داخل المسام ويخفف الرؤوس السوداء.'
          : '• **Salicylic Acid (BHA):** Oil-soluble exfoliant that clears clogged pores and blackheads.'
      );
    }

    if (explained.length > 0) {
      return {
        reply: explained.join('\n\n'),
        detectedLanguage: lang,
        recommendedProducts: [],
        conflictNotices,
        redFlag: false,
        needsClarification: false,
        topic: 'ingredient_education',
        source: 'advisor_engine',
      };
    }
  }

  // ------------------------------------------------------------------
  // 6. PRODUCT SUITABILITY / SHORT "منتج" WITHOUT NAMED PRODUCT YET
  // ------------------------------------------------------------------
  const asksSuitability =
    /(المنتج ده|يناسب بشرتي|يناسبني|ينفع لبشرتي|ينفعني|مناسب ليا|مناسب لبشرتي|مناسب للبشره|ينفع للبشره|هل ده مناسب|سعره|ممكن سعره|suit my skin|good for my skin|fit my skin|worth buying|should i buy)/.test(
      norm
    );

  if (asksSuitability || state.subject === 'product') {
    if (state.candidateProduct && latestProdIntent) {
      const evalRes = evaluateProductForProfile({
        product: state.candidateProduct,
        lang,
        skinType: knownSkinType,
        avoidIngredients,
        ownedProductIds,
        budgetMaxEgp,
        catalog,
        specificIntent: latestProdIntent,
      });
      return {
        reply: evalRes.reply,
        detectedLanguage: lang,
        recommendedProducts: [
          {
            productId: state.candidateProduct.id,
            rationale:
              lang === 'ar'
                ? 'بطاقة المنتج الأقرب في الكتالوج (يرجى تأكيد الاسم إذا كنتِ تقصدين منتجاً آخر).'
                : 'Closest matching catalog product (confirm if you meant a different formula).',
          },
        ],
        conflictNotices: evalRes.conflictNotices,
        redFlag: false,
        needsClarification: false,
        topic: 'product_suitability',
        source: 'advisor_engine',
      };
    }

    if (lastShelfScan && lastShelfScan.detectedItems.length > 0) {
      const scanNames = lastShelfScan.detectedItems
        .slice(0, 4)
        .map((i) => `${i.brand} ${i.name}`)
        .join('، ');
      const conflicts = analyzeActiveConflicts({
        items: lastShelfScan.detectedItems.map((it) => ({
          name: `${it.brand} ${it.name}`,
          ingredients: it.activeIngredient ? [it.activeIngredient] : [],
        })),
        skinType: knownSkinType,
        avoidIngredients,
      });

      return {
        reply:
          lang === 'ar'
            ? `بالنظر للمنتجات التي رصدناها من صورة الرف (${scanNames})${
                knownSkinType !== 'All' ? ` وبشرتكِ ${skinTypeLabelAr(knownSkinType)}` : ''
              }: أي منتج منها تحديداً تقصدين تقييمه الآن؟ اكتبي اسمه وسأفحص لكِ ملاءمته ومكوناته فوراً.`
            : `Looking at the items detected from your shelf scan (${scanNames})${
                knownSkinType !== 'All' ? ` and your ${knownSkinType} profile` : ''
              }, which specific item would you like me to evaluate for your skin?`,
        detectedLanguage: lang,
        recommendedProducts: [],
        conflictNotices: conflicts,
        redFlag: false,
        needsClarification: true,
        topic: 'product_suitability_scan_clarify',
        source: 'advisor_engine',
      };
    }

    return {
      reply:
        lang === 'ar'
          ? `أكيد أساعدكِ بخصوص المنتج! اكتبيلي **اسم المنتج والبراند** (أو ابعتي صورته من أيقونة الكاميرا بالأسفل)، وقوليلي حابة تتأكدي هل يناسب بشرتكِ${
              knownSkinType !== 'All' ? ` (${skinTypeLabelAr(knownSkinType)})` : ''
            } ولا تعرفي مكوناته وطريقة استخدامه؟`
          : `I'd be happy to check that product for you! Just type the **product name and brand** (or scan it with the camera button below) and let me know if you want to check skin fit, ingredients, or how to use it.`,
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices: [],
      redFlag: false,
      needsClarification: true,
      topic: 'product_need_name',
      source: 'advisor_engine',
    };
  }

  // ------------------------------------------------------------------
  // 7. CONTEXT-AWARE FALLBACK (NEVER REPEATS THE SAME CANNED QUESTION!)
  // ------------------------------------------------------------------
  if (state.subject === 'skin') {
    return {
      reply:
        lang === 'ar'
          ? `فهمتِك، بنتكلم عن العناية بالبشرة${knownSkinType !== 'All' ? ` (نوع بشرتكِ المسجل: ${skinTypeLabelAr(knownSkinType)})` : ''}. إيه أكتر حاجة شاغلاكي في بشرتكِ دلوقتي: حبوب، لمعان، جفاف، تصبغات، ولا حابة نراجع منتج معين؟`
          : `Got it—we're focusing on skincare${knownSkinType !== 'All' ? ` (keeping your ${knownSkinType} skin in mind)` : ''}. What's your main goal right now: breakouts, shine, dryness, dark spots, or checking a specific product?`,
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices: [],
      redFlag: false,
      needsClarification: true,
      topic: 'skin_narrow_down',
      source: 'advisor_engine',
    };
  }

  const alreadyAskedGeneralAlt =
    state.askedTopics.includes('general_clarify_alt') ||
    /(كلمه او جمله اوضح|share one more specific clue)/.test(normalizeForMatch(lastAssistantText));

  if (alreadyAskedGeneralAlt) {
    return {
      reply:
        lang === 'ar'
          ? `ولا يهمكِ! نقدر نبدأ بأبسط طريقة:\n1. اكتبي مثلاً: **"روتين للبشرة الدهنية"** أو **"بقع الشمس"** أو **"قشرة الفروة"**.\n2. أو اكتبي اسم أي منتج من البراندات المتوفرة (مثل **لاروش، سيرافي، ذا أورديناري، كوزركس**) وقوليلي تحبي نراجع إيه فيه.`
          : `No problem at all! You can jump in with one quick phrase—for example: **"oily skin routine"**, **"dark spots"**, **"scalp care"**, or type a brand/product name like **La Roche-Posay**, **CeraVe**, or **COSRX**.`,
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices: [],
      redFlag: false,
      needsClarification: false,
      topic: 'general_clarify_examples',
      source: 'advisor_engine',
    };
  }

  const alreadyAskedGeneral = state.askedTopics.includes('general_clarify') ||
    /(البشره، الشعر، مكون معين، ولا منتج|skin, hair, a specific ingredient, or checking a product)/.test(normalizeForMatch(lastAssistantText));

  if (alreadyAskedGeneral) {
    return {
      reply:
        lang === 'ar'
          ? `أهلاً بيكي — ممكن تدّيني مثال بكلمة أو جملة أوضح (مثلاً اسم منتج معين، مشكلة زي الحبوب أو الجفاف، أو مكون عايزة تسألي عنه) عشان أقدر أساعدكِ مباشرةً؟`
          : `Could you share one more specific clue—like a product name, a skin/hair concern (e.g., breakouts, dryness, shedding), or an ingredient you're curious about—so I can give you a direct answer?`,
      detectedLanguage: lang,
      recommendedProducts: [],
      conflictNotices: [],
      redFlag: false,
      needsClarification: true,
      topic: 'general_clarify_alt',
      source: 'advisor_engine',
    };
  }

  return {
    reply:
      lang === 'ar'
        ? `فهمتِك! احكيلي تفاصيل أكتر بكلماتكِ العادية: هل بتتكلمي عن البشرة، الشعر، مكون معين، ولا منتج عندك حابة نتأكد هل يناسبكِ؟${
            knownSkinType !== 'All' ? ` (مع العلم إني مراعية إن نوع بشرتكِ المسجل: ${skinTypeLabelAr(knownSkinType)}).` : ''
          }`
        : `I hear you! Tell me a little more in your own words—are we looking at skin, hair, a specific ingredient, or checking a product you already have?${
            knownSkinType !== 'All' ? ` (I'm keeping your saved ${knownSkinType} skin profile in mind.)` : ''
          }`,
    detectedLanguage: lang,
    recommendedProducts: [],
    conflictNotices: [],
    redFlag: false,
    needsClarification: true,
    topic: 'general_clarify',
    source: 'advisor_engine',
  };
}
