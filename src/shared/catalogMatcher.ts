import { Product } from '../types';
import { resolveCanonicalProductId } from '../services/productIdentity';

/**
 * Single source of truth for minimum AI recognition confidence score (0-1 inclusive).
 * Any item missing a valid numeric score in [0.6, 1.0] or below this threshold MUST NOT
 * be treated as an automatic product recognition or matched to the trusted catalog.
 */
export const MIN_SHELF_ITEM_CONFIDENCE_SCORE = 0.6;

export interface ConfidenceValidationResult {
  validForRecognition: boolean;
  normalizedScore?: number;
  normalizedLabel?: 'high' | 'medium';
  reason?: string;
}

/**
 * Validates numeric `confidenceScore` (0-1 range, >= 0.6) and optional confidence flags.
 * Never treats missing, null, string, NaN, negative, or > 1 confidence as valid/high confidence.
 */
export function evaluateShelfConfidencePolicy(
  rawScore: unknown,
  rawLabel?: unknown,
  recognizedFlag?: unknown
): ConfidenceValidationResult {
  if (recognizedFlag === false) {
    return { validForRecognition: false, reason: 'explicitly_unrecognized' };
  }

  const labelStr = typeof rawLabel === 'string' ? rawLabel.trim().toLowerCase() : '';
  if (labelStr === 'low') {
    return { validForRecognition: false, reason: 'explicit_low_confidence_label' };
  }

  if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) {
    return {
      validForRecognition: false,
      reason: rawScore === undefined ? 'missing_confidence_score' : 'invalid_confidence_type',
    };
  }

  if (rawScore < 0 || rawScore > 1) {
    return { validForRecognition: false, reason: 'confidence_out_of_range' };
  }

  if (rawScore < MIN_SHELF_ITEM_CONFIDENCE_SCORE) {
    return { validForRecognition: false, reason: 'below_confidence_threshold' };
  }

  const normalizedLabel: 'high' | 'medium' =
    labelStr === 'high' || labelStr === 'medium'
      ? (labelStr as 'high' | 'medium')
      : rawScore >= 0.85
      ? 'high'
      : 'medium';

  return {
    validForRecognition: true,
    normalizedScore: rawScore,
    normalizedLabel,
  };
}

const GENERIC_OR_MISSING_LABELS = new Set([
  'unknown',
  'unknown brand',
  'unknown product',
  'unidentified',
  'unidentified product',
  'unidentified brand',
  'unreadable',
  'unclear',
  'generic',
  'custom shelf',
  'none',
  'n/a',
  'na',
  'غير معروف',
  'غير معروفة',
  'غير محدد',
  'غير محددة',
  'منتج غير معروف',
  'ماركة غير معروفة',
]);

export function isPlaceholderOrGenericLabel(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^\?+$/.test(trimmed)) return true;
  const normalized = trimmed
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return GENERIC_OR_MISSING_LABELS.has(normalized);
}

/**
 * Extracts explicit volume/weight size tokens like `30ml`, `100 ml`, `1.7 oz`, `50g`.
 */
export function extractNormalizedSizeToken(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const normalized = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const match = /\b(\d+(?:\.\d+)?)\s*(ml|l|g|mg|oz|fl\.?\s*oz)\b/i.exec(normalized);
  if (!match) return undefined;
  const unit = match[2].replace(/\s+/g, '').replace(/\./g, '');
  return `${match[1]}${unit}`;
}

/**
 * Normalizes product/brand text while preserving percentages (e.g. `10%`, `1.5%`) and `+`
 * attached to variant tokens (e.g. `B5+` vs `B5`) so harmless punctuation/casing/accent differences
 * normalize cleanly without collapsing distinct variants together.
 */
export function normalizeIdentityText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/\s+\+\s+/g, ' ')
    .replace(/(?<!\d)\.(?!\d)/g, ' ')
    .replace(/[^\p{L}\p{N}.%+]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripSizeTokensFromText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const withoutSizes = raw.replace(/\b\d+(?:\.\d+)?\s*(?:ml|l|g|mg|oz|fl\.?\s*oz)\b/gi, ' ');
  return normalizeIdentityText(withoutSizes);
}

function normalizeBrandName(raw: unknown): string {
  if (isPlaceholderOrGenericLabel(raw)) return '';
  const norm = normalizeIdentityText(raw);
  return norm.replace(/^the\s+/, '').trim();
}

function brandsMatchStrictly(candidateBrand: unknown, productBrand: unknown): boolean {
  const normCandidate = normalizeBrandName(candidateBrand);
  const normProduct = normalizeBrandName(productBrand);
  if (!normCandidate || !normProduct) return false;
  return normCandidate === normProduct;
}

function productNamesMatchStrictly(
  candidateName: string,
  productName: string,
  productNameAr?: string
): boolean {
  const candNorm = stripSizeTokensFromText(candidateName);
  const prodNorm = stripSizeTokensFromText(productName);
  const prodArNorm = stripSizeTokensFromText(productNameAr);

  if (!candNorm || isPlaceholderOrGenericLabel(candidateName)) return false;
  if (candNorm === prodNorm) return true;
  if (prodArNorm && candNorm === prodArNorm) return true;

  // Symmetric multi-token equality only (handles pure word-order differences with identical
  // product identity, concentrations, and variant tokens; rejects subsets, single shared words,
  // and variant mismatches like B5 vs B5+ or 10% vs 5%).
  const candTokens = candNorm.split(' ').filter(Boolean);
  const prodTokens = prodNorm.split(' ').filter(Boolean);
  if (candTokens.length >= 2 && candTokens.length === prodTokens.length) {
    const sortedCand = [...candTokens].sort();
    const sortedProd = [...prodTokens].sort();
    if (sortedCand.every((tok, idx) => tok === sortedProd[idx])) {
      return true;
    }
  }

  return false;
}

export interface CatalogMatchCandidateInput {
  name?: unknown;
  brand?: unknown;
  variant?: unknown;
  size?: unknown;
  matchedProductId?: unknown;
}

function variantConflictsWithProduct(
  rawVariant: unknown,
  product: Pick<Product, 'name' | 'nameAr' | 'size'>
): boolean {
  if (typeof rawVariant !== 'string' || !rawVariant.trim()) return false;
  if (isPlaceholderOrGenericLabel(rawVariant)) return false;
  const variantTokens = stripSizeTokensFromText(rawVariant)
    .split(' ')
    .filter((t) => t.length > 0);
  if (variantTokens.length === 0) return false;

  const prodCombinedTokens = new Set([
    ...stripSizeTokensFromText(product.name).split(' ').filter(Boolean),
    ...stripSizeTokensFromText(product.nameAr).split(' ').filter(Boolean),
    ...normalizeIdentityText(product.size).split(' ').filter(Boolean),
  ]);

  // Every meaningful variant token must already align with the product identity/size;
  // otherwise an extra qualifier like "B5+", "Ultra", or "5%" indicates a distinct variant.
  return variantTokens.some((tok) => !prodCombinedTokens.has(tok));
}

/**
 * Strictly verifies whether an AI-detected or manually described product corresponds to ONE unique
 * product in the trusted ZAWQ catalog.
 *
 * Security & accuracy invariants:
 * 1. `matchedProductId` is treated as an untrusted hint, NEVER proof of identity.
 * 2. Missing or generic brand never matches a catalog product.
 * 3. Single shared words, weak substrings, and differing variants/sizes never match.
 * 4. Conflicting evidence (e.g. a valid `matchedProductId` pointing to a DIFFERENT canonical product
 *    than the identified name/brand, or conflicting size/variant) leaves the item unmatched.
 * 5. Ambiguous/duplicate non-alias catalog candidates leave the item unmatched unless distinguishing
 *    size uniquely resolves one candidate.
 */
export function findStrictCatalogMatch(
  candidate: CatalogMatchCandidateInput | null | undefined,
  catalog: readonly Product[] | ReadonlyMap<string, Product>
): Product | undefined {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return undefined;
  }

  const candidateName = typeof candidate.name === 'string' ? candidate.name.trim() : '';
  const candidateBrand = typeof candidate.brand === 'string' ? candidate.brand.trim() : '';
  if (!candidateName || isPlaceholderOrGenericLabel(candidateName)) {
    return undefined;
  }
  if (!candidateBrand || isPlaceholderOrGenericLabel(candidateBrand)) {
    return undefined;
  }

  const productsList: readonly Product[] = Array.isArray(catalog)
    ? catalog
    : Array.from((catalog as ReadonlyMap<string, Product>).values());

  const candidateSize =
    extractNormalizedSizeToken(candidate.size) ?? extractNormalizedSizeToken(candidateName);

  const matchingProducts: Product[] = [];
  for (const prod of productsList) {
    if (!prod || !prod.id) continue;
    if (!brandsMatchStrictly(candidateBrand, prod.brand)) continue;
    if (!productNamesMatchStrictly(candidateName, prod.name, prod.nameAr)) continue;
    if (variantConflictsWithProduct(candidate.variant, prod)) continue;

    const prodSize =
      extractNormalizedSizeToken(prod.size) ?? extractNormalizedSizeToken(prod.name);
    if (candidateSize && prodSize && candidateSize !== prodSize) {
      continue;
    }
    matchingProducts.push(prod);
  }

  if (matchingProducts.length === 0) {
    return undefined;
  }

  // Collapse legacy/shorthand alias duplicates that map to the same canonical product ID
  const byCanonical = new Map<string, Product>();
  for (const prod of matchingProducts) {
    const canonical = resolveCanonicalProductId(prod.id) || prod.id;
    const existing = byCanonical.get(canonical);
    if (!existing || (prod.id === canonical && existing.id !== canonical)) {
      byCanonical.set(canonical, prod);
    }
  }

  const distinctCandidates = Array.from(byCanonical.values());
  if (distinctCandidates.length !== 1) {
    // Ambiguous / duplicate distinct canonical catalog entries -> leave unmatched rather than guessing
    return undefined;
  }

  const verifiedWinner = distinctCandidates[0];

  // Check for conflicting `matchedProductId` hint when Gemini supplied a valid catalog ID
  const rawHintId =
    typeof candidate.matchedProductId === 'string' ? candidate.matchedProductId.trim() : '';
  if (rawHintId) {
    const hintedProduct = productsList.find((p) => p.id === rawHintId);
    if (hintedProduct) {
      const hintedCanonical = resolveCanonicalProductId(hintedProduct.id) || hintedProduct.id;
      const winnerCanonical = resolveCanonicalProductId(verifiedWinner.id) || verifiedWinner.id;
      if (hintedCanonical !== winnerCanonical) {
        // Conflicting evidence between suggested ID and identified name/brand
        return undefined;
      }
    }
  }

  return verifiedWinner;
}

const GENERIC_BEAUTY_FILLER_WORDS = new Set([
  'the',
  'and',
  'with',
  'for',
  'plus',
  'by',
  'of',
  'in',
  'to',
  'a',
  'an',
  'de',
  'la',
  'le',
  'et',
  'avec',
  'pour',
  'skin',
  'skincare',
  'face',
  'facial',
  'body',
  'hair',
  'care',
  'product',
  'beauty',
  'serum',
  'cream',
  'creme',
  'balm',
  'baume',
  'lotion',
  'cleanser',
  'wash',
  'toner',
  'essence',
  'gel',
  'oil',
  'mask',
  'mist',
  'moisturizer',
  'moisturising',
  'moisturizing',
  'solution',
  'treatment',
  'fluid',
  'emulsion',
  'sunscreen',
]);

const OPPOSING_VARIANT_GROUPS: readonly (readonly string[])[] = [
  ['b5', 'b5+'],
  ['foaming', 'hydrating', 'sa', 'exfoliating'],
  ['gel', 'cream', 'balm', 'baume', 'lotion', 'oil', 'foam'],
  ['rich', 'light', 'matte', 'dewy'],
  ['day', 'night'],
  ['spf15', 'spf20', 'spf30', 'spf45', 'spf50', 'spf50+', 'spf60', 'spf100'],
];

export function extractConcentrationTokens(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const normalized = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const found = new Set<string>();

  const pctRegex = /(\d+(?:\.\d+)?)\s*%/g;
  let pctMatch: RegExpExecArray | null;
  while ((pctMatch = pctRegex.exec(normalized)) !== null) {
    const num = Number(pctMatch[1]);
    if (Number.isFinite(num)) {
      found.add(`${num}%`);
    }
  }

  const spfRegex = /\bspf\s*(\d+(?:\+)?)\b/gi;
  let spfMatch: RegExpExecArray | null;
  while ((spfMatch = spfRegex.exec(normalized)) !== null) {
    found.add(`spf${spfMatch[1].toLowerCase()}`);
  }

  return Array.from(found).sort();
}

function splitCandidateBrands(rawBrand: unknown): string[] {
  if (typeof rawBrand !== 'string' || !rawBrand.trim()) return [];
  return rawBrand
    .split(/[,;/]+/)
    .map((part) => normalizeBrandName(part))
    .filter((b) => b.length > 0 && !isPlaceholderOrGenericLabel(b));
}

function extractVariantQualifierSet(raw: unknown): Set<string> {
  const norm = stripSizeTokensFromText(raw);
  if (!norm) return new Set();
  const tokens = norm.split(' ').filter(Boolean);
  const qualifiers = new Set<string>();
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === 'spf' && tokens[i + 1] && /^\d+\+?$/.test(tokens[i + 1])) {
      qualifiers.add(`spf${tokens[i + 1]}`);
      continue;
    }
    qualifiers.add(tok);
  }
  return qualifiers;
}

function detectOpposingVariantConflict(aRaw: string, bRaw: string): boolean {
  const setA = extractVariantQualifierSet(aRaw);
  const setB = extractVariantQualifierSet(bRaw);
  if (setA.size === 0 || setB.size === 0) return false;

  for (const group of OPPOSING_VARIANT_GROUPS) {
    const inA = group.filter((tok) => setA.has(tok));
    const inB = group.filter((tok) => setB.has(tok));
    if (inA.length > 0 && inB.length > 0) {
      const same = inA.some((tok) => inB.includes(tok));
      if (!same) {
        return true;
      }
    }
  }
  return false;
}

function extractDistinctiveProductTokens(raw: unknown): string[] {
  const norm = stripSizeTokensFromText(raw);
  if (!norm) return [];
  return Array.from(
    new Set(
      norm
        .split(' ')
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !GENERIC_BEAUTY_FILLER_WORDS.has(t))
    )
  );
}

export interface ObfVerificationDetectedInput {
  name: string;
  brand?: string;
  variant?: string;
  size?: string;
  activeIngredient?: string;
  normalizedBarcode?: string;
}

export interface ObfVerificationCandidateInput {
  barcode?: string | null;
  productName?: string | null;
  productNameAr?: string | null;
  brand?: string | null;
  variant?: string | null;
  quantity?: string | null;
}

export interface ObfCandidateVerificationResult {
  verdict: 'exact_match' | 'plausible_candidate' | 'rejected';
  score: number;
  reasons: string[];
}

/**
 * Verifies an Open Beauty Facts product record against a Gemini-detected shelf item.
 * Prevents false positives from same-brand different products, concentration mismatches
 * (e.g. 10% vs 5%), variant mismatches (e.g. B5 vs B5+), size mismatches, and wrong barcodes.
 */
export function verifyObfCandidateAgainstDetectedItem(
  detected: ObfVerificationDetectedInput,
  candidate: ObfVerificationCandidateInput,
  options: { matchedVia: 'barcode' | 'name_search' }
): ObfCandidateVerificationResult {
  const reasons: string[] = [];

  const detBarcode =
    typeof detected.normalizedBarcode === 'string' && detected.normalizedBarcode.trim()
      ? detected.normalizedBarcode.trim()
      : undefined;
  const candBarcodeRaw =
    typeof candidate.barcode === 'string' && candidate.barcode.trim()
      ? candidate.barcode.trim().replace(/[\s-]+/g, '')
      : undefined;

  if (
    options.matchedVia === 'barcode' &&
    detBarcode &&
    candBarcodeRaw &&
    detBarcode !== candBarcodeRaw
  ) {
    return { verdict: 'rejected', score: 0, reasons: ['barcode_mismatch'] };
  }

  const detBrand = normalizeBrandName(detected.brand);
  const candBrands = splitCandidateBrands(candidate.brand);
  const hasDetBrand = Boolean(detBrand);
  const hasCandBrand = candBrands.length > 0;

  if (hasDetBrand && hasCandBrand) {
    const brandExact = candBrands.some((cb) => cb === detBrand);
    if (!brandExact) {
      return { verdict: 'rejected', score: 0, reasons: ['brand_mismatch'] };
    }
    reasons.push('brand_exact');
  } else if (!hasCandBrand) {
    if (options.matchedVia === 'name_search') {
      return { verdict: 'rejected', score: 0, reasons: ['candidate_brand_missing'] };
    }
    reasons.push('candidate_brand_missing');
  } else {
    reasons.push('detected_brand_missing');
  }

  const detFullText = [detected.name, detected.variant].filter(Boolean).join(' ');
  const candFullText = [candidate.productName, candidate.variant].filter(Boolean).join(' ');
  const detNameClean = stripSizeTokensFromText(detFullText);
  const candNameClean = stripSizeTokensFromText(candFullText);

  if (!candNameClean || isPlaceholderOrGenericLabel(candidate.productName)) {
    if (options.matchedVia === 'name_search') {
      return { verdict: 'rejected', score: 0, reasons: ['candidate_name_missing'] };
    }
    // Incomplete barcode record without name: only plausible candidate if brand didn't conflict
    return {
      verdict: 'plausible_candidate',
      score: 40,
      reasons: [...reasons, 'candidate_name_missing'],
    };
  }

  // Concentration conflict check (e.g. 10% vs 5%, SPF 30 vs SPF 50)
  const detConcSource = [detected.name, detected.variant, detected.activeIngredient]
    .filter(Boolean)
    .join(' ');
  const detConcs = extractConcentrationTokens(detConcSource);
  const candConcs = extractConcentrationTokens(candFullText);

  if (detConcs.length > 0 && candConcs.length > 0) {
    const detSet = new Set(detConcs);
    const candSet = new Set(candConcs);
    const allMatch =
      detConcs.length === candConcs.length &&
      detConcs.every((c) => candSet.has(c)) &&
      candConcs.every((c) => detSet.has(c));
    if (!allMatch) {
      return { verdict: 'rejected', score: 0, reasons: ['concentration_mismatch'] };
    }
    reasons.push('concentration_exact');
  } else if (detConcs.length !== candConcs.length) {
    reasons.push('concentration_unspecified_on_one_side');
  }

  // Variant conflict check (e.g. B5 vs B5+, foaming vs hydrating, cream vs gel)
  if (detectOpposingVariantConflict(detFullText, candFullText)) {
    return { verdict: 'rejected', score: 0, reasons: ['variant_mismatch'] };
  }

  if (typeof detected.variant === 'string' && detected.variant.trim()) {
    const detVariantTokens = extractDistinctiveProductTokens(detected.variant);
    const candAllTokens = new Set(
      stripSizeTokensFromText(`${candidate.productName || ''} ${candidate.variant || ''}`)
        .split(' ')
        .filter(Boolean)
    );
    const missingVariantToken = detVariantTokens.some((tok) => !candAllTokens.has(tok));
    if (missingVariantToken) {
      reasons.push('variant_unconfirmed');
    }
  }

  // Size conflict check
  const detSize =
    extractNormalizedSizeToken(detected.size) ?? extractNormalizedSizeToken(detected.name);
  const candSize =
    extractNormalizedSizeToken(candidate.quantity) ??
    extractNormalizedSizeToken(candidate.productName);
  const hasSizeConflict = Boolean(detSize && candSize && detSize !== candSize);
  if (hasSizeConflict) {
    reasons.push('size_mismatch');
    if (options.matchedVia === 'name_search') {
      return { verdict: 'rejected', score: 0, reasons };
    }
  }

  // Distinctive product token similarity
  const detTokens = extractDistinctiveProductTokens(detFullText);
  const candTokens = extractDistinctiveProductTokens(candFullText);
  const candTokenSet = new Set(candTokens);
  const sharedTokens = detTokens.filter((t) => candTokenSet.has(t));

  if (detTokens.length > 0 && sharedTokens.length === 0) {
    return { verdict: 'rejected', score: 0, reasons: ['product_identity_mismatch'] };
  }

  const exactNameMatch =
    detNameClean === candNameClean ||
    (Boolean(candidate.productNameAr) &&
      detNameClean === stripSizeTokensFromText(candidate.productNameAr));

  const detCoverage = detTokens.length > 0 ? sharedTokens.length / detTokens.length : 0;
  const candCoverage = candTokens.length > 0 ? sharedTokens.length / candTokens.length : 0;
  const symmetricScore = Math.round(((detCoverage + candCoverage) / 2) * 100);

  if (options.matchedVia === 'name_search') {
    // Text search must never auto-match on weak similarity or a single shared word alone
    if (sharedTokens.length === 1 && (detTokens.length >= 2 || candTokens.length >= 2)) {
      if (!exactNameMatch && detCoverage < 0.5) {
        return { verdict: 'rejected', score: 0, reasons: ['weak_single_word_overlap'] };
      }
      reasons.push('partial_overlap_requires_confirmation');
    }
    if (!exactNameMatch && detCoverage < 0.5 && candCoverage < 0.5) {
      return { verdict: 'rejected', score: 0, reasons: ['insufficient_name_similarity'] };
    }
  }

  const hasExactAutoConfirmBlockers =
    !hasDetBrand ||
    !hasCandBrand ||
    detConcs.length !== candConcs.length ||
    hasSizeConflict ||
    reasons.includes('variant_unconfirmed') ||
    reasons.includes('partial_overlap_requires_confirmation');

  const isStrongNameMatch =
    exactNameMatch || (detCoverage >= 0.85 && candCoverage >= 0.75);

  if (!hasExactAutoConfirmBlockers && isStrongNameMatch) {
    return {
      verdict: 'exact_match',
      score: Math.max(90, symmetricScore),
      reasons: [...reasons, 'exact_identity_verified'],
    };
  }

  return {
    verdict: 'plausible_candidate',
    score: Math.max(50, symmetricScore),
    reasons: [...reasons, 'requires_user_confirmation'],
  };
}

