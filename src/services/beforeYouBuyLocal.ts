import { Product } from '../types';
import { TasteDNAProfile } from './tasteDnaService';
import {
  areEquivalentProductIds,
  findProductByIdOrAlias,
  isProductIdInListOrAlias,
} from './productIdentity';

export interface BeforeYouBuyEvaluation {
  verdict: 'worth_considering' | 'consider_carefully' | 'probably_not_best_match';
  summary: string;
  pros: string[];
  limitations: string[];
  duplicateWarning: string | null;
  missingInfo: string[];
  priceComparison: {
    productPriceEgp: number | null;
    samplePriceEgp: number | null;
    categoryMedianEgp: number | null;
  };
  alternativeIds: string[];
  aiEnriched: boolean;
}

export function buildDeterministicBeforeYouBuy(params: {
  product: Product;
  catalog: Product[];
  language: 'en' | 'ar';
  tasteDna?: Pick<TasteDNAProfile, 'skinType' | 'budgetMaxEgp' | 'avoidIngredients'> | null;
  ownedProductIds?: string[];
}): BeforeYouBuyEvaluation {
  const { product, catalog, language, tasteDna, ownedProductIds = [] } = params;
  const skinType = tasteDna?.skinType || 'All';
  const budgetMaxEgp =
    typeof tasteDna?.budgetMaxEgp === 'number' &&
    Number.isFinite(tasteDna.budgetMaxEgp) &&
    tasteDna.budgetMaxEgp > 0
      ? tasteDna.budgetMaxEgp
      : null;
  const avoidIngredients = Array.isArray(tasteDna?.avoidIngredients)
    ? tasteDna.avoidIngredients.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 12)
    : [];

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
      const ownedProd = findProductByIdOrAlias(catalog, oid);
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

  const sameCategoryPeers = catalog.filter(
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

  let verdict: BeforeYouBuyEvaluation['verdict'] = 'worth_considering';
  if (avoidedHits.length > 0 || (limitations.length >= 2 && pros.length === 0)) {
    verdict = 'probably_not_best_match';
  } else if (limitations.length > 0 || missingInfo.length >= 3) {
    verdict = 'consider_carefully';
  }

  const summary =
    verdict === 'worth_considering'
      ? language === 'ar'
        ? 'يبدو متوافقاً مع معطيات الكتالوج المتوفرة، وتظل العينة خياراً آمناً للاختبار أولاً.'
        : 'Aligns well with available catalog attributes; starting with a small sample helps confirm texture and tolerance.'
      : verdict === 'consider_carefully'
      ? language === 'ar'
        ? 'توجد بعض النقاط التي تستحق المراجعة (مثل الميزانية أو التشابه أو نقص بعض البيانات) قبل الشراء الكامل.'
        : 'Worth reviewing carefully due to potential overlap, budget bounds, or missing catalog specs before buying full size.'
      : language === 'ar'
      ? 'قد لا يكون الخيار الأنسب حالياً لتعارضه مع قيود أو مكونات تفضلين تجنبها.'
      : 'May not be the strongest match right now based on your avoided ingredients or skin preferences.';

  return {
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
    aiEnriched: false,
  };
}
