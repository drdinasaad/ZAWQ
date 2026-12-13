import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  Auth,
  GoogleAuthProvider,
  browserLocalPersistence,
  setPersistence,
  connectAuthEmulator,
} from 'firebase/auth';
import { getStorage, FirebaseStorage, connectStorageEmulator } from 'firebase/storage';
import {
  getFirestore,
  initializeFirestore,
  connectFirestoreEmulator,
  Firestore,
  collection,
  getDocs,
  onSnapshot,
  doc,
  setDoc,
  deleteDoc,
  getDocFromServer,
  serverTimestamp,
  Timestamp,
  QuerySnapshot,
  DocumentData,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { Product, ProductStatus } from '../types';
import type { CloudLibraryItem } from './librarySyncService';
import {
  classifyCatalogProductPrice,
  inferSkinTypes,
  sanitizeImageUrl,
  sanitizeMerchantUrl,
} from './catalogSanitizer';
import {
  normalizeProductBarcodeFields,
  sanitizeExternalMetadataSource,
} from '../shared/barcodeUtils';

export function assertValidConfiguredDatabaseId(rawDatabaseId: unknown): string {
  const clean = typeof rawDatabaseId === 'string' ? rawDatabaseId.trim() : '';
  if (!clean) {
    throw new Error(
      'Fail-closed: Missing Firestore database ID in firebase-applet-config.json.'
    );
  }
  if (clean === '(default)' || clean === 'remixed-firestore-database-id') {
    throw new Error(
      `Fail-closed: Invalid Firestore database ID "${clean}". Default or placeholder database IDs are not allowed.`
    );
  }
  return clean;
}

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = assertValidConfiguredDatabaseId(
  firebaseConfig.firestoreDatabaseId
);

// Centralized Firebase App initialization (singleton)
export const firebaseApp: FirebaseApp = getApps().length
  ? getApps()[0]
  : initializeApp(firebaseConfig);

function isBrowserRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    !(typeof process !== 'undefined' && Boolean(process.versions?.node))
  );
}

function createFirestoreDb(): Firestore {
  // CRITICAL: Always bind to the named Firestore database ID, never (default)
  if (!isBrowserRuntime()) {
    return getFirestore(firebaseApp, FIRESTORE_DATABASE_ID);
  }

  try {
    // Bypass WebChannel streaming in browser/iframe/proxy environments so
    // onSnapshot watch streams do not stall for 10s and fall back to offline mode.
    return initializeFirestore(
      firebaseApp,
      {
        experimentalForceLongPolling: true,
      },
      FIRESTORE_DATABASE_ID
    );
  } catch {
    // Fallback if Firestore was already initialized on this app instance (e.g. HMR)
    return getFirestore(firebaseApp, FIRESTORE_DATABASE_ID);
  }
}

export const db: Firestore = createFirestoreDb();
export const auth: Auth = getAuth(firebaseApp);
export const storage: FirebaseStorage = getStorage(firebaseApp);

function maybeConnectLoopbackEmulators(): void {
  if (!isBrowserRuntime()) return;
  const host = window.location?.hostname?.toLowerCase() || '';
  if (host !== '127.0.0.1' && host !== 'localhost') return;

  let optedIn = false;
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> }).env;
    if (metaEnv?.VITE_FIREBASE_USE_EMULATORS === 'true') {
      optedIn = true;
    }
  } catch {
    // Ignore env read issues
  }
  if (!optedIn) {
    try {
      optedIn =
        window.localStorage?.getItem('zawq_use_firebase_emulators') === 'true' ||
        (window as unknown as { __ZAWQ_USE_FIREBASE_EMULATORS__?: boolean })
          .__ZAWQ_USE_FIREBASE_EMULATORS__ === true;
    } catch {
      optedIn = false;
    }
  }
  if (!optedIn) return;

  const globalFlags = window as unknown as { __ZAWQ_EMULATORS_CONNECTED__?: boolean };
  if (globalFlags.__ZAWQ_EMULATORS_CONNECTED__) return;
  globalFlags.__ZAWQ_EMULATORS_CONNECTED__ = true;

  try {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  } catch {
    // Ignore if already connected during HMR
  }
  try {
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  } catch {
    // Ignore if already connected during HMR
  }
  try {
    connectStorageEmulator(storage, '127.0.0.1', 9199);
  } catch {
    // Ignore if already connected during HMR
  }
}

maybeConnectLoopbackEmulators();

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
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    const message = error instanceof Error ? error.message : String(error ?? '');

    // A permission-denied response proves the Cloud Firestore backend responded normally.
    if (code === 'permission-denied' || message.includes('Missing or insufficient permissions')) {
      return true;
    }

    if (code === 'unavailable' || message.includes('the client is offline')) {
      console.warn('Firestore connection: Client is offline or backend unreachable.');
    } else {
      console.warn('Firestore connection check note:', error);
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

  const barcodeFields = normalizeProductBarcodeFields(
    data.barcode,
    data.gtinType,
    data.normalizedBarcode
  );
  const externalMetadataSource = sanitizeExternalMetadataSource(
    data.externalMetadataSource
  );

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
    barcode: barcodeFields.barcode,
    gtinType: barcodeFields.gtinType,
    normalizedBarcode: barcodeFields.normalizedBarcode,
    externalMetadataSource,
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

export function extractFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  const message = err instanceof Error ? err.message : String(err ?? '');
  if (message.includes('offline') || message.includes('unavailable')) return 'unavailable';
  if (message.includes('permission-denied') || message.includes('Missing or insufficient permissions')) {
    return 'permission-denied';
  }
  return 'unknown';
}

export function parseFirestoreTimestampMs(raw: unknown): number {
  if (raw instanceof Timestamp) {
    return raw.toMillis();
  }
  if (raw && typeof raw === 'object' && 'toMillis' in raw && typeof (raw as { toMillis: unknown }).toMillis === 'function') {
    const ms = (raw as { toMillis: () => number }).toMillis();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

const CLOUD_RANK_TIERS = new Set<ProductStatus>([
  'favorite',
  'recommend',
  'maybe',
  'skip',
  'wishlist',
]);

/**
 * Upserts a single ranked product in `users/{uid}/library/{productId}`.
 * Returns `{ ok, errorCode }` so callers can queue retries on offline/transient failures.
 */
export async function upsertUserLibraryItemInFirestore(
  uid: string,
  productId: string,
  tier: ProductStatus
): Promise<{ ok: boolean; errorCode?: string }> {
  const cleanUid = (uid || '').trim();
  const cleanProductId = normalizeFirestoreProductId(productId);
  if (!cleanUid || !cleanProductId || !CLOUD_RANK_TIERS.has(tier)) {
    return { ok: false, errorCode: 'invalid-argument' };
  }
  try {
    await setDoc(
      doc(db, 'users', cleanUid, 'library', cleanProductId),
      {
        productId: cleanProductId,
        category: tier,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return { ok: true };
  } catch (error) {
    const errorCode = extractFirebaseErrorCode(error);
    console.warn(`Could not sync item ${cleanProductId} to users/${cleanUid}/library:`, errorCode, error);
    return { ok: false, errorCode };
  }
}

/**
 * Deletes an unranked item from `users/{uid}/library/{productId}` so deletions sync across devices.
 */
export async function deleteUserLibraryItemFromFirestore(
  productId: string,
  uidOverride?: string
): Promise<{ ok: boolean; errorCode?: string }> {
  const cleanUid = (uidOverride || auth.currentUser?.uid || '').trim();
  const cleanProductId = normalizeFirestoreProductId(productId);
  if (!cleanUid || !cleanProductId) {
    return { ok: false, errorCode: 'invalid-argument' };
  }
  try {
    await deleteDoc(doc(db, 'users', cleanUid, 'library', cleanProductId));
    return { ok: true };
  } catch (error) {
    const errorCode = extractFirebaseErrorCode(error);
    console.warn(`Could not delete item ${cleanProductId} from users/${cleanUid}/library:`, errorCode, error);
    return { ok: false, errorCode };
  }
}

function mapSnapshotToCloudLibraryItems(snapshot: QuerySnapshot<DocumentData>): CloudLibraryItem[] {
  const items: CloudLibraryItem[] = [];
  snapshot.forEach((docSnap) => {
    const data = docSnap.data();
    const category = data?.category as ProductStatus;
    if (!CLOUD_RANK_TIERS.has(category)) return;
    const productId =
      typeof data?.productId === 'string' && data.productId.trim()
        ? data.productId.trim()
        : docSnap.id;
    items.push({
      productId,
      category,
      updatedAtMs: parseFirestoreTimestampMs(data?.updatedAt),
    });
  });
  return items;
}

/**
 * One-time read of `users/{uid}/library` items.
 */
export async function fetchUserLibraryFromFirestore(uid: string): Promise<CloudLibraryItem[]> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid) return [];
  const snapshot = await getDocs(collection(db, 'users', cleanUid, 'library'));
  return mapSnapshotToCloudLibraryItems(snapshot);
}

/**
 * Real-time listener for `users/{uid}/library` so rankings & deletions sync across devices.
 */
export function subscribeToUserLibraryFromFirestore(
  uid: string,
  onUpdate: (items: CloudLibraryItem[]) => void,
  onError?: (error: Error, errorCode: string) => void
): () => void {
  const cleanUid = (uid || '').trim();
  if (!cleanUid) return () => {};
  return onSnapshot(
    collection(db, 'users', cleanUid, 'library'),
    (snapshot) => {
      onUpdate(mapSnapshotToCloudLibraryItems(snapshot));
    },
    (error) => {
      const code = extractFirebaseErrorCode(error);
      console.warn(`User library listener error for users/${cleanUid}/library:`, code, error);
      if (onError) onError(error, code);
    }
  );
}

/**
 * Save authenticated user's rank item to UID-scoped personal library.
 * Deletes document when tier === 'unranked' to propagate deletions across devices.
 */
export async function saveUserLibraryItemToFirestore(
  productId: string,
  tier: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return;
  }
  if (tier === 'unranked') {
    await deleteUserLibraryItemFromFirestore(productId, currentUser.uid);
    return;
  }
  const cleanProductId = normalizeFirestoreProductId(productId);
  if (!cleanProductId || !VALID_LIBRARY_TIERS.has(tier)) {
    return;
  }
  await upsertUserLibraryItemInFirestore(currentUser.uid, cleanProductId, tier as ProductStatus);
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



