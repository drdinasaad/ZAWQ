export type RankTier = 'favorite' | 'recommend' | 'maybe' | 'skip';

export type ProductStatus = RankTier | 'wishlist' | 'unranked';

export type Category = 'Skincare' | 'Makeup' | 'Haircare' | 'Fragrance' | 'Bodycare' | 'Tools';

export type SkinType = 'All' | 'Oily' | 'Dry' | 'Combination' | 'Sensitive' | 'Normal';

export type PriceRange = 'all' | 'under-200' | '200-500' | '500-1000' | '1000-2000' | 'above-2000';

export interface Product {
  id: string;
  name: string;
  nameAr?: string;
  brand: string;
  category: Category;
  skinTypes: SkinType[];
  size: string;
  sampleSize?: string | null;
  priceEgp?: number | null;
  samplePriceEgp?: number | null;
  rating?: number | null;
  reviewsCount?: number | null;
  imageUrl: string;
  galleryUrls?: string[];
  isVegan: boolean;
  isCrueltyFree: boolean;
  inStock?: boolean | null;
  storesCount?: number | null;
  description: string;
  descriptionAr?: string;
  benefits: { title: string; subtitle: string; icon: string }[];
  ingredients: string[];
  amazonUrl?: string;
  sourceType?: 'trends' | 'vloggers' | 'editors' | 'community';
  barcode?: string;
  texture?: string;
  fragranceProfile?: string;
  priceSource?: string | null;
  priceType?: 'estimated' | 'verified_merchant';
  priceVerified?: boolean;
  lastVerifiedAt?: string | null;
  lastUpdatedAt?: string;
  availabilityStatus?: 'in_stock' | 'out_of_stock' | 'unavailable';
  sourceSeller?: string;
  claims?: string[];
  limitations?: string[];
}

/**
 * Future verified merchant offer data model (Phase 1.7E classification type only;
 * no live product_offers collection or merchant feed is active yet).
 */
export interface VerifiedMerchantOffer {
  productId: string;
  merchant: string;
  productUrl: string;
  currency: string;
  price: number;
  source: string;
  verifiedAt: string;
  inStock?: boolean;
  affiliateVerified?: boolean;
}

export interface UserRankRecord {
  productId: string;
  status: ProductStatus;
  updatedAt: string;
  notes?: string;
}

export interface FilterState {
  category: string;
  skinType: string;
  brand: string;
  priceRange: PriceRange;
  searchQuery: string;
}

export interface UserProfile {
  uid?: string;
  name: string;
  email: string;
  points: number;
  isGuest: boolean;
  emailVerified?: boolean;
  joinedDate: string;
  redeemedVouchers: { code: string; discountEgp: number; date: string }[];
  username?: string;
  bio?: string;
  avatarUrl?: string;
  isLibraryPublic?: boolean;
  shareWishlist?: boolean;
  shareShelves?: boolean;
}

export interface SharedLibraryProfile {
  ownerUid?: string;
  username: string;
  displayName: string;
  bio?: string;
  avatarUrl?: string;
  isPublic: boolean;
  shareWishlist: boolean;
  shareShelves: boolean;
  ranks: Record<string, ProductStatus>;
  shelves?: Array<{
    id: string;
    name: string;
    description: string;
    coverImage: string;
    productIds: string[];
    createdAt: string;
  }>;
  updatedAt: string;
  ecoPoints?: number;
}

export interface CartItemRecord {
  productId: string;
  quantity: number;
  addedAt: string;
}

export interface ResolvedCartItem {
  productId: string;
  quantity: number;
  product: Product | null;
  eligible: boolean;
  reasonCode?: string;
  reasonEn?: string;
  reasonAr?: string;
  unitPriceEgp: number | null;
  lineTotalEgp: number | null;
}

export interface CodShippingConfig {
  shippingFeeEgp: number;
  codEnabled: boolean;
  source: 'firestore' | 'env' | 'default_courier';
  freeShippingThresholdEgp: number | null;
  updatedAt?: string;
}

export interface CodCustomerShippingInfo {
  fullName: string;
  phone: string;
  phoneE164: string;
  governorateId: string;
  governorateEn: string;
  governorateAr: string;
  city: string;
  addressLine: string;
  notes?: string;
}

export interface CodOrderItemSnapshot {
  productId: string;
  productName: string;
  productNameAr?: string;
  brand: string;
  size: string;
  imageUrl: string;
  quantity: number;
  unitPriceEgp: number;
  lineTotalEgp: number;
  priceSource: string;
}

export interface CodOrderStatusHistoryEntry {
  status: import('../shared/orderConstants').CodOrderStatus;
  timestamp: string;
  note?: string;
  actorUid: string | null;
}

export interface CodOrder {
  id: string;
  orderNumber: string;
  customerUid: string | null;
  customerType: 'authenticated' | 'guest';
  paymentMethod: 'cash_on_delivery';
  status: import('../shared/orderConstants').CodOrderStatus;
  items: CodOrderItemSnapshot[];
  subtotalEgp: number;
  shippingFeeEgp: number;
  totalEgp: number;
  customer: CodCustomerShippingInfo;
  trackingNumber?: string | null;
  statusHistory: CodOrderStatusHistoryEntry[];
  notificationStatus: 'not_configured' | 'sent' | 'failed';
  createdAt: string;
  updatedAt: string;
}

