export type GtinBarcodeType = 'GTIN-8' | 'UPC-A' | 'EAN-13' | 'GTIN-14';

export interface NormalizedBarcodeResult {
  valid: boolean;
  gtinType?: GtinBarcodeType;
  normalizedBarcode?: string;
  reason?: string;
}

/**
 * GS1 Modulo-10 check digit validation across GTIN-8, UPC-A (GTIN-12), EAN-13, GTIN-14.
 */
export function hasValidGs1CheckDigit(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  if (![8, 12, 13, 14].includes(digits.length)) return false;

  const body = digits.slice(0, -1);
  const expectedCheckDigit = Number(digits[digits.length - 1]);
  let sum = 0;

  // GS1 weights alternate 3, 1 starting from rightmost digit of the payload (before check digit)
  for (let i = body.length - 1, pos = 0; i >= 0; i -= 1, pos += 1) {
    const digit = Number(body[i]);
    const weight = pos % 2 === 0 ? 3 : 1;
    sum += digit * weight;
  }

  const computedCheckDigit = (10 - (sum % 10)) % 10;
  return computedCheckDigit === expectedCheckDigit;
}

export function normalizeAndValidateBarcode(rawBarcode: unknown): NormalizedBarcodeResult {
  if (typeof rawBarcode !== 'string') {
    return { valid: false, reason: 'Barcode must be a string.' };
  }

  const stripped = rawBarcode.trim().replace(/[\s-]+/g, '');
  if (!stripped) {
    return { valid: false, reason: 'Barcode cannot be empty.' };
  }
  if (!/^\d+$/.test(stripped)) {
    return { valid: false, reason: 'Barcode must contain digits only.' };
  }

  let gtinType: GtinBarcodeType | undefined;
  switch (stripped.length) {
    case 8:
      gtinType = 'GTIN-8';
      break;
    case 12:
      gtinType = 'UPC-A';
      break;
    case 13:
      gtinType = 'EAN-13';
      break;
    case 14:
      gtinType = 'GTIN-14';
      break;
    default:
      return {
        valid: false,
        reason: `Unsupported barcode length (${stripped.length}). Supported formats: GTIN-8, UPC-A (12), EAN-13, GTIN-14.`,
      };
  }

  if (!hasValidGs1CheckDigit(stripped)) {
    return {
      valid: false,
      reason: `Invalid GS1 check digit for ${gtinType} barcode.`,
    };
  }

  return {
    valid: true,
    gtinType,
    normalizedBarcode: stripped,
  };
}

/**
 * Exact normalized barcode equality only. Never uses fuzzy matching across variants/sizes.
 */
export function isExactNormalizedBarcodeMatch(a: unknown, b: unknown): boolean {
  const normA = normalizeAndValidateBarcode(a);
  const normB = normalizeAndValidateBarcode(b);
  if (!normA.valid || !normB.valid) return false;
  return normA.normalizedBarcode === normB.normalizedBarcode;
}

export interface NormalizedProductBarcodeFields {
  barcode?: string;
  gtinType: GtinBarcodeType | null;
  normalizedBarcode: string | null;
}

/**
 * Computes consistent barcode, gtinType, and normalizedBarcode fields for a product.
 * Preserves legacy free-text barcode strings without inventing GS1 metadata when invalid.
 */
export function normalizeProductBarcodeFields(
  rawBarcode: unknown,
  _rawGtinType?: unknown,
  rawNormalizedBarcode?: unknown
): NormalizedProductBarcodeFields {
  const trimmedBarcode = typeof rawBarcode === 'string' ? rawBarcode.trim().slice(0, 64) : '';
  if (trimmedBarcode) {
    const validated = normalizeAndValidateBarcode(trimmedBarcode);
    if (validated.valid && validated.gtinType && validated.normalizedBarcode) {
      return {
        barcode: trimmedBarcode,
        gtinType: validated.gtinType,
        normalizedBarcode: validated.normalizedBarcode,
      };
    }
    return {
      barcode: trimmedBarcode,
      gtinType: null,
      normalizedBarcode: null,
    };
  }

  if (typeof rawNormalizedBarcode === 'string' && rawNormalizedBarcode.trim()) {
    const validated = normalizeAndValidateBarcode(rawNormalizedBarcode.trim());
    if (validated.valid && validated.gtinType && validated.normalizedBarcode) {
      return {
        barcode: validated.normalizedBarcode,
        gtinType: validated.gtinType,
        normalizedBarcode: validated.normalizedBarcode,
      };
    }
  }

  return {
    barcode: undefined,
    gtinType: null,
    normalizedBarcode: null,
  };
}

export interface ExternalMetadataSourceRecord {
  provider: string;
  externalId?: string;
  attribution?: string;
  syncedAt?: string;
}

/**
 * Sanitizes externalMetadataSource strictly to the 4 fields permitted by firestore.rules.
 */
export function sanitizeExternalMetadataSource(
  raw: unknown
): ExternalMetadataSourceRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const provider =
    typeof obj.provider === 'string' ? obj.provider.trim().slice(0, 80) : '';
  if (!provider) {
    return null;
  }

  const externalId =
    typeof obj.externalId === 'string' && obj.externalId.trim()
      ? obj.externalId.trim().slice(0, 128)
      : undefined;
  const attribution =
    typeof obj.attribution === 'string' && obj.attribution.trim()
      ? obj.attribution.trim().slice(0, 240)
      : undefined;
  const syncedAt =
    typeof obj.syncedAt === 'string' && obj.syncedAt.trim()
      ? obj.syncedAt.trim().slice(0, 64)
      : undefined;

  return {
    provider,
    ...(externalId ? { externalId } : {}),
    ...(attribution ? { attribution } : {}),
    ...(syncedAt ? { syncedAt } : {}),
  };
}

