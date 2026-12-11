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
  size?: unknown;
  matchedProductId?: unknown;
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
 *    than the identified name/brand, or conflicting size) leaves the item unmatched.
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
