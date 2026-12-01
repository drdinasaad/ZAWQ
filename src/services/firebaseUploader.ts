import { Product } from '../types';
import { zawqStore } from './store';
import rawProductsData from '../../public/assets/aistudio/products_images_real_updated_final_c05f38d7.json';
import {
  slugify,
  inferSkinTypes,
  isVerifiedExternalUrl,
  sanitizeMerchantUrl,
  sanitizeImageUrl,
  mapRawCatalogRecordToAppProduct,
  RawCatalogProductRecord,
} from './catalogSanitizer';

export { slugify, inferSkinTypes, isVerifiedExternalUrl, sanitizeMerchantUrl, sanitizeImageUrl };

export type RawJsonProduct = RawCatalogProductRecord;

export const PHASE_17B_VALIDATION_ONLY = true;

export interface CanonicalFirestoreProductPayload {
  id: string;
  name: string;
  brand: string;
  category: string;
  size?: string;
  priceEgp?: number;
  samplePriceEgp?: number;
  imageUrl?: string;
  isVegan?: boolean;
  isCrueltyFree?: boolean;
  updatedAt: string;
}

const ALLOWED_RAW_FIELDS = new Set([
  'id',
  'brand_name',
  'product_name',
  'category',
  'size',
  'full_price_egp',
  'sample_price_egp',
  'image_url',
  'is_vegan',
  'is_cruelty_free',
  'affiliate_amazon',
  'affiliate_noon',
]);

const ALLOWED_CATEGORIES = new Set([
  'Skincare',
  'Makeup',
  'Haircare',
  'Fragrance',
  'Bodycare',
  'Tools',
]);

export function mapRawJsonToCanonicalFirestorePayload(
  item: RawJsonProduct,
  index: number,
  updatedAt: string = new Date().toISOString()
): CanonicalFirestoreProductPayload {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    throw new Error(`Invalid raw product at index ${index}`);
  }
  const unexpected = Object.keys(item).filter((k) => !ALLOWED_RAW_FIELDS.has(k));
  if (unexpected.length > 0) {
    throw new Error(`Unexpected raw product field(s) at index ${index}: ${unexpected.join(', ')}`);
  }

  const brandName = typeof item.brand_name === 'string' ? item.brand_name.trim() : '';
  const productName = typeof item.product_name === 'string' ? item.product_name.trim() : '';
  const category = typeof item.category === 'string' ? item.category.trim() : '';
  if (!brandName || brandName.length > 120) {
    throw new Error(`Invalid brand_name at index ${index}`);
  }
  if (!productName || productName.length > 200) {
    throw new Error(`Invalid product_name at index ${index}`);
  }
  if (!category || !ALLOWED_CATEGORIES.has(category)) {
    throw new Error(`Invalid category at index ${index}`);
  }

  const explicitId = typeof item.id === 'string' ? item.id.trim() : '';
  const id = explicitId || `${slugify(brandName)}-${slugify(productName)}`;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
    throw new Error(`Invalid derived product id "${id}" at index ${index}`);
  }

  const payload: CanonicalFirestoreProductPayload = {
    id,
    name: productName,
    brand: brandName,
    category,
    updatedAt,
  };

  if (typeof item.size === 'string' && item.size.trim().length > 0 && item.size.trim().length <= 64) {
    payload.size = item.size.trim();
  }
  if (typeof item.full_price_egp === 'number' && Number.isFinite(item.full_price_egp) && item.full_price_egp > 0) {
    payload.priceEgp = item.full_price_egp;
  }
  if (typeof item.sample_price_egp === 'number' && Number.isFinite(item.sample_price_egp) && item.sample_price_egp > 0) {
    payload.samplePriceEgp = item.sample_price_egp;
  }
  if (isVerifiedExternalUrl(item.image_url)) {
    payload.imageUrl = item.image_url.trim();
  }
  if (typeof item.is_vegan === 'boolean') {
    payload.isVegan = item.is_vegan;
  }
  if (typeof item.is_cruelty_free === 'boolean') {
    payload.isCrueltyFree = item.is_cruelty_free;
  }

  return payload;
}

export function convertRawJsonToAppProducts(data: RawJsonProduct[] = rawProductsData as RawJsonProduct[]): Product[] {
  return data.map((item, index) => mapRawCatalogRecordToAppProduct(item, index));
}

/**
 * Loads the raw JSON and updates the in-memory/localStorage store
 */
export function syncProductsToLocalCatalog(): { count: number; products: Product[] } {
  const converted = convertRawJsonToAppProducts();
  zawqStore.syncProducts(converted);
  return { count: converted.length, products: converted };
}

export function validateCatalogUploadPayloads(
  rawItems: RawJsonProduct[] = rawProductsData as RawJsonProduct[]
): { valid: true; count: number; validationOnly: boolean } {
  const timestamp = new Date().toISOString();
  const seenIds = new Set<string>();

  rawItems.forEach((item, index) => {
    const payload = mapRawJsonToCanonicalFirestorePayload(item, index, timestamp);
    if (seenIds.has(payload.id)) {
      throw new Error(`Duplicate canonical product ID "${payload.id}" at index ${index}`);
    }
    seenIds.add(payload.id);
  });

  return {
    valid: true,
    count: rawItems.length,
    validationOnly: PHASE_17B_VALIDATION_ONLY,
  };
}

/**
 * Client-Side Firestore Batch Uploader
 * Locked in Phase 1.7B validation-only mode: validates canonical payloads and
 * refuses to execute live Firestore writes until a later phase is approved.
 */
export async function uploadProductsToFirestoreClient(
  _firestoreDb: unknown,
  _onProgress?: (current: number, total: number, lastItem: string) => void
): Promise<{ success: boolean; totalUploaded: number }> {
  validateCatalogUploadPayloads(rawProductsData as RawJsonProduct[]);

  if (PHASE_17B_VALIDATION_ONLY) {
    throw new Error(
      'Firestore catalog upload is locked in validation-only mode for Phase 1.7B. No Firestore documents were modified.'
    );
  }

  return { success: false, totalUploaded: 0 };
}
