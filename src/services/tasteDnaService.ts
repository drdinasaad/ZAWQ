import { Product, ProductStatus } from '../types';
import {
  StorageLike,
  StorageScope,
  USER_SCOPED_KEYS,
  getActiveStorageScope,
  getDefaultStorage,
  readScopedJson,
  removeScopedKey,
  writeScopedJson,
} from './userStorage';
import {
  deduplicateCatalogProducts,
  findRankByIdOrAlias,
  isProductIdInListOrAlias,
  resolveCanonicalProductId,
} from './productIdentity';
import { classifyCatalogProductPrice } from './catalogSanitizer';

export interface TasteInteractionLog {
  productId: string;
  action: 'favorite' | 'recommend' | 'maybe' | 'skip' | 'wishlist' | 'owned' | 'view' | 'dismiss_daily';
  at: string;
}

export interface TasteDNAProfile {
  interests: string[];
  skinType: 'All' | 'Oily' | 'Dry' | 'Combination' | 'Sensitive' | 'Normal';
  skinConcerns: string[];
  fragrancePrefs: string[];
  texturePrefs: string[];
  budgetMaxEgp: number | null;
  favoriteBrands: string[];
  avoidIngredients: string[];
  dislikedTraits: string[];
  onboardingCompleted: boolean;
  onboardingDismissed: boolean;
  interactionSignals: {
    categoryWeights: Record<string, number>;
    brandWeights: Record<string, number>;
    ingredientWeights: Record<string, number>;
    history: TasteInteractionLog[];
  };
  updatedAt: string;
}

export interface TasteMatchResult {
  score: number;
  hasPersonalization: boolean;
  reasonsEn: string[];
  reasonsAr: string[];
  cautionsEn: string[];
  cautionsAr: string[];
  passesBudget: boolean;
  hasAvoidedIngredient: boolean;
}

export interface DNAInsightSummary {
  hasData: boolean;
  confidenceLabelEn: string;
  confidenceLabelAr: string;
  signalCount: number;
  topCategories: { name: string; share: number }[];
  topIngredients: { name: string; count: number }[];
  topBrands: string[];
  summaryEn: string;
  summaryAr: string;
}

const STORAGE_KEY = USER_SCOPED_KEYS.TASTE_DNA;
const DAILY_STORAGE_KEY = USER_SCOPED_KEYS.DAILY_DISCOVERY;

export const DEFAULT_TASTE_DNA: TasteDNAProfile = {
  interests: [],
  skinType: 'All',
  skinConcerns: [],
  fragrancePrefs: [],
  texturePrefs: [],
  budgetMaxEgp: null,
  favoriteBrands: [],
  avoidIngredients: [],
  dislikedTraits: [],
  onboardingCompleted: false,
  onboardingDismissed: false,
  interactionSignals: {
    categoryWeights: {},
    brandWeights: {},
    ingredientWeights: {},
    history: [],
  },
  updatedAt: new Date(0).toISOString(),
};

const clampWeight = (val: number) => Math.max(-15, Math.min(25, val));

export function loadTasteDNA(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): TasteDNAProfile {
  try {
    const parsed = readScopedJson<Partial<TasteDNAProfile> | null>(scope, STORAGE_KEY, null, storage);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_TASTE_DNA;
    return {
      ...DEFAULT_TASTE_DNA,
      ...parsed,
      interests: Array.isArray(parsed.interests) ? parsed.interests : [],
      skinConcerns: Array.isArray(parsed.skinConcerns) ? parsed.skinConcerns : [],
      fragrancePrefs: Array.isArray(parsed.fragrancePrefs) ? parsed.fragrancePrefs : [],
      texturePrefs: Array.isArray(parsed.texturePrefs) ? parsed.texturePrefs : [],
      favoriteBrands: Array.isArray(parsed.favoriteBrands) ? parsed.favoriteBrands : [],
      avoidIngredients: Array.isArray(parsed.avoidIngredients) ? parsed.avoidIngredients : [],
      dislikedTraits: Array.isArray(parsed.dislikedTraits) ? parsed.dislikedTraits : [],
      budgetMaxEgp: typeof parsed.budgetMaxEgp === 'number' && parsed.budgetMaxEgp > 0 ? parsed.budgetMaxEgp : null,
      interactionSignals: {
        categoryWeights: parsed.interactionSignals?.categoryWeights || {},
        brandWeights: parsed.interactionSignals?.brandWeights || {},
        ingredientWeights: parsed.interactionSignals?.ingredientWeights || {},
        history: Array.isArray(parsed.interactionSignals?.history) ? parsed.interactionSignals.history : [],
      },
    };
  } catch {
    return DEFAULT_TASTE_DNA;
  }
}

export function saveTasteDNA(
  profile: TasteDNAProfile,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): TasteDNAProfile {
  const next: TasteDNAProfile = {
    ...profile,
    updatedAt: new Date().toISOString(),
  };
  writeScopedJson(scope, STORAGE_KEY, next, storage);
  return next;
}

export function resetTasteDNA(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): TasteDNAProfile {
  const fresh: TasteDNAProfile = {
    ...DEFAULT_TASTE_DNA,
    updatedAt: new Date().toISOString(),
  };
  writeScopedJson(scope, STORAGE_KEY, fresh, storage);
  removeScopedKey(scope, DAILY_STORAGE_KEY, storage);
  return fresh;
}

const ACTION_DELTA: Record<TasteInteractionLog['action'], number> = {
  favorite: 4,
  recommend: 2.5,
  owned: 2,
  wishlist: 1.5,
  maybe: 0.5,
  view: 0.3,
  skip: -2.5,
  dismiss_daily: -1.5,
};

export function recordInteractionSignal(
  current: TasteDNAProfile,
  action: TasteInteractionLog['action'],
  product: Product,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): TasteDNAProfile {
  const delta = ACTION_DELTA[action] ?? 0;
  const catWeights = { ...current.interactionSignals.categoryWeights };
  const brandWeights = { ...current.interactionSignals.brandWeights };
  const ingWeights = { ...current.interactionSignals.ingredientWeights };

  if (product.category) {
    catWeights[product.category] = clampWeight((catWeights[product.category] || 0) + delta);
  }
  if (product.brand) {
    brandWeights[product.brand] = clampWeight((brandWeights[product.brand] || 0) + delta);
  }
  if (Array.isArray(product.ingredients)) {
    for (const ing of product.ingredients.slice(0, 6)) {
      const clean = ing.trim().toLowerCase();
      if (clean) {
        ingWeights[clean] = clampWeight((ingWeights[clean] || 0) + delta * 0.6);
      }
    }
  }

  const nextHistory = [
    { productId: product.id, action, at: new Date().toISOString() },
    ...current.interactionSignals.history.slice(0, 49),
  ];

  return saveTasteDNA(
    {
      ...current,
      interactionSignals: {
        categoryWeights: catWeights,
        brandWeights,
        ingredientWeights: ingWeights,
        history: nextHistory,
      },
    },
    scope,
    storage
  );
}

const CONCERN_KEYWORDS: Record<string, string[]> = {
  hydration: ['hyaluronic', 'ceramide', 'panthenol', 'hydrat', 'moisture', 'snail', 'glycerin', 'dry'],
  acne: ['salicylic', 'bha', 'niacinamide', 'zinc', 'effaclar', 'acne', 'blemish', 'pore', 'clarif'],
  pigmentation: ['vitamin c', 'arbutin', 'glycolic', 'aha', 'niacinamide', 'bright', 'dark spot', 'even tone'],
  barrier_repair: ['ceramide', 'cicaplast', 'madecassoside', 'panthenol', 'cica', 'barrier', 'soothing', 'centella'],
  oil_control: ['niacinamide', 'zinc', 'matte', 'oil-free', 'gel', 'lightweight', 'sebum', 'salicylic'],
  sun_protection: ['spf', 'sunscreen', 'uv', 'sun', 'pa++++', 'anthelios', 'photoderm'],
  scalp_care: ['scalp', 'rosemary', 'hair', 'follicle', 'shampoo', 'olaplex', 'bond', 'peptide'],
};

const TEXTURE_KEYWORDS: Record<string, string[]> = {
  gel_water: ['gel', 'water', 'jelly', 'fluid', 'aqua', 'micellar', 'lotion'],
  lightweight_serum: ['serum', 'essence', 'ampoule', 'drops'],
  rich_cream: ['cream', 'balm', 'baume', 'butter', 'rich'],
  mist_spray: ['mist', 'spray', 'eau de parfum', 'eau de toilette', 'edp', 'edt', 'perfume'],
};

const FRAGRANCE_KEYWORDS: Record<string, string[]> = {
  floral: ['jasmine', 'rose', 'neroli', 'lavender', 'orange blossom', 'floral', 'tuberose', 'peony'],
  oud_woody: ['oud', 'cedar', 'sandalwood', 'wood', 'patchouli', 'vetiver', 'amberwood'],
  fresh_citrus: ['bergamot', 'citrus', 'lemon', 'mandarin', 'clean', 'fresh', 'green tea'],
  gourmand_vanilla: ['vanilla', 'honey', 'caramel', 'praline', 'tonka', 'sweet', 'cocoa'],
  musky_amber: ['musk', 'amber', 'cashmere', 'ambergris', 'saffron'],
  fragrance_free: ['fragrance-free', 'unscented', 'hypoallergenic', 'sensitive'],
};

export function computeTasteMatch(
  product: Product,
  profile: TasteDNAProfile,
  userRanks: Record<string, ProductStatus>
): TasteMatchResult {
  const rankedCount = Object.values(userRanks).filter((s) => s && s !== 'unranked').length;
  const hasExplicitPrefs =
    profile.interests.length > 0 ||
    profile.skinType !== 'All' ||
    profile.skinConcerns.length > 0 ||
    profile.fragrancePrefs.length > 0 ||
    profile.texturePrefs.length > 0 ||
    profile.budgetMaxEgp !== null ||
    profile.favoriteBrands.length > 0 ||
    profile.avoidIngredients.length > 0;

  const hasPersonalization = hasExplicitPrefs || rankedCount > 0;
  if (!hasPersonalization) {
    return {
      score: 50,
      hasPersonalization: false,
      reasonsEn: [],
      reasonsAr: [],
      cautionsEn: [],
      cautionsAr: [],
      passesBudget: true,
      hasAvoidedIngredient: false,
    };
  }

  let score = 50;
  const reasonsEn: string[] = [];
  const reasonsAr: string[] = [];
  const cautionsEn: string[] = [];
  const cautionsAr: string[] = [];

  const searchable = [
    product.name,
    product.nameAr || '',
    product.brand,
    product.category,
    product.description || '',
    product.texture || '',
    product.fragranceProfile || '',
    ...(product.benefits || []),
    ...(product.ingredients || []),
  ]
    .join(' ')
    .toLowerCase();

  // 1. Category interest alignment (+14)
  if (profile.interests.length > 0) {
    if (profile.interests.includes(product.category)) {
      score += 14;
      reasonsEn.push(`Matches your ${product.category} focus`);
      reasonsAr.push(`يطابق اهتمامكِ بفئة ${product.category}`);
    } else {
      score -= 8;
    }
  }

  // 2. Skin type match (+12)
  if (profile.skinType !== 'All' && product.category !== 'Fragrance') {
    if (product.skinTypes.includes(profile.skinType as any) || product.skinTypes.includes('All')) {
      score += 12;
      reasonsEn.push(`Suited for ${profile.skinType} skin`);
      reasonsAr.push(`مناسب لنوع بشرتكِ (${profile.skinType})`);
    } else {
      score -= 10;
      cautionsEn.push(`Catalog notes other skin types (${product.skinTypes.join(', ')})`);
      cautionsAr.push(`مخصص في الكتالوج لأنواع بشرة أخرى`);
    }
  }

  // 3. Concerns match (+12)
  if (profile.skinConcerns.length > 0) {
    const matchedConcerns = profile.skinConcerns.filter((c) => {
      const kws = CONCERN_KEYWORDS[c] || [c.toLowerCase()];
      return kws.some((k) => searchable.includes(k));
    });
    if (matchedConcerns.length > 0) {
      score += Math.min(14, matchedConcerns.length * 7);
      reasonsEn.push(`Addresses ${matchedConcerns[0].replace('_', ' ')}`);
      reasonsAr.push(`يستهدف أولوية العناية المختارة`);
    }
  }

  // 4. Texture / Fragrance alignment (+8)
  if (profile.texturePrefs.length > 0) {
    const matchedTexture = profile.texturePrefs.find((t) =>
      (TEXTURE_KEYWORDS[t] || []).some((k) => searchable.includes(k))
    );
    if (matchedTexture) {
      score += 8;
      reasonsEn.push(`Preferred texture style`);
      reasonsAr.push(`قوام متوافق مع تفضيلكِ`);
    }
  }

  if (profile.fragrancePrefs.length > 0) {
    if (profile.fragrancePrefs.includes('fragrance_free')) {
      if (product.category === 'Fragrance' || searchable.includes('parfum') || searchable.includes('fragrance')) {
        if (!searchable.includes('fragrance-free') && !searchable.includes('unscented')) {
          score -= 15;
          cautionsEn.push('May contain fragrance components');
          cautionsAr.push('قد يحتوي على مكونات عطرية');
        }
      }
    } else if (product.category === 'Fragrance') {
      const matchedScent = profile.fragrancePrefs.find((f) =>
        (FRAGRANCE_KEYWORDS[f] || []).some((k) => searchable.includes(k))
      );
      if (matchedScent) {
        score += 12;
        reasonsEn.push('Matches your scent profile notes');
        reasonsAr.push('نوتات عطرية متقاربة مع ذوقكِ');
      }
    }
  }

  // 5. Favorite brand (+10)
  if (profile.favoriteBrands.includes(product.brand)) {
    score += 10;
    reasonsEn.push(`From one of your saved brands (${product.brand})`);
    reasonsAr.push(`من إحدى ماركاتكِ المفضلة (${product.brand})`);
  }

  // 6. Avoided ingredients strict check (-30 & caution)
  let hasAvoidedIngredient = false;
  if (profile.avoidIngredients.length > 0) {
    const hits = profile.avoidIngredients.filter((ing) => searchable.includes(ing.toLowerCase()));
    if (hits.length > 0) {
      hasAvoidedIngredient = true;
      score -= 30;
      cautionsEn.push(`Contains avoided trait/ingredient: ${hits.join(', ')}`);
      cautionsAr.push(`يحتوي على مكون تفضلين تجنبه: ${hits.join('، ')}`);
    }
  }

  // 7. Budget check: distinguish verified merchant prices from estimated catalog prices.
  // Estimated catalog prices yield preliminary/indicative guidance only (never confirmed fit or verified savings).
  let passesBudget = true;
  if (profile.budgetMaxEgp !== null) {
    const full = typeof product.priceEgp === 'number' && Number.isFinite(product.priceEgp) && product.priceEgp > 0
      ? product.priceEgp
      : null;
    const priceStatus = classifyCatalogProductPrice(product);
    if (full !== null && full <= profile.budgetMaxEgp) {
      score += 6;
      if (priceStatus.priceVerified) {
        reasonsEn.push(`Verified price (${full} EGP) fits within your ${profile.budgetMaxEgp} EGP comfort budget`);
        reasonsAr.push(`السعر الموثق (${full} ج.م) ضمن ميزانيتكِ (${profile.budgetMaxEgp} ج.م)`);
      } else {
        reasonsEn.push(
          `Estimated catalog price (~${full} EGP) appears near your ${profile.budgetMaxEgp} EGP budget (preliminary)`
        );
        reasonsAr.push(
          `السعر التقديري بالكتالوج (~${full} ج.م) يبدو مبدئياً ضمن ميزانيتكِ (${profile.budgetMaxEgp} ج.م)`
        );
      }
    } else if (full !== null && full > profile.budgetMaxEgp) {
      passesBudget = false;
      score -= 10;
      if (priceStatus.priceVerified) {
        cautionsEn.push(`Verified price (${full} EGP) exceeds ${profile.budgetMaxEgp} EGP budget`);
        cautionsAr.push(`السعر الموثق (${full} ج.م) يتجاوز ميزانيتكِ المحددة`);
      } else {
        cautionsEn.push(
          `Estimated catalog price (~${full} EGP) may exceed your ${profile.budgetMaxEgp} EGP budget (preliminary)`
        );
        cautionsAr.push(
          `السعر التقديري بالكتالوج (~${full} ج.م) قد يتجاوز مبدئياً ميزانيتكِ (${profile.budgetMaxEgp} ج.م)`
        );
      }
    }
  }

  // 8. Learned behavioral interaction signals
  const catW = profile.interactionSignals.categoryWeights[product.category] || 0;
  const brandW = profile.interactionSignals.brandWeights[product.brand] || 0;
  score += Math.max(-10, Math.min(12, Math.round((catW + brandW) * 0.5)));

  if (brandW >= 3 && !profile.favoriteBrands.includes(product.brand)) {
    reasonsEn.push(`Consistent with brands you rate highly (${product.brand})`);
    reasonsAr.push(`متوافق مع تقييماتكِ الإيجابية لـ ${product.brand}`);
  }

  // Direct status adjustment if skipped
  if (findRankByIdOrAlias(userRanks, product.id) === 'skip') {
    score = Math.min(score, 25);
  }

  const finalScore = Math.max(5, Math.min(98, Math.round(score)));

  return {
    score: finalScore,
    hasPersonalization: true,
    reasonsEn: Array.from(new Set(reasonsEn)).slice(0, 3),
    reasonsAr: Array.from(new Set(reasonsAr)).slice(0, 3),
    cautionsEn: Array.from(new Set(cautionsEn)).slice(0, 2),
    cautionsAr: Array.from(new Set(cautionsAr)).slice(0, 2),
    passesBudget,
    hasAvoidedIngredient,
  };
}

export function synthesizeDNAInsights(
  products: Product[],
  userRanks: Record<string, ProductStatus>,
  profile: TasteDNAProfile
): DNAInsightSummary {
  const uniqueProducts = deduplicateCatalogProducts(products);
  const likedProducts = uniqueProducts.filter((p) => {
    const rank = findRankByIdOrAlias(userRanks, p.id);
    return rank === 'favorite' || rank === 'recommend' || rank === 'wishlist';
  });

  const signalCount = likedProducts.length + (profile.onboardingCompleted ? 3 : 0);

  if (signalCount === 0 && profile.interests.length === 0 && profile.skinType === 'All') {
    return {
      hasData: false,
      confidenceLabelEn: 'Waiting for signals',
      confidenceLabelAr: 'بانتظار تفاعلاتكِ',
      signalCount: 0,
      topCategories: [],
      topIngredients: [],
      topBrands: [],
      summaryEn:
        'Rank a few products or complete the optional Taste DNA check-in to build your transparent beauty affinity profile.',
      summaryAr:
        'قيّمي بعض المنتجات أو أكملي خطوات بصمة الذوق الاختيارية لبناء ملف تفضيلاتكِ الشفاف.',
    };
  }

  // Aggregate real categories & ingredients from liked items + explicit interests
  const catCounts: Record<string, number> = {};
  const ingCounts: Record<string, number> = {};
  const brandCounts: Record<string, number> = {};

  for (const interest of profile.interests) {
    catCounts[interest] = (catCounts[interest] || 0) + 2;
  }
  for (const favBrand of profile.favoriteBrands) {
    brandCounts[favBrand] = (brandCounts[favBrand] || 0) + 2;
  }

  for (const p of likedProducts) {
    const weight = findRankByIdOrAlias(userRanks, p.id) === 'favorite' ? 2 : 1;
    catCounts[p.category] = (catCounts[p.category] || 0) + weight;
    brandCounts[p.brand] = (brandCounts[p.brand] || 0) + weight;
    if (Array.isArray(p.ingredients)) {
      for (const ing of p.ingredients.slice(0, 4)) {
        const clean = ing.trim();
        if (clean) {
          ingCounts[clean] = (ingCounts[clean] || 0) + weight;
        }
      }
    }
  }

  const totalCatWeight = Object.values(catCounts).reduce((a, b) => a + b, 0) || 1;
  const topCategories = Object.entries(catCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, count]) => ({ name, share: Math.round((count / totalCatWeight) * 100) }));

  const topIngredients = Object.entries(ingCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, count]) => ({ name, count }));

  const topBrands = Object.entries(brandCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([b]) => b);

  const confidenceLabelEn =
    signalCount >= 6 ? 'High Clarity' : signalCount >= 3 ? 'Growing Profile' : 'Initial Baseline';
  const confidenceLabelAr =
    signalCount >= 6 ? 'وضوح عالٍ' : signalCount >= 3 ? 'ملف متنامٍ' : 'نقطة بداية';

  const topCatStr = topCategories.map((c) => c.name).join(' & ') || 'Beauty';
  const topIngStr = topIngredients.slice(0, 2).map((i) => i.name).join(', ');

  const summaryEn = `Synthesized from ${likedProducts.length} saved/ranked products${
    profile.onboardingCompleted ? ' and your Taste DNA preferences' : ''
  }. Current focus leans toward ${topCatStr}${topIngStr ? ` featuring ${topIngStr}` : ''}.`;

  const summaryAr = `تحليل مبني على ${likedProducts.length} مستحضرات مقيّمة في مكتبتكِ${
    profile.onboardingCompleted ? ' وتفضيلات بصمة الذوق الخاصة بكِ' : ''
  }. يظهر ميل واضح نحو فئة ${topCatStr}${topIngStr ? ` مع مكونات مثل ${topIngStr}` : ''}.`;

  return {
    hasData: true,
    confidenceLabelEn,
    confidenceLabelAr,
    signalCount,
    topCategories,
    topIngredients,
    topBrands,
    summaryEn,
    summaryAr,
  };
}

interface DailyState {
  dateKey: string;
  dismissedIds: string[];
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function loadDismissedDailyIds(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): string[] {
  try {
    const parsed = readScopedJson<DailyState | null>(scope, DAILY_STORAGE_KEY, null, storage);
    if (!parsed || parsed.dateKey !== getTodayKey()) return [];
    return Array.isArray(parsed.dismissedIds) ? parsed.dismissedIds : [];
  } catch {
    return [];
  }
}

export function dismissDailyPick(
  productId: string,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): string[] {
  const current = loadDismissedDailyIds(scope, storage);
  const canonicalId = resolveCanonicalProductId(productId);
  const next = Array.from(new Set([...current, canonicalId]));
  writeScopedJson(
    scope,
    DAILY_STORAGE_KEY,
    { dateKey: getTodayKey(), dismissedIds: next },
    storage
  );
  return next;
}

export function getDailyDiscoveryPicks(
  products: Product[],
  profile: TasteDNAProfile,
  userRanks: Record<string, ProductStatus>,
  dismissedIds: string[]
): { product: Product; match: TasteMatchResult }[] {
  const uniqueProducts = deduplicateCatalogProducts(products);
  // Prefer unexplored (unranked) catalog items not dismissed today
  const candidates = uniqueProducts.filter((p) => {
    const status = findRankByIdOrAlias(userRanks, p.id);
    const isUnranked = !status || status === 'unranked';
    return isUnranked && !isProductIdInListOrAlias(dismissedIds, p.id);
  });

  const pool =
    candidates.length > 0
      ? candidates
      : uniqueProducts.filter(
          (p) => !isProductIdInListOrAlias(dismissedIds, p.id) && findRankByIdOrAlias(userRanks, p.id) !== 'skip'
        );

  const dayHash = getTodayKey()
    .split('-')
    .reduce((acc, s) => acc + parseInt(s, 10), 0);

  return pool
    .map((p, idx) => {
      const match = computeTasteMatch(p, profile, userRanks);
      // Slight deterministic daily rotation boost so daily suggestions stay fresh
      const rotationBoost = ((idx + dayHash) % 5) * 1.5;
      return {
        product: p,
        match,
        rankScore: match.score + (typeof p.rating === 'number' ? p.rating : 0) + rotationBoost,
      };
    })
    .filter((entry) => !entry.match.hasAvoidedIngredient)
    .sort((a, b) => b.rankScore - a.rankScore)
    .slice(0, 3)
    .map(({ product, match }) => ({ product, match }));
}
