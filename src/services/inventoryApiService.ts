import type {
  InventoryBatch,
  InventoryInspectionStatus,
  InventoryMovement,
  InventoryReservation,
  PublicProductInventorySummary,
  ReturnInspectionRecord,
  ReturnInspectionStatus,
  Supplier,
  SupplierDocumentRef,
  SupplierType,
  SupplierVerificationStatus,
} from '../types';
import { AuthTokenSourceUser } from './apiClient';
import { auth } from './firebase';

export interface InventoryApiClientDeps {
  getCurrentUser: () => AuthTokenSourceUser | null;
  fetchImpl: typeof fetch;
}

const defaultDeps: InventoryApiClientDeps = {
  getCurrentUser: () => auth.currentUser,
  fetchImpl: (...args) => fetch(...args),
};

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

export interface ApiErrorFields {
  authRequired?: boolean;
  errorCode?: string;
  messageEn?: string;
  messageAr?: string;
  iamLimitation?: boolean;
}

export interface PublicInventoryAvailabilityResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  availability: PublicProductInventorySummary[];
}

export interface SuppliersListResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  suppliers: Supplier[];
}

export interface SupplierDetailResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  supplier?: Supplier;
  batches: InventoryBatch[];
}

export interface SupplierMutationResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  supplier?: Supplier;
}

export interface AdminInventoryOverviewResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  overview?: AdminInventoryOverviewStats;
  batches: InventoryBatch[];
  movements: InventoryMovement[];
  reservations: InventoryReservation[];
  returnInspections: ReturnInspectionRecord[];
}

export interface AdminBatchesListResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  batches: InventoryBatch[];
}

export interface BatchMutationResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  batch?: InventoryBatch;
  movement?: InventoryMovement;
}

export interface AdminMovementsListResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  movements: InventoryMovement[];
}

export interface AdminReservationsListResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  reservations: InventoryReservation[];
}

export interface ReleaseExpiredReservationsResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  releasedCount: number;
  releasedUnits: number;
  reservationIds: string[];
}

export interface AdminReturnInspectionsResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  returnInspections: ReturnInspectionRecord[];
}

export interface ReturnInspectionMutationResult extends ApiErrorFields {
  ok: boolean;
  status: number;
  returnInspection?: ReturnInspectionRecord;
  batch?: InventoryBatch;
  movement?: InventoryMovement | null;
}

export interface CreateSupplierPayload {
  name: string;
  businessName?: string;
  contactPerson: string;
  phone: string;
  email?: string;
  address: string;
  supplierType: SupplierType;
  verificationNotes?: string;
  documents?: Array<Omit<SupplierDocumentRef, 'uploadedBy'>>;
  isActive?: boolean;
}

export interface UpdateSupplierPayload {
  name?: string;
  businessName?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  supplierType?: SupplierType;
  verificationNotes?: string;
  documents?: Array<Omit<SupplierDocumentRef, 'uploadedBy'>>;
  isActive?: boolean;
}

export interface VerifySupplierPayload {
  verificationStatus: SupplierVerificationStatus;
  verificationNotes?: string;
  isActive?: boolean;
}

export interface ReceiveStockBatchPayload {
  productId: string;
  supplierId: string;
  supplierInvoiceReference: string;
  batchNumber: string;
  manufactureDate?: string | null;
  expiryDate?: string | null;
  quantityReceived: number;
  purchaseCostEgp: number;
  verificationEvidence?: string;
  inspectionNotes?: string;
  approveImmediately?: boolean;
}

export interface InspectBatchPayload {
  inspectionStatus: InventoryInspectionStatus;
  quarantine?: boolean;
  inspectionNotes?: string;
  verificationEvidence?: string;
}

export interface AdjustBatchStockPayload {
  delta: number;
  reason: string;
  quarantineAction?: 'none' | 'quarantine' | 'release_quarantine';
}

export interface CreateReturnInspectionPayload {
  orderId: string;
  productId: string;
  batchId: string;
  quantity: number;
  reason: string;
  inspectionNotes?: string;
}

export interface DecideReturnInspectionPayload {
  status: ReturnInspectionStatus;
  inspectionNotes?: string;
}

export interface BatchQueryFilters {
  productId?: string;
  supplierId?: string;
  status?: string;
  inspectionStatus?: string;
  expiryStatus?: 'all' | 'valid' | 'expiring_soon' | 'expired';
  stockStatus?: 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
  q?: string;
}

async function safeJson<T>(response: Response): Promise<T | null> {
  try {
    const raw = await response.text();
    if (!raw || !raw.trim()) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function getSignedInNonAnonymousUser(
  deps: InventoryApiClientDeps
): AuthTokenSourceUser | null {
  const user = deps.getCurrentUser();
  if (!user || user.isAnonymous || !user.uid) {
    return null;
  }
  return user;
}

async function sendSignedInRequest<T>(
  method: 'GET' | 'POST' | 'PATCH',
  url: string,
  payload: unknown | undefined,
  deps: InventoryApiClientDeps
): Promise<{
  response: Response | null;
  data: (T & {
    error?: string;
    messageEn?: string;
    messageAr?: string;
    iamLimitation?: boolean;
  }) | null;
  authRequired: boolean;
}> {
  const user = getSignedInNonAnonymousUser(deps);
  if (!user) {
    return { response: null, data: null, authRequired: true };
  }

  let token: string;
  try {
    token = await user.getIdToken(false);
  } catch {
    return { response: null, data: null, authRequired: true };
  }

  if (!token) {
    return { response: null, data: null, authRequired: true };
  }

  const execute = (bearer: string) =>
    deps.fetchImpl(url, {
      method,
      headers: {
        ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${bearer}`,
      },
      ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
    });

  let response = await execute(token);
  if (response.status === 401) {
    try {
      const freshToken = await user.getIdToken(true);
      if (freshToken && freshToken !== token) {
        response = await execute(freshToken);
      }
    } catch {
      // Keep original 401
    }
  }

  const data = await safeJson<
    T & {
      error?: string;
      messageEn?: string;
      messageAr?: string;
      iamLimitation?: boolean;
    }
  >(response);

  return {
    response,
    data,
    authRequired: response.status === 401,
  };
}

function buildQueryString(params: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'string' && v.trim() && v !== 'all') {
      sp.set(k, v.trim());
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export async function fetchPublicInventoryAvailability(
  deps: InventoryApiClientDeps = defaultDeps
): Promise<PublicInventoryAvailabilityResult> {
  try {
    const response = await deps.fetchImpl('/api/inventory/availability', {
      method: 'GET',
    });
    const data = await safeJson<{
      availability?: PublicProductInventorySummary[];
      error?: string;
      messageEn?: string;
      messageAr?: string;
      iamLimitation?: boolean;
    }>(response);

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        availability: [],
        errorCode: data?.error || 'AVAILABILITY_LOAD_FAILED',
        messageEn: data?.messageEn || 'Could not load verified inventory availability.',
        messageAr: data?.messageAr || 'تعذر تحميل توفر المخزون الموثق.',
        iamLimitation: Boolean(data?.iamLimitation),
      };
    }

    return {
      ok: true,
      status: response.status,
      availability: Array.isArray(data?.availability) ? data.availability : [],
      iamLimitation: Boolean(data?.iamLimitation),
    };
  } catch {
    return {
      ok: false,
      status: 0,
      availability: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while checking inventory availability.',
      messageAr: 'تعذر الاتصال بالخادم للتحقق من توفر المخزون.',
    };
  }
}

export async function fetchAdminSuppliers(
  deps: InventoryApiClientDeps = defaultDeps
): Promise<SuppliersListResult> {
  try {
    const res = await sendSignedInRequest<{ suppliers?: Supplier[] }>(
      'GET',
      '/api/admin/suppliers',
      undefined,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        suppliers: [],
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
        messageAr: res.data?.messageAr || 'يلزم تسجيل دخول الإدارة.',
      };
    }
    if (!res.response.ok) {
      return {
        ok: false,
        status: res.response.status,
        suppliers: [],
        errorCode: res.data?.error || 'SUPPLIERS_LOAD_FAILED',
        messageEn: res.data?.messageEn || 'Failed to load suppliers.',
        messageAr: res.data?.messageAr || 'تعذر تحميل الموردين.',
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      suppliers: Array.isArray(res.data?.suppliers) ? res.data.suppliers : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      suppliers: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while loading suppliers.',
      messageAr: 'تعذر الاتصال بالخادم أثناء تحميل الموردين.',
    };
  }
}

export async function fetchAdminSupplierDetail(
  supplierId: string,
  deps: InventoryApiClientDeps = defaultDeps
): Promise<SupplierDetailResult> {
  try {
    const res = await sendSignedInRequest<{ supplier?: Supplier; batches?: InventoryBatch[] }>(
      'GET',
      `/api/admin/suppliers/${encodeURIComponent(supplierId)}`,
      undefined,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        batches: [],
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok || !res.data?.supplier) {
      return {
        ok: false,
        status: res.response.status,
        batches: [],
        errorCode: res.data?.error || 'SUPPLIER_DETAIL_FAILED',
        messageEn: res.data?.messageEn || 'Could not load supplier details.',
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      supplier: res.data.supplier,
      batches: Array.isArray(res.data.batches) ? res.data.batches : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      batches: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while loading supplier details.',
    };
  }
}

export async function createAdminSupplier(
  payload: CreateSupplierPayload,
  deps: InventoryApiClientDeps = defaultDeps
): Promise<SupplierMutationResult> {
  try {
    const res = await sendSignedInRequest<{ supplier?: Supplier }>(
      'POST',
      '/api/admin/suppliers',
      payload,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok || !res.data?.supplier) {
      return {
        ok: false,
        status: res.response.status,
        errorCode: res.data?.error || 'SUPPLIER_CREATE_FAILED',
        messageEn: res.data?.messageEn || 'Could not create supplier.',
        messageAr: res.data?.messageAr,
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      supplier: res.data.supplier,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while creating supplier.',
    };
  }
}

export async function updateAdminSupplier(
  supplierId: string,
  payload: UpdateSupplierPayload,
  deps: InventoryApiClientDeps = defaultDeps
): Promise<SupplierMutationResult> {
  try {
    const res = await sendSignedInRequest<{ supplier?: Supplier }>(
      'PATCH',
      `/api/admin/suppliers/${encodeURIComponent(supplierId)}`,
      payload,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok || !res.data?.supplier) {
      return {
        ok: false,
        status: res.response.status,
        errorCode: res.data?.error || 'SUPPLIER_UPDATE_FAILED',
        messageEn: res.data?.messageEn || 'Could not update supplier.',
        messageAr: res.data?.messageAr,
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      supplier: res.data.supplier,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while updating supplier.',
    };
  }
}

export async function verifyAdminSupplier(
  supplierId: string,
  payload: VerifySupplierPayload,
  deps: InventoryApiClientDeps = defaultDeps
): Promise<SupplierMutationResult> {
  try {
    const res = await sendSignedInRequest<{ supplier?: Supplier }>(
      'POST',
      `/api/admin/suppliers/${encodeURIComponent(supplierId)}/verify`,
      payload,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok || !res.data?.supplier) {
      return {
        ok: false,
        status: res.response.status,
        errorCode: res.data?.error || 'SUPPLIER_VERIFY_FAILED',
        messageEn: res.data?.messageEn || 'Could not update supplier verification status.',
        messageAr: res.data?.messageAr,
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      supplier: res.data.supplier,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while verifying supplier.',
    };
  }
}

export async function fetchAdminInventoryOverview(
  deps: InventoryApiClientDeps = defaultDeps
): Promise<AdminInventoryOverviewResult> {
  try {
    const res = await sendSignedInRequest<{
      overview?: AdminInventoryOverviewStats;
      batches?: InventoryBatch[];
      movements?: InventoryMovement[];
      reservations?: InventoryReservation[];
      returnInspections?: ReturnInspectionRecord[];
    }>('GET', '/api/admin/inventory/overview', undefined, deps);

    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        batches: [],
        movements: [],
        reservations: [],
        returnInspections: [],
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok || !res.data?.overview) {
      return {
        ok: false,
        status: res.response.status,
        batches: [],
        movements: [],
        reservations: [],
        returnInspections: [],
        errorCode: res.data?.error || 'INVENTORY_OVERVIEW_FAILED',
        messageEn: res.data?.messageEn || 'Could not load inventory overview.',
        messageAr: res.data?.messageAr,
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }

    return {
      ok: true,
      status: res.response.status,
      overview: res.data.overview,
      batches: Array.isArray(res.data.batches) ? res.data.batches : [],
      movements: Array.isArray(res.data.movements) ? res.data.movements : [],
      reservations: Array.isArray(res.data.reservations) ? res.data.reservations : [],
      returnInspections: Array.isArray(res.data.returnInspections)
        ? res.data.returnInspections
        : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      batches: [],
      movements: [],
      reservations: [],
      returnInspections: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while loading inventory overview.',
    };
  }
}

export async function fetchAdminInventoryBatches(
  filters: BatchQueryFilters = {},
  deps: InventoryApiClientDeps = defaultDeps
): Promise<AdminBatchesListResult> {
  try {
    const qs = buildQueryString({
      productId: filters.productId,
      supplierId: filters.supplierId,
      status: filters.status,
      inspectionStatus: filters.inspectionStatus,
      expiryStatus: filters.expiryStatus,
      stockStatus: filters.stockStatus,
      q: filters.q,
    });
    const res = await sendSignedInRequest<{ batches?: InventoryBatch[] }>(
      'GET',
      `/api/admin/inventory/batches${qs}`,
      undefined,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        batches: [],
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok) {
      return {
        ok: false,
        status: res.response.status,
        batches: [],
        errorCode: res.data?.error || 'INVENTORY_BATCHES_FAILED',
        messageEn: res.data?.messageEn || 'Could not load inventory batches.',
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      batches: Array.isArray(res.data?.batches) ? res.data.batches : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      batches: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while loading inventory batches.',
    };
  }
}

export async function receiveAdminStockBatch(
  payload: ReceiveStockBatchPayload,
  deps: InventoryApiClientDeps = defaultDeps
): Promise<BatchMutationResult> {
  try {
    const res = await sendSignedInRequest<{
      batch?: InventoryBatch;
      movement?: InventoryMovement;
    }>('POST', '/api/admin/inventory/batches/receive', payload, deps);

    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok || !res.data?.batch) {
      return {
        ok: false,
        status: res.response.status,
        errorCode: res.data?.error || 'RECEIVE_STOCK_FAILED',
        messageEn: res.data?.messageEn || 'Could not receive stock batch.',
        messageAr: res.data?.messageAr,
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      batch: res.data.batch,
      movement: res.data.movement,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while receiving stock batch.',
    };
  }
}

export async function inspectAdminBatch(
  batchId: string,
  payload: InspectBatchPayload,
  deps: InventoryApiClientDeps = defaultDeps
): Promise<BatchMutationResult> {
  try {
    const res = await sendSignedInRequest<{
      batch?: InventoryBatch;
      movement?: InventoryMovement;
    }>(
      'POST',
      `/api/admin/inventory/batches/${encodeURIComponent(batchId)}/inspect`,
      payload,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok || !res.data?.batch) {
      return {
        ok: false,
        status: res.response.status,
        errorCode: res.data?.error || 'INSPECT_BATCH_FAILED',
        messageEn: res.data?.messageEn || 'Could not inspect batch.',
        messageAr: res.data?.messageAr,
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      batch: res.data.batch,
      movement: res.data.movement,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while inspecting batch.',
    };
  }
}

export async function adjustAdminBatchStock(
  batchId: string,
  payload: AdjustBatchStockPayload,
  deps: InventoryApiClientDeps = defaultDeps
): Promise<BatchMutationResult> {
  try {
    const res = await sendSignedInRequest<{
      batch?: InventoryBatch;
      movement?: InventoryMovement;
    }>(
      'POST',
      `/api/admin/inventory/batches/${encodeURIComponent(batchId)}/adjust`,
      payload,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok || !res.data?.batch) {
      return {
        ok: false,
        status: res.response.status,
        errorCode: res.data?.error || 'ADJUST_STOCK_FAILED',
        messageEn: res.data?.messageEn || 'Could not adjust batch stock.',
        messageAr: res.data?.messageAr,
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      batch: res.data.batch,
      movement: res.data.movement,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while adjusting stock.',
    };
  }
}

export async function fetchAdminInventoryMovements(
  filters: { batchId?: string; productId?: string; orderId?: string; movementType?: string } = {},
  deps: InventoryApiClientDeps = defaultDeps
): Promise<AdminMovementsListResult> {
  try {
    const qs = buildQueryString(filters);
    const res = await sendSignedInRequest<{ movements?: InventoryMovement[] }>(
      'GET',
      `/api/admin/inventory/movements${qs}`,
      undefined,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        movements: [],
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok) {
      return {
        ok: false,
        status: res.response.status,
        movements: [],
        errorCode: res.data?.error || 'MOVEMENTS_LOAD_FAILED',
        messageEn: res.data?.messageEn || 'Could not load stock movement history.',
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      movements: Array.isArray(res.data?.movements) ? res.data.movements : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      movements: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while loading movements.',
    };
  }
}

export async function fetchAdminInventoryReservations(
  filters: { orderId?: string; batchId?: string; productId?: string; status?: string } = {},
  deps: InventoryApiClientDeps = defaultDeps
): Promise<AdminReservationsListResult> {
  try {
    const qs = buildQueryString(filters);
    const res = await sendSignedInRequest<{ reservations?: InventoryReservation[] }>(
      'GET',
      `/api/admin/inventory/reservations${qs}`,
      undefined,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        reservations: [],
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok) {
      return {
        ok: false,
        status: res.response.status,
        reservations: [],
        errorCode: res.data?.error || 'RESERVATIONS_LOAD_FAILED',
        messageEn: res.data?.messageEn || 'Could not load reservations.',
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      reservations: Array.isArray(res.data?.reservations) ? res.data.reservations : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      reservations: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while loading reservations.',
    };
  }
}

export async function releaseExpiredAdminReservations(
  deps: InventoryApiClientDeps = defaultDeps
): Promise<ReleaseExpiredReservationsResult> {
  try {
    const res = await sendSignedInRequest<{
      releasedCount?: number;
      releasedUnits?: number;
      reservationIds?: string[];
    }>('POST', '/api/admin/inventory/reservations/release-expired', {}, deps);
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        releasedCount: 0,
        releasedUnits: 0,
        reservationIds: [],
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok) {
      return {
        ok: false,
        status: res.response.status,
        releasedCount: 0,
        releasedUnits: 0,
        reservationIds: [],
        errorCode: res.data?.error || 'RELEASE_EXPIRED_FAILED',
        messageEn: res.data?.messageEn || 'Could not release expired reservations.',
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      releasedCount: res.data?.releasedCount ?? 0,
      releasedUnits: res.data?.releasedUnits ?? 0,
      reservationIds: Array.isArray(res.data?.reservationIds) ? res.data.reservationIds : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      releasedCount: 0,
      releasedUnits: 0,
      reservationIds: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while releasing expired reservations.',
    };
  }
}

export async function fetchAdminReturnInspections(
  deps: InventoryApiClientDeps = defaultDeps
): Promise<AdminReturnInspectionsResult> {
  try {
    const res = await sendSignedInRequest<{ returnInspections?: ReturnInspectionRecord[] }>(
      'GET',
      '/api/admin/inventory/returns',
      undefined,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        returnInspections: [],
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok) {
      return {
        ok: false,
        status: res.response.status,
        returnInspections: [],
        errorCode: res.data?.error || 'RETURNS_LOAD_FAILED',
        messageEn: res.data?.messageEn || 'Could not load return inspections.',
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      returnInspections: Array.isArray(res.data?.returnInspections)
        ? res.data.returnInspections
        : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      returnInspections: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while loading return inspections.',
    };
  }
}

export async function createAdminReturnInspection(
  payload: CreateReturnInspectionPayload,
  deps: InventoryApiClientDeps = defaultDeps
): Promise<ReturnInspectionMutationResult> {
  try {
    const res = await sendSignedInRequest<{
      returnInspection?: ReturnInspectionRecord;
      batch?: InventoryBatch;
      movement?: InventoryMovement | null;
    }>('POST', '/api/admin/inventory/returns', payload, deps);
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok || !res.data?.returnInspection) {
      return {
        ok: false,
        status: res.response.status,
        errorCode: res.data?.error || 'RETURN_CREATE_FAILED',
        messageEn: res.data?.messageEn || 'Could not record return inspection.',
        messageAr: res.data?.messageAr,
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      returnInspection: res.data.returnInspection,
      batch: res.data.batch,
      movement: res.data.movement,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while recording return inspection.',
    };
  }
}

export async function decideAdminReturnInspection(
  inspectionId: string,
  payload: DecideReturnInspectionPayload,
  deps: InventoryApiClientDeps = defaultDeps
): Promise<ReturnInspectionMutationResult> {
  try {
    const res = await sendSignedInRequest<{
      returnInspection?: ReturnInspectionRecord;
      batch?: InventoryBatch;
      movement?: InventoryMovement | null;
    }>('PATCH', `/api/admin/inventory/returns/${encodeURIComponent(inspectionId)}`, payload, deps);
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
      };
    }
    if (!res.response.ok || !res.data?.returnInspection) {
      return {
        ok: false,
        status: res.response.status,
        errorCode: res.data?.error || 'RETURN_DECISION_FAILED',
        messageEn: res.data?.messageEn || 'Could not update return inspection.',
        messageAr: res.data?.messageAr,
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      returnInspection: res.data.returnInspection,
      batch: res.data.batch,
      movement: res.data.movement,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while deciding return inspection.',
    };
  }
}
