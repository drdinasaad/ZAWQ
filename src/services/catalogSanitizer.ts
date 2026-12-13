import { Category, Product, SkinType } from '../types';
import {
  normalizeProductBarcodeFields,
  sanitizeExternalMetadataSource,
} from '../shared/barcodeUtils';

export interface RawCatalogProductRecord {
  id?: string;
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

export type MerchantUrlClassification =
  | 'empty'
  | 'invalid'
  | 'placeholder'
  | 'dummy'
  | 'search_url'
  | 'merchant_product'
  | 'verified_affiliate';

const BLOCKED_PLACEHOLDER_HOSTS = new Set([
  'example.com',
  'www.example.com',
  'example.org',
  'www.example.org',
  'example.net',
  'www.example.net',
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  'placehold.co',
  'via.placeholder.com',
  'placeholder.com',
  'www.placeholder.com',
]);

const DUMMY_MERCHANT_PATH_PATTERNS: RegExp[] = [
  /^\/dp\/b08xyz\/?$/i,
  /^\/dp\/fake[^/]*\/?$/i,
  /^\/dp\/test[^/]*\/?$/i,
  /^\/dp\/0+\/?$/i,
  /^\/egypt-en\/serum\/?$/i,
  /^\/product\/?$/i,
  /^\/product\/test[^/]*\/?$/i,
];

export function slugify(text: string): string {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function inferSkinTypes(category: string, name: string): SkinType[] {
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

export function isVerifiedExternalUrl(url: unknown, maxLength: number = 600): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > maxLength) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('/placeholder') ||
    lower.includes('placehold.co') ||
    lower.endsWith('placeholder') ||
    lower.includes('example.com') ||
    lower.includes('example.org') ||
    lower.includes('example.net')
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== 'https:' || !host || !host.includes('.')) return false;
    if (BLOCKED_PLACEHOLDER_HOSTS.has(host)) return false;
    return true;
  } catch {
    return false;
  }
}

export function classifyMerchantUrl(
  url: unknown,
  options?: { verifiedAffiliate?: boolean }
): MerchantUrlClassification {
  if (typeof url !== 'string' || !url.trim()) {
    return 'empty';
  }
  const trimmed = url.trim();
  if (trimmed.length > 600) {
    return 'invalid';
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'invalid';
  }

  if (parsed.protocol !== 'https:' || !parsed.hostname || !parsed.hostname.includes('.')) {
    return 'invalid';
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();
  const fullLower = trimmed.toLowerCase();

  if (
    fullLower.includes('/placeholder') ||
    fullLower.includes('placehold.co') ||
    fullLower.includes('placeholder.') ||
    pathname.endsWith('placeholder') ||
    host === 'placehold.co' ||
    host === 'via.placeholder.com'
  ) {
    return 'placeholder';
  }

  if (
    BLOCKED_PLACEHOLDER_HOSTS.has(host) ||
    host.endsWith('.example.com') ||
    DUMMY_MERCHANT_PATH_PATTERNS.some((pattern) => pattern.test(pathname))
  ) {
    return 'dummy';
  }

  // Generic store search URLs must never be treated as verified product pages or affiliate links
  const isAmazonHost = host === 'amazon.eg' || host === 'www.amazon.eg' || host.endsWith('.amazon.eg') || host.includes('amazon.');
  if (
    isAmazonHost &&
    (pathname === '/s' ||
      pathname.startsWith('/s/') ||
      pathname.startsWith('/gp/search') ||
      parsed.searchParams.has('k') ||
      parsed.searchParams.has('field-keywords'))
  ) {
    return 'search_url';
  }

  const isNoonHost = host === 'noon.com' || host.endsWith('.noon.com');
  if (isNoonHost && (pathname.includes('/search') || parsed.searchParams.has('q'))) {
    return 'search_url';
  }

  if (options?.verifiedAffiliate === true) {
    return 'verified_affiliate';
  }

  return 'merchant_product';
}

export function sanitizeMerchantUrl(url: unknown): string | undefined {
  const status = classifyMerchantUrl(url);
  if (status === 'merchant_product' || status === 'verified_affiliate') {
    return (url as string).trim();
  }
  return undefined;
}

export function isVerifiedAffiliateUrl(
  productOrUrl: string | (Pick<Product, 'amazonUrl'> & { affiliateVerified?: boolean }) | null | undefined
): boolean {
  if (!productOrUrl) return false;
  if (typeof productOrUrl === 'string') {
    return false;
  }
  if (productOrUrl.affiliateVerified !== true) {
    return false;
  }
  const cleanUrl = sanitizeMerchantUrl(productOrUrl.amazonUrl);
  return Boolean(cleanUrl);
}

const MISSING_LOCAL_ASSET_PATHS = new Set([
  '/src/assets/images/moisturizer_cream_jar_1792766388410.jpg',
  '/assets/images/moisturizer_cream_jar_1792766388410.jpg',
]);

const LOCAL_STORAGE_EMULATOR_OBJECT_PATH_REGEX = /^\/v0\/b\/[a-zA-Z0-9._-]+\/o\/.+/;

export function isEmulatorLoopbackRuntime(): boolean {
  if (typeof window !== 'undefined') {
    const host = window.location?.hostname?.toLowerCase() || '';
    return host === '127.0.0.1' || host === 'localhost';
  }
  return Boolean(
    typeof process !== 'undefined' && process.env?.FIREBASE_STORAGE_EMULATOR_HOST?.trim()
  );
}

export function isLocalFirebaseStorageEmulatorUrl(
  url: unknown,
  maxLength: number = 1000
): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > maxLength) return false;
  if (!isEmulatorLoopbackRuntime()) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'http:' &&
      (host === '127.0.0.1' || host === 'localhost') &&
      parsed.port === '9199' &&
      LOCAL_STORAGE_EMULATOR_OBJECT_PATH_REGEX.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

export function sanitizeImageUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/images/')) {
    if (trimmed.toLowerCase().includes('placeholder')) return '';
    const normalized = `/assets/images/${trimmed.slice('/src/assets/images/'.length)}`;
    if (MISSING_LOCAL_ASSET_PATHS.has(trimmed) || MISSING_LOCAL_ASSET_PATHS.has(normalized)) {
      return '';
    }
    return normalized;
  }
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) {
    if (trimmed.toLowerCase().includes('placeholder')) return '';
    if (MISSING_LOCAL_ASSET_PATHS.has(trimmed)) return '';
    return trimmed;
  }
  if (isVerifiedExternalUrl(trimmed, 1000)) {
    return trimmed;
  }
  if (isLocalFirebaseStorageEmulatorUrl(trimmed, 1000)) {
    return trimmed;
  }
  return '';
}

export function hasVerifiedStockSource(
  product: Pick<Product, 'inStock' | 'availabilityStatus' | 'sourceSeller'> | null | undefined
): boolean {
  if (!product) return false;
  const inStockClaim = product.availabilityStatus === 'in_stock' || product.inStock === true;
  const hasSeller = typeof product.sourceSeller === 'string' && product.sourceSeller.trim().length > 0;
  return inStockClaim && hasSeller;
}

export function hasVerifiedRating(product: Pick<Product, 'rating'> | null | undefined): boolean {
  return Boolean(
    product &&
      typeof product.rating === 'number' &&
      Number.isFinite(product.rating) &&
      product.rating > 0 &&
      product.rating <= 5
  );
}

export function hasVerifiedReviewsCount(
  product: Pick<Product, 'reviewsCount'> | null | undefined
): boolean {
  return Boolean(
    product &&
      typeof product.reviewsCount === 'number' &&
      Number.isFinite(product.reviewsCount) &&
      product.reviewsCount > 0
  );
}

const VALID_CATEGORIES = new Set<Category>([
  'Skincare',
  'Makeup',
  'Haircare',
  'Fragrance',
  'Bodycare',
  'Tools',
]);

export interface CatalogPriceClassification {
  priceType: 'estimated' | 'verified_merchant';
  priceVerified: boolean;
  priceSource: string | null;
  lastVerifiedAt: string | null;
}

export function classifyCatalogProductPrice(
  product: Pick<Product, 'priceVerified' | 'priceSource' | 'lastVerifiedAt'> | null | undefined
): CatalogPriceClassification {
  const hasVerifiedFlag = product?.priceVerified === true;
  const hasVerifiedSource =
    typeof product?.priceSource === 'string' &&
    product.priceSource.trim().length > 0 &&
    !product.priceSource.toLowerCase().includes('placeholder');

  if (hasVerifiedFlag && hasVerifiedSource) {
    return {
      priceType: 'verified_merchant',
      priceVerified: true,
      priceSource: product!.priceSource!.trim(),
      lastVerifiedAt:
        typeof product?.lastVerifiedAt === 'string' && product.lastVerifiedAt.trim()
          ? product.lastVerifiedAt.trim()
          : null,
    };
  }

  return {
    priceType: 'estimated',
    priceVerified: false,
    priceSource: null,
    lastVerifiedAt: null,
  };
}

export function sanitizeAppProduct(product: Product): Product {
  const cleanImage = sanitizeImageUrl(product.imageUrl);
  const cleanGallery = Array.isArray(product.galleryUrls)
    ? product.galleryUrls.map((u) => sanitizeImageUrl(u)).filter((u): u is string => Boolean(u))
    : [];
  const priceClassification = classifyCatalogProductPrice(product);
  const barcodeFields = normalizeProductBarcodeFields(
    product.barcode,
    product.gtinType,
    product.normalizedBarcode
  );
  const hasAnyBarcodeField =
    product.barcode !== undefined ||
    product.gtinType !== undefined ||
    product.normalizedBarcode !== undefined;
  const externalMeta =
    product.externalMetadataSource !== undefined
      ? sanitizeExternalMetadataSource(product.externalMetadataSource)
      : undefined;

  return {
    ...product,
    imageUrl: cleanImage,
    galleryUrls: cleanGallery.length > 0 ? cleanGallery : cleanImage ? [cleanImage] : [],
    sampleSize: typeof product.sampleSize === 'string' && product.sampleSize.trim() ? product.sampleSize.trim() : null,
    priceEgp: typeof product.priceEgp === 'number' && Number.isFinite(product.priceEgp) && product.priceEgp > 0 ? product.priceEgp : null,
    samplePriceEgp:
      typeof product.samplePriceEgp === 'number' && Number.isFinite(product.samplePriceEgp) && product.samplePriceEgp > 0
        ? product.samplePriceEgp
        : null,
    ...priceClassification,
    rating:
      typeof product.rating === 'number' && Number.isFinite(product.rating) && product.rating > 0 && product.rating <= 5
        ? product.rating
        : null,
    reviewsCount:
      typeof product.reviewsCount === 'number' && Number.isFinite(product.reviewsCount) && product.reviewsCount > 0
        ? product.reviewsCount
        : null,
    amazonUrl: sanitizeMerchantUrl(product.amazonUrl),
    ...(hasAnyBarcodeField
      ? {
          barcode: barcodeFields.barcode,
          gtinType: barcodeFields.gtinType,
          normalizedBarcode: barcodeFields.normalizedBarcode,
        }
      : {}),
    ...(externalMeta !== undefined ? { externalMetadataSource: externalMeta } : {}),
  };
}

export function mapRawCatalogRecordToAppProduct(item: RawCatalogProductRecord, index: number): Product {
  const brandName = typeof item.brand_name === 'string' && item.brand_name.trim() ? item.brand_name.trim() : 'Unknown Brand';
  const productName =
    typeof item.product_name === 'string' && item.product_name.trim()
      ? item.product_name.trim()
      : `Beauty Product ${index + 1}`;
  const explicitId = typeof item.id === 'string' ? item.id.trim() : '';
  const id = explicitId || `${slugify(brandName)}-${slugify(productName)}` || `prod-${index + 1}`;

  const fullPrice =
    typeof item.full_price_egp === 'number' && Number.isFinite(item.full_price_egp) && item.full_price_egp > 0
      ? item.full_price_egp
      : null;
  const samplePrice =
    typeof item.sample_price_egp === 'number' && Number.isFinite(item.sample_price_egp) && item.sample_price_egp > 0
      ? item.sample_price_egp
      : null;

  const rawCategory = typeof item.category === 'string' ? (item.category.trim() as Category) : 'Skincare';
  const category: Category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'Skincare';
  const imageUrl = sanitizeImageUrl(item.image_url);

  return {
    id,
    name: productName,
    brand: brandName,
    category,
    skinTypes: inferSkinTypes(category, productName),
    size: typeof item.size === 'string' ? item.size.trim() : '',
    sampleSize: null,
    priceEgp: fullPrice,
    samplePriceEgp: samplePrice,
    priceType: 'estimated',
    priceVerified: false,
    priceSource: null,
    lastVerifiedAt: null,
    rating: null,
    reviewsCount: null,
    imageUrl,
    galleryUrls: imageUrl ? [imageUrl] : [],
    isVegan: Boolean(item.is_vegan),
    isCrueltyFree: Boolean(item.is_cruelty_free),
    inStock: null,
    availabilityStatus: 'unavailable',
    storesCount: null,
    description: '',
    benefits: [],
    ingredients: [],
    amazonUrl: sanitizeMerchantUrl(item.affiliate_amazon),
    sourceType: 'trends',
  };
}

export function buildTrustedCatalogFromSources(
  initialProducts: Product[],
  rawJsonRecords: RawCatalogProductRecord[]
): Product[] {
  const map = new Map<string, Product>();

  for (const initial of initialProducts) {
    map.set(initial.id, sanitizeAppProduct(initial));
  }

  rawJsonRecords.forEach((item, index) => {
    const productName = typeof item.product_name === 'string' ? item.product_name.trim() : '';
    if (!productName) return;
    const mapped = mapRawCatalogRecordToAppProduct(item, index);
    if (!mapped.id || map.has(mapped.id)) return;
    map.set(mapped.id, mapped);
  });

  return Array.from(map.values());
}
