import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  Auth,
  GoogleAuthProvider,
  browserLocalPersistence,
  setPersistence,
} from 'firebase/auth';
import {
  getFirestore,
  Firestore,
  collection,
  getDocs,
  onSnapshot,
  doc,
  setDoc,
  getDocFromServer,
  serverTimestamp,
  QuerySnapshot,
  DocumentData,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { Product } from '../types';
import {
  classifyCatalogProductPrice,
  inferSkinTypes,
  sanitizeImageUrl,
  sanitizeMerchantUrl,
} from './catalogSanitizer';

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

// Centralized Firebase App initialization (singleton)
export const firebaseApp: FirebaseApp = getApps().length
  ? getApps()[0]
  : initializeApp(firebaseConfig);

// CRITICAL: Always bind to the named Firestore database ID, never (default)
export const db: Firestore = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
export const auth: Auth = getAuth(firebaseApp);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

if (typeof window !== 'undefined') {
  setPersistence(auth, browserLocalPersistence).catch((err) => {
    console.warn('Auth persistence setup note:', err);
  });
}

// Connection test helper per Firebase skill guidelines
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore connection: Client is offline. Check Firebase configuration.');
    }
    return false;
  }
}

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationType = typeof OperationType[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Transforms a Firestore Document into our strongly typed Product interface
 */
export function mapDocToProduct(id: string, data: DocumentData): Product {
  const brand = data.brand || data.brand_name || 'Unknown Brand';
  const name = data.name || data.product_name || 'Untitled Product';

  const rawPrice = data.priceEgp ?? data.full_price_egp;
  const fullPrice = typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : null;

  const rawSamplePrice = data.samplePriceEgp ?? data.sample_price_egp;
  const samplePrice =
    typeof rawSamplePrice === 'number' && Number.isFinite(rawSamplePrice) && rawSamplePrice > 0 ? rawSamplePrice : null;

  const rawRating = data.rating;
  const rating =
    typeof rawRating === 'number' && Number.isFinite(rawRating) && rawRating > 0 && rawRating <= 5 ? rawRating : null;

  const rawReviews = data.reviewsCount ?? data.reviews_count;
  const reviewsCount =
    typeof rawReviews === 'number' && Number.isFinite(rawReviews) && rawReviews > 0 ? rawReviews : null;

  const rawStores = data.storesCount ?? data.stores_count;
  const storesCount =
    typeof rawStores === 'number' && Number.isFinite(rawStores) && rawStores > 0 ? rawStores : null;

  const rawInStock = data.inStock ?? data.in_stock;
  const inStock = typeof rawInStock === 'boolean' ? rawInStock : null;

  let availabilityStatus: Product['availabilityStatus'] = 'unavailable';
  if (
    data.availabilityStatus === 'in_stock' ||
    data.availabilityStatus === 'out_of_stock' ||
    data.availabilityStatus === 'unavailable'
  ) {
    availabilityStatus = data.availabilityStatus;
  } else if (typeof rawInStock === 'boolean') {
    availabilityStatus = rawInStock ? 'in_stock' : 'out_of_stock';
  }

  const category = data.category || 'Skincare';
  const imageUrl = sanitizeImageUrl(data.imageUrl || data.image_url);
  const rawGallery = Array.isArray(data.galleryUrls || data.gallery_urls) ? data.galleryUrls || data.gallery_urls : [];
  const sanitizedGallery = rawGallery
    .map((u: unknown) => sanitizeImageUrl(u))
    .filter((u: string): u is string => Boolean(u));

  const rawSampleSize = data.sampleSize ?? data.sample_size;
  const sampleSize = typeof rawSampleSize === 'string' && rawSampleSize.trim() ? rawSampleSize.trim() : null;
  const priceClassification = classifyCatalogProductPrice({
    priceVerified: data.priceVerified === true,
    priceSource: typeof data.priceSource === 'string' ? data.priceSource : null,
    lastVerifiedAt: typeof data.lastVerifiedAt === 'string' ? data.lastVerifiedAt : null,
  });

  return {
    id: id || data.id,
    name,
    nameAr: data.nameAr || data.name_ar || undefined,
    brand,
    category,
    skinTypes: Array.isArray(data.skinTypes) ? data.skinTypes : inferSkinTypes(category, name),
    size: typeof data.size === 'string' ? data.size.trim() : '',
    sampleSize,
    priceEgp: fullPrice,
    samplePriceEgp: samplePrice,
    ...priceClassification,
    rating,
    reviewsCount,
    imageUrl,
    galleryUrls: sanitizedGallery.length > 0 ? sanitizedGallery : imageUrl ? [imageUrl] : [],
    isVegan: Boolean(data.isVegan ?? data.is_vegan ?? false),
    isCrueltyFree: Boolean(data.isCrueltyFree ?? data.is_cruelty_free ?? false),
    inStock,
    storesCount,
    description: typeof data.description === 'string' ? data.description : '',
    descriptionAr:
      typeof (data.descriptionAr ?? data.description_ar) === 'string'
        ? data.descriptionAr ?? data.description_ar
        : undefined,
    benefits: Array.isArray(data.benefits) ? data.benefits : [],
    ingredients: Array.isArray(data.ingredients) ? data.ingredients : [],
    amazonUrl: sanitizeMerchantUrl(data.amazonUrl ?? data.affiliate_amazon),
    sourceType: data.sourceType || undefined,
    barcode: typeof data.barcode === 'string' ? data.barcode : undefined,
    texture: typeof data.texture === 'string' ? data.texture : undefined,
    fragranceProfile: typeof data.fragranceProfile === 'string' ? data.fragranceProfile : undefined,
    lastUpdatedAt:
      typeof (data.lastUpdatedAt ?? data.updatedAt) === 'string' ? data.lastUpdatedAt ?? data.updatedAt : undefined,
    availabilityStatus,
    sourceSeller: typeof data.sourceSeller === 'string' ? data.sourceSeller : undefined,
    claims: Array.isArray(data.claims) ? data.claims : undefined,
    limitations: Array.isArray(data.limitations) ? data.limitations : undefined,
  };
}

/**
 * Fetch products one-time from Firestore 'products' collection
 */
export async function fetchProductsFromFirestore(): Promise<Product[]> {
  const collectionPath = 'products';
  try {
    const querySnapshot = await getDocs(collection(db, collectionPath));
    const products: Product[] = [];
    querySnapshot.forEach((docSnap) => {
      products.push(mapDocToProduct(docSnap.id, docSnap.data()));
    });
    return products;
  } catch (error) {
    console.error('Error in fetchProductsFromFirestore:', error);
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }
}

/**
 * Real-time listener for Firestore 'products' collection
 */
export function subscribeToProductsFromFirestore(
  onUpdate: (products: Product[]) => void,
  onError?: (error: Error) => void
): () => void {
  const collectionPath = 'products';
  const unsub = onSnapshot(
    collection(db, collectionPath),
    (snapshot: QuerySnapshot<DocumentData>) => {
      const prods: Product[] = [];
      snapshot.forEach((docSnap) => {
        prods.push(mapDocToProduct(docSnap.id, docSnap.data()));
      });
      onUpdate(prods);
    },
    (error) => {
      console.warn('Real-time Firestore listener error on products:', error);
      if (onError) onError(error);
    }
  );
  return unsub;
}

export const VALID_LIBRARY_TIERS = new Set([
  'favorite',
  'recommend',
  'maybe',
  'skip',
  'wishlist',
  'unranked',
]);

/**
 * Normalizes any product ID to satisfy Firestore Security Rules `isValidId()`:
 * `^[a-zA-Z0-9_-]{1,128}$`. Existing catalog IDs already match this pattern verbatim.
 */
export function normalizeFirestoreProductId(rawProductId: string): string {
  const cleaned = String(rawProductId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned;
}

/**
 * Save authenticated user's rank item to UID-scoped personal library.
 * Never writes unauthenticated 'guest-user' documents or touches legacy shared records.
 */
export async function saveUserLibraryItemToFirestore(
  productId: string,
  tier: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return;
  }
  const cleanProductId = normalizeFirestoreProductId(productId);
  if (!cleanProductId || !VALID_LIBRARY_TIERS.has(tier)) {
    return;
  }
  const docPath = `users/${currentUser.uid}/library/${cleanProductId}`;
  try {
    await setDoc(
      doc(db, 'users', currentUser.uid, 'library', cleanProductId),
      {
        productId: cleanProductId,
        category: tier,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    console.warn(`Could not sync item ${cleanProductId} to ${docPath}:`, error);
  }
}

/**
 * Save multiple authenticated user ranks to UID-scoped Firestore personal library
 */
export async function saveBatchUserLibraryToFirestore(
  ranks: Record<string, string>
): Promise<void> {
  if (!auth.currentUser) {
    return;
  }
  const promises = Object.entries(ranks).map(([productId, tier]) => {
    if (tier && tier !== 'unranked') {
      return saveUserLibraryItemToFirestore(productId, tier);
    }
    return Promise.resolve();
  });
  await Promise.allSettled(promises);
}


