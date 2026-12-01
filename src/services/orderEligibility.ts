import { Product, PublicProductInventorySummary } from '../types';
import { classifyCatalogProductPrice } from './catalogSanitizer';

export type IneligibleCodReasonCode =
  | 'PRODUCT_NOT_FOUND'
  | 'UNVERIFIED_PRICE'
  | 'MISSING_PRICE'
  | 'OUT_OF_STOCK'
  | 'UNAVAILABLE_STOCK'
  | 'INSUFFICIENT_VERIFIED_STOCK'
  | 'INVENTORY_UNVERIFIED';

export interface CodEligibilityResult {
  eligible: boolean;
  reasonCode?: IneligibleCodReasonCode;
  reasonEn?: string;
  reasonAr?: string;
  verifiedUnitPriceEgp?: number;
  priceSource?: string;
  availableUnits?: number | null;
  verifiedBatchStock?: boolean;
}

export interface CodEligibilityOptions {
  verifiedAvailability?: PublicProductInventorySummary | null;
  requireVerifiedBatchStock?: boolean;
  requestedQuantity?: number;
  deferStockCheckToServer?: boolean;
}

/**
 * Full-size Cash-on-Delivery purchase is strictly limited to verified active catalog products:
 * 1) priceVerified === true with non-empty, non-placeholder priceSource
 * 2) finite positive full-size priceEgp > 0
 * 3) Verified physical warehouse batch availability (never trusting legacy inStock alone once inventory is loaded)
 */
export function evaluateFullSizeCodEligibility(
  product: Product | null | undefined,
  options?: CodEligibilityOptions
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

  if (product.availabilityStatus === 'out_of_stock') {
    return {
      eligible: false,
      reasonCode: 'OUT_OF_STOCK',
      reasonEn: 'This full-size product is currently out of stock.',
      reasonAr: 'العبوة الكاملة غير متوفرة في المخزون حالياً.',
      availableUnits: 0,
      verifiedBatchStock: false,
    };
  }

  const verifiedAvail = options?.verifiedAvailability;
  const hasBatchUnits = Boolean(
    verifiedAvail &&
      verifiedAvail.hasVerifiedStock &&
      typeof verifiedAvail.availableUnits === 'number' &&
      verifiedAvail.availableUnits > 0
  );

  if (options?.requireVerifiedBatchStock) {
    const units = hasBatchUnits ? verifiedAvail!.availableUnits : 0;
    if (units <= 0) {
      return {
        eligible: false,
        reasonCode: 'OUT_OF_STOCK',
        reasonEn: 'No verified warehouse batch stock is currently available for COD.',
        reasonAr: 'لا تتوفر حالياً كمية موثقة في المستودع لطلب هذا المنتج عند الاستلام.',
        availableUnits: 0,
        verifiedBatchStock: false,
      };
    }

    if (
      typeof options.requestedQuantity === 'number' &&
      Number.isFinite(options.requestedQuantity) &&
      options.requestedQuantity > units
    ) {
      return {
        eligible: false,
        reasonCode: 'INSUFFICIENT_VERIFIED_STOCK',
        reasonEn: `Only ${units} verified unit(s) currently available in warehouse.`,
        reasonAr: `الكمية المتوفرة حالياً في المستودع الموثق هي ${units} فقط.`,
        verifiedUnitPriceEgp: product.priceEgp,
        priceSource: priceClassification.priceSource,
        availableUnits: units,
        verifiedBatchStock: true,
      };
    }

    return {
      eligible: true,
      verifiedUnitPriceEgp: product.priceEgp,
      priceSource: priceClassification.priceSource,
      availableUnits: units,
      verifiedBatchStock: true,
    };
  }

  if (hasBatchUnits && verifiedAvail) {
    if (
      typeof options?.requestedQuantity === 'number' &&
      Number.isFinite(options.requestedQuantity) &&
      options.requestedQuantity > verifiedAvail.availableUnits
    ) {
      return {
        eligible: false,
        reasonCode: 'INSUFFICIENT_VERIFIED_STOCK',
        reasonEn: `Only ${verifiedAvail.availableUnits} verified unit(s) currently available in warehouse.`,
        reasonAr: `الكمية المتوفرة حالياً في المستودع الموثق هي ${verifiedAvail.availableUnits} فقط.`,
        verifiedUnitPriceEgp: product.priceEgp,
        priceSource: priceClassification.priceSource,
        availableUnits: verifiedAvail.availableUnits,
        verifiedBatchStock: true,
      };
    }
    return {
      eligible: true,
      verifiedUnitPriceEgp: product.priceEgp,
      priceSource: priceClassification.priceSource,
      availableUnits: verifiedAvail.availableUnits,
      verifiedBatchStock: true,
    };
  }

  if (options?.deferStockCheckToServer) {
    return {
      eligible: true,
      verifiedUnitPriceEgp: product.priceEgp,
      priceSource: priceClassification.priceSource,
    };
  }

  if (product.inStock === false) {
    return {
      eligible: false,
      reasonCode: 'OUT_OF_STOCK',
      reasonEn: 'This full-size product is currently out of stock.',
      reasonAr: 'العبوة الكاملة غير متوفرة في المخزون حالياً.',
      availableUnits: 0,
      verifiedBatchStock: false,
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
