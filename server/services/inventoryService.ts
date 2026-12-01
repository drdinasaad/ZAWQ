import crypto from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { AuthenticatedFirebaseUser } from '../middleware/auth';
import {
  getFirebaseAdminFirestore,
  mapDocToProductSafe,
  PRIMARY_ADMIN_EMAIL,
} from '../firebaseAdmin';
import {
  ALLOWED_RETURN_INSPECTION_TRANSITIONS,
  compareBatchesFefo,
  DEFAULT_RESERVATION_TTL_HOURS,
  isBatchEligibleForAllocation,
  isBatchExpired,
  isBatchExpiringSoon,
  isSupplierEligibleForAllocation,
  LOW_STOCK_THRESHOLD_UNITS,
} from '../../src/shared/inventoryConstants';
import type {
  CodOrder,
  InventoryBatch,
  InventoryBatchStatus,
  InventoryInspectionStatus,
  InventoryMovement,
  InventoryMovementType,
  InventoryReservation,
  InventoryReservationStatus,
  Product,
  PublicProductInventorySummary,
  ReturnInspectionRecord,
  ReturnInspectionStatus,
  Supplier,
} from '../../src/types';
import {
  validateAdjustStockBody,
  validateCreateReturnInspectionBody,
  validateInspectBatchBody,
  validateReceiveStockBody,
  validateReturnInspectionDecisionBody,
} from '../validation/inventorySchemas';
import {
  isStarterTierIamLimitationError,
  isValidFirestoreDocId,
  ServiceResponse,
} from './accountAndPostCleanupService';
import { cloneRecord, InMemoryCommerceStore } from './inMemoryCommerceStore';
import { normalizeStoredSupplier } from './supplierService';

export interface PlannedBatchAllocation {
  productId: string;
  batch: InventoryBatch;
  quantity: number;
  previousAvailable: number;
  newAvailable: number;
  newReserved: number;
}

export type FefoPlanResult =
  | { ok: true; allocations: PlannedBatchAllocation[] }
  | {
      ok: false;
      productId: string;
      requestedQuantity: number;
      availableQuantity: number;
    };

/**
 * Pure deterministic FEFO allocation planner shared by Firestore and in-memory checkout transactions.
 */
export function planFefoAllocations(params: {
  items: Array<{ productId: string; quantity: number }>;
  batchesByProductId: Map<string, InventoryBatch[]>;
  suppliersById: Map<string, Supplier>;
  referenceDate: Date;
}): FefoPlanResult {
  const requestedByProduct = new Map<string, number>();
  for (const item of params.items) {
    requestedByProduct.set(
      item.productId,
      (requestedByProduct.get(item.productId) ?? 0) + item.quantity
    );
  }

  const allocations: PlannedBatchAllocation[] = [];

  for (const [productId, requestedQty] of requestedByProduct.entries()) {
    const productBatches = params.batchesByProductId.get(productId) ?? [];
    const eligible = productBatches
      .filter((batch) =>
        isBatchEligibleForAllocation(
          batch,
          params.suppliersById.get(batch.supplierId),
          params.referenceDate
        )
      )
      .sort(compareBatchesFefo);

    const totalEligible = eligible.reduce((sum, b) => sum + b.quantityAvailable, 0);
    if (totalEligible < requestedQty) {
      return {
        ok: false,
        productId,
        requestedQuantity: requestedQty,
        availableQuantity: totalEligible,
      };
    }

    let remaining = requestedQty;
    for (const batch of eligible) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, batch.quantityAvailable);
      if (take <= 0) continue;
      allocations.push({
        productId,
        batch,
        quantity: take,
        previousAvailable: batch.quantityAvailable,
        newAvailable: batch.quantityAvailable - take,
        newReserved: batch.quantityReserved + take,
      });
      remaining -= take;
    }

    if (remaining > 0) {
      return {
        ok: false,
        productId,
        requestedQuantity: requestedQty,
        availableQuantity: totalEligible,
      };
    }
  }

  return { ok: true, allocations };
}

export function computePublicInventorySummaries(
  batches: InventoryBatch[],
  suppliers: Supplier[],
  referenceDate: Date = new Date()
): PublicProductInventorySummary[] {
  const suppliersById = new Map<string, Supplier>(suppliers.map((s) => [s.id, s]));
  const grouped = new Map<
    string,
    { availableUnits: number; nearestExpiryDate: string | null }
  >();

  for (const batch of batches) {
    const supplier = suppliersById.get(batch.supplierId);
    if (!isBatchEligibleForAllocation(batch, supplier, referenceDate)) {
      continue;
    }
    const existing = grouped.get(batch.productId) ?? {
      availableUnits: 0,
      nearestExpiryDate: null,
    };
    const nextUnits = existing.availableUnits + batch.quantityAvailable;
    let nextExpiry = existing.nearestExpiryDate;
    if (batch.expiryDate) {
      if (!nextExpiry || batch.expiryDate < nextExpiry) {
        nextExpiry = batch.expiryDate;
      }
    }
    grouped.set(batch.productId, {
      availableUnits: nextUnits,
      nearestExpiryDate: nextExpiry,
    });
  }

  return Array.from(grouped.entries())
    .map(([productId, info]) => ({
      productId,
      availableUnits: info.availableUnits,
      hasVerifiedStock: info.availableUnits > 0,
      nearestExpiryDate: info.nearestExpiryDate,
    }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
}

export interface AdminInventoryOverviewStats {
  totalCatalogProducts: number;
  productsWithVerifiedStock: number;
  productsWithoutVerifiedStock: number;
  productsLowStock: number;
  totalBatches: number;
  totalAvailableUnits: number;
  totalReservedUnits: number;
  pendingInspectionBatches: number;
  quarantinedBatches: number;
  expiredBatches: number;
  expiringSoonBatches: number;
  activeReservationsCount: number;
  pendingReturnInspectionsCount: number;
  availableUnitsByProduct: Record<string, number>;
}

export function computeAdminInventoryOverview(params: {
  catalogProducts: Product[];
  batches: InventoryBatch[];
  suppliers: Supplier[];
  reservations: InventoryReservation[];
  returnInspections: ReturnInspectionRecord[];
  referenceDate?: Date;
}): AdminInventoryOverviewStats {
  const refDate = params.referenceDate ?? new Date();
  const publicSummaries = computePublicInventorySummaries(
    params.batches,
    params.suppliers,
    refDate
  );
  const availableMap = new Map<string, number>(
    publicSummaries.map((s) => [s.productId, s.availableUnits])
  );
  const availableUnitsByProduct: Record<string, number> = {};
  for (const s of publicSummaries) {
    availableUnitsByProduct[s.productId] = s.availableUnits;
  }

  let productsWithVerifiedStock = 0;
  let productsLowStock = 0;
  for (const product of params.catalogProducts) {
    const qty = availableMap.get(product.id) ?? 0;
    if (qty > 0) {
      productsWithVerifiedStock += 1;
      if (qty <= LOW_STOCK_THRESHOLD_UNITS) {
        productsLowStock += 1;
      }
    }
  }

  const totalAvailableUnits = publicSummaries.reduce((sum, s) => sum + s.availableUnits, 0);
  const activeReservations = params.reservations.filter((r) => r.status === 'active');
  const totalReservedUnits = activeReservations.reduce((sum, r) => sum + r.quantity, 0);

  let pendingInspectionBatches = 0;
  let quarantinedBatches = 0;
  let expiredBatches = 0;
  let expiringSoonBatches = 0;

  for (const b of params.batches) {
    if (b.status === 'pending_inspection') {
      pendingInspectionBatches += 1;
    }
    if (b.status === 'quarantined' || b.quantityQuarantined > 0) {
      quarantinedBatches += 1;
    }
    if (
      b.status === 'expired' ||
      (isBatchExpired(b.expiryDate, refDate) &&
        b.status !== 'depleted' &&
        b.status !== 'rejected')
    ) {
      expiredBatches += 1;
    } else if (
      b.status === 'available' &&
      b.inspectionStatus === 'approved' &&
      b.quantityAvailable > 0 &&
      isBatchExpiringSoon(b.expiryDate, refDate)
    ) {
      expiringSoonBatches += 1;
    }
  }

  const pendingReturnInspectionsCount = params.returnInspections.filter(
    (r) => r.status === 'returned' || r.status === 'pending_inspection'
  ).length;

  return {
    totalCatalogProducts: params.catalogProducts.length,
    productsWithVerifiedStock,
    productsWithoutVerifiedStock: Math.max(
      0,
      params.catalogProducts.length - productsWithVerifiedStock
    ),
    productsLowStock,
    totalBatches: params.batches.length,
    totalAvailableUnits,
    totalReservedUnits,
    pendingInspectionBatches,
    quarantinedBatches,
    expiredBatches,
    expiringSoonBatches,
    activeReservationsCount: activeReservations.length,
    pendingReturnInspectionsCount,
    availableUnitsByProduct,
  };
}

export class InventoryDomainError extends Error {
  readonly code: string;
  readonly status: number;
  readonly messageEn: string;
  readonly messageAr: string;

  constructor(code: string, status: number, messageEn: string, messageAr: string) {
    super(messageEn);
    this.name = 'InventoryDomainError';
    this.code = code;
    this.status = status;
    this.messageEn = messageEn;
    this.messageAr = messageAr;
  }
}

export interface InventoryBackend {
  isAdminUser(auth: AuthenticatedFirebaseUser): Promise<boolean>;
  getProduct(productId: string): Promise<Product | null>;
  listProducts(): Promise<Product[]>;
  getSupplier(supplierId: string): Promise<Supplier | null>;
  listSuppliers(): Promise<Supplier[]>;
  listBatches(): Promise<InventoryBatch[]>;
  listMovements(limit?: number): Promise<InventoryMovement[]>;
  listReservations(limit?: number): Promise<InventoryReservation[]>;
  listReturnInspections(limit?: number): Promise<ReturnInspectionRecord[]>;
  receiveStockAtomic(params: {
    batch: InventoryBatch;
    movement: InventoryMovement;
    approveImmediately: boolean;
    nowDate: Date;
  }): Promise<InventoryBatch>;
  inspectBatchAtomic(params: {
    batchId: string;
    inspectionStatus: InventoryInspectionStatus;
    quarantine: boolean;
    inspectionNotes?: string;
    verificationEvidence?: string;
    actorUid: string;
    nowIso: string;
    nowDate: Date;
  }): Promise<{ batch: InventoryBatch; movement: InventoryMovement | null }>;
  adjustBatchAtomic(params: {
    batchId: string;
    delta: number;
    reason: string;
    quarantineAction: 'quarantine' | 'release_quarantine' | 'none';
    actorUid: string;
    nowIso: string;
    nowDate: Date;
  }): Promise<{ batch: InventoryBatch; movement: InventoryMovement }>;
  releaseExpiredReservationsAtomic(params: {
    nowIso: string;
    nowDate: Date;
    actorUid: string;
  }): Promise<{ releasedCount: number; releasedUnits: number; reservationIds: string[] }>;
  createReturnInspectionAtomic(params: {
    orderId: string;
    productId: string;
    batchId: string;
    quantity: number;
    reason: string;
    inspectionNotes?: string;
    actorUid: string;
    nowIso: string;
  }): Promise<{ inspection: ReturnInspectionRecord; batch: InventoryBatch; movement: InventoryMovement }>;
  decideReturnInspectionAtomic(params: {
    inspectionId: string;
    nextStatus: ReturnInspectionStatus;
    inspectionNotes?: string;
    actorUid: string;
    nowIso: string;
    nowDate: Date;
  }): Promise<{
    inspection: ReturnInspectionRecord;
    batch: InventoryBatch;
    movement: InventoryMovement | null;
  }>;
}

export interface InventoryServiceDependencies {
  backend?: InventoryBackend;
  trustedCatalogMap?: Map<string, Product>;
  now?: () => number;
}

function toIsoTimestamp(raw: unknown, fallbackIso: string): string {
  if (raw instanceof Timestamp) {
    return raw.toDate().toISOString();
  }
  if (
    raw &&
    typeof raw === 'object' &&
    'toDate' in raw &&
    typeof (raw as { toDate?: unknown }).toDate === 'function'
  ) {
    const d = (raw as { toDate: () => Date }).toDate();
    return Number.isFinite(d.getTime()) ? d.toISOString() : fallbackIso;
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim();
  }
  return fallbackIso;
}

export function normalizeStoredBatch(id: string, data: Record<string, unknown>): InventoryBatch {
  const nowIso = new Date().toISOString();
  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    productId: typeof data.productId === 'string' ? data.productId : '',
    supplierId: typeof data.supplierId === 'string' ? data.supplierId : '',
    ...(typeof data.supplierNameSnapshot === 'string'
      ? { supplierNameSnapshot: data.supplierNameSnapshot }
      : {}),
    supplierInvoiceReference:
      typeof data.supplierInvoiceReference === 'string' ? data.supplierInvoiceReference : '',
    batchNumber: typeof data.batchNumber === 'string' ? data.batchNumber : '',
    manufactureDate:
      typeof data.manufactureDate === 'string' && data.manufactureDate
        ? data.manufactureDate
        : null,
    expiryDate:
      typeof data.expiryDate === 'string' && data.expiryDate ? data.expiryDate : null,
    quantityReceived: typeof data.quantityReceived === 'number' ? data.quantityReceived : 0,
    quantityAvailable: typeof data.quantityAvailable === 'number' ? data.quantityAvailable : 0,
    quantityReserved: typeof data.quantityReserved === 'number' ? data.quantityReserved : 0,
    quantityDispatched:
      typeof data.quantityDispatched === 'number' ? data.quantityDispatched : 0,
    quantityQuarantined:
      typeof data.quantityQuarantined === 'number' ? data.quantityQuarantined : 0,
    purchaseCostEgp: typeof data.purchaseCostEgp === 'number' ? data.purchaseCostEgp : 0,
    status: (typeof data.status === 'string'
      ? data.status
      : 'pending_inspection') as InventoryBatchStatus,
    inspectionStatus: (typeof data.inspectionStatus === 'string'
      ? data.inspectionStatus
      : 'pending') as InventoryInspectionStatus,
    ...(typeof data.inspectionNotes === 'string'
      ? { inspectionNotes: data.inspectionNotes }
      : {}),
    ...(typeof data.verificationEvidence === 'string'
      ? { verificationEvidence: data.verificationEvidence }
      : {}),
    inspectedAt: typeof data.inspectedAt === 'string' ? data.inspectedAt : null,
    inspectedBy: typeof data.inspectedBy === 'string' ? data.inspectedBy : null,
    receivedAt: toIsoTimestamp(data.receivedAt, nowIso),
    receivedBy: typeof data.receivedBy === 'string' ? data.receivedBy : '',
    createdAt: toIsoTimestamp(data.createdAt, nowIso),
    updatedAt: toIsoTimestamp(data.updatedAt, nowIso),
  };
}

export function normalizeStoredMovement(
  id: string,
  data: Record<string, unknown>
): InventoryMovement {
  const nowIso = new Date().toISOString();
  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    batchId: typeof data.batchId === 'string' ? data.batchId : '',
    productId: typeof data.productId === 'string' ? data.productId : '',
    orderId: typeof data.orderId === 'string' ? data.orderId : null,
    returnInspectionId:
      typeof data.returnInspectionId === 'string' ? data.returnInspectionId : null,
    movementType: (typeof data.movementType === 'string'
      ? data.movementType
      : 'stock_adjusted') as InventoryMovementType,
    quantity: typeof data.quantity === 'number' ? data.quantity : 0,
    previousQuantity: typeof data.previousQuantity === 'number' ? data.previousQuantity : 0,
    newQuantity: typeof data.newQuantity === 'number' ? data.newQuantity : 0,
    reason: typeof data.reason === 'string' ? data.reason : '',
    performedBy: typeof data.performedBy === 'string' ? data.performedBy : '',
    createdAt: toIsoTimestamp(data.createdAt, nowIso),
  };
}

export function normalizeStoredReservation(
  id: string,
  data: Record<string, unknown>
): InventoryReservation {
  const nowIso = new Date().toISOString();
  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    orderId: typeof data.orderId === 'string' ? data.orderId : '',
    productId: typeof data.productId === 'string' ? data.productId : '',
    batchId: typeof data.batchId === 'string' ? data.batchId : '',
    quantity: typeof data.quantity === 'number' ? data.quantity : 0,
    status: (typeof data.status === 'string'
      ? data.status
      : 'active') as InventoryReservationStatus,
    reservedAt: toIsoTimestamp(data.reservedAt, nowIso),
    expiresAt: toIsoTimestamp(data.expiresAt, nowIso),
    releasedAt: typeof data.releasedAt === 'string' ? data.releasedAt : null,
    dispatchedAt: typeof data.dispatchedAt === 'string' ? data.dispatchedAt : null,
    releaseReason: typeof data.releaseReason === 'string' ? data.releaseReason : null,
    createdAt: toIsoTimestamp(data.createdAt, nowIso),
    updatedAt: toIsoTimestamp(data.updatedAt, nowIso),
  };
}

export function normalizeStoredReturnInspection(
  id: string,
  data: Record<string, unknown>
): ReturnInspectionRecord {
  const nowIso = new Date().toISOString();
  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    orderId: typeof data.orderId === 'string' ? data.orderId : '',
    productId: typeof data.productId === 'string' ? data.productId : '',
    batchId: typeof data.batchId === 'string' ? data.batchId : '',
    quantity: typeof data.quantity === 'number' ? data.quantity : 0,
    status: (typeof data.status === 'string'
      ? data.status
      : 'pending_inspection') as ReturnInspectionStatus,
    reason: typeof data.reason === 'string' ? data.reason : '',
    ...(typeof data.inspectionNotes === 'string'
      ? { inspectionNotes: data.inspectionNotes }
      : {}),
    inspectedBy: typeof data.inspectedBy === 'string' ? data.inspectedBy : null,
    inspectedAt: typeof data.inspectedAt === 'string' ? data.inspectedAt : null,
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    createdAt: toIsoTimestamp(data.createdAt, nowIso),
    updatedAt: toIsoTimestamp(data.updatedAt, nowIso),
  };
}

function makeMovementId(): string {
  return `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
}

function makeBatchId(): string {
  return `bat_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function makeReturnInspectionId(): string {
  return `ret_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export function applyInspectionStateTransition(params: {
  batch: InventoryBatch;
  supplier: Supplier | null;
  inspectionStatus: InventoryInspectionStatus;
  quarantine: boolean;
  inspectionNotes?: string;
  verificationEvidence?: string;
  actorUid: string;
  nowIso: string;
  nowDate: Date;
}): {
  updatedBatch: InventoryBatch;
  movement: InventoryMovement | null;
} {
  const {
    batch,
    supplier,
    inspectionStatus,
    quarantine,
    inspectionNotes,
    verificationEvidence,
    actorUid,
    nowIso,
    nowDate,
  } = params;

  if (batch.status === 'rejected') {
    throw new InventoryDomainError(
      'BATCH_ALREADY_REJECTED',
      400,
      'Rejected batches cannot be re-approved.',
      'لا يمكن إعادة اعتماد تشغيلة مرفوضة.'
    );
  }

  const nextNotes = inspectionNotes !== undefined ? inspectionNotes : batch.inspectionNotes;
  const nextEvidence =
    verificationEvidence !== undefined ? verificationEvidence : batch.verificationEvidence;

  if (quarantine) {
    const movedUnits = batch.quantityAvailable;
    const updatedBatch: InventoryBatch = {
      ...batch,
      status: 'quarantined',
      inspectionStatus,
      quantityAvailable: 0,
      quantityQuarantined: batch.quantityQuarantined + movedUnits,
      ...(nextNotes !== undefined ? { inspectionNotes: nextNotes } : {}),
      ...(nextEvidence !== undefined ? { verificationEvidence: nextEvidence } : {}),
      inspectedAt: nowIso,
      inspectedBy: actorUid,
      updatedAt: nowIso,
    };
    const movement: InventoryMovement = {
      id: makeMovementId(),
      batchId: batch.id,
      productId: batch.productId,
      orderId: null,
      returnInspectionId: null,
      movementType: 'stock_quarantined',
      quantity: movedUnits,
      previousQuantity: batch.quantityAvailable,
      newQuantity: 0,
      reason: nextNotes || 'Batch moved to quarantine during inspection',
      performedBy: actorUid,
      createdAt: nowIso,
    };
    return { updatedBatch, movement };
  }

  if (inspectionStatus === 'rejected') {
    const removedUnits = batch.quantityAvailable;
    const updatedBatch: InventoryBatch = {
      ...batch,
      status: 'rejected',
      inspectionStatus: 'rejected',
      quantityAvailable: 0,
      ...(nextNotes !== undefined ? { inspectionNotes: nextNotes } : {}),
      ...(nextEvidence !== undefined ? { verificationEvidence: nextEvidence } : {}),
      inspectedAt: nowIso,
      inspectedBy: actorUid,
      updatedAt: nowIso,
    };
    const movement: InventoryMovement = {
      id: makeMovementId(),
      batchId: batch.id,
      productId: batch.productId,
      orderId: null,
      returnInspectionId: null,
      movementType: 'stock_rejected',
      quantity: removedUnits,
      previousQuantity: batch.quantityAvailable,
      newQuantity: 0,
      reason: nextNotes || 'Batch rejected during inspection',
      performedBy: actorUid,
      createdAt: nowIso,
    };
    return { updatedBatch, movement };
  }

  if (inspectionStatus === 'approved') {
    if (!isSupplierEligibleForAllocation(supplier)) {
      throw new InventoryDomainError(
        'SUPPLIER_NOT_VERIFIED',
        400,
        'Cannot approve batch: supplier must be verified and active first.',
        'لا يمكن اعتماد التشغيلة: يجب توثيق المورد وتفعيله أولاً.'
      );
    }
    if (isBatchExpired(batch.expiryDate, nowDate)) {
      throw new InventoryDomainError(
        'BATCH_EXPIRED',
        400,
        'Cannot approve an expired batch for customer sale.',
        'لا يمكن اعتماد تشغيلة منتهية الصلاحية للبيع.'
      );
    }

    const releaseableUnits = Math.max(
      0,
      batch.quantityReceived - batch.quantityReserved - batch.quantityDispatched
    );
    const prevAvail = batch.quantityAvailable;
    const nextAvail = releaseableUnits;
    const nextStatus: InventoryBatchStatus =
      nextAvail > 0 || batch.quantityReserved > 0 ? 'available' : 'depleted';

    const updatedBatch: InventoryBatch = {
      ...batch,
      status: nextStatus,
      inspectionStatus: 'approved',
      quantityAvailable: nextAvail,
      quantityQuarantined: 0,
      ...(nextNotes !== undefined ? { inspectionNotes: nextNotes } : {}),
      ...(nextEvidence !== undefined ? { verificationEvidence: nextEvidence } : {}),
      inspectedAt: nowIso,
      inspectedBy: actorUid,
      updatedAt: nowIso,
    };

    const delta = nextAvail - prevAvail;
    const movement: InventoryMovement | null =
      delta !== 0
        ? {
            id: makeMovementId(),
            batchId: batch.id,
            productId: batch.productId,
            orderId: null,
            returnInspectionId: null,
            movementType: 'stock_adjusted',
            quantity: Math.abs(delta),
            previousQuantity: prevAvail,
            newQuantity: nextAvail,
            reason: nextNotes || 'Batch inspection approved — units made available',
            performedBy: actorUid,
            createdAt: nowIso,
          }
        : null;
    return { updatedBatch, movement };
  }

  // Pending reset
  const updatedBatch: InventoryBatch = {
    ...batch,
    status: 'pending_inspection',
    inspectionStatus: 'pending',
    quantityAvailable: 0,
    ...(nextNotes !== undefined ? { inspectionNotes: nextNotes } : {}),
    ...(nextEvidence !== undefined ? { verificationEvidence: nextEvidence } : {}),
    inspectedAt: nowIso,
    inspectedBy: actorUid,
    updatedAt: nowIso,
  };
  const movement: InventoryMovement | null =
    batch.quantityAvailable > 0
      ? {
          id: makeMovementId(),
          batchId: batch.id,
          productId: batch.productId,
          orderId: null,
          returnInspectionId: null,
          movementType: 'stock_adjusted',
          quantity: batch.quantityAvailable,
          previousQuantity: batch.quantityAvailable,
          newQuantity: 0,
          reason: nextNotes || 'Batch returned to pending inspection',
          performedBy: actorUid,
          createdAt: nowIso,
        }
      : null;
  return { updatedBatch, movement };
}

export function applyManualStockAdjustment(params: {
  batch: InventoryBatch;
  supplier: Supplier | null;
  delta: number;
  reason: string;
  quarantineAction: 'quarantine' | 'release_quarantine' | 'none';
  actorUid: string;
  nowIso: string;
  nowDate: Date;
}): { updatedBatch: InventoryBatch; movement: InventoryMovement } {
  const { batch, supplier, delta, reason, quarantineAction, actorUid, nowIso, nowDate } = params;

  if (batch.status === 'rejected') {
    throw new InventoryDomainError(
      'BATCH_ALREADY_REJECTED',
      400,
      'Rejected batches cannot be adjusted.',
      'لا يمكن تسوية كميات تشغيلة مرفوضة.'
    );
  }

  if (quarantineAction === 'quarantine') {
    const moveQty = delta === 0 ? batch.quantityAvailable : Math.abs(delta);
    if (moveQty <= 0 || moveQty > batch.quantityAvailable) {
      throw new InventoryDomainError(
        'NEGATIVE_STOCK_FORBIDDEN',
        400,
        'Quarantine quantity exceeds available batch stock.',
        'الكمية المطلوب عزلها تتجاوز المتوفر في التشغيلة.'
      );
    }
    const nextAvail = batch.quantityAvailable - moveQty;
    const nextQuarantined = batch.quantityQuarantined + moveQty;
    const nextStatus: InventoryBatchStatus =
      nextAvail === 0 && batch.quantityReserved === 0 ? 'quarantined' : batch.status;
    return {
      updatedBatch: {
        ...batch,
        quantityAvailable: nextAvail,
        quantityQuarantined: nextQuarantined,
        status: nextStatus,
        updatedAt: nowIso,
      },
      movement: {
        id: makeMovementId(),
        batchId: batch.id,
        productId: batch.productId,
        orderId: null,
        returnInspectionId: null,
        movementType: 'stock_quarantined',
        quantity: moveQty,
        previousQuantity: batch.quantityAvailable,
        newQuantity: nextAvail,
        reason,
        performedBy: actorUid,
        createdAt: nowIso,
      },
    };
  }

  if (quarantineAction === 'release_quarantine') {
    if (!isSupplierEligibleForAllocation(supplier)) {
      throw new InventoryDomainError(
        'SUPPLIER_NOT_VERIFIED',
        400,
        'Cannot release quarantined units into available stock: supplier must be verified and active.',
        'لا يمكن إرجاع الوحدات المعزولة للبيع قبل توثيق المورد وتفعيله.'
      );
    }
    if (batch.inspectionStatus !== 'approved') {
      throw new InventoryDomainError(
        'BATCH_NOT_APPROVED',
        400,
        'Cannot release quarantined units before batch inspection is approved.',
        'لا يمكن إرجاع الوحدات المعزولة للبيع قبل اعتماد فحص التشغيلة.'
      );
    }
    if (isBatchExpired(batch.expiryDate, nowDate)) {
      throw new InventoryDomainError(
        'BATCH_EXPIRED',
        400,
        'Cannot release expired units back into available stock.',
        'لا يمكن إعادة وحدات منتهية الصلاحية للمخزون المتاح.'
      );
    }
    const moveQty = delta === 0 ? batch.quantityQuarantined : Math.abs(delta);
    if (moveQty <= 0 || moveQty > batch.quantityQuarantined) {
      throw new InventoryDomainError(
        'NEGATIVE_STOCK_FORBIDDEN',
        400,
        'Release quantity exceeds quarantined stock.',
        'الكمية المطلوب فك حجزها تتجاوز الكمية المعزولة.'
      );
    }
    const nextQuarantined = batch.quantityQuarantined - moveQty;
    const nextAvail = batch.quantityAvailable + moveQty;
    return {
      updatedBatch: {
        ...batch,
        quantityQuarantined: nextQuarantined,
        quantityAvailable: nextAvail,
        status: 'available',
        updatedAt: nowIso,
      },
      movement: {
        id: makeMovementId(),
        batchId: batch.id,
        productId: batch.productId,
        orderId: null,
        returnInspectionId: null,
        movementType: 'stock_adjusted',
        quantity: moveQty,
        previousQuantity: batch.quantityAvailable,
        newQuantity: nextAvail,
        reason,
        performedBy: actorUid,
        createdAt: nowIso,
      },
    };
  }

  // Standard quantity adjustment
  if (batch.inspectionStatus !== 'approved') {
    throw new InventoryDomainError(
      'BATCH_NOT_APPROVED',
      400,
      'Approve the batch inspection before adjusting sellable stock quantities.',
      'يرجى اعتماد فحص التشغيلة قبل تعديل الكميات المتاحة للبيع.'
    );
  }
  if (delta > 0 && isBatchExpired(batch.expiryDate, nowDate)) {
    throw new InventoryDomainError(
      'BATCH_EXPIRED',
      400,
      'Cannot increase available stock on an expired batch.',
      'لا يمكن زيادة الكمية المتاحة لتشغيلة منتهية الصلاحية.'
    );
  }
  const nextAvail = batch.quantityAvailable + delta;
  if (nextAvail < 0) {
    throw new InventoryDomainError(
      'NEGATIVE_STOCK_FORBIDDEN',
      400,
      `Adjustment would result in negative stock (${nextAvail}). Available quantity is ${batch.quantityAvailable}.`,
      'لا يمكن أن تصبح كمية المخزون سالبة.'
    );
  }
  const nextStatus: InventoryBatchStatus =
    nextAvail === 0 && batch.quantityReserved === 0
      ? 'depleted'
      : isBatchExpired(batch.expiryDate, nowDate)
      ? 'expired'
      : 'available';

  return {
    updatedBatch: {
      ...batch,
      quantityAvailable: nextAvail,
      status: nextStatus,
      updatedAt: nowIso,
    },
    movement: {
      id: makeMovementId(),
      batchId: batch.id,
      productId: batch.productId,
      orderId: null,
      returnInspectionId: null,
      movementType: 'stock_adjusted',
      quantity: Math.abs(delta),
      previousQuantity: batch.quantityAvailable,
      newQuantity: nextAvail,
      reason,
      performedBy: actorUid,
      createdAt: nowIso,
    },
  };
}

export function createFirestoreInventoryBackend(
  explicitDatabaseId?: string
): InventoryBackend {
  const getDb = () => getFirebaseAdminFirestore(explicitDatabaseId);

  return {
    async isAdminUser(auth) {
      if (!auth.emailVerified) return false;
      if (auth.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) {
        return true;
      }
      const snap = await getDb().collection('admins').doc(auth.uid).get();
      if (!snap.exists) return false;
      return snap.data()?.role === 'admin';
    },

    async getProduct(productId) {
      if (!isValidFirestoreDocId(productId)) return null;
      const snap = await getDb().collection('products').doc(productId).get();
      if (!snap.exists) return null;
      const d = snap.data();
      return d ? mapDocToProductSafe(snap.id, d) : null;
    },

    async listProducts() {
      const snap = await getDb().collection('products').limit(500).get();
      return snap.docs
        .map((d) => {
          const data = d.data();
          return data ? mapDocToProductSafe(d.id, data) : null;
        })
        .filter((p): p is Product => Boolean(p));
    },

    async getSupplier(supplierId) {
      if (!isValidFirestoreDocId(supplierId)) return null;
      const snap = await getDb().collection('suppliers').doc(supplierId).get();
      if (!snap.exists) return null;
      return normalizeStoredSupplier(snap.id, (snap.data() || {}) as Record<string, unknown>);
    },

    async listSuppliers() {
      const snap = await getDb().collection('suppliers').limit(250).get();
      return snap.docs.map((d) =>
        normalizeStoredSupplier(d.id, (d.data() || {}) as Record<string, unknown>)
      );
    },

    async listBatches() {
      const snap = await getDb()
        .collection('inventory_batches')
        .orderBy('createdAt', 'desc')
        .limit(500)
        .get();
      return snap.docs.map((d) =>
        normalizeStoredBatch(d.id, (d.data() || {}) as Record<string, unknown>)
      );
    },

    async listMovements(limitCount = 200) {
      const clamped = Math.min(Math.max(Math.floor(limitCount), 1), 500);
      const snap = await getDb()
        .collection('inventory_movements')
        .orderBy('createdAt', 'desc')
        .limit(clamped)
        .get();
      return snap.docs.map((d) =>
        normalizeStoredMovement(d.id, (d.data() || {}) as Record<string, unknown>)
      );
    },

    async listReservations(limitCount = 200) {
      const clamped = Math.min(Math.max(Math.floor(limitCount), 1), 500);
      const snap = await getDb()
        .collection('inventory_reservations')
        .orderBy('reservedAt', 'desc')
        .limit(clamped)
        .get();
      return snap.docs.map((d) =>
        normalizeStoredReservation(d.id, (d.data() || {}) as Record<string, unknown>)
      );
    },

    async listReturnInspections(limitCount = 200) {
      const clamped = Math.min(Math.max(Math.floor(limitCount), 1), 300);
      const snap = await getDb()
        .collection('return_inspections')
        .orderBy('createdAt', 'desc')
        .limit(clamped)
        .get();
      return snap.docs.map((d) =>
        normalizeStoredReturnInspection(d.id, (d.data() || {}) as Record<string, unknown>)
      );
    },

    async receiveStockAtomic({ batch, movement, approveImmediately, nowDate }) {
      const db = getDb();
      const supplierRef = db.collection('suppliers').doc(batch.supplierId);
      const batchRef = db.collection('inventory_batches').doc(batch.id);
      const movementRef = db.collection('inventory_movements').doc(movement.id);

      return db.runTransaction(async (tx) => {
        const supSnap = await tx.get(supplierRef);
        if (!supSnap.exists) {
          throw new InventoryDomainError(
            'SUPPLIER_NOT_FOUND',
            404,
            'Selected supplier was not found.',
            'المورد المحدد غير موجود.'
          );
        }
        const supplier = normalizeStoredSupplier(
          supSnap.id,
          (supSnap.data() || {}) as Record<string, unknown>
        );
        if (approveImmediately) {
          if (!isSupplierEligibleForAllocation(supplier)) {
            throw new InventoryDomainError(
              'SUPPLIER_NOT_VERIFIED',
              400,
              'Cannot immediately approve stock from an unverified or inactive supplier.',
              'لا يمكن اعتماد المخزون فوراً من مورد غير موثق أو غير مفعّل.'
            );
          }
          if (isBatchExpired(batch.expiryDate, nowDate)) {
            throw new InventoryDomainError(
              'BATCH_EXPIRED',
              400,
              'Cannot immediately approve an already-expired batch.',
              'لا يمكن اعتماد تشغيلة منتهية الصلاحية.'
            );
          }
        }

        const finalBatch: InventoryBatch = {
          ...batch,
          supplierNameSnapshot: supplier.name || supplier.businessName,
        };
        tx.set(batchRef, {
          ...finalBatch,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(movementRef, {
          ...movement,
          createdAt: FieldValue.serverTimestamp(),
        });
        return finalBatch;
      });
    },

    async inspectBatchAtomic(params) {
      const db = getDb();
      const batchRef = db.collection('inventory_batches').doc(params.batchId);
      return db.runTransaction(async (tx) => {
        const batchSnap = await tx.get(batchRef);
        if (!batchSnap.exists) {
          throw new InventoryDomainError(
            'BATCH_NOT_FOUND',
            404,
            'Inventory batch was not found.',
            'تشغيلة المخزون غير موجودة.'
          );
        }
        const currentBatch = normalizeStoredBatch(
          batchSnap.id,
          (batchSnap.data() || {}) as Record<string, unknown>
        );
        const supSnap = await tx.get(db.collection('suppliers').doc(currentBatch.supplierId));
        const supplier = supSnap.exists
          ? normalizeStoredSupplier(supSnap.id, (supSnap.data() || {}) as Record<string, unknown>)
          : null;

        const { updatedBatch, movement } = applyInspectionStateTransition({
          batch: currentBatch,
          supplier,
          inspectionStatus: params.inspectionStatus,
          quarantine: params.quarantine,
          inspectionNotes: params.inspectionNotes,
          verificationEvidence: params.verificationEvidence,
          actorUid: params.actorUid,
          nowIso: params.nowIso,
          nowDate: params.nowDate,
        });

        tx.update(batchRef, {
          status: updatedBatch.status,
          inspectionStatus: updatedBatch.inspectionStatus,
          quantityAvailable: updatedBatch.quantityAvailable,
          quantityQuarantined: updatedBatch.quantityQuarantined,
          ...(updatedBatch.inspectionNotes !== undefined
            ? { inspectionNotes: updatedBatch.inspectionNotes }
            : {}),
          ...(updatedBatch.verificationEvidence !== undefined
            ? { verificationEvidence: updatedBatch.verificationEvidence }
            : {}),
          inspectedAt: updatedBatch.inspectedAt,
          inspectedBy: updatedBatch.inspectedBy,
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (movement) {
          tx.set(db.collection('inventory_movements').doc(movement.id), {
            ...movement,
            createdAt: FieldValue.serverTimestamp(),
          });
        }
        return { batch: updatedBatch, movement };
      });
    },

    async adjustBatchAtomic(params) {
      const db = getDb();
      const batchRef = db.collection('inventory_batches').doc(params.batchId);
      return db.runTransaction(async (tx) => {
        const batchSnap = await tx.get(batchRef);
        if (!batchSnap.exists) {
          throw new InventoryDomainError(
            'BATCH_NOT_FOUND',
            404,
            'Inventory batch was not found.',
            'تشغيلة المخزون غير موجودة.'
          );
        }
        const currentBatch = normalizeStoredBatch(
          batchSnap.id,
          (batchSnap.data() || {}) as Record<string, unknown>
        );
        const supSnap = await tx.get(db.collection('suppliers').doc(currentBatch.supplierId));
        const supplier = supSnap.exists
          ? normalizeStoredSupplier(supSnap.id, (supSnap.data() || {}) as Record<string, unknown>)
          : null;

        const { updatedBatch, movement } = applyManualStockAdjustment({
          batch: currentBatch,
          supplier,
          delta: params.delta,
          reason: params.reason,
          quarantineAction: params.quarantineAction,
          actorUid: params.actorUid,
          nowIso: params.nowIso,
          nowDate: params.nowDate,
        });

        tx.update(batchRef, {
          quantityAvailable: updatedBatch.quantityAvailable,
          quantityQuarantined: updatedBatch.quantityQuarantined,
          status: updatedBatch.status,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(db.collection('inventory_movements').doc(movement.id), {
          ...movement,
          createdAt: FieldValue.serverTimestamp(),
        });

        return { batch: updatedBatch, movement };
      });
    },

    async releaseExpiredReservationsAtomic({ nowIso, nowDate, actorUid }) {
      const db = getDb();
      const candidatesSnap = await db
        .collection('inventory_reservations')
        .where('status', '==', 'active')
        .where('expiresAt', '<=', nowIso)
        .limit(100)
        .get();

      let releasedCount = 0;
      let releasedUnits = 0;
      const reservationIds: string[] = [];

      for (const docSnap of candidatesSnap.docs) {
        const didRelease = await db.runTransaction(async (tx) => {
          const resRef = db.collection('inventory_reservations').doc(docSnap.id);
          const freshResSnap = await tx.get(resRef);
          if (!freshResSnap.exists) return 0;
          const res = normalizeStoredReservation(
            freshResSnap.id,
            (freshResSnap.data() || {}) as Record<string, unknown>
          );
          if (res.status !== 'active' || res.expiresAt > nowIso) {
            return 0;
          }

          const batchRef = db.collection('inventory_batches').doc(res.batchId);
          const batchSnap = await tx.get(batchRef);
          if (batchSnap.exists) {
            const batch = normalizeStoredBatch(
              batchSnap.id,
              (batchSnap.data() || {}) as Record<string, unknown>
            );
            const prevAvail = batch.quantityAvailable;
            const nextAvail = prevAvail + res.quantity;
            const nextReserved = Math.max(0, batch.quantityReserved - res.quantity);
            let nextStatus = batch.status;
            if (batch.status !== 'quarantined' && batch.status !== 'rejected') {
              nextStatus = isBatchExpired(batch.expiryDate, nowDate) ? 'expired' : 'available';
            }

            tx.update(batchRef, {
              quantityAvailable: nextAvail,
              quantityReserved: nextReserved,
              status: nextStatus,
              updatedAt: FieldValue.serverTimestamp(),
            });

            const movId = makeMovementId();
            tx.set(db.collection('inventory_movements').doc(movId), {
              id: movId,
              batchId: batch.id,
              productId: res.productId,
              orderId: res.orderId,
              returnInspectionId: null,
              movementType: 'stock_released',
              quantity: res.quantity,
              previousQuantity: prevAvail,
              newQuantity: nextAvail,
              reason: 'Reservation expired after TTL window',
              performedBy: actorUid,
              createdAt: FieldValue.serverTimestamp(),
            });
          }

          tx.update(resRef, {
            status: 'expired',
            releasedAt: nowIso,
            releaseReason: 'Reservation expired after TTL window',
            updatedAt: FieldValue.serverTimestamp(),
          });
          return res.quantity;
        });

        if (didRelease > 0) {
          releasedCount += 1;
          releasedUnits += didRelease;
          reservationIds.push(docSnap.id);
        }
      }

      return { releasedCount, releasedUnits, reservationIds };
    },

    async createReturnInspectionAtomic(params) {
      const db = getDb();
      const orderRef = db.collection('orders').doc(params.orderId);
      const batchRef = db.collection('inventory_batches').doc(params.batchId);
      const inspId = makeReturnInspectionId();
      const inspRef = db.collection('return_inspections').doc(inspId);
      const movId = makeMovementId();
      const movRef = db.collection('inventory_movements').doc(movId);

      return db.runTransaction(async (tx) => {
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) {
          throw new InventoryDomainError(
            'ORDER_NOT_FOUND',
            404,
            'Order was not found.',
            'الطلب غير موجود.'
          );
        }
        const batchSnap = await tx.get(batchRef);
        if (!batchSnap.exists) {
          throw new InventoryDomainError(
            'BATCH_NOT_FOUND',
            404,
            'Inventory batch was not found.',
            'تشغيلة المخزون غير موجودة.'
          );
        }
        const batch = normalizeStoredBatch(
          batchSnap.id,
          (batchSnap.data() || {}) as Record<string, unknown>
        );
        if (batch.productId !== params.productId) {
          throw new InventoryDomainError(
            'PRODUCT_BATCH_MISMATCH',
            400,
            'Batch does not belong to the specified product.',
            'التشغيلة لا تتطابق مع المنتج المحدد.'
          );
        }

        const inspection: ReturnInspectionRecord = {
          id: inspId,
          orderId: params.orderId,
          productId: params.productId,
          batchId: params.batchId,
          quantity: params.quantity,
          status: 'pending_inspection',
          reason: params.reason,
          ...(params.inspectionNotes ? { inspectionNotes: params.inspectionNotes } : {}),
          inspectedBy: null,
          inspectedAt: null,
          createdBy: params.actorUid,
          createdAt: params.nowIso,
          updatedAt: params.nowIso,
        };

        const updatedBatch: InventoryBatch = {
          ...batch,
          quantityQuarantined: batch.quantityQuarantined + params.quantity,
          updatedAt: params.nowIso,
        };

        const movement: InventoryMovement = {
          id: movId,
          batchId: batch.id,
          productId: params.productId,
          orderId: params.orderId,
          returnInspectionId: inspId,
          movementType: 'stock_returned',
          quantity: params.quantity,
          previousQuantity: batch.quantityAvailable,
          newQuantity: batch.quantityAvailable,
          reason: `Returned units quarantined pending inspection: ${params.reason}`,
          performedBy: params.actorUid,
          createdAt: params.nowIso,
        };

        tx.set(inspRef, {
          ...inspection,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.update(batchRef, {
          quantityQuarantined: updatedBatch.quantityQuarantined,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.update(orderRef, {
          inventoryStatus: 'returned_quarantined',
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(movRef, {
          ...movement,
          createdAt: FieldValue.serverTimestamp(),
        });

        return { inspection, batch: updatedBatch, movement };
      });
    },

    async decideReturnInspectionAtomic(params) {
      const db = getDb();
      const inspRef = db.collection('return_inspections').doc(params.inspectionId);

      return db.runTransaction(async (tx) => {
        const inspSnap = await tx.get(inspRef);
        if (!inspSnap.exists) {
          throw new InventoryDomainError(
            'RETURN_INSPECTION_NOT_FOUND',
            404,
            'Return inspection record was not found.',
            'سجل فحص المرتجع غير موجود.'
          );
        }
        const current = normalizeStoredReturnInspection(
          inspSnap.id,
          (inspSnap.data() || {}) as Record<string, unknown>
        );
        if (current.status !== params.nextStatus) {
          const allowed = ALLOWED_RETURN_INSPECTION_TRANSITIONS[current.status] || [];
          if (!allowed.includes(params.nextStatus)) {
            throw new InventoryDomainError(
              'INVALID_RETURN_INSPECTION_TRANSITION',
              400,
              `Cannot transition return inspection from "${current.status}" to "${params.nextStatus}".`,
              `لا يمكن تغيير حالة فحص المرتجع من "${current.status}" إلى "${params.nextStatus}".`
            );
          }
        } else {
          throw new InventoryDomainError(
            'RETURN_INSPECTION_ALREADY_FINALIZED',
            400,
            'Return inspection already has that status.',
            'تم تطبيق هذه الحالة بالفعل على فحص المرتجع.'
          );
        }

        const batchRef = db.collection('inventory_batches').doc(current.batchId);
        const batchSnap = await tx.get(batchRef);
        if (!batchSnap.exists) {
          throw new InventoryDomainError(
            'BATCH_NOT_FOUND',
            404,
            'Associated batch not found.',
            'التشغيلة المرتبطة غير موجودة.'
          );
        }
        const batch = normalizeStoredBatch(
          batchSnap.id,
          (batchSnap.data() || {}) as Record<string, unknown>
        );
        const supSnap = await tx.get(db.collection('suppliers').doc(batch.supplierId));
        const supplier = supSnap.exists
          ? normalizeStoredSupplier(supSnap.id, (supSnap.data() || {}) as Record<string, unknown>)
          : null;

        let updatedBatch = { ...batch, updatedAt: params.nowIso };
        let movement: InventoryMovement | null = null;

        if (params.nextStatus === 'approved_for_restock') {
          if (!isSupplierEligibleForAllocation(supplier)) {
            throw new InventoryDomainError(
              'SUPPLIER_NOT_VERIFIED',
              400,
              'Cannot restock returned items because the batch supplier is not active and verified.',
              'لا يمكن إعادة المرتجع للمخزون المتاح لأن المورد غير موثق أو غير مفعّل.'
            );
          }
          if (isBatchExpired(batch.expiryDate, params.nowDate)) {
            throw new InventoryDomainError(
              'BATCH_EXPIRED',
              400,
              'Cannot restock units into an expired batch.',
              'لا يمكن إعادة وحدات منتهية الصلاحية للمخزون المتاح.'
            );
          }
          const prevAvail = batch.quantityAvailable;
          const nextAvail = prevAvail + current.quantity;
          const nextQuarantined = Math.max(0, batch.quantityQuarantined - current.quantity);
          updatedBatch = {
            ...batch,
            quantityAvailable: nextAvail,
            quantityQuarantined: nextQuarantined,
            status: 'available',
            updatedAt: params.nowIso,
          };
          movement = {
            id: makeMovementId(),
            batchId: batch.id,
            productId: current.productId,
            orderId: current.orderId,
            returnInspectionId: current.id,
            movementType: 'stock_adjusted',
            quantity: current.quantity,
            previousQuantity: prevAvail,
            newQuantity: nextAvail,
            reason:
              params.inspectionNotes ||
              'Returned units inspected and approved for restock',
            performedBy: params.actorUid,
            createdAt: params.nowIso,
          };
        } else if (params.nextStatus === 'rejected') {
          const nextQuarantined = Math.max(0, batch.quantityQuarantined - current.quantity);
          updatedBatch = {
            ...batch,
            quantityQuarantined: nextQuarantined,
            updatedAt: params.nowIso,
          };
          movement = {
            id: makeMovementId(),
            batchId: batch.id,
            productId: current.productId,
            orderId: current.orderId,
            returnInspectionId: current.id,
            movementType: 'stock_rejected',
            quantity: current.quantity,
            previousQuantity: batch.quantityAvailable,
            newQuantity: batch.quantityAvailable,
            reason:
              params.inspectionNotes ||
              'Returned units rejected during inspection (unfit for resale)',
            performedBy: params.actorUid,
            createdAt: params.nowIso,
          };
        } else if (params.nextStatus === 'quarantined') {
          movement = {
            id: makeMovementId(),
            batchId: batch.id,
            productId: current.productId,
            orderId: current.orderId,
            returnInspectionId: current.id,
            movementType: 'stock_quarantined',
            quantity: current.quantity,
            previousQuantity: batch.quantityAvailable,
            newQuantity: batch.quantityAvailable,
            reason: params.inspectionNotes || 'Returned units placed in permanent quarantine',
            performedBy: params.actorUid,
            createdAt: params.nowIso,
          };
        }

        const updatedInspection: ReturnInspectionRecord = {
          ...current,
          status: params.nextStatus,
          ...(params.inspectionNotes !== undefined
            ? { inspectionNotes: params.inspectionNotes }
            : {}),
          inspectedBy: params.actorUid,
          inspectedAt: params.nowIso,
          updatedAt: params.nowIso,
        };

        tx.update(inspRef, {
          status: updatedInspection.status,
          ...(updatedInspection.inspectionNotes !== undefined
            ? { inspectionNotes: updatedInspection.inspectionNotes }
            : {}),
          inspectedBy: params.actorUid,
          inspectedAt: params.nowIso,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.update(batchRef, {
          quantityAvailable: updatedBatch.quantityAvailable,
          quantityQuarantined: updatedBatch.quantityQuarantined,
          status: updatedBatch.status,
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (movement) {
          tx.set(db.collection('inventory_movements').doc(movement.id), {
            ...movement,
            createdAt: FieldValue.serverTimestamp(),
          });
        }

        return { inspection: updatedInspection, batch: updatedBatch, movement };
      });
    },
  };
}

export function createInMemoryInventoryBackend(
  store: InMemoryCommerceStore
): InventoryBackend {
  return {
    async isAdminUser(auth) {
      if (!auth.emailVerified) return false;
      if (auth.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) return true;
      return store.state.adminUids.has(auth.uid);
    },

    async getProduct(productId) {
      const p = store.state.products.get(productId);
      return p ? cloneRecord(p) : null;
    },

    async listProducts() {
      return Array.from(store.state.products.values()).map(cloneRecord);
    },

    async getSupplier(supplierId) {
      const s = store.state.suppliers.get(supplierId);
      return s ? cloneRecord(s) : null;
    },

    async listSuppliers() {
      return Array.from(store.state.suppliers.values()).map(cloneRecord);
    },

    async listBatches() {
      return Array.from(store.state.batches.values())
        .map(cloneRecord)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async listMovements(limitCount = 200) {
      return Array.from(store.state.movements.values())
        .map(cloneRecord)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limitCount);
    },

    async listReservations(limitCount = 200) {
      return Array.from(store.state.reservations.values())
        .map(cloneRecord)
        .sort((a, b) => b.reservedAt.localeCompare(a.reservedAt))
        .slice(0, limitCount);
    },

    async listReturnInspections(limitCount = 200) {
      return Array.from(store.state.returnInspections.values())
        .map(cloneRecord)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limitCount);
    },

    async receiveStockAtomic({ batch, movement, approveImmediately, nowDate }) {
      return store.runExclusive(() => {
        const supplier = store.state.suppliers.get(batch.supplierId) ?? null;
        if (!supplier) {
          throw new InventoryDomainError(
            'SUPPLIER_NOT_FOUND',
            404,
            'Selected supplier was not found.',
            'المورد المحدد غير موجود.'
          );
        }
        if (approveImmediately) {
          if (!isSupplierEligibleForAllocation(supplier)) {
            throw new InventoryDomainError(
              'SUPPLIER_NOT_VERIFIED',
              400,
              'Cannot immediately approve stock from an unverified or inactive supplier.',
              'لا يمكن اعتماد المخزون فوراً من مورد غير موثق أو غير مفعّل.'
            );
          }
          if (isBatchExpired(batch.expiryDate, nowDate)) {
            throw new InventoryDomainError(
              'BATCH_EXPIRED',
              400,
              'Cannot immediately approve an already-expired batch.',
              'لا يمكن اعتماد تشغيلة منتهية الصلاحية.'
            );
          }
        }
        const savedBatch: InventoryBatch = {
          ...cloneRecord(batch),
          supplierNameSnapshot: supplier.name || supplier.businessName,
        };
        store.state.batches.set(savedBatch.id, savedBatch);
        store.state.movements.set(movement.id, cloneRecord(movement));
        return cloneRecord(savedBatch);
      });
    },

    async inspectBatchAtomic(params) {
      return store.runExclusive(() => {
        const currentBatch = store.state.batches.get(params.batchId);
        if (!currentBatch) {
          throw new InventoryDomainError(
            'BATCH_NOT_FOUND',
            404,
            'Inventory batch was not found.',
            'تشغيلة المخزون غير موجودة.'
          );
        }
        const supplier = store.state.suppliers.get(currentBatch.supplierId) ?? null;
        const { updatedBatch, movement } = applyInspectionStateTransition({
          batch: cloneRecord(currentBatch),
          supplier: supplier ? cloneRecord(supplier) : null,
          inspectionStatus: params.inspectionStatus,
          quarantine: params.quarantine,
          inspectionNotes: params.inspectionNotes,
          verificationEvidence: params.verificationEvidence,
          actorUid: params.actorUid,
          nowIso: params.nowIso,
          nowDate: params.nowDate,
        });
        store.state.batches.set(updatedBatch.id, cloneRecord(updatedBatch));
        if (movement) {
          store.state.movements.set(movement.id, cloneRecord(movement));
        }
        return {
          batch: cloneRecord(updatedBatch),
          movement: movement ? cloneRecord(movement) : null,
        };
      });
    },

    async adjustBatchAtomic(params) {
      return store.runExclusive(() => {
        const currentBatch = store.state.batches.get(params.batchId);
        if (!currentBatch) {
          throw new InventoryDomainError(
            'BATCH_NOT_FOUND',
            404,
            'Inventory batch was not found.',
            'تشغيلة المخزون غير موجودة.'
          );
        }
        const supplier = store.state.suppliers.get(currentBatch.supplierId) ?? null;
        const { updatedBatch, movement } = applyManualStockAdjustment({
          batch: cloneRecord(currentBatch),
          supplier: supplier ? cloneRecord(supplier) : null,
          delta: params.delta,
          reason: params.reason,
          quarantineAction: params.quarantineAction,
          actorUid: params.actorUid,
          nowIso: params.nowIso,
          nowDate: params.nowDate,
        });
        store.state.batches.set(updatedBatch.id, cloneRecord(updatedBatch));
        store.state.movements.set(movement.id, cloneRecord(movement));
        return { batch: cloneRecord(updatedBatch), movement: cloneRecord(movement) };
      });
    },

    async releaseExpiredReservationsAtomic({ nowIso, nowDate, actorUid }) {
      return store.runExclusive(() => {
        let releasedCount = 0;
        let releasedUnits = 0;
        const reservationIds: string[] = [];

        for (const [resId, res] of store.state.reservations.entries()) {
          if (res.status !== 'active' || res.expiresAt > nowIso) {
            continue;
          }
          const batch = store.state.batches.get(res.batchId);
          if (batch) {
            const prevAvail = batch.quantityAvailable;
            const nextAvail = prevAvail + res.quantity;
            const nextReserved = Math.max(0, batch.quantityReserved - res.quantity);
            let nextStatus = batch.status;
            if (batch.status !== 'quarantined' && batch.status !== 'rejected') {
              nextStatus = isBatchExpired(batch.expiryDate, nowDate) ? 'expired' : 'available';
            }
            store.state.batches.set(batch.id, {
              ...batch,
              quantityAvailable: nextAvail,
              quantityReserved: nextReserved,
              status: nextStatus,
              updatedAt: nowIso,
            });
            const movId = makeMovementId();
            store.state.movements.set(movId, {
              id: movId,
              batchId: batch.id,
              productId: res.productId,
              orderId: res.orderId,
              returnInspectionId: null,
              movementType: 'stock_released',
              quantity: res.quantity,
              previousQuantity: prevAvail,
              newQuantity: nextAvail,
              reason: 'Reservation expired after TTL window',
              performedBy: actorUid,
              createdAt: nowIso,
            });
          }

          store.state.reservations.set(resId, {
            ...res,
            status: 'expired',
            releasedAt: nowIso,
            releaseReason: 'Reservation expired after TTL window',
            updatedAt: nowIso,
          });

          releasedCount += 1;
          releasedUnits += res.quantity;
          reservationIds.push(resId);
        }

        return { releasedCount, releasedUnits, reservationIds };
      });
    },

    async createReturnInspectionAtomic(params) {
      return store.runExclusive(() => {
        const order = store.state.orders.get(params.orderId);
        if (!order) {
          throw new InventoryDomainError(
            'ORDER_NOT_FOUND',
            404,
            'Order was not found.',
            'الطلب غير موجود.'
          );
        }
        const batch = store.state.batches.get(params.batchId);
        if (!batch) {
          throw new InventoryDomainError(
            'BATCH_NOT_FOUND',
            404,
            'Inventory batch was not found.',
            'تشغيلة المخزون غير موجودة.'
          );
        }
        if (batch.productId !== params.productId) {
          throw new InventoryDomainError(
            'PRODUCT_BATCH_MISMATCH',
            400,
            'Batch does not belong to the specified product.',
            'التشغيلة لا تتطابق مع المنتج المحدد.'
          );
        }

        const inspId = makeReturnInspectionId();
        const inspection: ReturnInspectionRecord = {
          id: inspId,
          orderId: params.orderId,
          productId: params.productId,
          batchId: params.batchId,
          quantity: params.quantity,
          status: 'pending_inspection',
          reason: params.reason,
          ...(params.inspectionNotes ? { inspectionNotes: params.inspectionNotes } : {}),
          inspectedBy: null,
          inspectedAt: null,
          createdBy: params.actorUid,
          createdAt: params.nowIso,
          updatedAt: params.nowIso,
        };
        const updatedBatch: InventoryBatch = {
          ...batch,
          quantityQuarantined: batch.quantityQuarantined + params.quantity,
          updatedAt: params.nowIso,
        };
        const movId = makeMovementId();
        const movement: InventoryMovement = {
          id: movId,
          batchId: batch.id,
          productId: params.productId,
          orderId: params.orderId,
          returnInspectionId: inspId,
          movementType: 'stock_returned',
          quantity: params.quantity,
          previousQuantity: batch.quantityAvailable,
          newQuantity: batch.quantityAvailable,
          reason: `Returned units quarantined pending inspection: ${params.reason}`,
          performedBy: params.actorUid,
          createdAt: params.nowIso,
        };

        store.state.returnInspections.set(inspId, cloneRecord(inspection));
        store.state.batches.set(batch.id, cloneRecord(updatedBatch));
        store.state.orders.set(order.id, {
          ...order,
          inventoryStatus: 'returned_quarantined',
          updatedAt: params.nowIso,
        });
        store.state.movements.set(movId, cloneRecord(movement));

        return {
          inspection: cloneRecord(inspection),
          batch: cloneRecord(updatedBatch),
          movement: cloneRecord(movement),
        };
      });
    },

    async decideReturnInspectionAtomic(params) {
      return store.runExclusive(() => {
        const current = store.state.returnInspections.get(params.inspectionId);
        if (!current) {
          throw new InventoryDomainError(
            'RETURN_INSPECTION_NOT_FOUND',
            404,
            'Return inspection record was not found.',
            'سجل فحص المرتجع غير موجود.'
          );
        }
        if (current.status !== params.nextStatus) {
          const allowed = ALLOWED_RETURN_INSPECTION_TRANSITIONS[current.status] || [];
          if (!allowed.includes(params.nextStatus)) {
            throw new InventoryDomainError(
              'INVALID_RETURN_INSPECTION_TRANSITION',
              400,
              `Cannot transition return inspection from "${current.status}" to "${params.nextStatus}".`,
              `لا يمكن تغيير حالة فحص المرتجع من "${current.status}" إلى "${params.nextStatus}".`
            );
          }
        } else {
          throw new InventoryDomainError(
            'RETURN_INSPECTION_ALREADY_FINALIZED',
            400,
            'Return inspection already has that status.',
            'تم تطبيق هذه الحالة بالفعل على فحص المرتجع.'
          );
        }

        const batch = store.state.batches.get(current.batchId);
        if (!batch) {
          throw new InventoryDomainError(
            'BATCH_NOT_FOUND',
            404,
            'Associated batch not found.',
            'التشغيلة المرتبطة غير موجودة.'
          );
        }
        const supplier = store.state.suppliers.get(batch.supplierId) ?? null;

        let updatedBatch: InventoryBatch = { ...batch, updatedAt: params.nowIso };
        let movement: InventoryMovement | null = null;

        if (params.nextStatus === 'approved_for_restock') {
          if (!isSupplierEligibleForAllocation(supplier)) {
            throw new InventoryDomainError(
              'SUPPLIER_NOT_VERIFIED',
              400,
              'Cannot restock returned items because the batch supplier is not active and verified.',
              'لا يمكن إعادة المرتجع للمخزون المتاح لأن المورد غير موثق أو غير مفعّل.'
            );
          }
          if (isBatchExpired(batch.expiryDate, params.nowDate)) {
            throw new InventoryDomainError(
              'BATCH_EXPIRED',
              400,
              'Cannot restock units into an expired batch.',
              'لا يمكن إعادة وحدات منتهية الصلاحية للمخزون المتاح.'
            );
          }
          const prevAvail = batch.quantityAvailable;
          const nextAvail = prevAvail + current.quantity;
          updatedBatch = {
            ...batch,
            quantityAvailable: nextAvail,
            quantityQuarantined: Math.max(0, batch.quantityQuarantined - current.quantity),
            status: 'available',
            updatedAt: params.nowIso,
          };
          movement = {
            id: makeMovementId(),
            batchId: batch.id,
            productId: current.productId,
            orderId: current.orderId,
            returnInspectionId: current.id,
            movementType: 'stock_adjusted',
            quantity: current.quantity,
            previousQuantity: prevAvail,
            newQuantity: nextAvail,
            reason:
              params.inspectionNotes ||
              'Returned units inspected and approved for restock',
            performedBy: params.actorUid,
            createdAt: params.nowIso,
          };
        } else if (params.nextStatus === 'rejected') {
          updatedBatch = {
            ...batch,
            quantityQuarantined: Math.max(0, batch.quantityQuarantined - current.quantity),
            updatedAt: params.nowIso,
          };
          movement = {
            id: makeMovementId(),
            batchId: batch.id,
            productId: current.productId,
            orderId: current.orderId,
            returnInspectionId: current.id,
            movementType: 'stock_rejected',
            quantity: current.quantity,
            previousQuantity: batch.quantityAvailable,
            newQuantity: batch.quantityAvailable,
            reason:
              params.inspectionNotes ||
              'Returned units rejected during inspection (unfit for resale)',
            performedBy: params.actorUid,
            createdAt: params.nowIso,
          };
        } else if (params.nextStatus === 'quarantined') {
          movement = {
            id: makeMovementId(),
            batchId: batch.id,
            productId: current.productId,
            orderId: current.orderId,
            returnInspectionId: current.id,
            movementType: 'stock_quarantined',
            quantity: current.quantity,
            previousQuantity: batch.quantityAvailable,
            newQuantity: batch.quantityAvailable,
            reason: params.inspectionNotes || 'Returned units placed in permanent quarantine',
            performedBy: params.actorUid,
            createdAt: params.nowIso,
          };
        }

        const updatedInspection: ReturnInspectionRecord = {
          ...current,
          status: params.nextStatus,
          ...(params.inspectionNotes !== undefined
            ? { inspectionNotes: params.inspectionNotes }
            : {}),
          inspectedBy: params.actorUid,
          inspectedAt: params.nowIso,
          updatedAt: params.nowIso,
        };

        store.state.returnInspections.set(updatedInspection.id, cloneRecord(updatedInspection));
        store.state.batches.set(updatedBatch.id, cloneRecord(updatedBatch));
        if (movement) {
          store.state.movements.set(movement.id, cloneRecord(movement));
        }

        return {
          inspection: cloneRecord(updatedInspection),
          batch: cloneRecord(updatedBatch),
          movement: movement ? cloneRecord(movement) : null,
        };
      });
    },
  };
}

async function requireInventoryAdmin(
  auth: AuthenticatedFirebaseUser,
  backend: InventoryBackend
): Promise<ServiceResponse | null> {
  const isAdmin = await backend.isAdminUser(auth);
  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      body: {
        error: 'ADMIN_REQUIRED',
        messageEn: 'Verified administrator access is required.',
        messageAr: 'يلزم صلاحية مدير موثق لإدارة المخزون.',
      },
    };
  }
  return null;
}

function handleInventoryError(err: unknown, operationLabel: string): ServiceResponse {
  if (err instanceof InventoryDomainError) {
    return {
      ok: false,
      status: err.status,
      body: {
        error: err.code,
        messageEn: err.messageEn,
        messageAr: err.messageAr,
      },
    };
  }
  if (isStarterTierIamLimitationError(err)) {
    return {
      ok: false,
      status: 503,
      body: {
        error: 'INVENTORY_STORAGE_UNAVAILABLE',
        iamLimitation: true,
        messageEn: `${operationLabel} requires Firestore Admin IAM permissions unavailable in this runtime.`,
        messageAr: 'تعذر الوصول إلى قاعدة بيانات المخزون بسبب صلاحيات الخادم.',
      },
    };
  }
  console.error(`Inventory error during ${operationLabel}:`, err);
  return {
    ok: false,
    status: 500,
    body: {
      error: 'INVENTORY_OPERATION_FAILED',
      messageEn: 'Could not complete inventory operation.',
      messageAr: 'تعذر إتمام عملية المخزون.',
    },
  };
}

/**
 * Public sanitized availability endpoint — exposes verified sellable units and nearest expiry only.
 * Never exposes supplier PII or purchaseCostEgp. Never falls back to legacy inStock booleans.
 */
export async function listPublicInventoryAvailabilityServerSide(
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreInventoryBackend();
  const refDate = new Date((deps.now ?? (() => Date.now()))());
  try {
    const [batches, suppliers] = await Promise.all([
      backend.listBatches(),
      backend.listSuppliers(),
    ]);
    const availability = computePublicInventorySummaries(batches, suppliers, refDate);
    return { ok: true, status: 200, body: { availability } };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: true,
        status: 200,
        body: { availability: [], iamLimitation: true },
      };
    }
    return handleInventoryError(err, 'Listing public inventory availability');
  }
}

export async function getAdminInventoryOverviewServerSide(
  auth: AuthenticatedFirebaseUser,
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreInventoryBackend();
  const refDate = new Date((deps.now ?? (() => Date.now()))());
  try {
    const denied = await requireInventoryAdmin(auth, backend);
    if (denied) return denied;

    const [fsProducts, batches, suppliers, movements, reservations, returnInspections] =
      await Promise.all([
        backend.listProducts(),
        backend.listBatches(),
        backend.listSuppliers(),
        backend.listMovements(250),
        backend.listReservations(250),
        backend.listReturnInspections(200),
      ]);

    const mergedProductsMap = new Map<string, Product>();
    if (deps.trustedCatalogMap) {
      for (const [id, p] of deps.trustedCatalogMap.entries()) {
        mergedProductsMap.set(id, p);
      }
    }
    for (const p of fsProducts) {
      mergedProductsMap.set(p.id, p);
    }

    const overview = computeAdminInventoryOverview({
      catalogProducts: Array.from(mergedProductsMap.values()),
      batches,
      suppliers,
      reservations,
      returnInspections,
      referenceDate: refDate,
    });

    return {
      ok: true,
      status: 200,
      body: {
        overview,
        batches,
        movements,
        reservations,
        returnInspections,
      },
    };
  } catch (err) {
    return handleInventoryError(err, 'Loading inventory overview');
  }
}

export async function listAdminInventoryBatchesServerSide(
  auth: AuthenticatedFirebaseUser,
  query: Record<string, unknown>,
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreInventoryBackend();
  const refDate = new Date((deps.now ?? (() => Date.now()))());
  try {
    const denied = await requireInventoryAdmin(auth, backend);
    if (denied) return denied;

    let batches = await backend.listBatches();
    const productId = typeof query.productId === 'string' ? query.productId.trim() : '';
    const supplierId = typeof query.supplierId === 'string' ? query.supplierId.trim() : '';
    const status = typeof query.status === 'string' ? query.status.trim() : '';
    const inspectionStatus =
      typeof query.inspectionStatus === 'string' ? query.inspectionStatus.trim() : '';
    const expiryStatus =
      typeof query.expiryStatus === 'string' ? query.expiryStatus.trim() : '';
    const stockStatus =
      typeof query.stockStatus === 'string' ? query.stockStatus.trim() : '';
    const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';

    if (productId) {
      batches = batches.filter((b) => b.productId === productId);
    }
    if (supplierId) {
      batches = batches.filter((b) => b.supplierId === supplierId);
    }
    if (status) {
      batches = batches.filter((b) => b.status === status);
    }
    if (inspectionStatus) {
      batches = batches.filter((b) => b.inspectionStatus === inspectionStatus);
    }
    if (expiryStatus === 'expired') {
      batches = batches.filter(
        (b) => b.status === 'expired' || isBatchExpired(b.expiryDate, refDate)
      );
    } else if (expiryStatus === 'expiring_soon') {
      batches = batches.filter(
        (b) => !isBatchExpired(b.expiryDate, refDate) && isBatchExpiringSoon(b.expiryDate, refDate)
      );
    } else if (expiryStatus === 'valid') {
      batches = batches.filter((b) => !isBatchExpired(b.expiryDate, refDate));
    }
    if (stockStatus === 'in_stock') {
      batches = batches.filter((b) => b.quantityAvailable > 0);
    } else if (stockStatus === 'low_stock') {
      batches = batches.filter(
        (b) => b.quantityAvailable > 0 && b.quantityAvailable <= LOW_STOCK_THRESHOLD_UNITS
      );
    } else if (stockStatus === 'out_of_stock') {
      batches = batches.filter((b) => b.quantityAvailable <= 0);
    }
    if (q) {
      batches = batches.filter(
        (b) =>
          b.batchNumber.toLowerCase().includes(q) ||
          b.supplierInvoiceReference.toLowerCase().includes(q) ||
          b.productId.toLowerCase().includes(q) ||
          (b.supplierNameSnapshot || '').toLowerCase().includes(q)
      );
    }

    return { ok: true, status: 200, body: { batches } };
  } catch (err) {
    return handleInventoryError(err, 'Listing inventory batches');
  }
}

export async function receiveAdminStockBatchServerSide(
  params: { auth: AuthenticatedFirebaseUser; body: unknown },
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  const validation = validateReceiveStockBody(params.body);
  if (!validation.ok) {
    return {
      ok: false,
      status: validation.status,
      body: {
        error: validation.error,
        messageEn: validation.messageEn,
        messageAr: validation.messageAr,
      },
    };
  }

  const backend = deps.backend ?? createFirestoreInventoryBackend();
  try {
    const denied = await requireInventoryAdmin(params.auth, backend);
    if (denied) return denied;

    // Verify product exists (never auto-create catalog product during receiving)
    let product = await backend.getProduct(validation.data.productId);
    if (!product && deps.trustedCatalogMap) {
      product = deps.trustedCatalogMap.get(validation.data.productId) ?? null;
    }
    if (!product) {
      return {
        ok: false,
        status: 404,
        body: {
          error: 'PRODUCT_NOT_FOUND',
          messageEn:
            'Catalog product was not found. Create the product in the catalog before receiving stock.',
          messageAr: 'المنتج غير موجود في الكتالوج. يجب إضافة المنتج أولاً قبل استلام المخزون.',
        },
      };
    }

    const nowMs = (deps.now ?? (() => Date.now()))();
    const nowDate = new Date(nowMs);
    const nowIso = nowDate.toISOString();
    const batchId = makeBatchId();
    const approveImmediately = validation.data.approveImmediately;

    const batch: InventoryBatch = {
      id: batchId,
      productId: product.id,
      supplierId: validation.data.supplierId,
      supplierInvoiceReference: validation.data.supplierInvoiceReference,
      batchNumber: validation.data.batchNumber,
      manufactureDate: validation.data.manufactureDate,
      expiryDate: validation.data.expiryDate,
      quantityReceived: validation.data.quantityReceived,
      quantityAvailable: approveImmediately ? validation.data.quantityReceived : 0,
      quantityReserved: 0,
      quantityDispatched: 0,
      quantityQuarantined: 0,
      purchaseCostEgp: validation.data.purchaseCostEgp,
      status: approveImmediately ? 'available' : 'pending_inspection',
      inspectionStatus: approveImmediately ? 'approved' : 'pending',
      ...(validation.data.inspectionNotes
        ? { inspectionNotes: validation.data.inspectionNotes }
        : {}),
      ...(validation.data.verificationEvidence
        ? { verificationEvidence: validation.data.verificationEvidence }
        : {}),
      inspectedAt: approveImmediately ? nowIso : null,
      inspectedBy: approveImmediately ? params.auth.uid : null,
      receivedAt: nowIso,
      receivedBy: params.auth.uid,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const movement: InventoryMovement = {
      id: makeMovementId(),
      batchId,
      productId: product.id,
      orderId: null,
      returnInspectionId: null,
      movementType: 'stock_received',
      quantity: validation.data.quantityReceived,
      previousQuantity: 0,
      newQuantity: batch.quantityAvailable,
      reason: `Stock received from invoice ${validation.data.supplierInvoiceReference} (batch ${validation.data.batchNumber})`,
      performedBy: params.auth.uid,
      createdAt: nowIso,
    };

    const createdBatch = await backend.receiveStockAtomic({
      batch,
      movement,
      approveImmediately,
      nowDate,
    });

    return {
      ok: true,
      status: 201,
      body: { batch: createdBatch, movement },
    };
  } catch (err) {
    return handleInventoryError(err, 'Receiving stock batch');
  }
}

export async function inspectAdminBatchServerSide(
  params: { auth: AuthenticatedFirebaseUser; batchId: string; body: unknown },
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  if (!isValidFirestoreDocId(params.batchId)) {
    return {
      ok: false,
      status: 400,
      body: {
        error: 'INVALID_BATCH_ID',
        messageEn: 'Invalid batch ID.',
        messageAr: 'معرّف التشغيلة غير صالح.',
      },
    };
  }
  const validation = validateInspectBatchBody(params.body);
  if (!validation.ok) {
    return {
      ok: false,
      status: validation.status,
      body: {
        error: validation.error,
        messageEn: validation.messageEn,
        messageAr: validation.messageAr,
      },
    };
  }

  const backend = deps.backend ?? createFirestoreInventoryBackend();
  try {
    const denied = await requireInventoryAdmin(params.auth, backend);
    if (denied) return denied;

    const nowMs = (deps.now ?? (() => Date.now()))();
    const nowDate = new Date(nowMs);
    const result = await backend.inspectBatchAtomic({
      batchId: params.batchId,
      inspectionStatus: validation.data.inspectionStatus,
      quarantine: validation.data.quarantine,
      inspectionNotes: validation.data.inspectionNotes,
      verificationEvidence: validation.data.verificationEvidence,
      actorUid: params.auth.uid,
      nowIso: nowDate.toISOString(),
      nowDate,
    });

    return { ok: true, status: 200, body: result };
  } catch (err) {
    return handleInventoryError(err, 'Inspecting inventory batch');
  }
}

export async function adjustAdminBatchStockServerSide(
  params: { auth: AuthenticatedFirebaseUser; batchId: string; body: unknown },
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  if (!isValidFirestoreDocId(params.batchId)) {
    return {
      ok: false,
      status: 400,
      body: {
        error: 'INVALID_BATCH_ID',
        messageEn: 'Invalid batch ID.',
        messageAr: 'معرّف التشغيلة غير صالح.',
      },
    };
  }
  const validation = validateAdjustStockBody(params.body);
  if (!validation.ok) {
    return {
      ok: false,
      status: validation.status,
      body: {
        error: validation.error,
        messageEn: validation.messageEn,
        messageAr: validation.messageAr,
      },
    };
  }

  const backend = deps.backend ?? createFirestoreInventoryBackend();
  try {
    const denied = await requireInventoryAdmin(params.auth, backend);
    if (denied) return denied;

    const nowMs = (deps.now ?? (() => Date.now()))();
    const nowDate = new Date(nowMs);
    const result = await backend.adjustBatchAtomic({
      batchId: params.batchId,
      delta: validation.data.delta,
      reason: validation.data.reason,
      quarantineAction: validation.data.quarantineAction ?? 'none',
      actorUid: params.auth.uid,
      nowIso: nowDate.toISOString(),
      nowDate,
    });

    return { ok: true, status: 200, body: result };
  } catch (err) {
    return handleInventoryError(err, 'Adjusting batch stock');
  }
}

export async function listAdminInventoryMovementsServerSide(
  auth: AuthenticatedFirebaseUser,
  query: Record<string, unknown>,
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreInventoryBackend();
  try {
    const denied = await requireInventoryAdmin(auth, backend);
    if (denied) return denied;

    let movements = await backend.listMovements(300);
    const batchId = typeof query.batchId === 'string' ? query.batchId.trim() : '';
    const productId = typeof query.productId === 'string' ? query.productId.trim() : '';
    const orderId = typeof query.orderId === 'string' ? query.orderId.trim() : '';
    const movementType =
      typeof query.movementType === 'string' ? query.movementType.trim() : '';

    if (batchId) movements = movements.filter((m) => m.batchId === batchId);
    if (productId) movements = movements.filter((m) => m.productId === productId);
    if (orderId) movements = movements.filter((m) => m.orderId === orderId);
    if (movementType) movements = movements.filter((m) => m.movementType === movementType);

    return { ok: true, status: 200, body: { movements } };
  } catch (err) {
    return handleInventoryError(err, 'Listing inventory movements');
  }
}

export async function listAdminInventoryReservationsServerSide(
  auth: AuthenticatedFirebaseUser,
  query: Record<string, unknown>,
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreInventoryBackend();
  try {
    const denied = await requireInventoryAdmin(auth, backend);
    if (denied) return denied;

    let reservations = await backend.listReservations(300);
    const orderId = typeof query.orderId === 'string' ? query.orderId.trim() : '';
    const batchId = typeof query.batchId === 'string' ? query.batchId.trim() : '';
    const productId = typeof query.productId === 'string' ? query.productId.trim() : '';
    const status = typeof query.status === 'string' ? query.status.trim() : '';

    if (orderId) reservations = reservations.filter((r) => r.orderId === orderId);
    if (batchId) reservations = reservations.filter((r) => r.batchId === batchId);
    if (productId) reservations = reservations.filter((r) => r.productId === productId);
    if (status) reservations = reservations.filter((r) => r.status === status);

    return { ok: true, status: 200, body: { reservations } };
  } catch (err) {
    return handleInventoryError(err, 'Listing inventory reservations');
  }
}

export async function releaseExpiredReservationsServerSide(
  deps: InventoryServiceDependencies = {},
  actorUid = 'system_reservation_expiry'
): Promise<{ releasedCount: number; releasedUnits: number; reservationIds: string[] }> {
  const backend = deps.backend ?? createFirestoreInventoryBackend();
  const nowMs = (deps.now ?? (() => Date.now()))();
  const nowDate = new Date(nowMs);
  return backend.releaseExpiredReservationsAtomic({
    nowIso: nowDate.toISOString(),
    nowDate,
    actorUid,
  });
}

export async function releaseExpiredReservationsAdminServerSide(
  auth: AuthenticatedFirebaseUser,
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreInventoryBackend();
  try {
    const denied = await requireInventoryAdmin(auth, backend);
    if (denied) return denied;

    const result = await releaseExpiredReservationsServerSide(deps, auth.uid);
    return { ok: true, status: 200, body: result };
  } catch (err) {
    return handleInventoryError(err, 'Releasing expired reservations');
  }
}

export async function listAdminReturnInspectionsServerSide(
  auth: AuthenticatedFirebaseUser,
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreInventoryBackend();
  try {
    const denied = await requireInventoryAdmin(auth, backend);
    if (denied) return denied;
    const returnInspections = await backend.listReturnInspections(250);
    return { ok: true, status: 200, body: { returnInspections } };
  } catch (err) {
    return handleInventoryError(err, 'Listing return inspections');
  }
}

export async function createAdminReturnInspectionServerSide(
  params: { auth: AuthenticatedFirebaseUser; body: unknown },
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  const validation = validateCreateReturnInspectionBody(params.body);
  if (!validation.ok) {
    return {
      ok: false,
      status: validation.status,
      body: {
        error: validation.error,
        messageEn: validation.messageEn,
        messageAr: validation.messageAr,
      },
    };
  }

  const backend = deps.backend ?? createFirestoreInventoryBackend();
  try {
    const denied = await requireInventoryAdmin(params.auth, backend);
    if (denied) return denied;

    const nowIso = new Date((deps.now ?? (() => Date.now()))()).toISOString();
    const result = await backend.createReturnInspectionAtomic({
      orderId: validation.data.orderId,
      productId: validation.data.productId,
      batchId: validation.data.batchId,
      quantity: validation.data.quantity,
      reason: validation.data.reason,
      inspectionNotes: validation.data.inspectionNotes,
      actorUid: params.auth.uid,
      nowIso,
    });

    return { ok: true, status: 201, body: result };
  } catch (err) {
    return handleInventoryError(err, 'Creating return inspection');
  }
}

export async function decideAdminReturnInspectionServerSide(
  params: { auth: AuthenticatedFirebaseUser; inspectionId: string; body: unknown },
  deps: InventoryServiceDependencies = {}
): Promise<ServiceResponse> {
  if (!isValidFirestoreDocId(params.inspectionId)) {
    return {
      ok: false,
      status: 400,
      body: {
        error: 'INVALID_INSPECTION_ID',
        messageEn: 'Invalid return inspection ID.',
        messageAr: 'معرّف فحص المرتجع غير صالح.',
      },
    };
  }
  const validation = validateReturnInspectionDecisionBody(params.body);
  if (!validation.ok) {
    return {
      ok: false,
      status: validation.status,
      body: {
        error: validation.error,
        messageEn: validation.messageEn,
        messageAr: validation.messageAr,
      },
    };
  }

  const backend = deps.backend ?? createFirestoreInventoryBackend();
  try {
    const denied = await requireInventoryAdmin(params.auth, backend);
    if (denied) return denied;

    const nowMs = (deps.now ?? (() => Date.now()))();
    const nowDate = new Date(nowMs);
    const result = await backend.decideReturnInspectionAtomic({
      inspectionId: params.inspectionId,
      nextStatus: validation.data.status,
      inspectionNotes: validation.data.inspectionNotes,
      actorUid: params.auth.uid,
      nowIso: nowDate.toISOString(),
      nowDate,
    });

    return { ok: true, status: 200, body: result };
  } catch (err) {
    return handleInventoryError(err, 'Deciding return inspection');
  }
}

export function buildReservationExpiresIso(reservedAtMs: number): string {
  return new Date(reservedAtMs + DEFAULT_RESERVATION_TTL_HOURS * 60 * 60 * 1000).toISOString();
}
