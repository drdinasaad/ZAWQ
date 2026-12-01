import crypto from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { AuthenticatedFirebaseUser } from '../middleware/auth';
import { getFirebaseAdminFirestore, PRIMARY_ADMIN_EMAIL } from '../firebaseAdmin';
import { ALLOWED_SUPPLIER_VERIFICATION_TRANSITIONS } from '../../src/shared/inventoryConstants';
import type {
  InventoryBatch,
  Supplier,
  SupplierDocumentRef,
  SupplierVerificationStatus,
} from '../../src/types';
import {
  validateCreateSupplierBody,
  validateSupplierVerificationBody,
  validateUpdateSupplierBody,
} from '../validation/inventorySchemas';
import {
  isStarterTierIamLimitationError,
  isValidFirestoreDocId,
  ServiceResponse,
} from './accountAndPostCleanupService';
import { cloneRecord, InMemoryCommerceStore } from './inMemoryCommerceStore';

export interface SupplierBackend {
  isAdminUser(auth: AuthenticatedFirebaseUser): Promise<boolean>;
  listSuppliers(): Promise<Supplier[]>;
  getSupplier(supplierId: string): Promise<Supplier | null>;
  createSupplier(supplier: Supplier): Promise<Supplier>;
  updateSupplier(
    supplierId: string,
    patch: Partial<
      Pick<
        Supplier,
        | 'name'
        | 'businessName'
        | 'contactPerson'
        | 'phone'
        | 'email'
        | 'address'
        | 'supplierType'
        | 'verificationNotes'
        | 'documents'
        | 'isActive'
      >
    >,
    nowIso: string
  ): Promise<Supplier | null>;
  transitionSupplierVerification(params: {
    supplierId: string;
    nextStatus: SupplierVerificationStatus;
    verificationNotes?: string;
    isActive?: boolean;
    actorUid: string;
    nowIso: string;
  }): Promise<
    | { ok: true; supplier: Supplier }
    | { ok: false; reason: 'NOT_FOUND' }
    | { ok: false; reason: 'INVALID_TRANSITION'; currentStatus: SupplierVerificationStatus }
  >;
  listBatchesBySupplier(supplierId: string): Promise<InventoryBatch[]>;
}

export interface SupplierServiceDependencies {
  backend?: SupplierBackend;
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

export function normalizeStoredSupplier(id: string, data: Record<string, unknown>): Supplier {
  const nowIso = new Date().toISOString();
  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    name: typeof data.name === 'string' ? data.name : '',
    businessName: typeof data.businessName === 'string' ? data.businessName : '',
    contactPerson: typeof data.contactPerson === 'string' ? data.contactPerson : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    email: typeof data.email === 'string' ? data.email : '',
    address: typeof data.address === 'string' ? data.address : '',
    supplierType: (typeof data.supplierType === 'string'
      ? data.supplierType
      : 'other') as Supplier['supplierType'],
    verificationStatus: (typeof data.verificationStatus === 'string'
      ? data.verificationStatus
      : 'unverified') as SupplierVerificationStatus,
    ...(typeof data.verificationNotes === 'string' && data.verificationNotes
      ? { verificationNotes: data.verificationNotes }
      : {}),
    documents: Array.isArray(data.documents)
      ? (data.documents as SupplierDocumentRef[])
      : [],
    isActive: data.isActive === true,
    verifiedAt:
      typeof data.verifiedAt === 'string' && data.verifiedAt ? data.verifiedAt : null,
    verifiedBy:
      typeof data.verifiedBy === 'string' && data.verifiedBy ? data.verifiedBy : null,
    createdAt: toIsoTimestamp(data.createdAt, nowIso),
    updatedAt: toIsoTimestamp(data.updatedAt, nowIso),
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
  };
}

function normalizeBasicBatch(id: string, data: Record<string, unknown>): InventoryBatch {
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
      typeof data.manufactureDate === 'string' ? data.manufactureDate : null,
    expiryDate: typeof data.expiryDate === 'string' ? data.expiryDate : null,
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
      : 'pending_inspection') as InventoryBatch['status'],
    inspectionStatus: (typeof data.inspectionStatus === 'string'
      ? data.inspectionStatus
      : 'pending') as InventoryBatch['inspectionStatus'],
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

export function createFirestoreSupplierBackend(
  explicitDatabaseId?: string
): SupplierBackend {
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

    async listSuppliers() {
      const snap = await getDb()
        .collection('suppliers')
        .orderBy('createdAt', 'desc')
        .limit(200)
        .get();
      return snap.docs.map((d) =>
        normalizeStoredSupplier(d.id, (d.data() || {}) as Record<string, unknown>)
      );
    },

    async getSupplier(supplierId) {
      if (!isValidFirestoreDocId(supplierId)) return null;
      const snap = await getDb().collection('suppliers').doc(supplierId).get();
      if (!snap.exists) return null;
      return normalizeStoredSupplier(snap.id, (snap.data() || {}) as Record<string, unknown>);
    },

    async createSupplier(supplier) {
      await getDb()
        .collection('suppliers')
        .doc(supplier.id)
        .set({
          ...supplier,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      return supplier;
    },

    async updateSupplier(supplierId, patch, nowIso) {
      const db = getDb();
      const ref = db.collection('suppliers').doc(supplierId);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) return null;
        const current = normalizeStoredSupplier(
          snap.id,
          (snap.data() || {}) as Record<string, unknown>
        );
        const updated: Supplier = {
          ...current,
          ...patch,
          updatedAt: nowIso,
        };
        tx.update(ref, {
          ...patch,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return updated;
      });
    },

    async transitionSupplierVerification({
      supplierId,
      nextStatus,
      verificationNotes,
      isActive,
      actorUid,
      nowIso,
    }) {
      const db = getDb();
      const ref = db.collection('suppliers').doc(supplierId);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) {
          return { ok: false, reason: 'NOT_FOUND' } as const;
        }
        const current = normalizeStoredSupplier(
          snap.id,
          (snap.data() || {}) as Record<string, unknown>
        );
        if (current.verificationStatus !== nextStatus) {
          const allowed =
            ALLOWED_SUPPLIER_VERIFICATION_TRANSITIONS[current.verificationStatus] || [];
          if (!allowed.includes(nextStatus)) {
            return {
              ok: false,
              reason: 'INVALID_TRANSITION',
              currentStatus: current.verificationStatus,
            } as const;
          }
        }

        const verifiedAt =
          nextStatus === 'verified'
            ? current.verifiedAt || nowIso
            : nextStatus === 'rejected' || nextStatus === 'unverified'
            ? null
            : current.verifiedAt ?? null;
        const verifiedBy =
          nextStatus === 'verified'
            ? current.verifiedBy || actorUid
            : nextStatus === 'rejected' || nextStatus === 'unverified'
            ? null
            : current.verifiedBy ?? null;
        const nextActive =
          isActive !== undefined
            ? isActive
            : nextStatus === 'inactive' || nextStatus === 'rejected'
            ? false
            : current.isActive;
        const nextNotes =
          verificationNotes !== undefined ? verificationNotes : current.verificationNotes;

        const updatePayload: Record<string, unknown> = {
          verificationStatus: nextStatus,
          isActive: nextActive,
          verifiedAt,
          verifiedBy,
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (nextNotes !== undefined) {
          updatePayload.verificationNotes = nextNotes;
        }
        tx.update(ref, updatePayload);

        return {
          ok: true,
          supplier: {
            ...current,
            verificationStatus: nextStatus,
            isActive: nextActive,
            verifiedAt,
            verifiedBy,
            ...(nextNotes !== undefined ? { verificationNotes: nextNotes } : {}),
            updatedAt: nowIso,
          },
        } as const;
      });
    },

    async listBatchesBySupplier(supplierId) {
      if (!isValidFirestoreDocId(supplierId)) return [];
      const snap = await getDb()
        .collection('inventory_batches')
        .where('supplierId', '==', supplierId)
        .limit(200)
        .get();
      return snap.docs.map((d) =>
        normalizeBasicBatch(d.id, (d.data() || {}) as Record<string, unknown>)
      );
    },
  };
}

export function createInMemorySupplierBackend(store: InMemoryCommerceStore): SupplierBackend {
  return {
    async isAdminUser(auth) {
      if (!auth.emailVerified) return false;
      if (auth.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) return true;
      return store.state.adminUids.has(auth.uid);
    },

    async listSuppliers() {
      return Array.from(store.state.suppliers.values())
        .map(cloneRecord)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async getSupplier(supplierId) {
      const s = store.state.suppliers.get(supplierId);
      return s ? cloneRecord(s) : null;
    },

    async createSupplier(supplier) {
      return store.runExclusive(() => {
        const saved = cloneRecord(supplier);
        store.state.suppliers.set(saved.id, saved);
        return cloneRecord(saved);
      });
    },

    async updateSupplier(supplierId, patch, nowIso) {
      return store.runExclusive(() => {
        const current = store.state.suppliers.get(supplierId);
        if (!current) return null;
        const updated: Supplier = {
          ...cloneRecord(current),
          ...cloneRecord(patch),
          updatedAt: nowIso,
        };
        store.state.suppliers.set(supplierId, updated);
        return cloneRecord(updated);
      });
    },

    async transitionSupplierVerification({
      supplierId,
      nextStatus,
      verificationNotes,
      isActive,
      actorUid,
      nowIso,
    }) {
      return store.runExclusive(() => {
        const current = store.state.suppliers.get(supplierId);
        if (!current) {
          return { ok: false, reason: 'NOT_FOUND' } as const;
        }
        if (current.verificationStatus !== nextStatus) {
          const allowed =
            ALLOWED_SUPPLIER_VERIFICATION_TRANSITIONS[current.verificationStatus] || [];
          if (!allowed.includes(nextStatus)) {
            return {
              ok: false,
              reason: 'INVALID_TRANSITION',
              currentStatus: current.verificationStatus,
            } as const;
          }
        }
        const verifiedAt =
          nextStatus === 'verified'
            ? current.verifiedAt || nowIso
            : nextStatus === 'rejected' || nextStatus === 'unverified'
            ? null
            : current.verifiedAt ?? null;
        const verifiedBy =
          nextStatus === 'verified'
            ? current.verifiedBy || actorUid
            : nextStatus === 'rejected' || nextStatus === 'unverified'
            ? null
            : current.verifiedBy ?? null;
        const nextActive =
          isActive !== undefined
            ? isActive
            : nextStatus === 'inactive' || nextStatus === 'rejected'
            ? false
            : current.isActive;
        const nextNotes =
          verificationNotes !== undefined ? verificationNotes : current.verificationNotes;

        const updated: Supplier = {
          ...cloneRecord(current),
          verificationStatus: nextStatus,
          isActive: nextActive,
          verifiedAt,
          verifiedBy,
          ...(nextNotes !== undefined ? { verificationNotes: nextNotes } : {}),
          updatedAt: nowIso,
        };
        store.state.suppliers.set(supplierId, updated);
        return { ok: true, supplier: cloneRecord(updated) } as const;
      });
    },

    async listBatchesBySupplier(supplierId) {
      return Array.from(store.state.batches.values())
        .filter((b) => b.supplierId === supplierId)
        .map(cloneRecord)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
  };
}

async function requireSupplierAdmin(
  auth: AuthenticatedFirebaseUser,
  backend: SupplierBackend
): Promise<ServiceResponse | null> {
  const isAdmin = await backend.isAdminUser(auth);
  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      body: {
        error: 'ADMIN_REQUIRED',
        messageEn: 'Verified administrator access is required.',
        messageAr: 'يلزم صلاحية مدير موثق لإدارة الموردين.',
      },
    };
  }
  return null;
}

function iamErrorResponse(operationLabel: string): ServiceResponse {
  return {
    ok: false,
    status: 503,
    body: {
      error: 'SUPPLIER_STORAGE_UNAVAILABLE',
      iamLimitation: true,
      messageEn: `${operationLabel} requires Firestore Admin IAM permissions unavailable in this runtime.`,
      messageAr: 'تعذر الوصول إلى قاعدة بيانات الموردين بسبب صلاحيات الخادم.',
    },
  };
}

export async function listAdminSuppliersServerSide(
  auth: AuthenticatedFirebaseUser,
  deps: SupplierServiceDependencies = {}
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreSupplierBackend();
  try {
    const denied = await requireSupplierAdmin(auth, backend);
    if (denied) return denied;
    const suppliers = await backend.listSuppliers();
    return { ok: true, status: 200, body: { suppliers } };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return iamErrorResponse('Listing suppliers');
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'SUPPLIERS_LOAD_FAILED',
        messageEn: 'Could not load suppliers.',
        messageAr: 'تعذر تحميل قائمة الموردين.',
      },
    };
  }
}

export async function getAdminSupplierDetailServerSide(
  auth: AuthenticatedFirebaseUser,
  supplierId: string,
  deps: SupplierServiceDependencies = {}
): Promise<ServiceResponse> {
  if (!isValidFirestoreDocId(supplierId)) {
    return {
      ok: false,
      status: 400,
      body: {
        error: 'INVALID_SUPPLIER_ID',
        messageEn: 'Invalid supplier ID.',
        messageAr: 'معرّف المورد غير صالح.',
      },
    };
  }
  const backend = deps.backend ?? createFirestoreSupplierBackend();
  try {
    const denied = await requireSupplierAdmin(auth, backend);
    if (denied) return denied;
    const supplier = await backend.getSupplier(supplierId);
    if (!supplier) {
      return {
        ok: false,
        status: 404,
        body: {
          error: 'SUPPLIER_NOT_FOUND',
          messageEn: 'Supplier not found.',
          messageAr: 'المورد غير موجود.',
        },
      };
    }
    const batches = await backend.listBatchesBySupplier(supplierId);
    return { ok: true, status: 200, body: { supplier, batches } };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return iamErrorResponse('Reading supplier details');
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'SUPPLIER_LOAD_FAILED',
        messageEn: 'Could not load supplier details.',
        messageAr: 'تعذر تحميل بيانات المورد.',
      },
    };
  }
}

export async function createAdminSupplierServerSide(
  params: { auth: AuthenticatedFirebaseUser; body: unknown },
  deps: SupplierServiceDependencies = {}
): Promise<ServiceResponse> {
  const validation = validateCreateSupplierBody(params.body);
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

  const backend = deps.backend ?? createFirestoreSupplierBackend();
  try {
    const denied = await requireSupplierAdmin(params.auth, backend);
    if (denied) return denied;

    const nowIso = new Date((deps.now ?? (() => Date.now()))()).toISOString();
    const supplier: Supplier = {
      id: `sup_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      name: validation.data.name,
      businessName: validation.data.businessName,
      contactPerson: validation.data.contactPerson,
      phone: validation.data.phone,
      email: validation.data.email,
      address: validation.data.address,
      supplierType: validation.data.supplierType,
      // Suppliers ALWAYS start unverified — never auto-verified on creation
      verificationStatus: 'unverified',
      ...(validation.data.verificationNotes
        ? { verificationNotes: validation.data.verificationNotes }
        : {}),
      documents: validation.data.documents.map((d) => ({
        ...d,
        uploadedBy: params.auth.uid,
      })),
      isActive: validation.data.isActive,
      verifiedAt: null,
      verifiedBy: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: params.auth.uid,
    };

    const created = await backend.createSupplier(supplier);
    return { ok: true, status: 201, body: { supplier: created } };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return iamErrorResponse('Creating supplier');
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'SUPPLIER_CREATE_FAILED',
        messageEn: 'Could not create supplier.',
        messageAr: 'تعذر إضافة المورد.',
      },
    };
  }
}

export async function updateAdminSupplierServerSide(
  params: { auth: AuthenticatedFirebaseUser; supplierId: string; body: unknown },
  deps: SupplierServiceDependencies = {}
): Promise<ServiceResponse> {
  if (!isValidFirestoreDocId(params.supplierId)) {
    return {
      ok: false,
      status: 400,
      body: {
        error: 'INVALID_SUPPLIER_ID',
        messageEn: 'Invalid supplier ID.',
        messageAr: 'معرّف المورد غير صالح.',
      },
    };
  }
  const validation = validateUpdateSupplierBody(params.body);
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

  const backend = deps.backend ?? createFirestoreSupplierBackend();
  try {
    const denied = await requireSupplierAdmin(params.auth, backend);
    if (denied) return denied;

    const nowIso = new Date((deps.now ?? (() => Date.now()))()).toISOString();
    const { documents, ...restPatch } = validation.data;
    const patch = {
      ...restPatch,
      ...(documents !== undefined
        ? {
            documents: documents.map((d) => ({
              ...d,
              uploadedBy: params.auth.uid,
            })),
          }
        : {}),
    };

    const updated = await backend.updateSupplier(params.supplierId, patch, nowIso);
    if (!updated) {
      return {
        ok: false,
        status: 404,
        body: {
          error: 'SUPPLIER_NOT_FOUND',
          messageEn: 'Supplier not found.',
          messageAr: 'المورد غير موجود.',
        },
      };
    }

    return { ok: true, status: 200, body: { supplier: updated } };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return iamErrorResponse('Updating supplier');
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'SUPPLIER_UPDATE_FAILED',
        messageEn: 'Could not update supplier.',
        messageAr: 'تعذر تحديث بيانات المورد.',
      },
    };
  }
}

export async function verifyAdminSupplierServerSide(
  params: { auth: AuthenticatedFirebaseUser; supplierId: string; body: unknown },
  deps: SupplierServiceDependencies = {}
): Promise<ServiceResponse> {
  if (!isValidFirestoreDocId(params.supplierId)) {
    return {
      ok: false,
      status: 400,
      body: {
        error: 'INVALID_SUPPLIER_ID',
        messageEn: 'Invalid supplier ID.',
        messageAr: 'معرّف المورد غير صالح.',
      },
    };
  }
  const validation = validateSupplierVerificationBody(params.body);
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

  const backend = deps.backend ?? createFirestoreSupplierBackend();
  try {
    const denied = await requireSupplierAdmin(params.auth, backend);
    if (denied) return denied;

    const nowIso = new Date((deps.now ?? (() => Date.now()))()).toISOString();
    const result = await backend.transitionSupplierVerification({
      supplierId: params.supplierId,
      nextStatus: validation.data.verificationStatus,
      verificationNotes: validation.data.verificationNotes,
      isActive: validation.data.isActive,
      actorUid: params.auth.uid,
      nowIso,
    });

    if (!result.ok) {
      if (result.reason === 'NOT_FOUND') {
        return {
          ok: false,
          status: 404,
          body: {
            error: 'SUPPLIER_NOT_FOUND',
            messageEn: 'Supplier not found.',
            messageAr: 'المورد غير موجود.',
          },
        };
      }
      return {
        ok: false,
        status: 400,
        body: {
          error: 'INVALID_SUPPLIER_TRANSITION',
          messageEn: `Cannot transition supplier verification from "${result.currentStatus}" to "${validation.data.verificationStatus}".`,
          messageAr: `لا يمكن تغيير حالة توثيق المورد من "${result.currentStatus}" إلى "${validation.data.verificationStatus}".`,
        },
      };
    }

    return { ok: true, status: 200, body: { supplier: result.supplier } };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return iamErrorResponse('Updating supplier verification');
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'SUPPLIER_VERIFY_FAILED',
        messageEn: 'Could not update supplier verification status.',
        messageAr: 'تعذر تحديث حالة توثيق المورد.',
      },
    };
  }
}
