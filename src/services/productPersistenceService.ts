import type { User } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  extractFirebaseErrorCode,
  mapDocToProduct,
  normalizeFirestoreProductId,
} from './firebase';
import { AdminAccessCheckResult, verifyFirebaseAdminAccess } from './adminAuthService';
import { zawqStore } from './store';
import {
  classifyCatalogProductPrice,
  classifyMerchantUrl,
  inferSkinTypes,
  sanitizeAppProduct,
  sanitizeImageUrl,
  sanitizeMerchantUrl,
  slugify,
} from './catalogSanitizer';
import {
  ExternalMetadataSourceRecord,
  normalizeAndValidateBarcode,
  normalizeProductBarcodeFields,
  sanitizeExternalMetadataSource,
} from '../shared/barcodeUtils';
import { findBarcodeConflicts } from './productIdentity';
import type {
  CatalogAuditAction,
  CatalogAuditEntry,
  CatalogAuditExternalSource,
  CatalogAuditFieldDiff,
  CreateCatalogAuditPayload,
} from '../shared/catalogAuditTypes';
import type { Category, Product } from '../types';

export interface AuthTokenUser {
  uid: string;
  email?: string | null;
  emailVerified?: boolean;
  isAnonymous?: boolean;
  getIdToken?: (forceRefresh?: boolean) => Promise<string>;
}

export interface StoredProductDocSnapshot {
  exists: boolean;
  id: string;
  data: Record<string, unknown> | null;
}

export interface ProductPersistenceDeps {
  getCurrentUser: () => AuthTokenUser | null;
  verifyAdmin: (user: AuthTokenUser | null) => Promise<AdminAccessCheckResult>;
  getProductDoc: (productId: string) => Promise<StoredProductDocSnapshot>;
  writeProductDoc: (productId: string, payload: Record<string, unknown>) => Promise<void>;
  upsertStoreProduct: (product: Product) => Product;
  getStoreProducts: () => Product[];
  recordAuditLog: (
    payload: CreateCatalogAuditPayload,
    user: AuthTokenUser
  ) => Promise<{ ok: boolean; entry?: CatalogAuditEntry }>;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export interface PersistProductResult {
  ok: boolean;
  product?: Product;
  changedFields?: string[];
  fieldDiffs?: Record<string, CatalogAuditFieldDiff>;
  auditEntry?: CatalogAuditEntry;
  auditRecorded?: boolean;
  authRequired?: boolean;
  adminRequired?: boolean;
  errorCode?: string;
  retryable?: boolean;
  messageEn?: string;
  messageAr?: string;
}

export interface CreateProductInput {
  id?: string;
  name: string;
  nameAr?: string;
  brand: string;
  category: Category;
  size?: string;
  sampleSize?: string | null;
  priceEgp?: number | null;
  samplePriceEgp?: number | null;
  imageUrl?: string;
  description?: string;
  descriptionAr?: string;
  ingredients?: string[];
  amazonUrl?: string;
  barcode?: string;
  externalMetadataSource?: ExternalMetadataSourceRecord | null;
  priceVerified?: boolean;
  priceSource?: string | null;
  inStock?: boolean | null;
  availabilityStatus?: Product['availabilityStatus'];
}

export interface UpdateProductInput {
  name?: string;
  nameAr?: string;
  brand?: string;
  category?: Category;
  size?: string;
  sampleSize?: string | null;
  priceEgp?: number | null;
  samplePriceEgp?: number | null;
  imageUrl?: string;
  description?: string;
  descriptionAr?: string;
  ingredients?: string[];
  amazonUrl?: string;
  barcode?: string;
  gtinType?: Product['gtinType'];
  normalizedBarcode?: Product['normalizedBarcode'];
  externalMetadataSource?: ExternalMetadataSourceRecord | null;
  priceVerified?: boolean;
  priceType?: Product['priceType'];
  priceSource?: string | null;
  lastVerifiedAt?: string | null;
}

export interface BulkObfApprovedPatch {
  productName?: string;
  productNameAr?: string;
  brand?: string;
  quantity?: string;
  imageUrl?: string;
  ingredients?: string[];
  externalMetadataSource: ExternalMetadataSourceRecord;
}

const VALID_PRODUCT_CATEGORIES = new Set<Category>([
  'Skincare',
  'Makeup',
  'Haircare',
  'Fragrance',
  'Bodycare',
  'Tools',
]);

// Must match firestore.rules `isValidProduct(data)` keys().hasOnly(...) exactly.
const FIRESTORE_PRODUCT_ALLOWED_KEYS = new Set<string>([
  'id',
  'name',
  'nameAr',
  'brand',
  'category',
  'skinTypes',
  'size',
  'sampleSize',
  'priceEgp',
  'samplePriceEgp',
  'rating',
  'reviewsCount',
  'imageUrl',
  'galleryUrls',
  'isVegan',
  'isCrueltyFree',
  'inStock',
  'storesCount',
  'description',
  'descriptionAr',
  'benefits',
  'ingredients',
  'amazonUrl',
  'sourceType',
  'brand_name',
  'product_name',
  'full_price_egp',
  'sample_price_egp',
  'image_url',
  'is_vegan',
  'is_cruelty_free',
  'barcode',
  'gtinType',
  'normalizedBarcode',
  'externalMetadataSource',
  'texture',
  'fragranceProfile',
  'priceSource',
  'priceVerified',
  'priceType',
  'lastVerifiedAt',
  'lastUpdatedAt',
  'updatedAt',
  'availabilityStatus',
  'sourceSeller',
  'claims',
  'limitations',
]);

const inFlightProductLocks = new Set<string>();

function createDefaultRecordAuditLog(fetchImpl?: typeof fetch) {
  const fetcher = fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  return async (
    payload: CreateCatalogAuditPayload,
    user: AuthTokenUser
  ): Promise<{ ok: boolean; entry?: CatalogAuditEntry }> => {
    const fallbackEntry: CatalogAuditEntry = {
      id: `local_audit_${Date.now()}`,
      action: payload.action,
      productId: payload.productId,
      productName: payload.productName,
      actorUid: user.uid,
      actorEmail: user.email || user.uid,
      approvedBy: user.email || user.uid,
      timestamp: payload.timestamp || new Date().toISOString(),
      changedFields: payload.changedFields,
      fieldDiffs: payload.fieldDiffs ?? {},
      externalSource: payload.externalSource ?? null,
    };

    if (typeof user.getIdToken !== 'function') {
      return { ok: false, entry: fallbackEntry };
    }

    try {
      const token = await user.getIdToken(false);
      if (!token) {
        return { ok: false, entry: fallbackEntry };
      }
      const res = await fetcher('/api/admin/catalog/audit-log', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        return { ok: false, entry: fallbackEntry };
      }
      const json = (await res.json()) as { entry?: CatalogAuditEntry };
      return { ok: true, entry: json.entry ?? fallbackEntry };
    } catch {
      return { ok: false, entry: fallbackEntry };
    }
  };
}

export function createDefaultProductPersistenceDeps(): ProductPersistenceDeps {
  return {
    getCurrentUser: () => auth.currentUser,
    verifyAdmin: (user) => verifyFirebaseAdminAccess((user as User | null) ?? null),
    getProductDoc: async (productId: string) => {
      const snap = await getDoc(doc(db, 'products', productId));
      return {
        exists: snap.exists(),
        id: snap.id,
        data: snap.exists() ? (snap.data() as Record<string, unknown>) : null,
      };
    },
    writeProductDoc: async (productId: string, payload: Record<string, unknown>) => {
      await setDoc(doc(db, 'products', productId), payload);
    },
    upsertStoreProduct: (product: Product) => zawqStore.upsertProduct(product),
    getStoreProducts: () => zawqStore.getProducts(),
    recordAuditLog: createDefaultRecordAuditLog(),
    now: () => Date.now(),
  };
}

export function generateCanonicalNewProductId(
  name: string,
  brand: string,
  existingProducts: readonly Product[],
  nowMs: number = Date.now()
): string {
  const existingIds = new Set(existingProducts.map((p) => p.id.toLowerCase()));
  const baseSlug = normalizeFirestoreProductId(`${slugify(brand)}-${slugify(name)}`)
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);

  if (baseSlug && !existingIds.has(baseSlug.toLowerCase())) {
    return baseSlug;
  }

  const root = baseSlug || 'zawq-product';
  const candidate = normalizeFirestoreProductId(`${root}-${nowMs.toString(36)}`).slice(0, 128);
  if (!existingIds.has(candidate.toLowerCase())) {
    return candidate;
  }
  return normalizeFirestoreProductId(`${root}-${nowMs.toString(36)}-2`).slice(0, 128);
}

/**
 * Serializes an app Product into a plain object that passes `firestore.rules` `isValidProduct(data)`
 * with zero `undefined` values and exact length/list constraints.
 */
export function buildFirestoreProductPayload(product: Product): Record<string, unknown> {
  const sanitized = sanitizeAppProduct(product);
  const cleanId = normalizeFirestoreProductId(sanitized.id);
  if (!cleanId) {
    throw new Error('Product ID is invalid for Firestore.');
  }

  const cleanName = String(sanitized.name || '').trim().slice(0, 200);
  const cleanBrand = String(sanitized.brand || '').trim().slice(0, 120);
  const cleanCategory = VALID_PRODUCT_CATEGORIES.has(sanitized.category)
    ? sanitized.category
    : 'Skincare';

  if (!cleanName || !cleanBrand) {
    throw new Error('Product name and brand are required for Firestore persistence.');
  }

  const nowIso = sanitized.lastUpdatedAt || new Date().toISOString();
  const cleanSkinTypes = (Array.isArray(sanitized.skinTypes) && sanitized.skinTypes.length > 0
    ? sanitized.skinTypes
    : inferSkinTypes(cleanCategory, cleanName)
  )
    .map((s) => String(s).trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 10);

  const cleanImage = sanitizeImageUrl(sanitized.imageUrl).slice(0, 600);
  const cleanGallery = (Array.isArray(sanitized.galleryUrls) ? sanitized.galleryUrls : [])
    .map((u) => sanitizeImageUrl(u).slice(0, 600))
    .filter(Boolean)
    .slice(0, 10);

  const cleanIngredients = (Array.isArray(sanitized.ingredients) ? sanitized.ingredients : [])
    .map((ing) => String(ing).trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 60);

  const priceClassification = classifyCatalogProductPrice(sanitized);
  const barcodeFields = normalizeProductBarcodeFields(
    sanitized.barcode,
    sanitized.gtinType,
    sanitized.normalizedBarcode
  );
  const cleanExternalMeta =
    sanitized.externalMetadataSource !== undefined
      ? sanitizeExternalMetadataSource(sanitized.externalMetadataSource)
      : null;

  const payload: Record<string, unknown> = {
    id: cleanId,
    name: cleanName,
    brand: cleanBrand,
    category: cleanCategory,
    skinTypes: cleanSkinTypes,
    size: String(sanitized.size || '').trim().slice(0, 64),
    sampleSize:
      typeof sanitized.sampleSize === 'string' && sanitized.sampleSize.trim()
        ? sanitized.sampleSize.trim().slice(0, 64)
        : null,
    priceEgp:
      typeof sanitized.priceEgp === 'number' && Number.isFinite(sanitized.priceEgp) && sanitized.priceEgp >= 0
        ? sanitized.priceEgp
        : null,
    samplePriceEgp:
      typeof sanitized.samplePriceEgp === 'number' &&
      Number.isFinite(sanitized.samplePriceEgp) &&
      sanitized.samplePriceEgp >= 0
        ? sanitized.samplePriceEgp
        : null,
    priceVerified: priceClassification.priceVerified,
    priceType: priceClassification.priceType,
    priceSource: priceClassification.priceSource,
    lastVerifiedAt: priceClassification.lastVerifiedAt
      ? priceClassification.lastVerifiedAt.slice(0, 64)
      : null,
    rating:
      typeof sanitized.rating === 'number' &&
      Number.isFinite(sanitized.rating) &&
      sanitized.rating >= 0 &&
      sanitized.rating <= 5
        ? sanitized.rating
        : null,
    reviewsCount:
      typeof sanitized.reviewsCount === 'number' &&
      Number.isFinite(sanitized.reviewsCount) &&
      sanitized.reviewsCount >= 0
        ? sanitized.reviewsCount
        : null,
    imageUrl: cleanImage,
    galleryUrls: cleanGallery.length > 0 ? cleanGallery : cleanImage ? [cleanImage] : [],
    isVegan: Boolean(sanitized.isVegan),
    isCrueltyFree: Boolean(sanitized.isCrueltyFree),
    inStock: typeof sanitized.inStock === 'boolean' ? sanitized.inStock : null,
    availabilityStatus:
      sanitized.availabilityStatus === 'in_stock' ||
      sanitized.availabilityStatus === 'out_of_stock' ||
      sanitized.availabilityStatus === 'unavailable'
        ? sanitized.availabilityStatus
        : typeof sanitized.inStock === 'boolean'
        ? sanitized.inStock
          ? 'in_stock'
          : 'out_of_stock'
        : 'unavailable',
    storesCount:
      typeof sanitized.storesCount === 'number' && Number.isFinite(sanitized.storesCount)
        ? sanitized.storesCount
        : null,
    description: String(sanitized.description || '').slice(0, 2000),
    benefits: Array.isArray(sanitized.benefits) ? sanitized.benefits.slice(0, 20) : [],
    ingredients: cleanIngredients,
    lastUpdatedAt: String(nowIso).slice(0, 64),
    updatedAt: String(nowIso).slice(0, 64),
  };

  if (typeof sanitized.nameAr === 'string' && sanitized.nameAr.trim()) {
    payload.nameAr = sanitized.nameAr.trim().slice(0, 200);
  }
  if (typeof sanitized.descriptionAr === 'string' && sanitized.descriptionAr.trim()) {
    payload.descriptionAr = sanitized.descriptionAr.trim().slice(0, 2000);
  }
  const cleanMerchantUrl = sanitizeMerchantUrl(sanitized.amazonUrl);
  if (cleanMerchantUrl) {
    payload.amazonUrl = cleanMerchantUrl.slice(0, 600);
  }
  if (sanitized.sourceType) {
    payload.sourceType = sanitized.sourceType;
  }
  if (typeof sanitized.texture === 'string' && sanitized.texture.trim()) {
    payload.texture = sanitized.texture.trim().slice(0, 200);
  }
  if (typeof sanitized.fragranceProfile === 'string' && sanitized.fragranceProfile.trim()) {
    payload.fragranceProfile = sanitized.fragranceProfile.trim().slice(0, 200);
  }
  if (typeof sanitized.sourceSeller === 'string' && sanitized.sourceSeller.trim()) {
    payload.sourceSeller = sanitized.sourceSeller.trim().slice(0, 200);
  }
  if (Array.isArray(sanitized.claims) && sanitized.claims.length > 0) {
    payload.claims = sanitized.claims
      .map((c) => String(c).trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 20);
  }
  if (Array.isArray(sanitized.limitations) && sanitized.limitations.length > 0) {
    payload.limitations = sanitized.limitations
      .map((l) => String(l).trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 20);
  }

  if (barcodeFields.barcode && barcodeFields.normalizedBarcode && barcodeFields.gtinType) {
    payload.barcode = barcodeFields.barcode.slice(0, 64);
    payload.gtinType = barcodeFields.gtinType;
    payload.normalizedBarcode = barcodeFields.normalizedBarcode;
  } else {
    payload.barcode = null;
    payload.gtinType = null;
    payload.normalizedBarcode = null;
  }

  if (cleanExternalMeta) {
    const cleanMetaPayload: Record<string, string> = {
      provider: cleanExternalMeta.provider.slice(0, 80),
    };
    if (cleanExternalMeta.externalId) {
      cleanMetaPayload.externalId = cleanExternalMeta.externalId.slice(0, 128);
    }
    if (cleanExternalMeta.attribution) {
      cleanMetaPayload.attribution = cleanExternalMeta.attribution.slice(0, 240);
    }
    if (cleanExternalMeta.syncedAt) {
      cleanMetaPayload.syncedAt = cleanExternalMeta.syncedAt.slice(0, 64);
    }
    payload.externalMetadataSource = cleanMetaPayload;
  } else {
    payload.externalMetadataSource = null;
  }

  // Defensive strip to ensure only firestore.rules-allowlisted keys leave the client
  const filtered: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (v !== undefined && FIRESTORE_PRODUCT_ALLOWED_KEYS.has(k)) {
      filtered[k] = v;
    }
  }
  return filtered;
}

const TRACKED_DIFF_FIELDS: Array<keyof Product> = [
  'name',
  'nameAr',
  'brand',
  'category',
  'size',
  'sampleSize',
  'priceEgp',
  'samplePriceEgp',
  'priceVerified',
  'priceSource',
  'imageUrl',
  'description',
  'descriptionAr',
  'ingredients',
  'amazonUrl',
  'barcode',
  'normalizedBarcode',
  'gtinType',
  'externalMetadataSource',
];

function serializeComparable(val: unknown): string {
  if (val === undefined || val === null || val === '') return '';
  if (Array.isArray(val) || typeof val === 'object') {
    return JSON.stringify(val);
  }
  return String(val);
}

export function computeProductFieldDiffs(
  before: Product | null,
  after: Product
): { changedFields: string[]; fieldDiffs: Record<string, CatalogAuditFieldDiff> } {
  const changedFields: string[] = [];
  const fieldDiffs: Record<string, CatalogAuditFieldDiff> = {};

  for (const field of TRACKED_DIFF_FIELDS) {
    const prevVal = before ? before[field] : null;
    const nextVal = after[field];
    if (serializeComparable(prevVal) !== serializeComparable(nextVal)) {
      changedFields.push(String(field));
      fieldDiffs[String(field)] = {
        before: prevVal ?? null,
        after: nextVal ?? null,
      };
    }
  }

  return { changedFields, fieldDiffs };
}

function classifyPersistenceError(err: unknown): {
  errorCode: string;
  retryable: boolean;
  messageEn: string;
  messageAr: string;
} {
  const code = extractFirebaseErrorCode(err);
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');

  if (code === 'permission-denied') {
    return {
      errorCode: 'PERMISSION_DENIED',
      retryable: false,
      messageEn:
        'Firestore rejected this write (permission-denied). Ensure you are signed in with a verified administrator account.',
      messageAr: 'رفضت قاعدة البيانات التعديل لعدم توفر صلاحية المدير الموثق.',
    };
  }

  if (code === 'unavailable' || rawMessage.toLowerCase().includes('network')) {
    return {
      errorCode: 'FIRESTORE_UNAVAILABLE',
      retryable: true,
      messageEn:
        'Could not reach Firestore. Local catalog was not modified permanently. Please retry when online.',
      messageAr: 'تعذر الاتصال بقاعدة البيانات. لم يتم حفظ التعديلات. يرجى إعادة المحاولة.',
    };
  }

  return {
    errorCode: code === 'unknown' ? 'PERSISTENCE_FAILED' : code.toUpperCase(),
    retryable: true,
    messageEn:
      rawMessage || 'Failed to save product to Firestore. Please review the fields and retry.',
    messageAr: 'تعذر حفظ المنتج في قاعدة البيانات. يرجى المحاولة مرة أخرى.',
  };
}

async function requireVerifiedAdminSession(deps: ProductPersistenceDeps): Promise<
  | { ok: true; user: AuthTokenUser }
  | { ok: false; result: PersistProductResult }
> {
  const user = deps.getCurrentUser();
  const check = await deps.verifyAdmin(user);
  if (!user || check.reason === 'not-signed-in') {
    return {
      ok: false,
      result: {
        ok: false,
        authRequired: true,
        adminRequired: false,
        errorCode: 'AUTH_REQUIRED',
        retryable: false,
        messageEn: 'Sign in with a verified administrator account to save catalog products.',
        messageAr: 'يرجى تسجيل الدخول بحساب مدير موثق لحفظ المنتجات.',
      },
    };
  }

  if (!check.isAdmin) {
    return {
      ok: false,
      result: {
        ok: false,
        authRequired: false,
        adminRequired: true,
        errorCode: check.reason === 'email-not-verified' ? 'EMAIL_NOT_VERIFIED' : 'ADMIN_REQUIRED',
        retryable: false,
        messageEn:
          check.reason === 'email-not-verified'
            ? 'Verify your administrator email before saving products to Firestore.'
            : 'Verified administrator privileges are required to modify the Firestore catalog.',
        messageAr: 'يلزم صلاحية مدير موثق وبريد مفعل لتعديل كتالوج المنتجات.',
      },
    };
  }

  return { ok: true, user };
}

function validateProductFieldsForCreateOrEdit(input: {
  name: string;
  brand: string;
  category: Category;
  barcode?: string;
  imageUrl?: string;
  amazonUrl?: string;
  priceEgp?: number | null;
  samplePriceEgp?: number | null;
  priceVerified?: boolean;
  priceSource?: string | null;
}): { ok: true } | { ok: false; messageEn: string } {
  if (!input.name.trim()) {
    return { ok: false, messageEn: 'Product name is required.' };
  }
  if (!input.brand.trim()) {
    return { ok: false, messageEn: 'Brand name is required.' };
  }
  if (!VALID_PRODUCT_CATEGORIES.has(input.category)) {
    return { ok: false, messageEn: 'Invalid product category.' };
  }
  const trimmedBarcode = (input.barcode || '').trim();
  if (trimmedBarcode) {
    const check = normalizeAndValidateBarcode(trimmedBarcode);
    if (!check.valid) {
      return { ok: false, messageEn: check.reason || 'Please enter a valid GS1 barcode.' };
    }
  }

  const trimmedUrl = (input.amazonUrl || '').trim();
  if (trimmedUrl) {
    const classification = classifyMerchantUrl(trimmedUrl);
    if (classification !== 'merchant_product' && classification !== 'verified_affiliate') {
      return {
        ok: false,
        messageEn: 'Merchant link must be a direct verified HTTPS product URL (no search/dummy URLs).',
      };
    }
  }

  const trimmedImg = (input.imageUrl || '').trim();
  if (trimmedImg && !sanitizeImageUrl(trimmedImg)) {
    return {
      ok: false,
      messageEn: 'Please enter a valid HTTPS image URL or local /assets/ image path.',
    };
  }

  if (input.priceEgp !== undefined && input.priceEgp !== null && input.priceEgp <= 0) {
    return { ok: false, messageEn: 'Full size price must be a positive EGP amount.' };
  }
  if (
    input.samplePriceEgp !== undefined &&
    input.samplePriceEgp !== null &&
    input.samplePriceEgp <= 0
  ) {
    return { ok: false, messageEn: 'Sample price must be a positive EGP amount.' };
  }

  if (input.priceVerified) {
    if (typeof input.priceEgp !== 'number' || !Number.isFinite(input.priceEgp) || input.priceEgp <= 0) {
      return {
        ok: false,
        messageEn: 'A valid positive selling price (EGP) is required to verify COD pricing.',
      };
    }
    const source = (input.priceSource || '').trim();
    if (!source || source.toLowerCase().includes('placeholder')) {
      return {
        ok: false,
        messageEn: 'A real merchant pricing source is required (placeholder values are rejected).',
      };
    }
  }

  return { ok: true };
}

function toExternalAuditSource(
  meta: ExternalMetadataSourceRecord | null | undefined
): CatalogAuditExternalSource | null {
  if (!meta) return null;
  return {
    provider: meta.provider,
    externalId: meta.externalId,
    attribution: meta.attribution,
    syncedAt: meta.syncedAt,
  };
}

export async function persistNewProduct(
  input: CreateProductInput,
  deps: ProductPersistenceDeps = createDefaultProductPersistenceDeps()
): Promise<PersistProductResult> {
  const adminSession = await requireVerifiedAdminSession(deps);
  if (!adminSession.ok) {
    return adminSession.result;
  }

  const validation = validateProductFieldsForCreateOrEdit({
    name: input.name,
    brand: input.brand,
    category: input.category,
    barcode: input.barcode,
    imageUrl: input.imageUrl,
    amazonUrl: input.amazonUrl,
    priceEgp: input.priceEgp ?? null,
    samplePriceEgp: input.samplePriceEgp ?? null,
    priceVerified: input.priceVerified,
    priceSource: input.priceSource,
  });
  if (!validation.ok) {
    return {
      ok: false,
      errorCode: 'INVALID_INPUT',
      retryable: false,
      messageEn: validation.messageEn,
    };
  }

  const existingProducts = deps.getStoreProducts();
  const nowMs = (deps.now ?? Date.now)();
  const nowIso = new Date(nowMs).toISOString();

  const productId = input.id
    ? normalizeFirestoreProductId(input.id)
    : generateCanonicalNewProductId(input.name, input.brand, existingProducts, nowMs);

  if (!productId) {
    return {
      ok: false,
      errorCode: 'INVALID_PRODUCT_ID',
      retryable: false,
      messageEn: 'Generated product ID is invalid.',
    };
  }

  const lockKey = `create:${productId}`;
  if (inFlightProductLocks.has(lockKey)) {
    return {
      ok: false,
      errorCode: 'DUPLICATE_IN_FLIGHT',
      retryable: false,
      messageEn: 'Product creation is already in progress. Please wait.',
    };
  }
  inFlightProductLocks.add(lockKey);

  try {
    const existingDoc = await deps.getProductDoc(productId);
    if (existingDoc.exists) {
      return {
        ok: false,
        errorCode: 'PRODUCT_ALREADY_EXISTS',
        retryable: false,
        messageEn: `Product ID "${productId}" already exists in Firestore and cannot be overwritten on create.`,
      };
    }

    const trimmedBarcode = (input.barcode || '').trim();
    if (trimmedBarcode) {
      const conflicts = findBarcodeConflicts(existingProducts, trimmedBarcode);
      if (conflicts.length > 0) {
        return {
          ok: false,
          errorCode: 'BARCODE_CONFLICT',
          retryable: false,
          messageEn: `Barcode ${conflicts[0].normalizedBarcode} already belongs to "${conflicts[0].brand} — ${conflicts[0].name}" (${conflicts[0].id}). Duplicate SKUs cannot share an exact GTIN automatically.`,
        };
      }
    }

    const barcodeFields = normalizeProductBarcodeFields(trimmedBarcode || undefined);
    const cleanExternalMeta =
      input.externalMetadataSource !== undefined
        ? sanitizeExternalMetadataSource(input.externalMetadataSource)
        : null;

    const candidateProduct: Product = sanitizeAppProduct({
      id: productId,
      name: input.name.trim(),
      nameAr: input.nameAr?.trim() || input.name.trim(),
      brand: input.brand.trim(),
      category: input.category,
      skinTypes: inferSkinTypes(input.category, input.name),
      size: (input.size || '').trim() || '30ml',
      sampleSize:
        typeof input.sampleSize === 'string' && input.sampleSize.trim()
          ? input.sampleSize.trim()
          : null,
      priceEgp:
        typeof input.priceEgp === 'number' && Number.isFinite(input.priceEgp) && input.priceEgp > 0
          ? input.priceEgp
          : null,
      samplePriceEgp:
        typeof input.samplePriceEgp === 'number' &&
        Number.isFinite(input.samplePriceEgp) &&
        input.samplePriceEgp > 0
          ? input.samplePriceEgp
          : null,
      rating: null,
      reviewsCount: null,
      imageUrl: sanitizeImageUrl(input.imageUrl),
      isVegan: false,
      isCrueltyFree: false,
      inStock: typeof input.inStock === 'boolean' ? input.inStock : null,
      availabilityStatus:
        input.availabilityStatus ??
        (typeof input.inStock === 'boolean'
          ? input.inStock
            ? 'in_stock'
            : 'out_of_stock'
          : 'unavailable'),
      storesCount: null,
      description: (input.description || '').trim(),
      ...(input.descriptionAr?.trim() ? { descriptionAr: input.descriptionAr.trim() } : {}),
      benefits: [],
      ingredients: Array.isArray(input.ingredients) ? input.ingredients.filter(Boolean) : [],
      amazonUrl: sanitizeMerchantUrl(input.amazonUrl),
      barcode: barcodeFields.barcode,
      gtinType: barcodeFields.gtinType,
      normalizedBarcode: barcodeFields.normalizedBarcode,
      ...(cleanExternalMeta ? { externalMetadataSource: cleanExternalMeta } : {}),
      priceVerified: input.priceVerified === true,
      priceType: input.priceVerified ? 'verified_merchant' : 'estimated',
      priceSource: input.priceVerified ? input.priceSource?.trim() ?? null : null,
      lastVerifiedAt: input.priceVerified ? nowIso : null,
      lastUpdatedAt: nowIso,
    });

    const firestorePayload = buildFirestoreProductPayload(candidateProduct);
    await deps.writeProductDoc(productId, firestorePayload);

    // Sync local store ONLY after confirmed Firestore write
    const savedProduct = deps.upsertStoreProduct(candidateProduct);
    const diff = computeProductFieldDiffs(null, savedProduct);
    const changedFields =
      diff.changedFields.length > 0 ? diff.changedFields : ['name', 'brand', 'category'];

    const auditResult = await deps.recordAuditLog(
      {
        action: 'create',
        productId: savedProduct.id,
        productName: savedProduct.name,
        changedFields,
        fieldDiffs: diff.fieldDiffs,
        externalSource: toExternalAuditSource(savedProduct.externalMetadataSource),
        timestamp: nowIso,
      },
      adminSession.user
    );

    return {
      ok: true,
      product: savedProduct,
      changedFields,
      fieldDiffs: diff.fieldDiffs,
      auditEntry: auditResult.entry,
      auditRecorded: auditResult.ok,
    };
  } catch (err) {
    const classified = classifyPersistenceError(err);
    return {
      ok: false,
      ...classified,
    };
  } finally {
    inFlightProductLocks.delete(lockKey);
  }
}

export async function persistProductUpdate(
  params: {
    productId: string;
    baseProduct: Product;
    updates: UpdateProductInput;
    action?: Exclude<CatalogAuditAction, 'create'>;
    existingProducts?: readonly Product[];
  },
  deps: ProductPersistenceDeps = createDefaultProductPersistenceDeps()
): Promise<PersistProductResult> {
  const adminSession = await requireVerifiedAdminSession(deps);
  if (!adminSession.ok) {
    return adminSession.result;
  }

  const cleanId = normalizeFirestoreProductId(params.productId);
  if (!cleanId || cleanId !== params.baseProduct.id) {
    return {
      ok: false,
      errorCode: 'IMMUTABLE_PRODUCT_ID_VIOLATION',
      retryable: false,
      messageEn: 'Product ID cannot be modified during catalog updates.',
    };
  }

  const lockKey = `update:${cleanId}`;
  if (inFlightProductLocks.has(lockKey)) {
    return {
      ok: false,
      errorCode: 'DUPLICATE_IN_FLIGHT',
      retryable: false,
      messageEn: 'An update for this product is already in progress. Please wait.',
    };
  }
  inFlightProductLocks.add(lockKey);

  try {
    const existingDoc = await deps.getProductDoc(cleanId);
    const baseline: Product =
      existingDoc.exists && existingDoc.data
        ? sanitizeAppProduct({
            ...sanitizeAppProduct(params.baseProduct),
            ...mapDocToProduct(existingDoc.id, existingDoc.data),
            id: cleanId,
          })
        : sanitizeAppProduct({ ...params.baseProduct, id: cleanId });

    const isBulkObf = params.action === 'bulk_obf_enrichment';
    const nextUpdates: Partial<Product> = {};

    if (isBulkObf) {
      // Bulk OBF enrichment strictly restricts writable keys and NEVER alters ID, category, pricing, or inventory fields.
      if (typeof params.updates.name === 'string' && params.updates.name.trim()) {
        nextUpdates.name = params.updates.name.trim();
      }
      if (typeof params.updates.nameAr === 'string' && params.updates.nameAr.trim()) {
        nextUpdates.nameAr = params.updates.nameAr.trim();
      }
      if (typeof params.updates.brand === 'string' && params.updates.brand.trim()) {
        nextUpdates.brand = params.updates.brand.trim();
      }
      if (typeof params.updates.size === 'string' && params.updates.size.trim()) {
        nextUpdates.size = params.updates.size.trim();
      }
      if (typeof params.updates.imageUrl === 'string' && params.updates.imageUrl.trim()) {
        const cleanImg = sanitizeImageUrl(params.updates.imageUrl);
        if (!cleanImg) {
          return {
            ok: false,
            errorCode: 'INVALID_IMAGE_URL',
            retryable: false,
            messageEn: 'External image URL failed ZAWQ sanitization checks.',
          };
        }
        nextUpdates.imageUrl = cleanImg;
      }
      if (Array.isArray(params.updates.ingredients)) {
        nextUpdates.ingredients = params.updates.ingredients.map((s) => s.trim()).filter(Boolean);
      }
      if ('barcode' in params.updates && params.updates.barcode) {
        const barcodeFields = normalizeProductBarcodeFields(params.updates.barcode);
        if (barcodeFields.normalizedBarcode) {
          nextUpdates.barcode = barcodeFields.barcode;
          nextUpdates.gtinType = barcodeFields.gtinType;
          nextUpdates.normalizedBarcode = barcodeFields.normalizedBarcode;
        }
      }
      if (params.updates.externalMetadataSource !== undefined) {
        nextUpdates.externalMetadataSource = sanitizeExternalMetadataSource(
          params.updates.externalMetadataSource
        );
      }
    } else {
      const mergedName =
        params.updates.name !== undefined ? params.updates.name : baseline.name;
      const mergedBrand =
        params.updates.brand !== undefined ? params.updates.brand : baseline.brand;
      const mergedCategory =
        params.updates.category !== undefined ? params.updates.category : baseline.category;
      const mergedBarcode =
        'barcode' in params.updates ? params.updates.barcode : baseline.barcode;
      const mergedImg =
        params.updates.imageUrl !== undefined ? params.updates.imageUrl : baseline.imageUrl;
      const mergedUrl =
        params.updates.amazonUrl !== undefined ? params.updates.amazonUrl : baseline.amazonUrl;
      const mergedPrice =
        params.updates.priceEgp !== undefined ? params.updates.priceEgp : baseline.priceEgp;
      const mergedSamplePrice =
        params.updates.samplePriceEgp !== undefined
          ? params.updates.samplePriceEgp
          : baseline.samplePriceEgp;
      const mergedPriceVerified =
        params.updates.priceVerified !== undefined
          ? params.updates.priceVerified
          : baseline.priceVerified;
      const mergedPriceSource =
        params.updates.priceSource !== undefined
          ? params.updates.priceSource
          : baseline.priceSource;

      const barcodeChanged =
        'barcode' in params.updates &&
        (params.updates.barcode || '').trim() !== (baseline.barcode || '').trim();

      const validation = validateProductFieldsForCreateOrEdit({
        name: mergedName,
        brand: mergedBrand,
        category: mergedCategory,
        barcode: barcodeChanged ? mergedBarcode : undefined,
        imageUrl: mergedImg,
        amazonUrl: mergedUrl,
        priceEgp: mergedPrice,
        samplePriceEgp: mergedSamplePrice,
        priceVerified: mergedPriceVerified,
        priceSource: mergedPriceSource,
      });

      if (!validation.ok) {
        return {
          ok: false,
          errorCode: 'INVALID_INPUT',
          retryable: false,
          messageEn: validation.messageEn,
        };
      }

      Object.assign(nextUpdates, params.updates);
      if ('barcode' in params.updates) {
        const barcodeFields = normalizeProductBarcodeFields(params.updates.barcode || undefined);
        nextUpdates.barcode = barcodeFields.barcode;
        nextUpdates.gtinType = barcodeFields.gtinType;
        nextUpdates.normalizedBarcode = barcodeFields.normalizedBarcode;
      }
      if ('externalMetadataSource' in params.updates) {
        nextUpdates.externalMetadataSource = sanitizeExternalMetadataSource(
          params.updates.externalMetadataSource
        );
      }
    }

    const checkProducts = params.existingProducts ?? deps.getStoreProducts();
    const targetBarcode =
      nextUpdates.normalizedBarcode ?? nextUpdates.barcode ?? baseline.normalizedBarcode ?? baseline.barcode;
    if (targetBarcode && (isBulkObf || 'barcode' in nextUpdates)) {
      const conflicts = findBarcodeConflicts(checkProducts, targetBarcode, cleanId);
      if (conflicts.length > 0) {
        return {
          ok: false,
          errorCode: 'BARCODE_CONFLICT',
          retryable: false,
          messageEn: `Barcode ${conflicts[0].normalizedBarcode} conflicts with existing product "${conflicts[0].brand} — ${conflicts[0].name}" (${conflicts[0].id}).`,
        };
      }
    }

    const nowIso = new Date((deps.now ?? Date.now)()).toISOString();
    const resolvedImageUrl =
      nextUpdates.imageUrl !== undefined
        ? sanitizeImageUrl(nextUpdates.imageUrl)
        : baseline.imageUrl;
    const imageChanged =
      nextUpdates.imageUrl !== undefined && resolvedImageUrl !== baseline.imageUrl;
    const nextGalleryUrls = imageChanged
      ? !Array.isArray(baseline.galleryUrls) ||
        baseline.galleryUrls.length <= 1 ||
        (baseline.galleryUrls.length === 1 && baseline.galleryUrls[0] === baseline.imageUrl)
        ? resolvedImageUrl
          ? [resolvedImageUrl]
          : []
        : [
            ...(resolvedImageUrl ? [resolvedImageUrl] : []),
            ...baseline.galleryUrls.filter((u) => u && u !== resolvedImageUrl),
          ]
      : baseline.galleryUrls;

    const mergedProduct: Product = sanitizeAppProduct({
      ...baseline,
      ...nextUpdates,
      ...(imageChanged ? { imageUrl: resolvedImageUrl, galleryUrls: nextGalleryUrls } : {}),
      id: cleanId,
      lastUpdatedAt: nowIso,
    });

    const diff = computeProductFieldDiffs(baseline, mergedProduct);
    const firestorePayload = buildFirestoreProductPayload(mergedProduct);
    await deps.writeProductDoc(cleanId, firestorePayload);

    // Update local store ONLY after Firestore write completes
    const savedProduct = deps.upsertStoreProduct(mergedProduct);
    const changedFields = diff.changedFields.length > 0 ? diff.changedFields : ['lastUpdatedAt'];

    const auditResult = await deps.recordAuditLog(
      {
        action: params.action ?? 'update',
        productId: savedProduct.id,
        productName: savedProduct.name,
        changedFields,
        fieldDiffs: diff.fieldDiffs,
        externalSource: toExternalAuditSource(savedProduct.externalMetadataSource),
        timestamp: nowIso,
      },
      adminSession.user
    );

    return {
      ok: true,
      product: savedProduct,
      changedFields,
      fieldDiffs: diff.fieldDiffs,
      auditEntry: auditResult.entry,
      auditRecorded: auditResult.ok,
    };
  } catch (err) {
    const classified = classifyPersistenceError(err);
    return {
      ok: false,
      ...classified,
    };
  } finally {
    inFlightProductLocks.delete(lockKey);
  }
}

export async function applyApprovedBulkObfFields(
  params: {
    existingProduct: Product;
    approvedPatch: BulkObfApprovedPatch;
    existingProducts?: readonly Product[];
  },
  deps: ProductPersistenceDeps = createDefaultProductPersistenceDeps()
): Promise<PersistProductResult> {
  const updates: UpdateProductInput = {
    externalMetadataSource: params.approvedPatch.externalMetadataSource,
  };

  if (params.approvedPatch.productName) {
    updates.name = params.approvedPatch.productName;
  }
  if (params.approvedPatch.productNameAr) {
    updates.nameAr = params.approvedPatch.productNameAr;
  }
  if (params.approvedPatch.brand) {
    updates.brand = params.approvedPatch.brand;
  }
  if (params.approvedPatch.quantity) {
    updates.size = params.approvedPatch.quantity;
  }
  if (params.approvedPatch.imageUrl) {
    updates.imageUrl = params.approvedPatch.imageUrl;
  }
  if (Array.isArray(params.approvedPatch.ingredients) && params.approvedPatch.ingredients.length > 0) {
    updates.ingredients = params.approvedPatch.ingredients;
  }

  return persistProductUpdate(
    {
      productId: params.existingProduct.id,
      baseProduct: params.existingProduct,
      updates,
      action: 'bulk_obf_enrichment',
      existingProducts: params.existingProducts,
    },
    deps
  );
}

export async function fetchCatalogAuditEntries(
  deps: Pick<ProductPersistenceDeps, 'getCurrentUser' | 'fetchImpl'> = {
    getCurrentUser: () => auth.currentUser,
  },
  limit = 50
): Promise<{
  ok: boolean;
  entries: CatalogAuditEntry[];
  errorCode?: string;
  messageEn?: string;
}> {
  const user = deps.getCurrentUser();
  if (!user || user.isAnonymous || typeof user.getIdToken !== 'function') {
    return { ok: false, entries: [], errorCode: 'AUTH_REQUIRED', messageEn: 'Sign in required.' };
  }

  try {
    const token = await user.getIdToken(false);
    if (!token) {
      return { ok: false, entries: [], errorCode: 'AUTH_REQUIRED', messageEn: 'Token unavailable.' };
    }
    const fetcher = deps.fetchImpl ?? fetch;
    const res = await fetcher(`/api/admin/catalog/audit-log?limit=${encodeURIComponent(String(limit))}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    const body = (await res.json()) as {
      entries?: CatalogAuditEntry[];
      error?: string;
      messageEn?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        entries: [],
        errorCode: body.error || 'AUDIT_FETCH_FAILED',
        messageEn: body.messageEn || 'Failed to load catalog audit log.',
      };
    }
    return { ok: true, entries: Array.isArray(body.entries) ? body.entries : [] };
  } catch {
    return {
      ok: false,
      entries: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Could not reach catalog audit log endpoint.',
    };
  }
}
