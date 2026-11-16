import { Product } from '../types';
import { zawqStore } from './store';
import rawProductsData from '../../public/assets/aistudio/products_images_real_updated_final_c05f38d7.json';

export interface RawJsonProduct {
  brand_name?: string;
  product_name?: string;
  category?: string;
  size?: string;
  full_price_egp?: number;
  sample_price_egp?: number;
  image_url?: string;
  is_vegan?: boolean;
  is_cruelty_free?: boolean;
  affiliate_amazon?: string;
  affiliate_noon?: string;
  affiliate_dr_daoud?: string;
  [key: string]: unknown;
}

export function slugify(text: string): string {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function inferSkinTypes(category: string, name: string): ('All' | 'Oily' | 'Dry' | 'Combination' | 'Sensitive' | 'Normal')[] {
  const text = `${category} ${name}`.toLowerCase();
  if (text.includes('oily') || text.includes('acne') || text.includes('effaclar') || text.includes('tea tree')) {
    return ['Oily', 'Combination'];
  }
  if (text.includes('dry') || text.includes('hydra') || text.includes('hyaluron') || text.includes('cream')) {
    return ['Dry', 'Normal', 'Sensitive'];
  }
  if (text.includes('fragrance') || text.includes('hair') || text.includes('oil')) {
    return ['All'];
  }
  return ['All', 'Combination', 'Sensitive'];
}

export function convertRawJsonToAppProducts(data: RawJsonProduct[] = rawProductsData as RawJsonProduct[]): Product[] {
  return data.map((item, index) => {
    const brandName = item.brand_name || 'Unknown Brand';
    const productName = item.product_name || `Beauty Product ${index + 1}`;
    const id = `${slugify(brandName)}-${slugify(productName)}` || `prod-${index + 1}`;
    const fullPrice =
      typeof item.full_price_egp === 'number' && Number.isFinite(item.full_price_egp) && item.full_price_egp > 0
        ? item.full_price_egp
        : null;
    const samplePrice =
      typeof item.sample_price_egp === 'number' && Number.isFinite(item.sample_price_egp) && item.sample_price_egp > 0
        ? item.sample_price_egp
        : null;

    const category = (item.category as Product['category']) || 'Skincare';
    const imageUrl = item.image_url || 'https://placehold.co/400x400/0A1128/D4AF37?text=Zawq';

    return {
      id,
      name: productName,
      nameAr: productName,
      brand: brandName,
      category,
      skinTypes: inferSkinTypes(category, productName),
      size: item.size || '',
      sampleSize: samplePrice ? '2ml-5ml' : null,
      priceEgp: fullPrice,
      samplePriceEgp: samplePrice,
      rating: null,
      reviewsCount: null,
      imageUrl,
      galleryUrls: [imageUrl],
      isVegan: Boolean(item.is_vegan),
      isCrueltyFree: Boolean(item.is_cruelty_free),
      inStock: null,
      availabilityStatus: 'unavailable',
      storesCount: null,
      description: '',
      benefits: [],
      ingredients: [],
      amazonUrl: item.affiliate_amazon || undefined,
      sourceType: 'trends',
    };
  });
}

/**
 * Loads the raw JSON and updates the in-memory/localStorage store
 */
export function syncProductsToLocalCatalog(): { count: number; products: Product[] } {
  const converted = convertRawJsonToAppProducts();
  zawqStore.syncProducts(converted);
  return { count: converted.length, products: converted };
}

/**
 * Client-Side Firestore Batch Uploader
 * Can be called with a standard Firestore instance (from firebase/firestore)
 */
export async function uploadProductsToFirestoreClient(
  firestoreDb: unknown,
  onProgress?: (current: number, total: number, lastItem: string) => void
): Promise<{ success: boolean; totalUploaded: number }> {
  try {
    // Dynamic import to avoid hard dependency failures if Firestore not provisioned
    const { collection, doc, writeBatch } = await import('firebase/firestore');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = firestoreDb as any;
    if (!db) {
      throw new Error('Firestore instance is required.');
    }

    const items = convertRawJsonToAppProducts();
    const batchSize = 400; // max 500
    let totalUploaded = 0;

    for (let i = 0; i < items.length; i += batchSize) {
      const chunk = items.slice(i, i + batchSize);
      const batch = writeBatch(db);

      chunk.forEach((product) => {
        const docRef = doc(collection(db, 'products'), product.id);
        const firestorePayload = {
          ...product,
          // snake_case aliases for flexible querying
          brand_name: product.brand,
          product_name: product.name,
          full_price_egp: product.priceEgp,
          sample_price_egp: product.samplePriceEgp,
          image_url: product.imageUrl,
          is_vegan: product.isVegan,
          is_cruelty_free: product.isCrueltyFree,
          updatedAt: new Date().toISOString(),
        };
        batch.set(docRef, firestorePayload, { merge: true });
      });

      await batch.commit();
      totalUploaded += chunk.length;
      if (onProgress) {
        const last = chunk[chunk.length - 1];
        onProgress(totalUploaded, items.length, `${last.brand} ${last.name}`);
      }
    }

    // Also update local store
    syncProductsToLocalCatalog();

    return { success: true, totalUploaded };
  } catch (err) {
    console.error('Failed to upload products via client Firestore:', err);
    throw err;
  }
}
