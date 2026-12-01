import React, { useState, useEffect } from 'react';
import {
  Boxes,
  Plus,
  Search,
  RefreshCw,
  AlertTriangle,
  Loader2,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  Clock,
  SlidersHorizontal,
  History,
  RotateCcw,
  CalendarClock,
  X,
  ClipboardCheck,
} from 'lucide-react';
import type {
  InventoryBatch,
  InventoryBatchStatus,
  InventoryInspectionStatus,
  InventoryMovement,
  InventoryMovementType,
  InventoryReservation,
  Product,
  ReturnInspectionRecord,
  ReturnInspectionStatus,
  Supplier,
} from '../types';
import {
  ALLOWED_RETURN_INSPECTION_TRANSITIONS,
  INVENTORY_MOVEMENT_TYPES,
  isBatchExpired,
  isBatchExpiringSoon,
  isSupplierEligibleForAllocation,
  LOW_STOCK_THRESHOLD_UNITS,
} from '../shared/inventoryConstants';
import {
  adjustAdminBatchStock,
  AdjustBatchStockPayload,
  AdminInventoryOverviewResult,
  AdminInventoryOverviewStats,
  BatchMutationResult,
  createAdminReturnInspection,
  CreateReturnInspectionPayload,
  decideAdminReturnInspection,
  DecideReturnInspectionPayload,
  fetchAdminInventoryOverview,
  inspectAdminBatch,
  InspectBatchPayload,
  receiveAdminStockBatch,
  ReceiveStockBatchPayload,
  releaseExpiredAdminReservations,
  ReleaseExpiredReservationsResult,
  ReturnInspectionMutationResult,
} from '../services/inventoryApiService';

export interface InventoryTabProps {
  products: Product[];
  suppliers: Supplier[];
  searchQuery?: string;
  initialProductFilter?: string;
  onShowToast: (msg: string) => void;
  onOverviewLoaded?: (overview: AdminInventoryOverviewStats) => void;
  initialOverviewData?: {
    overview: AdminInventoryOverviewStats;
    batches: InventoryBatch[];
    movements: InventoryMovement[];
    reservations: InventoryReservation[];
    returnInspections: ReturnInspectionRecord[];
  } | null;
  loadOverviewImpl?: () => Promise<AdminInventoryOverviewResult>;
  receiveStockImpl?: (payload: ReceiveStockBatchPayload) => Promise<BatchMutationResult>;
  inspectBatchImpl?: (
    batchId: string,
    payload: InspectBatchPayload
  ) => Promise<BatchMutationResult>;
  adjustBatchImpl?: (
    batchId: string,
    payload: AdjustBatchStockPayload
  ) => Promise<BatchMutationResult>;
  releaseExpiredImpl?: () => Promise<ReleaseExpiredReservationsResult>;
  createReturnImpl?: (
    payload: CreateReturnInspectionPayload
  ) => Promise<ReturnInspectionMutationResult>;
  decideReturnImpl?: (
    inspectionId: string,
    payload: DecideReturnInspectionPayload
  ) => Promise<ReturnInspectionMutationResult>;
}

type InventorySubTab = 'batches' | 'movements' | 'reservations' | 'returns';

const BATCH_STATUS_CLASSES: Record<InventoryBatchStatus, string> = {
  available: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  pending_inspection: 'bg-sky-50 text-sky-800 border border-sky-200',
  quarantined: 'bg-amber-50 text-amber-800 border border-amber-200',
  expired: 'bg-rose-50 text-rose-700 border border-rose-200',
  depleted: 'bg-slate-100 text-slate-600 border border-slate-200',
  rejected: 'bg-rose-100 text-rose-800 border border-rose-300',
};

const INSPECTION_BADGE_CLASSES: Record<InventoryInspectionStatus, string> = {
  approved: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  pending: 'bg-amber-50 text-amber-800 border border-amber-200',
  rejected: 'bg-rose-50 text-rose-700 border border-rose-200',
};

const RETURN_STATUS_CLASSES: Record<ReturnInspectionStatus, string> = {
  returned: 'bg-slate-100 text-slate-700 border border-slate-200',
  pending_inspection: 'bg-amber-50 text-amber-800 border border-amber-200',
  approved_for_restock: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  quarantined: 'bg-orange-50 text-orange-800 border border-orange-200',
  rejected: 'bg-rose-50 text-rose-700 border border-rose-200',
};

export const InventoryTab: React.FC<InventoryTabProps> = ({
  products,
  suppliers,
  searchQuery = '',
  initialProductFilter = '',
  onShowToast,
  onOverviewLoaded,
  initialOverviewData,
  loadOverviewImpl,
  receiveStockImpl,
  inspectBatchImpl,
  adjustBatchImpl,
  releaseExpiredImpl,
  createReturnImpl,
  decideReturnImpl,
}) => {
  const [subTab, setSubTab] = useState<InventorySubTab>('batches');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [iamLimitation, setIamLimitation] = useState<boolean>(false);

  const [overview, setOverview] = useState<AdminInventoryOverviewStats | null>(
    initialOverviewData?.overview ?? null
  );
  const [batches, setBatches] = useState<InventoryBatch[]>(
    initialOverviewData?.batches ?? []
  );
  const [movements, setMovements] = useState<InventoryMovement[]>(
    initialOverviewData?.movements ?? []
  );
  const [reservations, setReservations] = useState<InventoryReservation[]>(
    initialOverviewData?.reservations ?? []
  );
  const [returnInspections, setReturnInspections] = useState<ReturnInspectionRecord[]>(
    initialOverviewData?.returnInspections ?? []
  );

  // Batch filters
  const [productFilter, setProductFilter] = useState<string>(initialProductFilter);
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [batchSearch, setBatchSearch] = useState<string>('');
  const [expiryFilter, setExpiryFilter] = useState<'all' | 'valid' | 'expiring_soon' | 'expired'>('all');
  const [inspectionFilter, setInspectionFilter] = useState<'all' | InventoryInspectionStatus>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');

  // Movement filter
  const [movementTypeFilter, setMovementTypeFilter] = useState<'all' | InventoryMovementType>('all');

  // Receive Stock Modal
  const [isReceiveOpen, setIsReceiveOpen] = useState<boolean>(false);
  const [recProductId, setRecProductId] = useState<string>(products[0]?.id || '');
  const [recSupplierId, setRecSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [recInvoiceRef, setRecInvoiceRef] = useState<string>('');
  const [recBatchNumber, setRecBatchNumber] = useState<string>('');
  const [recMfgDate, setRecMfgDate] = useState<string>('');
  const [recExpiryDate, setRecExpiryDate] = useState<string>('');
  const [recQuantity, setRecQuantity] = useState<string>('10');
  const [recPurchaseCost, setRecPurchaseCost] = useState<string>('400');
  const [recEvidence, setRecEvidence] = useState<string>('');
  const [recNotes, setRecNotes] = useState<string>('');
  const [recApproveImmediately, setRecApproveImmediately] = useState<boolean>(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [recSubmitting, setRecSubmitting] = useState<boolean>(false);

  // Inspect Batch Modal
  const [inspectTarget, setInspectTarget] = useState<InventoryBatch | null>(null);
  const [inspectStatus, setInspectStatus] = useState<InventoryInspectionStatus>('approved');
  const [inspectQuarantine, setInspectQuarantine] = useState<boolean>(false);
  const [inspectEvidence, setInspectEvidence] = useState<string>('');
  const [inspectNotes, setInspectNotes] = useState<string>('');
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectSubmitting, setInspectSubmitting] = useState<boolean>(false);

  // Adjust Stock Modal
  const [adjustTarget, setAdjustTarget] = useState<InventoryBatch | null>(null);
  const [adjustDelta, setAdjustDelta] = useState<string>('0');
  const [adjustQuarantineAction, setAdjustQuarantineAction] = useState<
    'none' | 'quarantine' | 'release_quarantine'
  >('none');
  const [adjustReason, setAdjustReason] = useState<string>('');
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [adjustSubmitting, setAdjustSubmitting] = useState<boolean>(false);

  // Release Expired loading
  const [releasingExpired, setReleasingExpired] = useState<boolean>(false);

  // Return Inspection Create Modal & Decision
  const [isCreateReturnOpen, setIsCreateReturnOpen] = useState<boolean>(false);
  const [retOrderId, setRetOrderId] = useState<string>('');
  const [retBatchId, setRetBatchId] = useState<string>('');
  const [retQuantity, setRetQuantity] = useState<string>('1');
  const [retReason, setRetReason] = useState<string>('');
  const [retNotes, setRetNotes] = useState<string>('');
  const [retError, setRetError] = useState<string | null>(null);
  const [retSubmitting, setRetSubmitting] = useState<boolean>(false);
  const [decidingReturnId, setDecidingReturnId] = useState<string | null>(null);

  useEffect(() => {
    setProductFilter(initialProductFilter);
  }, [initialProductFilter]);

  useEffect(() => {
    if (!recProductId && products.length > 0) {
      setRecProductId(products[0].id);
    }
  }, [products, recProductId]);

  useEffect(() => {
    if (!recSupplierId && suppliers.length > 0) {
      setRecSupplierId(suppliers[0].id);
    }
  }, [suppliers, recSupplierId]);

  const productsById = React.useMemo(
    () => new Map<string, Product>(products.map((p) => [p.id, p])),
    [products]
  );
  const suppliersById = React.useMemo(
    () => new Map<string, Supplier>(suppliers.map((s) => [s.id, s])),
    [suppliers]
  );

  const uniqueBrands = React.useMemo(
    () =>
      Array.from(new Set(products.map((p) => p.brand).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b)
      ),
    [products]
  );

  const loadOverview = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    setIamLimitation(false);
    const loader = loadOverviewImpl ?? (() => fetchAdminInventoryOverview());
    const res = await loader();
    if (res.ok && res.overview) {
      setOverview(res.overview);
      setBatches(res.batches);
      setMovements(res.movements);
      setReservations(res.reservations);
      setReturnInspections(res.returnInspections);
      onOverviewLoaded?.(res.overview);
    } else {
      setError(res.messageEn || 'Could not load verified batch inventory.');
      setIamLimitation(Boolean(res.iamLimitation));
    }
    setLoading(false);
  }, [loadOverviewImpl, onOverviewLoaded]);

  useEffect(() => {
    if (initialOverviewData !== undefined) return;
    if (typeof window === 'undefined') return;
    void loadOverview();
  }, [initialOverviewData, loadOverview]);

  const filteredBatches = React.useMemo(() => {
    const combined = (batchSearch || searchQuery).trim().toLowerCase();
    return batches.filter((b) => {
      const prod = productsById.get(b.productId);
      if (productFilter && b.productId !== productFilter) return false;
      if (brandFilter !== 'all' && prod?.brand !== brandFilter) return false;
      if (supplierFilter !== 'all' && b.supplierId !== supplierFilter) return false;
      if (inspectionFilter !== 'all' && b.inspectionStatus !== inspectionFilter) return false;
      if (expiryFilter === 'expired') {
        if (!(b.status === 'expired' || isBatchExpired(b.expiryDate))) return false;
      } else if (expiryFilter === 'expiring_soon') {
        if (!(!isBatchExpired(b.expiryDate) && isBatchExpiringSoon(b.expiryDate))) return false;
      } else if (expiryFilter === 'valid') {
        if (isBatchExpired(b.expiryDate)) return false;
      }
      if (stockFilter === 'in_stock' && b.quantityAvailable <= 0) return false;
      if (
        stockFilter === 'low_stock' &&
        !(b.quantityAvailable > 0 && b.quantityAvailable <= LOW_STOCK_THRESHOLD_UNITS)
      ) {
        return false;
      }
      if (stockFilter === 'out_of_stock' && b.quantityAvailable > 0) return false;

      if (!combined) return true;
      const supName = (
        suppliersById.get(b.supplierId)?.name ||
        b.supplierNameSnapshot ||
        ''
      ).toLowerCase();
      return (
        b.batchNumber.toLowerCase().includes(combined) ||
        b.supplierInvoiceReference.toLowerCase().includes(combined) ||
        b.productId.toLowerCase().includes(combined) ||
        (prod?.name || '').toLowerCase().includes(combined) ||
        (prod?.brand || '').toLowerCase().includes(combined) ||
        supName.includes(combined)
      );
    });
  }, [
    batches,
    productsById,
    suppliersById,
    productFilter,
    brandFilter,
    supplierFilter,
    inspectionFilter,
    expiryFilter,
    stockFilter,
    batchSearch,
    searchQuery,
  ]);

  const filteredMovements = React.useMemo(() => {
    return movements.filter((m) => {
      if (movementTypeFilter !== 'all' && m.movementType !== movementTypeFilter) return false;
      if (productFilter && m.productId !== productFilter) return false;
      return true;
    });
  }, [movements, movementTypeFilter, productFilter]);

  const selectedReceiveSupplier = suppliersById.get(recSupplierId);
  const canApproveImmediately = isSupplierEligibleForAllocation(selectedReceiveSupplier);

  const handleReceiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecError(null);
    const qty = Number(recQuantity);
    const cost = Number(recPurchaseCost);
    if (!recProductId) {
      setRecError('Select an existing catalog product first.');
      return;
    }
    if (!recSupplierId) {
      setRecError('Select an existing supplier first.');
      return;
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      setRecError('Received quantity must be a positive integer.');
      return;
    }
    if (!Number.isFinite(cost) || cost < 0) {
      setRecError('Purchase cost (EGP) must be a valid non-negative amount.');
      return;
    }

    setRecSubmitting(true);
    const receiver = receiveStockImpl ?? ((p: ReceiveStockBatchPayload) => receiveAdminStockBatch(p));
    const res = await receiver({
      productId: recProductId,
      supplierId: recSupplierId,
      supplierInvoiceReference: recInvoiceRef.trim(),
      batchNumber: recBatchNumber.trim(),
      manufactureDate: recMfgDate.trim() || null,
      expiryDate: recExpiryDate.trim() || null,
      quantityReceived: qty,
      purchaseCostEgp: cost,
      ...(recEvidence.trim() ? { verificationEvidence: recEvidence.trim() } : {}),
      ...(recNotes.trim() ? { inspectionNotes: recNotes.trim() } : {}),
      approveImmediately: canApproveImmediately ? recApproveImmediately : false,
    });
    setRecSubmitting(false);

    if (!res.ok || !res.batch) {
      setRecError(res.messageEn || 'Failed to receive stock batch.');
      return;
    }

    setIsReceiveOpen(false);
    setRecInvoiceRef('');
    setRecBatchNumber('');
    setRecMfgDate('');
    setRecExpiryDate('');
    setRecEvidence('');
    setRecNotes('');
    setRecApproveImmediately(false);
    onShowToast(
      `Received batch ${res.batch.batchNumber} (${res.batch.quantityReceived} units).`
    );
    await loadOverview();
  };

  const handleInspectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectTarget) return;
    setInspectError(null);
    setInspectSubmitting(true);
    const inspector =
      inspectBatchImpl ??
      ((id: string, body: InspectBatchPayload) => inspectAdminBatch(id, body));
    const res = await inspector(inspectTarget.id, {
      inspectionStatus: inspectStatus,
      quarantine: inspectQuarantine,
      ...(inspectNotes.trim() ? { inspectionNotes: inspectNotes.trim() } : {}),
      ...(inspectEvidence.trim() ? { verificationEvidence: inspectEvidence.trim() } : {}),
    });
    setInspectSubmitting(false);
    if (!res.ok || !res.batch) {
      setInspectError(res.messageEn || 'Could not update batch inspection.');
      return;
    }
    setInspectTarget(null);
    onShowToast(`Batch ${res.batch.batchNumber} updated (${res.batch.status}).`);
    await loadOverview();
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setAdjustError(null);
    const deltaNum = Number(adjustDelta);
    if (!Number.isInteger(deltaNum)) {
      setAdjustError('Delta must be an integer.');
      return;
    }
    if (adjustReason.trim().length < 3) {
      setAdjustError('A clear adjustment reason (min 3 characters) is mandatory.');
      return;
    }

    setAdjustSubmitting(true);
    const adjuster =
      adjustBatchImpl ??
      ((id: string, body: AdjustBatchStockPayload) => adjustAdminBatchStock(id, body));
    const res = await adjuster(adjustTarget.id, {
      delta: deltaNum,
      reason: adjustReason.trim(),
      quarantineAction: adjustQuarantineAction,
    });
    setAdjustSubmitting(false);
    if (!res.ok || !res.batch) {
      setAdjustError(res.messageEn || 'Could not adjust batch stock.');
      return;
    }
    setAdjustTarget(null);
    onShowToast(`Recorded stock adjustment for batch ${res.batch.batchNumber}.`);
    await loadOverview();
  };

  const handleReleaseExpired = async () => {
    setReleasingExpired(true);
    const releaser = releaseExpiredImpl ?? (() => releaseExpiredAdminReservations());
    const res = await releaser();
    setReleasingExpired(false);
    if (!res.ok) {
      onShowToast(res.messageEn || 'Failed to release expired reservations.');
      return;
    }
    onShowToast(
      `Released ${res.releasedCount} expired reservation(s) (${res.releasedUnits} units restored).`
    );
    await loadOverview();
  };

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    setRetError(null);
    const batch = batches.find((b) => b.id === retBatchId);
    const qty = Number(retQuantity);
    if (!retOrderId.trim()) {
      setRetError('Order ID is required.');
      return;
    }
    if (!batch) {
      setRetError('Select the inventory batch associated with the return.');
      return;
    }
    if (!Number.isInteger(qty) || qty < 1) {
      setRetError('Returned quantity must be a positive integer.');
      return;
    }
    if (retReason.trim().length < 3) {
      setRetError('Return reason is required.');
      return;
    }

    setRetSubmitting(true);
    const creator =
      createReturnImpl ??
      ((body: CreateReturnInspectionPayload) => createAdminReturnInspection(body));
    const res = await creator({
      orderId: retOrderId.trim(),
      productId: batch.productId,
      batchId: batch.id,
      quantity: qty,
      reason: retReason.trim(),
      ...(retNotes.trim() ? { inspectionNotes: retNotes.trim() } : {}),
    });
    setRetSubmitting(false);
    if (!res.ok) {
      setRetError(res.messageEn || 'Could not record return inspection.');
      return;
    }
    setIsCreateReturnOpen(false);
    setRetOrderId('');
    setRetReason('');
    setRetNotes('');
    onShowToast('Return logged into quarantine for inspection (not auto-restocked).');
    await loadOverview();
  };

  const handleDecideReturn = async (
    inspectionId: string,
    nextStatus: ReturnInspectionStatus
  ) => {
    setDecidingReturnId(inspectionId);
    const decider =
      decideReturnImpl ??
      ((id: string, body: DecideReturnInspectionPayload) =>
        decideAdminReturnInspection(id, body));
    const res = await decider(inspectionId, { status: nextStatus });
    setDecidingReturnId(null);
    if (!res.ok) {
      onShowToast(res.messageEn || 'Could not update return inspection.');
      return;
    }
    onShowToast(`Return inspection marked ${nextStatus.replace(/_/g, ' ')}.`);
    await loadOverview();
  };

  return (
    <div className="p-4 sm:p-8 space-y-6" data-testid="admin-inventory-panel">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-serif-brand text-slate-900">
            Batch Inventory & Traceability
          </h1>
          <p className="text-xs text-slate-500">
            FEFO physical lot tracking, inspection approvals, COD reservations, audit movements, and return quarantine.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRecError(null);
              setIsReceiveOpen(true);
            }}
            data-testid="receive-stock-btn"
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Receive Stock Batch</span>
          </button>
        </div>
      </div>

      {/* Overview KPI Cards (Calculated strictly from batch & reservation data) */}
      {overview && (
        <div
          data-testid="inventory-overview-kpis"
          className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3"
        >
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200">
            <span className="text-[11px] text-slate-500">Catalog Products</span>
            <div className="text-xl font-bold font-mono text-slate-900 mt-1">
              {overview.totalCatalogProducts}
            </div>
            <span className="text-[10px] text-slate-400">Canonical SKU count</span>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/30">
            <span className="text-[11px] text-emerald-700 font-semibold">With Verified Stock</span>
            <div className="text-xl font-bold font-mono text-emerald-800 mt-1">
              {overview.productsWithVerifiedStock}
            </div>
            <span className="text-[10px] text-emerald-700">
              {overview.totalAvailableUnits} sellable units
            </span>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200">
            <span className="text-[11px] text-slate-500">Without Stock</span>
            <div className="text-xl font-bold font-mono text-slate-900 mt-1">
              {overview.productsWithoutVerifiedStock}
            </div>
            <span className="text-[10px] text-amber-700 font-semibold">
              Low stock (&le;{LOW_STOCK_THRESHOLD_UNITS}): {overview.productsLowStock}
            </span>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-amber-200 bg-amber-50/30">
            <span className="text-[11px] text-amber-800 font-semibold">Pending / Quarantined</span>
            <div className="text-xl font-bold font-mono text-amber-900 mt-1">
              {overview.pendingInspectionBatches} / {overview.quarantinedBatches}
            </div>
            <span className="text-[10px] text-rose-700">
              Expired: {overview.expiredBatches} · Soon: {overview.expiringSoonBatches}
            </span>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-sky-200 bg-sky-50/30">
            <span className="text-[11px] text-sky-800 font-semibold">Active Reservations</span>
            <div className="text-xl font-bold font-mono text-sky-900 mt-1">
              {overview.activeReservationsCount}
            </div>
            <span className="text-[10px] text-sky-700">
              {overview.totalReservedUnits} held · {overview.pendingReturnInspectionsCount} returns pending
            </span>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <div className="space-y-1">
              <div className="font-bold">{error}</div>
              {iamLimitation && (
                <div className="text-[11px] text-rose-700">
                  Firestore Admin IAM permissions (roles/datastore.user) are unavailable in this runtime.
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="px-3.5 py-1.5 rounded-xl bg-rose-700 text-white font-bold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Sub-Tabs Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full pb-1">
        {[
          { id: 'batches' as const, label: `Inventory Batches (${batches.length})`, icon: Boxes },
          { id: 'movements' as const, label: `Movement Audit (${movements.length})`, icon: History },
          {
            id: 'reservations' as const,
            label: `Reservations (${reservations.filter((r) => r.status === 'active').length} active)`,
            icon: CalendarClock,
          },
          {
            id: 'returns' as const,
            label: `Return Quarantine (${returnInspections.length})`,
            icon: RotateCcw,
          },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              data-testid={`inventory-subtab-${t.id}`}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 border cursor-pointer ${
                subTab === t.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: BATCHES LIST & FILTERS */}
      {subTab === 'batches' && (
        <div className="space-y-4">
          {/* Multi-criteria Filter Bar */}
          <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                placeholder="Batch #, invoice ref, supplier..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200"
              />
            </div>

            <select
              aria-label="Filter by Product"
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="py-1.5 px-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer"
            >
              <option value="">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.brand} — {p.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Brand"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="py-1.5 px-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer"
            >
              <option value="all">All Brands</option>
              {uniqueBrands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Supplier"
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="py-1.5 px-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer"
            >
              <option value="all">All Suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.verificationStatus})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Expiry Status"
              value={expiryFilter}
              onChange={(e) =>
                setExpiryFilter(e.target.value as 'all' | 'valid' | 'expiring_soon' | 'expired')
              }
              className="py-1.5 px-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer"
            >
              <option value="all">Expiry: All</option>
              <option value="valid">Valid / Not Expired</option>
              <option value="expiring_soon">Approaching Expiry (&le;60d)</option>
              <option value="expired">Expired</option>
            </select>

            <select
              aria-label="Filter by Inspection Status"
              value={inspectionFilter}
              onChange={(e) =>
                setInspectionFilter(e.target.value as 'all' | InventoryInspectionStatus)
              }
              className="py-1.5 px-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer"
            >
              <option value="all">Inspection: All</option>
              <option value="pending">Pending Inspection</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>

            <select
              aria-label="Filter by Stock Status"
              value={stockFilter}
              onChange={(e) =>
                setStockFilter(
                  e.target.value as 'all' | 'in_stock' | 'low_stock' | 'out_of_stock'
                )
              }
              className="py-1.5 px-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer"
            >
              <option value="all">Stock Level: All</option>
              <option value="in_stock">Available (&gt; 0)</option>
              <option value="low_stock">Low Stock (1-{LOW_STOCK_THRESHOLD_UNITS})</option>
              <option value="out_of_stock">Empty (0 available)</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setProductFilter('');
                setBrandFilter('all');
                setSupplierFilter('all');
                setBatchSearch('');
                setExpiryFilter('all');
                setInspectionFilter('all');
                setStockFilter('all');
              }}
              className="py-1.5 px-3 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Reset Filters ({filteredBatches.length})
            </button>
          </div>

          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-slate-700" />
              <span>Loading batch inventory...</span>
            </div>
          ) : filteredBatches.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
              <Boxes className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800">No Matching Inventory Batches</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Receive verified stock batches against an existing catalog product and verified supplier. Legacy inStock booleans never create batch stock.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Product &amp; Variant</th>
                      <th className="py-3 px-4">Supplier</th>
                      <th className="py-3 px-4">Batch # / Invoice</th>
                      <th className="py-3 px-4">Avail / Res / Disp</th>
                      <th className="py-3 px-4">Cost (EGP)</th>
                      <th className="py-3 px-4">Expiry</th>
                      <th className="py-3 px-4">Inspection / Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredBatches.map((b) => {
                      const prod = productsById.get(b.productId);
                      const sup = suppliersById.get(b.supplierId);
                      const expired = b.status === 'expired' || isBatchExpired(b.expiryDate);
                      const soon = !expired && isBatchExpiringSoon(b.expiryDate);

                      return (
                        <tr
                          key={b.id}
                          data-testid={`batch-row-${b.batchNumber}`}
                          className="hover:bg-slate-50/80"
                        >
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">
                              {prod ? prod.name : b.productId}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {prod ? `${prod.brand} • ${prod.size || 'Full Size'}` : b.productId}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-800">
                              {sup?.name || b.supplierNameSnapshot || b.supplierId}
                            </div>
                            {sup && (
                              <div className="text-[10px] text-slate-500">
                                {sup.verificationStatus}
                                {!sup.isActive ? ' (inactive)' : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono">
                            <div className="font-bold text-slate-900">{b.batchNumber}</div>
                            <div className="text-[10px] text-slate-500">
                              Inv: {b.supplierInvoiceReference}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono whitespace-nowrap">
                            <span className="font-bold text-emerald-700">{b.quantityAvailable}</span>
                            {' / '}
                            <span className="text-sky-700">{b.quantityReserved}</span>
                            {' / '}
                            <span className="text-slate-600">{b.quantityDispatched}</span>
                            {b.quantityQuarantined > 0 && (
                              <div className="text-[10px] text-amber-700 font-bold">
                                Quarantined: {b.quantityQuarantined}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                            {b.purchaseCostEgp} EGP
                          </td>
                          <td className="py-3 px-4 font-mono whitespace-nowrap">
                            <span
                              className={
                                expired
                                  ? 'text-rose-700 font-bold'
                                  : soon
                                  ? 'text-amber-700 font-bold'
                                  : 'text-slate-600'
                              }
                            >
                              {b.expiryDate || 'Undated'}
                            </span>
                          </td>
                          <td className="py-3 px-4 space-y-1">
                            <div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  INSPECTION_BADGE_CLASSES[b.inspectionStatus]
                                }`}
                              >
                                {b.inspectionStatus}
                              </span>
                            </div>
                            <div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  BATCH_STATUS_CLASSES[b.status]
                                }`}
                              >
                                {b.status.replace(/_/g, ' ')}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectTarget(b);
                                  setInspectStatus(b.inspectionStatus);
                                  setInspectQuarantine(b.status === 'quarantined');
                                  setInspectNotes(b.inspectionNotes || '');
                                  setInspectEvidence(b.verificationEvidence || '');
                                  setInspectError(null);
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                              >
                                Inspect
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustTarget(b);
                                  setAdjustDelta('0');
                                  setAdjustQuarantineAction('none');
                                  setAdjustReason('');
                                  setAdjustError(null);
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                              >
                                Adjust
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: APPEND-ONLY STOCK MOVEMENTS */}
      {subTab === 'movements' && (
        <div className="space-y-4">
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#D4AF37]" />
              <span className="font-bold text-slate-900">
                Append-Only Inventory Audit Trail
              </span>
            </div>
            <select
              aria-label="Filter movement type"
              value={movementTypeFilter}
              onChange={(e) =>
                setMovementTypeFilter(e.target.value as 'all' | InventoryMovementType)
              }
              className="py-1.5 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer"
            >
              <option value="all">All Movement Types</option>
              {INVENTORY_MOVEMENT_TYPES.map((mt) => (
                <option key={mt} value={mt}>
                  {mt}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Product &amp; Batch</th>
                    <th className="py-3 px-4">Qty Change</th>
                    <th className="py-3 px-4">Reason / Order</th>
                    <th className="py-3 px-4">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMovements.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No inventory movements recorded yet.
                      </td>
                    </tr>
                  ) : (
                    filteredMovements.map((m) => {
                      const prod = productsById.get(m.productId);
                      return (
                        <tr key={m.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {m.createdAt.slice(0, 19).replace('T', ' ')}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800 whitespace-nowrap">
                              {m.movementType}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">
                              {prod ? prod.name : m.productId}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              Batch: {m.batchId}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono whitespace-nowrap">
                            <span className="font-bold text-slate-900">{m.quantity}</span>{' '}
                            <span className="text-[10px] text-slate-500">
                              ({m.previousQuantity} &rarr; {m.newQuantity})
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-700 max-w-xs">
                            <div>{m.reason}</div>
                            {m.orderId && (
                              <div className="text-[10px] font-mono text-sky-700">
                                Order: {m.orderId}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-[10px] text-slate-500">
                            {m.performedBy}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: ORDER RESERVATIONS & TTL CLEANUP */}
      {subTab === 'reservations' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-bold text-slate-900">Atomic COD Order Reservations (FEFO Holds)</div>
              <p className="text-[11px] text-slate-500">
                Expired active reservations restore batch available units transactionally when swept.
              </p>
            </div>
            <button
              type="button"
              disabled={releasingExpired}
              onClick={() => void handleReleaseExpired()}
              data-testid="release-expired-btn"
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{releasingExpired ? 'Releasing...' : 'Release Expired Reservations'}</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Order ID</th>
                    <th className="py-3 px-4">Product &amp; Batch</th>
                    <th className="py-3 px-4">Qty</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Reserved At</th>
                    <th className="py-3 px-4">Expires At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reservations.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No batch reservations recorded yet.
                      </td>
                    </tr>
                  ) : (
                    reservations.map((r) => {
                      const prod = productsById.get(r.productId);
                      return (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            {r.orderId}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-800">
                              {prod ? prod.name : r.productId}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              Batch: {r.batchId}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            {r.quantity}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                r.status === 'active'
                                  ? 'bg-sky-50 text-sky-800 border border-sky-200'
                                  : r.status === 'consumed'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : r.status === 'expired'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                            {r.reservedAt.slice(0, 16).replace('T', ' ')}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                            {r.expiresAt.slice(0, 16).replace('T', ' ')}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: RETURN QUARANTINE & INSPECTIONS */}
      {subTab === 'returns' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-bold text-slate-900">Return Quarantine &amp; Restock Inspection</div>
              <p className="text-[11px] text-slate-500">
                Returned cosmetics remain quarantined and never automatically re-enter sellable stock without pharmacist/admin inspection approval.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setRetBatchId(batches[0]?.id || '');
                setRetError(null);
                setIsCreateReturnOpen(true);
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Log Returned Units</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Order / Batch</th>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Qty</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Inspection Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {returnInspections.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No return inspection records found.
                      </td>
                    </tr>
                  ) : (
                    returnInspections.map((ri) => {
                      const prod = productsById.get(ri.productId);
                      const allowedNext = ALLOWED_RETURN_INSPECTION_TRANSITIONS[ri.status];
                      return (
                        <tr key={ri.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono">
                            <div className="font-bold text-slate-900">{ri.orderId}</div>
                            <div className="text-[10px] text-slate-400">Batch: {ri.batchId}</div>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-800">
                            {prod ? prod.name : ri.productId}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            {ri.quantity}
                          </td>
                          <td className="py-3 px-4 text-slate-600 max-w-xs">{ri.reason}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                RETURN_STATUS_CLASSES[ri.status]
                              }`}
                            >
                              {ri.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {allowedNext.length === 0 ? (
                              <span className="text-[10px] text-slate-400">Finalized</span>
                            ) : (
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                {allowedNext.map((nextSt) => (
                                  <button
                                    key={nextSt}
                                    type="button"
                                    disabled={decidingReturnId === ri.id}
                                    onClick={() => void handleDecideReturn(ri.id, nextSt)}
                                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                                      nextSt === 'approved_for_restock'
                                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                        : nextSt === 'rejected'
                                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                                    }`}
                                  >
                                    {nextSt.replace(/_/g, ' ')}
                                  </button>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: RECEIVE STOCK BATCH */}
      {isReceiveOpen && (
        <div
          onClick={() => setIsReceiveOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white rounded-3xl border border-slate-200 shadow-2xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold font-serif-brand text-slate-900">
                  Receive Physical Stock Batch
                </h3>
                <p className="text-[11px] text-slate-500">
                  Select an existing catalog product &amp; supplier. Never creates duplicate catalog SKUs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsReceiveOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {recError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                {recError}
              </div>
            )}

            <form onSubmit={handleReceiveSubmit} className="space-y-3.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Catalog Product <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={recProductId}
                  onChange={(e) => setRecProductId(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer"
                >
                  <option value="">Select catalog product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brand} — {p.name} ({p.size || 'Full Size'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Supplier <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={recSupplierId}
                  onChange={(e) => setRecSupplierId(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer"
                >
                  <option value="">Select registered supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {s.verificationStatus}
                      {!s.isActive ? ' (Inactive)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Supplier Invoice / Reference <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={recInvoiceRef}
                    onChange={(e) => setRecInvoiceRef(e.target.value)}
                    placeholder="INV-2026-1042"
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Batch / Lot Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={recBatchNumber}
                    onChange={(e) => setRecBatchNumber(e.target.value)}
                    placeholder="LOT-A91"
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Manufacture Date
                  </label>
                  <input
                    type="date"
                    value={recMfgDate}
                    onChange={(e) => setRecMfgDate(e.target.value)}
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Expiry Date (Used for FEFO)
                  </label>
                  <input
                    type="date"
                    value={recExpiryDate}
                    onChange={(e) => setRecExpiryDate(e.target.value)}
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Quantity Received <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={recQuantity}
                    onChange={(e) => setRecQuantity(e.target.value)}
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Private Supplier Cost / Unit (EGP) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={recPurchaseCost}
                    onChange={(e) => setRecPurchaseCost(e.target.value)}
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Inspection / Traceability Evidence
                </label>
                <input
                  type="text"
                  value={recEvidence}
                  onChange={(e) => setRecEvidence(e.target.value)}
                  placeholder="Sealed manufacturer cartons, hologram / batch code verified"
                  className="w-full py-2 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Inspection Notes</label>
                <input
                  type="text"
                  value={recNotes}
                  onChange={(e) => setRecNotes(e.target.value)}
                  placeholder="Optional pharmacist receiving notes..."
                  className="w-full py-2 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <label
                className={`flex items-center gap-2 font-semibold ${
                  canApproveImmediately
                    ? 'cursor-pointer text-slate-800'
                    : 'cursor-not-allowed text-slate-400'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!canApproveImmediately}
                  checked={canApproveImmediately && recApproveImmediately}
                  onChange={(e) => setRecApproveImmediately(e.target.checked)}
                  className="rounded text-[#D4AF37]"
                />
                <span>
                  Approve batch immediately (only permitted for verified &amp; active suppliers)
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsReceiveOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recSubmitting}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {recSubmitting ? 'Recording Receipt...' : 'Record Stock Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: INSPECT BATCH */}
      {inspectTarget && (
        <div
          onClick={() => setInspectTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold font-serif-brand text-slate-900">
                Inspect Batch: {inspectTarget.batchNumber}
              </h3>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {inspectError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                {inspectError}
              </div>
            )}

            <form onSubmit={handleInspectSubmit} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Inspection Outcome
                </label>
                <select
                  value={inspectStatus}
                  onChange={(e) =>
                    setInspectStatus(e.target.value as InventoryInspectionStatus)
                  }
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer"
                >
                  <option value="approved">Approved</option>
                  <option value="pending">Pending Inspection</option>
                  <option value="rejected">Rejected (Quarantine / Block)</option>
                </select>
              </div>

              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={inspectQuarantine}
                  onChange={(e) => setInspectQuarantine(e.target.checked)}
                  className="rounded text-[#D4AF37]"
                />
                <span>Place / keep batch units in Quarantine</span>
              </label>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Verification Evidence
                </label>
                <input
                  type="text"
                  value={inspectEvidence}
                  onChange={(e) => setInspectEvidence(e.target.value)}
                  placeholder="Seal check, invoice lot match, expiry check..."
                  className="w-full py-2 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Inspection Notes
                </label>
                <textarea
                  rows={2}
                  value={inspectNotes}
                  onChange={(e) => setInspectNotes(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInspectTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inspectSubmitting}
                  className="px-5 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {inspectSubmitting ? 'Saving...' : 'Save Inspection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADJUST BATCH STOCK */}
      {adjustTarget && (
        <div
          onClick={() => setAdjustTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold font-serif-brand text-slate-900">
                  Adjust Batch Stock: {adjustTarget.batchNumber}
                </h3>
                <p className="text-[11px] font-mono text-slate-500">
                  Available: {adjustTarget.quantityAvailable} · Quarantined:{' '}
                  {adjustTarget.quantityQuarantined}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {adjustError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                {adjustError}
              </div>
            )}

            <form onSubmit={handleAdjustSubmit} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Quantity Delta (Negative stock prevented)
                </label>
                <input
                  type="number"
                  step={1}
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Quarantine Action
                </label>
                <select
                  value={adjustQuarantineAction}
                  onChange={(e) =>
                    setAdjustQuarantineAction(
                      e.target.value as 'none' | 'quarantine' | 'release_quarantine'
                    )
                  }
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer"
                >
                  <option value="none">Quantity Adjustment Only</option>
                  <option value="quarantine">Move Units to Quarantine</option>
                  <option value="release_quarantine">Release Quarantined Units</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mandatory Reason <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g. Broken dropper bottle during warehouse handling"
                  className="w-full py-2 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjustSubmitting}
                  className="px-5 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {adjustSubmitting ? 'Recording...' : 'Commit Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: LOG RETURNED UNITS FOR QUARANTINE INSPECTION */}
      {isCreateReturnOpen && (
        <div
          onClick={() => setIsCreateReturnOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold font-serif-brand text-slate-900">
                Log Return into Quarantine
              </h3>
              <button
                type="button"
                onClick={() => setIsCreateReturnOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {retError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                {retError}
              </div>
            )}

            <form onSubmit={handleCreateReturn} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Order ID <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={retOrderId}
                  onChange={(e) => setRetOrderId(e.target.value)}
                  placeholder="Order document ID"
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Origin Inventory Batch <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={retBatchId}
                  onChange={(e) => setRetBatchId(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer"
                >
                  <option value="">Select batch...</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.batchNumber} ({productsById.get(b.productId)?.name || b.productId})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Quantity</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={retQuantity}
                  onChange={(e) => setRetQuantity(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Return Reason <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={retReason}
                  onChange={(e) => setRetReason(e.target.value)}
                  placeholder="Customer refused COD parcel / unopened return"
                  className="w-full py-2 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={retNotes}
                  onChange={(e) => setRetNotes(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateReturnOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={retSubmitting}
                  className="px-5 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {retSubmitting ? 'Logging Return...' : 'Log Return'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
