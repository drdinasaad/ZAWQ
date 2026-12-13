import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { App, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { Auth, DecodedIdToken, getAuth } from 'firebase-admin/auth';
import { Firestore, getFirestore } from 'firebase-admin/firestore';
import { Storage, getStorage } from 'firebase-admin/storage';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CONFIG_PATH = path.resolve(__dirname, '../firebase-applet-config.json');

export const PRIMARY_ADMIN_EMAIL = 'dinasaad808@gmail.com';

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
}

function readAppletConfigFile(): FirebaseAppletConfig | null {
  if (!fs.existsSync(CONFIG_PATH)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as FirebaseAppletConfig;
}

export function assertValidAdminDatabaseId(rawDatabaseId?: string): string {
  const resolved = typeof rawDatabaseId === 'string' ? rawDatabaseId.trim() : '';
  if (!resolved) {
    throw new Error(
      'Firestore databaseId is missing. ZAWQ requires the configured named database ID.'
    );
  }
  if (resolved === '(default)' || resolved === 'remixed-firestore-database-id') {
    throw new Error(
      `Invalid Firestore databaseId "${resolved}". Default or placeholder database IDs are not permitted.`
    );
  }
  return resolved;
}

function loadConfiguredProjectId(): string {
  const envProjectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    ''
  ).trim();
  if (envProjectId) {
    if (envProjectId === 'remixed-project-id') {
      throw new Error(
        'Firebase projectId environment variable cannot be placeholder "remixed-project-id".'
      );
    }
    return envProjectId;
  }

  const raw = readAppletConfigFile();
  if (!raw) {
    throw new Error(
      'Firebase configuration file firebase-applet-config.json was not found.'
    );
  }

  const projectId = typeof raw.projectId === 'string' ? raw.projectId.trim() : '';

  if (!projectId || projectId === 'remixed-project-id') {
    throw new Error(
      'Firebase projectId is missing or still set to a placeholder in firebase-applet-config.json.'
    );
  }

  return projectId;
}

function loadConfiguredDatabaseId(explicitDatabaseId?: string): string {
  const override = typeof explicitDatabaseId === 'string' ? explicitDatabaseId.trim() : '';
  const envDbId = (process.env.FIRESTORE_DATABASE_ID || '').trim();
  const fileConfig = readAppletConfigFile();
  const fileDbId =
    typeof fileConfig?.firestoreDatabaseId === 'string'
      ? fileConfig.firestoreDatabaseId.trim()
      : '';

  return assertValidAdminDatabaseId(override || envDbId || fileDbId);
}

function loadConfiguredStorageBucket(explicitBucket?: string): string {
  const override = typeof explicitBucket === 'string' ? explicitBucket.trim() : '';
  const envBucket = (
    process.env.FIREBASE_STORAGE_BUCKET ||
    process.env.STORAGE_BUCKET ||
    ''
  ).trim();
  const fileConfig = readAppletConfigFile();
  const fileBucket =
    typeof fileConfig?.storageBucket === 'string' ? fileConfig.storageBucket.trim() : '';
  const projectId = loadConfiguredProjectId();
  return override || envBucket || fileBucket || `${projectId}.firebasestorage.app`;
}

let cachedAdminApp: App | null = null;
let cachedAdminAuth: Auth | null = null;
let cachedAdminStorage: Storage | null = null;
const cachedAdminFirestores = new Map<string, Firestore>();

export function getFirebaseAdminProjectId(): string {
  return loadConfiguredProjectId();
}

export function getConfiguredFirestoreDatabaseId(explicitDatabaseId?: string): string {
  return loadConfiguredDatabaseId(explicitDatabaseId);
}

export function getConfiguredStorageBucket(explicitBucket?: string): string {
  return loadConfiguredStorageBucket(explicitBucket);
}

export function getFirebaseAdminApp(): App {
  if (cachedAdminApp) {
    return cachedAdminApp;
  }

  const projectId = loadConfiguredProjectId();
  const storageBucket = loadConfiguredStorageBucket();
  cachedAdminApp = getApps().length
    ? getApp()
    : initializeApp({ projectId, storageBucket });
  return cachedAdminApp;
}

export function getFirebaseAdminAuth(): Auth {
  if (cachedAdminAuth) {
    return cachedAdminAuth;
  }
  cachedAdminAuth = getAuth(getFirebaseAdminApp());
  return cachedAdminAuth;
}

export function getFirebaseAdminStorage(): Storage {
  if (cachedAdminStorage) {
    return cachedAdminStorage;
  }
  cachedAdminStorage = getStorage(getFirebaseAdminApp());
  return cachedAdminStorage;
}

/**
 * Returns a Firebase Admin Firestore instance explicitly bound to the configured named database ID
 * (never implicitly falling back to `(default)`).
 */
export function getFirebaseAdminFirestore(explicitDatabaseId?: string): Firestore {
  const databaseId = loadConfiguredDatabaseId(explicitDatabaseId);
  const existing = cachedAdminFirestores.get(databaseId);
  if (existing) {
    return existing;
  }
  const db = getFirestore(getFirebaseAdminApp(), databaseId);
  cachedAdminFirestores.set(databaseId, db);
  return db;
}

/**
 * Verifies a Firebase ID token using Google's public x509 certificates for this project
 * (`checkRevoked = false` so ordinary signature, issuer, audience, and expiry checks work
 * without requiring service-account IAM permissions on Starter Tier / preview runtimes).
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  const adminAuth = getFirebaseAdminAuth();
  return adminAuth.verifyIdToken(idToken, false);
}

import { Category, Product } from '../src/types';
import {
  classifyCatalogProductPrice,
  inferSkinTypes,
  sanitizeAppProduct,
} from '../src/services/catalogSanitizer';
import {
  normalizeProductBarcodeFields,
  sanitizeExternalMetadataSource,
} from '../src/shared/barcodeUtils';

export function mapDocToProductSafe(
  id: string,
  data: Record<string, unknown>
): Product {
  const brand =
    typeof data.brand === 'string' && data.brand.trim()
      ? data.brand.trim()
      : typeof data.brand_name === 'string' && data.brand_name.trim()
      ? data.brand_name.trim()
      : 'Unknown Brand';
  const name =
    typeof data.name === 'string' && data.name.trim()
      ? data.name.trim()
      : typeof data.product_name === 'string' && data.product_name.trim()
      ? data.product_name.trim()
      : 'Untitled Product';
  const category = (
    typeof data.category === 'string' && data.category.trim()
      ? data.category.trim()
      : 'Skincare'
  ) as Category;

  const rawPrice = data.priceEgp ?? data.full_price_egp;
  const priceEgp =
    typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice > 0
      ? rawPrice
      : null;

  const rawSample = data.samplePriceEgp ?? data.sample_price_egp;
  const samplePriceEgp =
    typeof rawSample === 'number' && Number.isFinite(rawSample) && rawSample > 0
      ? rawSample
      : null;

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

  const priceClassification = classifyCatalogProductPrice({
    priceVerified: data.priceVerified === true,
    priceSource: typeof data.priceSource === 'string' ? data.priceSource : null,
    lastVerifiedAt:
      typeof data.lastVerifiedAt === 'string' ? data.lastVerifiedAt : null,
  });

  const barcodeFields = normalizeProductBarcodeFields(
    data.barcode,
    data.gtinType,
    data.normalizedBarcode
  );
  const externalMetadataSource = sanitizeExternalMetadataSource(
    data.externalMetadataSource
  );

  return sanitizeAppProduct({
    id: id || (typeof data.id === 'string' ? data.id : ''),
    name,
    nameAr:
      typeof (data.nameAr ?? data.name_ar) === 'string'
        ? String(data.nameAr ?? data.name_ar)
        : undefined,
    brand,
    category,
    skinTypes: Array.isArray(data.skinTypes)
      ? (data.skinTypes as Product['skinTypes'])
      : inferSkinTypes(category, name),
    size: typeof data.size === 'string' ? data.size.trim() : '',
    sampleSize:
      typeof (data.sampleSize ?? data.sample_size) === 'string'
        ? String(data.sampleSize ?? data.sample_size).trim()
        : null,
    priceEgp,
    samplePriceEgp,
    ...priceClassification,
    rating:
      typeof data.rating === 'number' &&
      Number.isFinite(data.rating) &&
      data.rating > 0 &&
      data.rating <= 5
        ? data.rating
        : null,
    reviewsCount:
      typeof (data.reviewsCount ?? data.reviews_count) === 'number'
        ? Number(data.reviewsCount ?? data.reviews_count)
        : null,
    imageUrl:
      typeof (data.imageUrl ?? data.image_url) === 'string'
        ? String(data.imageUrl ?? data.image_url)
        : '',
    galleryUrls: Array.isArray(data.galleryUrls ?? data.gallery_urls)
      ? ((data.galleryUrls ?? data.gallery_urls) as string[])
      : [],
    isVegan: Boolean(data.isVegan ?? data.is_vegan ?? false),
    isCrueltyFree: Boolean(data.isCrueltyFree ?? data.is_cruelty_free ?? false),
    inStock,
    availabilityStatus,
    storesCount:
      typeof (data.storesCount ?? data.stores_count) === 'number'
        ? Number(data.storesCount ?? data.stores_count)
        : null,
    description: typeof data.description === 'string' ? data.description : '',
    descriptionAr:
      typeof (data.descriptionAr ?? data.description_ar) === 'string'
        ? String(data.descriptionAr ?? data.description_ar)
        : undefined,
    benefits: Array.isArray(data.benefits)
      ? (data.benefits as Product['benefits'])
      : [],
    ingredients: Array.isArray(data.ingredients)
      ? (data.ingredients as string[])
      : [],
    amazonUrl:
      typeof (data.amazonUrl ?? data.affiliate_amazon) === 'string'
        ? String(data.amazonUrl ?? data.affiliate_amazon)
        : undefined,
    barcode: barcodeFields.barcode,
    gtinType: barcodeFields.gtinType,
    normalizedBarcode: barcodeFields.normalizedBarcode,
    externalMetadataSource,
    sourceSeller:
      typeof data.sourceSeller === 'string' ? data.sourceSeller : undefined,
  });
}

