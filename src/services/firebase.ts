import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import {
  getFirestore,
  Firestore,
  collection,
  getDocs,
  onSnapshot,
  doc,
  setDoc,
  getDocFromServer,
  QuerySnapshot,
  DocumentData,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { Product } from '../types';
import { inferSkinTypes } from './firebaseUploader';

// Initialize Firebase App
const app: FirebaseApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

// CRITICAL: Must pass firebaseConfig.firestoreDatabaseId
export const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth: Auth = getAuth(app);

// Connection test helper per skill guidelines
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore connection: Client is offline.');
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

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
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
  const brand = data.brand || data.brand_name || 'Zawq Selection';
  const name = data.name || data.product_name || 'Beauty Product';
  const fullPrice = Number(data.priceEgp || data.full_price_egp || 950);
  const samplePrice = Number(data.samplePriceEgp || data.sample_price_egp || Math.round(fullPrice * 0.08));
  const category = data.category || 'Skincare';

  return {
    id: id || data.id,
    name,
    nameAr: data.nameAr || data.name_ar || name,
    brand,
    category,
    skinTypes: data.skinTypes || inferSkinTypes(category, name),
    size: data.size || '30ml',
    sampleSize: data.sampleSize || data.sample_size || '2ml-5ml',
    priceEgp: fullPrice,
    samplePriceEgp: samplePrice,
    rating: Number(data.rating || 4.8),
    reviewsCount: Number(data.reviewsCount || data.reviews_count || 120),
    imageUrl: data.imageUrl || data.image_url || 'https://placehold.co/400x400/0A1128/D4AF37?text=Zawq+Product',
    galleryUrls: data.galleryUrls || data.gallery_urls || [data.imageUrl || data.image_url],
    isVegan: Boolean(data.isVegan ?? data.is_vegan ?? false),
    isCrueltyFree: Boolean(data.isCrueltyFree ?? data.is_cruelty_free ?? false),
    inStock: data.inStock ?? data.in_stock ?? true,
    storesCount: Number(data.storesCount || data.stores_count || 3),
    description: data.description || `Authentic ${name} by ${brand}. Available in 2ml-5ml sample size.`,
    descriptionAr: data.descriptionAr || data.description_ar || `${name} الأصلي من ${brand}. متوفر بحجم عينة موثق.`,
    benefits: data.benefits || [
      { title: 'Authentic Batch', subtitle: '100% verified formula', icon: 'shield' },
      { title: 'Safe Sampling', subtitle: `Try before committing for ${samplePrice} EGP`, icon: 'sparkles' },
    ],
    ingredients: data.ingredients || ['Active Ingredients', 'Glycerin', 'Purified Aqua'],
    amazonUrl: data.amazonUrl || data.affiliate_amazon,
    sourceType: data.sourceType || 'trends',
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
    // Debug log to confirm data arrival from Firestore as requested
    console.log('Fetched products from Firestore:', products);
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
      // Debug log to confirm data arrival in real-time
      console.log('Real-time products snapshot from Firestore:', prods);
      onUpdate(prods);
    },
    (error) => {
      console.warn('Real-time Firestore listener error on products:', error);
      if (onError) onError(error);
    }
  );
  return unsub;
}

/**
 * Save user rank item to Firestore 'user_library' collection
 */
export async function saveUserLibraryItemToFirestore(
  productId: string,
  tier: string
): Promise<void> {
  const collectionPath = 'user_library';
  const cleanId = `lib_${productId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  try {
    await setDoc(
      doc(db, collectionPath, cleanId),
      {
        id: cleanId,
        productId,
        status: 'tried',
        tier,
        updatedAt: new Date().toISOString(),
        userId: auth.currentUser?.uid || 'guest-user',
      },
      { merge: true }
    );
  } catch (error) {
    console.warn(`Could not sync item ${productId} to Firestore user_library:`, error);
  }
}

/**
 * Save multiple user ranks to Firestore 'user_library'
 */
export async function saveBatchUserLibraryToFirestore(
  ranks: Record<string, string>
): Promise<void> {
  const promises = Object.entries(ranks).map(([productId, tier]) => {
    if (tier && tier !== 'unranked') {
      return saveUserLibraryItemToFirestore(productId, tier);
    }
    return Promise.resolve();
  });
  await Promise.allSettled(promises);
}
