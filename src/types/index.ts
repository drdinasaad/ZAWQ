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
  gtinType?: 'GTIN-8' | 'UPC-A' | 'EAN-13' | 'GTIN-14' | null;
  normalizedBarcode?: string | null;
  externalMetadataSource?: {
    provider: string;
    externalId?: string;
    attribution?: string;
    syncedAt?: string;
  } | null;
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
  availableUnits?: number | null;
  verifiedBatchStock?: boolean;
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
  inventoryReservationIds?: string[];
  inventoryStatus?:
    | 'untracked_legacy'
    | 'reserved'
    | 'dispatched'
    | 'released'
    | 'returned_quarantined';
  createdAt: string;
  updatedAt: string;
}

export type SupplierVerificationStatus =
  | 'unverified'
  | 'pending_review'
  | 'verified'
  | 'rejected'
  | 'inactive';

export type SupplierType =
  | 'brand_official'
  | 'authorized_distributor'
  | 'pharmacy_wholesaler'
  | 'importer'
  | 'other';

export interface SupplierDocumentRef {
  id: string;
  title: string;
  referenceNumber?: string;
  url?: string;
  notes?: string;
  uploadedAt: string;
  uploadedBy?: string;
}

export interface Supplier {
  id: string;
  name: string;
  businessName: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  supplierType: SupplierType;
  verificationStatus: SupplierVerificationStatus;
  verificationNotes?: string;
  documents: SupplierDocumentRef[];
  isActive: boolean;
  verifiedAt?: string | null;
  verifiedBy?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type InventoryBatchStatus =
  | 'pending_inspection'
  | 'available'
  | 'quarantined'
  | 'expired'
  | 'depleted'
  | 'rejected';

export type InventoryInspectionStatus = 'pending' | 'approved' | 'rejected';

export interface InventoryBatch {
  id: string;
  productId: string;
  supplierId: string;
  supplierNameSnapshot?: string;
  supplierInvoiceReference: string;
  batchNumber: string;
  manufactureDate?: string | null;
  expiryDate?: string | null;
  quantityReceived: number;
  quantityAvailable: number;
  quantityReserved: number;
  quantityDispatched: number;
  quantityQuarantined: number;
  purchaseCostEgp: number;
  status: InventoryBatchStatus;
  inspectionStatus: InventoryInspectionStatus;
  inspectionNotes?: string;
  verificationEvidence?: string;
  inspectedAt?: string | null;
  inspectedBy?: string | null;
  receivedAt: string;
  receivedBy: string;
  createdAt: string;
  updatedAt: string;
}

export type InventoryMovementType =
  | 'stock_received'
  | 'stock_reserved'
  | 'stock_released'
  | 'stock_dispatched'
  | 'stock_adjusted'
  | 'stock_returned'
  | 'stock_quarantined'
  | 'stock_rejected';

export interface InventoryMovement {
  id: string;
  batchId: string;
  productId: string;
  orderId?: string | null;
  returnInspectionId?: string | null;
  movementType: InventoryMovementType;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  reason: string;
  performedBy: string;
  createdAt: string;
}

export type InventoryReservationStatus = 'active' | 'released' | 'consumed' | 'expired';

export interface InventoryReservation {
  id: string;
  orderId: string;
  productId: string;
  batchId: string;
  quantity: number;
  status: InventoryReservationStatus;
  reservedAt: string;
  expiresAt: string;
  releasedAt?: string | null;
  dispatchedAt?: string | null;
  releaseReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ReturnInspectionStatus =
  | 'returned'
  | 'pending_inspection'
  | 'approved_for_restock'
  | 'quarantined'
  | 'rejected';

export interface ReturnInspectionRecord {
  id: string;
  orderId: string;
  productId: string;
  batchId: string;
  quantity: number;
  status: ReturnInspectionStatus;
  reason: string;
  inspectionNotes?: string;
  inspectedBy?: string | null;
  inspectedAt?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicProductInventorySummary {
  productId: string;
  availableUnits: number;
  hasVerifiedStock: boolean;
  nearestExpiryDate?: string | null;
}


