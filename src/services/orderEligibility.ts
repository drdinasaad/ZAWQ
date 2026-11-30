import { Product } from '../types';
import { classifyCatalogProductPrice } from './catalogSanitizer';

export type IneligibleCodReasonCode =
  | 'PRODUCT_NOT_FOUND'
  | 'UNVERIFIED_PRICE'
  | 'MISSING_PRICE'
  | 'OUT_OF_STOCK'
  | 'UNAVAILABLE_STOCK';

export interface CodEligibilityResult {
  eligible: boolean;
  reasonCode?: IneligibleCodReasonCode;
  reasonEn?: string;
  reasonAr?: string;
  verifiedUnitPriceEgp?: number;
  priceSource?: string;
}

/**
 * Full-size Cash-on-Delivery purchase is strictly limited to verified active catalog products:
 * 1) priceVerified === true with non-empty, non-placeholder priceSource
 * 2) finite positive full-size priceEgp > 0
 * 3) availabilityStatus === 'in_stock'
 */
export function evaluateFullSizeCodEligibility(
  product: Product | null | undefined
): CodEligibilityResult {
  if (!product) {
    return {
      eligible: false,
      reasonCode: 'PRODUCT_NOT_FOUND',
      reasonEn: 'Product was not found in the active catalog.',
      reasonAr: 'المنتج غير موجود في الكتالوج الحالي.',
    };
  }

  const priceClassification = classifyCatalogProductPrice(product);
  if (!priceClassification.priceVerified || !priceClassification.priceSource) {
    return {
      eligible: false,
      reasonCode: 'UNVERIFIED_PRICE',
      reasonEn: 'Full-size COD checkout is unavailable until the merchant price is verified.',
      reasonAr: 'طلب العبوة الكاملة غير متاح حالياً لأن السعر تقديري وبانتظار توثيق التاجر.',
    };
  }

  if (
    typeof product.priceEgp !== 'number' ||
    !Number.isFinite(product.priceEgp) ||
    product.priceEgp <= 0
  ) {
    return {
      eligible: false,
      reasonCode: 'MISSING_PRICE',
      reasonEn: 'Full-size product price is not available.',
      reasonAr: 'سعر العبوة الكاملة غير متوفر حالياً.',
    };
  }

  if (product.availabilityStatus === 'out_of_stock' || product.inStock === false) {
    return {
      eligible: false,
      reasonCode: 'OUT_OF_STOCK',
      reasonEn: 'This full-size product is currently out of stock.',
      reasonAr: 'العبوة الكاملة غير متوفرة في المخزون حالياً.',
    };
  }

  if (product.availabilityStatus !== 'in_stock') {
    return {
      eligible: false,
      reasonCode: 'UNAVAILABLE_STOCK',
      reasonEn: 'Full-size stock availability is not confirmed yet for COD delivery.',
      reasonAr: 'توفر العبوة الكاملة غير مؤكد حالياً للطلب عند الاستلام.',
    };
  }

  return {
    eligible: true,
    verifiedUnitPriceEgp: product.priceEgp,
    priceSource: priceClassification.priceSource,
  };
}
