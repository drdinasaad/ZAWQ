import type {
  InventoryBatch,
  InventoryBatchStatus,
  InventoryInspectionStatus,
  InventoryMovementType,
  InventoryReservationStatus,
  ReturnInspectionStatus,
  Supplier,
  SupplierType,
  SupplierVerificationStatus,
} from '../types';

export const SUPPLIER_VERIFICATION_STATUSES: readonly SupplierVerificationStatus[] = [
  'unverified',
  'pending_review',
  'verified',
  'rejected',
  'inactive',
] as const;

export const SUPPLIER_VERIFICATION_STATUS_SET = new Set<string>(
  SUPPLIER_VERIFICATION_STATUSES
);

export const SUPPLIER_TYPES: readonly SupplierType[] = [
  'brand_official',
  'authorized_distributor',
  'pharmacy_wholesaler',
  'importer',
  'other',
] as const;

export const SUPPLIER_TYPE_SET = new Set<string>(SUPPLIER_TYPES);

export const ALLOWED_SUPPLIER_VERIFICATION_TRANSITIONS: Record<
  SupplierVerificationStatus,
  readonly SupplierVerificationStatus[]
> = {
  unverified: ['pending_review', 'verified', 'rejected', 'inactive'],
  pending_review: ['verified', 'rejected', 'inactive', 'unverified'],
  verified: ['inactive', 'pending_review', 'rejected'],
  rejected: ['pending_review', 'unverified', 'inactive'],
  inactive: ['pending_review', 'unverified'],
};

export const INVENTORY_BATCH_STATUSES: readonly InventoryBatchStatus[] = [
  'pending_inspection',
  'available',
  'quarantined',
  'expired',
  'depleted',
  'rejected',
] as const;

export const INVENTORY_BATCH_STATUS_SET = new Set<string>(INVENTORY_BATCH_STATUSES);

export const INVENTORY_INSPECTION_STATUSES: readonly InventoryInspectionStatus[] = [
  'pending',
  'approved',
  'rejected',
] as const;

export const INVENTORY_INSPECTION_STATUS_SET = new Set<string>(
  INVENTORY_INSPECTION_STATUSES
);

export const INVENTORY_MOVEMENT_TYPES: readonly InventoryMovementType[] = [
  'stock_received',
  'stock_reserved',
  'stock_released',
  'stock_dispatched',
  'stock_adjusted',
  'stock_returned',
  'stock_quarantined',
  'stock_rejected',
] as const;

export const INVENTORY_MOVEMENT_TYPE_SET = new Set<string>(INVENTORY_MOVEMENT_TYPES);

export const INVENTORY_RESERVATION_STATUSES: readonly InventoryReservationStatus[] = [
  'active',
  'released',
  'consumed',
  'expired',
] as const;

export const INVENTORY_RESERVATION_STATUS_SET = new Set<string>(
  INVENTORY_RESERVATION_STATUSES
);

export const RETURN_INSPECTION_STATUSES: readonly ReturnInspectionStatus[] = [
  'returned',
  'pending_inspection',
  'approved_for_restock',
  'quarantined',
  'rejected',
] as const;

export const RETURN_INSPECTION_STATUS_SET = new Set<string>(
  RETURN_INSPECTION_STATUSES
);

export const ALLOWED_RETURN_INSPECTION_TRANSITIONS: Record<
  ReturnInspectionStatus,
  readonly ReturnInspectionStatus[]
> = {
  returned: ['pending_inspection', 'approved_for_restock', 'quarantined', 'rejected'],
  pending_inspection: ['approved_for_restock', 'quarantined', 'rejected'],
  approved_for_restock: [],
  quarantined: ['pending_inspection', 'rejected'],
  rejected: [],
};

export const DEFAULT_RESERVATION_TTL_HOURS = 48;
export const EXPIRING_SOON_DAYS = 60;
export const LOW_STOCK_THRESHOLD_UNITS = 5;

const ISO_DATE_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}/;

export function parseExpiryDateEndOfDayMs(expiryDate?: string | null): number | null {
  if (typeof expiryDate !== 'string') return null;
  const trimmed = expiryDate.trim();
  if (!trimmed) return null;
  if (ISO_DATE_PREFIX_REGEX.test(trimmed) && trimmed.length === 10) {
    const ms = Date.parse(`${trimmed}T23:59:59.999Z`);
    return Number.isFinite(ms) ? ms : null;
  }
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

export function isBatchExpired(
  expiryDate: string | null | undefined,
  referenceDate: Date = new Date()
): boolean {
  const expiryMs = parseExpiryDateEndOfDayMs(expiryDate);
  if (expiryMs === null) return false;
  return expiryMs < referenceDate.getTime();
}

export function isBatchExpiringSoon(
  expiryDate: string | null | undefined,
  referenceDate: Date = new Date(),
  windowDays: number = EXPIRING_SOON_DAYS
): boolean {
  const expiryMs = parseExpiryDateEndOfDayMs(expiryDate);
  if (expiryMs === null) return false;
  const nowMs = referenceDate.getTime();
  if (expiryMs < nowMs) return false;
  return expiryMs - nowMs <= windowDays * 24 * 60 * 60 * 1000;
}

export function isSupplierEligibleForAllocation(
  supplier: Pick<Supplier, 'isActive' | 'verificationStatus'> | null | undefined
): boolean {
  return Boolean(
    supplier &&
      supplier.isActive === true &&
      supplier.verificationStatus === 'verified'
  );
}

export function isBatchEligibleForAllocation(
  batch: Pick<
    InventoryBatch,
    'status' | 'inspectionStatus' | 'quantityAvailable' | 'expiryDate' | 'supplierId'
  >,
  supplier: Pick<Supplier, 'id' | 'isActive' | 'verificationStatus'> | null | undefined,
  referenceDate: Date = new Date()
): boolean {
  if (!batch.supplierId || !isSupplierEligibleForAllocation(supplier)) {
    return false;
  }
  if (supplier && supplier.id !== batch.supplierId) {
    return false;
  }
  if (batch.status !== 'available' || batch.inspectionStatus !== 'approved') {
    return false;
  }
  if (typeof batch.quantityAvailable !== 'number' || batch.quantityAvailable <= 0) {
    return false;
  }
  if (isBatchExpired(batch.expiryDate, referenceDate)) {
    return false;
  }
  return true;
}

/**
 * First Expired, First Out (FEFO): batches with earlier expiry dates sort first.
 * Batches without an expiryDate sort after dated batches (oldest receivedAt first).
 */
export function compareBatchesFefo(
  a: Pick<InventoryBatch, 'expiryDate' | 'receivedAt' | 'id'>,
  b: Pick<InventoryBatch, 'expiryDate' | 'receivedAt' | 'id'>
): number {
  const expA = parseExpiryDateEndOfDayMs(a.expiryDate);
  const expB = parseExpiryDateEndOfDayMs(b.expiryDate);
  if (expA !== null && expB !== null && expA !== expB) {
    return expA - expB;
  }
  if (expA !== null && expB === null) return -1;
  if (expA === null && expB !== null) return 1;

  const recA = Date.parse(a.receivedAt || '') || 0;
  const recB = Date.parse(b.receivedAt || '') || 0;
  if (recA !== recB) return recA - recB;
  return a.id.localeCompare(b.id);
}
