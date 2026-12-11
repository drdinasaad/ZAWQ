import crypto from 'node:crypto';
import type { AuthenticatedFirebaseUser } from '../middleware/auth';
import { getFirebaseAdminFirestore, PRIMARY_ADMIN_EMAIL } from '../firebaseAdmin';
import {
  isStarterTierIamLimitationError,
  isValidFirestoreDocId,
  ServiceResponse,
} from './accountAndPostCleanupService';
import type {
  CatalogAuditAction,
  CatalogAuditEntry,
  CatalogAuditExternalSource,
  CatalogAuditFieldDiff,
} from '../../src/shared/catalogAuditTypes';

const VALID_ACTIONS = new Set<CatalogAuditAction>([
  'create',
  'update',
  'bulk_obf_enrichment',
]);

const MAX_IN_MEMORY_AUDIT_ENTRIES = 250;
const MAX_CHANGED_FIELDS = 40;

export interface CatalogAuditBackend {
  isAdminUser(auth: AuthenticatedFirebaseUser): Promise<boolean>;
  saveEntry(entry: CatalogAuditEntry): Promise<'firestore' | 'memory'>;
  listEntries(limit?: number): Promise<{
    entries: CatalogAuditEntry[];
    storage: 'firestore' | 'memory';
  }>;
}

export class InMemoryCatalogAuditStore {
  private entries: CatalogAuditEntry[] = [];

  append(entry: CatalogAuditEntry): CatalogAuditEntry {
    const cloned = structuredClone(entry);
    this.entries.unshift(cloned);
    if (this.entries.length > MAX_IN_MEMORY_AUDIT_ENTRIES) {
      this.entries.length = MAX_IN_MEMORY_AUDIT_ENTRIES;
    }
    return structuredClone(cloned);
  }

  list(limit = 50): CatalogAuditEntry[] {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    return this.entries.slice(0, safeLimit).map((item) => structuredClone(item));
  }

  clear(): void {
    this.entries = [];
  }
}

function sanitizeDiffValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean' || typeof value === 'number') {
    return typeof value === 'number' && !Number.isFinite(value) ? null : value;
  }
  if (typeof value === 'string') {
    return value.slice(0, 300);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) =>
      typeof item === 'string' ? item.slice(0, 120) : String(item ?? '').slice(0, 120)
    );
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 10)) {
      if (v !== undefined) {
        out[String(k).slice(0, 48)] = sanitizeDiffValue(v);
      }
    }
    return out;
  }
  return String(value).slice(0, 300);
}

function sanitizeExternalSource(raw: unknown): CatalogAuditExternalSource | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const provider =
    typeof obj.provider === 'string' ? obj.provider.trim().slice(0, 80) : '';
  if (!provider) return null;

  const result: CatalogAuditExternalSource = { provider };
  if (typeof obj.externalId === 'string' && obj.externalId.trim()) {
    result.externalId = obj.externalId.trim().slice(0, 128);
  }
  if (typeof obj.attribution === 'string' && obj.attribution.trim()) {
    result.attribution = obj.attribution.trim().slice(0, 240);
  }
  if (typeof obj.syncedAt === 'string' && obj.syncedAt.trim()) {
    result.syncedAt = obj.syncedAt.trim().slice(0, 64);
  }
  return result;
}

export function validateCatalogAuditBody(
  body: unknown
):
  | {
      ok: true;
      data: {
        action: CatalogAuditAction;
        productId: string;
        productName: string;
        changedFields: string[];
        fieldDiffs: Record<string, CatalogAuditFieldDiff>;
        externalSource: CatalogAuditExternalSource | null;
      };
    }
  | { ok: false; status: number; error: string; messageEn: string; messageAr: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_AUDIT_BODY',
      messageEn: 'Audit log request body must be a JSON object.',
      messageAr: 'تنسيق سجل التدقيق غير صالح.',
    };
  }

  const record = body as Record<string, unknown>;
  const action = typeof record.action === 'string' ? (record.action.trim() as CatalogAuditAction) : null;
  if (!action || !VALID_ACTIONS.has(action)) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_AUDIT_ACTION',
      messageEn: 'Audit action must be create, update, or bulk_obf_enrichment.',
      messageAr: 'نوع عملية التدقيق غير صالح.',
    };
  }

  const productId = typeof record.productId === 'string' ? record.productId.trim() : '';
  if (!isValidFirestoreDocId(productId)) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_PRODUCT_ID',
      messageEn: 'A valid product ID is required for catalog audit logging.',
      messageAr: 'معرّف المنتج غير صالح لتسجيل التدقيق.',
    };
  }

  const productName =
    typeof record.productName === 'string' && record.productName.trim()
      ? record.productName.trim().slice(0, 200)
      : productId;

  const changedFieldsRaw = Array.isArray(record.changedFields) ? record.changedFields : [];
  const changedFields = Array.from(
    new Set(
      changedFieldsRaw
        .map((field) => (typeof field === 'string' ? field.trim().slice(0, 64) : ''))
        .filter(Boolean)
    )
  ).slice(0, MAX_CHANGED_FIELDS);

  if (changedFields.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'MISSING_CHANGED_FIELDS',
      messageEn: 'changedFields must contain at least one modified field name.',
      messageAr: 'يجب تحديد الحقول المعدلة في سجل التدقيق.',
    };
  }

  const fieldDiffs: Record<string, CatalogAuditFieldDiff> = {};
  if (record.fieldDiffs && typeof record.fieldDiffs === 'object' && !Array.isArray(record.fieldDiffs)) {
    for (const field of changedFields) {
      const diffRaw = (record.fieldDiffs as Record<string, unknown>)[field];
      if (diffRaw && typeof diffRaw === 'object' && !Array.isArray(diffRaw)) {
        const diffObj = diffRaw as Record<string, unknown>;
        fieldDiffs[field] = {
          before: sanitizeDiffValue(diffObj.before),
          after: sanitizeDiffValue(diffObj.after),
        };
      }
    }
  }

  return {
    ok: true,
    data: {
      action,
      productId,
      productName,
      changedFields,
      fieldDiffs,
      externalSource: sanitizeExternalSource(record.externalSource),
    },
  };
}

export function createFirestoreCatalogAuditBackend(
  fallbackStore: InMemoryCatalogAuditStore = new InMemoryCatalogAuditStore()
): CatalogAuditBackend {
  return {
    async isAdminUser(auth) {
      if (!auth.emailVerified) return false;
      if (auth.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) return true;
      const snap = await getFirebaseAdminFirestore().collection('admins').doc(auth.uid).get();
      return Boolean(snap.exists && snap.data()?.role === 'admin');
    },

    async saveEntry(entry) {
      fallbackStore.append(entry);
      try {
        await getFirebaseAdminFirestore()
          .collection('catalog_audit_logs')
          .doc(entry.id)
          .set(entry);
        return 'firestore';
      } catch (err) {
        if (isStarterTierIamLimitationError(err)) {
          return 'memory';
        }
        throw err;
      }
    },

    async listEntries(limit = 50) {
      const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
      try {
        const snap = await getFirebaseAdminFirestore()
          .collection('catalog_audit_logs')
          .orderBy('timestamp', 'desc')
          .limit(safeLimit)
          .get();
        const entries = snap.docs.map((d) => d.data() as CatalogAuditEntry);
        if (entries.length > 0) {
          return { entries, storage: 'firestore' };
        }
        return { entries: fallbackStore.list(safeLimit), storage: 'memory' };
      } catch (err) {
        if (isStarterTierIamLimitationError(err)) {
          return { entries: fallbackStore.list(safeLimit), storage: 'memory' };
        }
        throw err;
      }
    },
  };
}

export async function recordCatalogAuditServerSide(
  params: {
    auth: AuthenticatedFirebaseUser;
    body: unknown;
  },
  deps: {
    backend?: CatalogAuditBackend;
    now?: () => number;
    idGenerator?: () => string;
  } = {}
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreCatalogAuditBackend();

  let isAdmin = false;
  try {
    isAdmin = await backend.isAdminUser(params.auth);
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: false,
        status: 503,
        body: {
          error: 'ADMIN_VERIFICATION_UNAVAILABLE',
          iamLimitation: true,
          messageEn:
            'Admin role verification requires Firestore Admin IAM permissions unavailable in this runtime.',
          messageAr: 'تعذر التحقق من صلاحية المدير بسبب قيود صلاحيات الخادم.',
        },
      };
    }
    throw err;
  }

  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      body: {
        error: 'ADMIN_REQUIRED',
        messageEn: 'Verified administrator access is required.',
        messageAr: 'يلزم صلاحية مدير موثق لتسجيل تعديلات الكتالوج.',
      },
    };
  }

  const validation = validateCatalogAuditBody(params.body);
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

  const nowIso = new Date((deps.now ?? Date.now)()).toISOString();
  const id = deps.idGenerator
    ? deps.idGenerator()
    : `audit_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const actorEmail = params.auth.email || params.auth.uid;

  const entry: CatalogAuditEntry = {
    id,
    action: validation.data.action,
    productId: validation.data.productId,
    productName: validation.data.productName,
    actorUid: params.auth.uid,
    actorEmail,
    approvedBy: actorEmail,
    timestamp: nowIso,
    changedFields: validation.data.changedFields,
    fieldDiffs: validation.data.fieldDiffs,
    externalSource: validation.data.externalSource,
  };

  const storage = await backend.saveEntry(entry);

  return {
    ok: true,
    status: 201,
    body: {
      entry,
      storage,
    },
  };
}

export async function listCatalogAuditServerSide(
  params: {
    auth: AuthenticatedFirebaseUser;
    limit?: number;
  },
  deps: {
    backend?: CatalogAuditBackend;
  } = {}
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreCatalogAuditBackend();

  let isAdmin = false;
  try {
    isAdmin = await backend.isAdminUser(params.auth);
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: false,
        status: 503,
        body: {
          error: 'ADMIN_VERIFICATION_UNAVAILABLE',
          iamLimitation: true,
          messageEn:
            'Admin role verification requires Firestore Admin IAM permissions unavailable in this runtime.',
          messageAr: 'تعذر التحقق من صلاحية المدير بسبب قيود صلاحيات الخادم.',
        },
      };
    }
    throw err;
  }

  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      body: {
        error: 'ADMIN_REQUIRED',
        messageEn: 'Verified administrator access is required.',
        messageAr: 'يلزم صلاحية مدير موثق لعرض سجل تعديلات الكتالوج.',
      },
    };
  }

  const result = await backend.listEntries(params.limit ?? 50);
  return {
    ok: true,
    status: 200,
    body: {
      entries: result.entries,
      storage: result.storage,
    },
  };
}
