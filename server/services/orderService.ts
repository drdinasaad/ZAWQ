import crypto from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { AuthenticatedFirebaseUser } from '../middleware/auth';
import {
  getFirebaseAdminFirestore,
  mapDocToProductSafe,
  PRIMARY_ADMIN_EMAIL,
} from '../firebaseAdmin';
import {
  ALLOWED_ORDER_STATUS_TRANSITIONS,
  CodOrderStatus,
  DEFAULT_COD_SHIPPING_FEE_EGP,
  roundCurrencyEgp,
} from '../../src/shared/orderConstants';
import { evaluateFullSizeCodEligibility } from '../../src/services/orderEligibility';
import {
  CodOrder,
  CodOrderItemSnapshot,
  CodOrderStatusHistoryEntry,
  CodShippingConfig,
  Product,
} from '../../src/types';
import {
  isStarterTierIamLimitationError,
  isValidFirestoreDocId,
  ServiceResponse,
} from './accountAndPostCleanupService';
import {
  validateAdminOrderStatusUpdateBody,
  validateAdminShippingConfigBody,
  validateCreateCodOrderBody,
} from '../validation/orderSchemas';

export interface StoredShippingSettings {
  shippingFeeEgp: number;
  codEnabled: boolean;
  updatedByUid?: string;
  updatedAt: string;
}

export interface OrderBackend {
  getProduct(productId: string): Promise<Product | null>;
  isAdminUser(auth: AuthenticatedFirebaseUser): Promise<boolean>;
  getShippingSettings(): Promise<StoredShippingSettings | null>;
  saveShippingSettings(settings: StoredShippingSettings): Promise<void>;
  createOrderAtomic(params: {
    keyHash: string;
    requestHash: string;
    order: CodOrder;
  }): Promise<
    | { ok: true; order: CodOrder; deduplicated: boolean }
    | { ok: false; conflict: true }
  >;
  updateNotificationStatus(
    orderId: string,
    notificationStatus: CodOrder['notificationStatus']
  ): Promise<void>;
  listOrdersByCustomerUid(uid: string, limit?: number): Promise<CodOrder[]>;
  listAllOrders(limit?: number): Promise<CodOrder[]>;
  updateOrderStatusAtomic(params: {
    orderId: string;
    nextStatus: CodOrderStatus;
    actorUid: string;
    note?: string;
    trackingNumber?: string;
    nowIso: string;
  }): Promise<
    | { ok: true; order: CodOrder }
    | { ok: false; reason: 'NOT_FOUND' }
    | { ok: false; reason: 'INVALID_TRANSITION'; currentStatus: CodOrderStatus }
  >;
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

function normalizeStoredOrder(id: string, data: Record<string, unknown>): CodOrder {
  const nowIso = new Date().toISOString();
  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    orderNumber: typeof data.orderNumber === 'string' ? data.orderNumber : id,
    customerUid:
      typeof data.customerUid === 'string' && data.customerUid.trim()
        ? data.customerUid.trim()
        : null,
    customerType: data.customerType === 'authenticated' ? 'authenticated' : 'guest',
    paymentMethod: 'cash_on_delivery',
    status: data.status as CodOrderStatus,
    items: Array.isArray(data.items) ? (data.items as CodOrderItemSnapshot[]) : [],
    subtotalEgp: typeof data.subtotalEgp === 'number' ? data.subtotalEgp : 0,
    shippingFeeEgp: typeof data.shippingFeeEgp === 'number' ? data.shippingFeeEgp : 0,
    totalEgp: typeof data.totalEgp === 'number' ? data.totalEgp : 0,
    customer: data.customer as CodOrder['customer'],
    trackingNumber:
      typeof data.trackingNumber === 'string' && data.trackingNumber.trim()
        ? data.trackingNumber.trim()
        : null,
    statusHistory: Array.isArray(data.statusHistory)
      ? (data.statusHistory as CodOrderStatusHistoryEntry[])
      : [],
    notificationStatus:
      data.notificationStatus === 'sent' || data.notificationStatus === 'failed'
        ? data.notificationStatus
        : 'not_configured',
    createdAt: toIsoTimestamp(data.createdAt, nowIso),
    updatedAt: toIsoTimestamp(data.updatedAt, nowIso),
  };
}

export function createFirestoreOrderBackend(explicitDatabaseId?: string): OrderBackend {
  const getDb = () => getFirebaseAdminFirestore(explicitDatabaseId);

  return {
    async getProduct(productId) {
      if (!isValidFirestoreDocId(productId)) return null;
      const snap = await getDb().collection('products').doc(productId).get();
      if (!snap.exists) return null;
      const data = snap.data();
      if (!data) return null;
      return mapDocToProductSafe(snap.id, data);
    },

    async isAdminUser(auth) {
      if (!auth.emailVerified) return false;
      if (auth.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) {
        return true;
      }
      const snap = await getDb().collection('admins').doc(auth.uid).get();
      if (!snap.exists) return false;
      return snap.data()?.role === 'admin';
    },

    async getShippingSettings() {
      const snap = await getDb().collection('store_settings').doc('shipping').get();
      if (!snap.exists) return null;
      const d = snap.data() || {};
      if (typeof d.shippingFeeEgp !== 'number' || !Number.isFinite(d.shippingFeeEgp)) {
        return null;
      }
      return {
        shippingFeeEgp: d.shippingFeeEgp,
        codEnabled: d.codEnabled !== false,
        updatedByUid: typeof d.updatedByUid === 'string' ? d.updatedByUid : undefined,
        updatedAt: toIsoTimestamp(d.updatedAt, new Date().toISOString()),
      };
    },

    async saveShippingSettings(settings) {
      await getDb()
        .collection('store_settings')
        .doc('shipping')
        .set({
          shippingFeeEgp: settings.shippingFeeEgp,
          codEnabled: settings.codEnabled,
          updatedByUid: settings.updatedByUid || null,
          updatedAt: FieldValue.serverTimestamp(),
        });
    },

    async createOrderAtomic({ keyHash, requestHash, order }) {
      const db = getDb();
      const idempotencyRef = db.collection('order_idempotency').doc(keyHash);
      const orderRef = db.collection('orders').doc(order.id);

      return db.runTransaction(async (tx) => {
        const existingIdem = await tx.get(idempotencyRef);
        if (existingIdem.exists) {
          const idemData = existingIdem.data() || {};
          if (idemData.requestHash !== requestHash) {
            return { ok: false, conflict: true } as const;
          }
          const existingOrderId =
            typeof idemData.orderId === 'string' ? idemData.orderId : '';
          if (existingOrderId) {
            const existingOrderSnap = await tx.get(
              db.collection('orders').doc(existingOrderId)
            );
            if (existingOrderSnap.exists) {
              return {
                ok: true,
                order: normalizeStoredOrder(
                  existingOrderSnap.id,
                  (existingOrderSnap.data() || {}) as Record<string, unknown>
                ),
                deduplicated: true,
              } as const;
            }
          }
        }

        tx.set(orderRef, {
          ...order,
          idempotencyKeyHash: keyHash,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(idempotencyRef, {
          keyHash,
          orderId: order.id,
          requestHash,
          createdAt: FieldValue.serverTimestamp(),
        });

        return { ok: true, order, deduplicated: false } as const;
      });
    },

    async updateNotificationStatus(orderId, notificationStatus) {
      await getDb()
        .collection('orders')
        .doc(orderId)
        .update({ notificationStatus });
    },

    async listOrdersByCustomerUid(uid, limitCount = 50) {
      const clamped = Math.min(Math.max(Math.floor(limitCount), 1), 100);
      const snap = await getDb()
        .collection('orders')
        .where('customerUid', '==', uid)
        .limit(clamped)
        .get();
      const items = snap.docs.map((d) =>
        normalizeStoredOrder(d.id, (d.data() || {}) as Record<string, unknown>)
      );
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return items;
    },

    async listAllOrders(limitCount = 100) {
      const clamped = Math.min(Math.max(Math.floor(limitCount), 1), 250);
      const snap = await getDb()
        .collection('orders')
        .orderBy('createdAt', 'desc')
        .limit(clamped)
        .get();
      return snap.docs.map((d) =>
        normalizeStoredOrder(d.id, (d.data() || {}) as Record<string, unknown>)
      );
    },

    async updateOrderStatusAtomic({
      orderId,
      nextStatus,
      actorUid,
      note,
      trackingNumber,
      nowIso,
    }) {
      const db = getDb();
      const orderRef = db.collection('orders').doc(orderId);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(orderRef);
        if (!snap.exists) {
          return { ok: false, reason: 'NOT_FOUND' } as const;
        }
        const current = normalizeStoredOrder(
          snap.id,
          (snap.data() || {}) as Record<string, unknown>
        );
        if (current.status !== nextStatus) {
          const allowed = ALLOWED_ORDER_STATUS_TRANSITIONS[current.status] || [];
          if (!allowed.includes(nextStatus)) {
            return {
              ok: false,
              reason: 'INVALID_TRANSITION',
              currentStatus: current.status,
            } as const;
          }
        }
        const entry: CodOrderStatusHistoryEntry = {
          status: nextStatus,
          timestamp: nowIso,
          ...(note ? { note } : {}),
          actorUid,
        };
        const updatedHistory = [...current.statusHistory, entry];
        const nextTracking =
          trackingNumber !== undefined ? trackingNumber : current.trackingNumber ?? null;

        tx.update(orderRef, {
          status: nextStatus,
          trackingNumber: nextTracking,
          statusHistory: updatedHistory,
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          ok: true,
          order: {
            ...current,
            status: nextStatus,
            trackingNumber: nextTracking,
            statusHistory: updatedHistory,
            updatedAt: nowIso,
          },
        } as const;
      });
    },
  };
}

export interface OrderServiceDependencies {
  backend?: OrderBackend;
  trustedCatalogMap: Map<string, Product>;
  now?: () => number;
  shippingFeeEnvOverride?: string;
  notificationWebhookUrl?: string;
  fetchImpl?: typeof fetch;
}

function resolveEnvShippingFee(rawEnv?: string): number | null {
  const candidate = (rawEnv ?? process.env.ZAWQ_SHIPPING_FEE_EGP ?? '').trim();
  if (!candidate) return null;
  const parsed = Number(candidate);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10000) {
    return null;
  }
  return roundCurrencyEgp(parsed);
}

export async function resolveServerShippingConfig(
  deps: Pick<OrderServiceDependencies, 'backend' | 'shippingFeeEnvOverride'>
): Promise<CodShippingConfig> {
  const backend = deps.backend ?? createFirestoreOrderBackend();
  try {
    const stored = await backend.getShippingSettings();
    if (stored) {
      return {
        shippingFeeEgp: roundCurrencyEgp(stored.shippingFeeEgp),
        codEnabled: stored.codEnabled,
        source: 'firestore',
        freeShippingThresholdEgp: null,
        updatedAt: stored.updatedAt,
      };
    }
  } catch (err) {
    if (!isStarterTierIamLimitationError(err)) {
      console.warn('Could not read store_settings/shipping; using env/default shipping config:', err);
    }
  }

  const fromEnv = resolveEnvShippingFee(deps.shippingFeeEnvOverride);
  if (fromEnv !== null) {
    return {
      shippingFeeEgp: fromEnv,
      codEnabled: true,
      source: 'env',
      freeShippingThresholdEgp: null,
    };
  }

  return {
    shippingFeeEgp: DEFAULT_COD_SHIPPING_FEE_EGP,
    codEnabled: true,
    source: 'default_courier',
    freeShippingThresholdEgp: null,
  };
}

function generateOrderNumber(nowMs: number): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ZWQ-${y}${m}${day}-${suffix}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export async function dispatchNewOrderOwnerNotification(
  order: CodOrder,
  deps: Pick<OrderServiceDependencies, 'notificationWebhookUrl' | 'fetchImpl'>
): Promise<CodOrder['notificationStatus']> {
  const webhookUrl = (
    deps.notificationWebhookUrl ??
    process.env.ORDER_NOTIFICATION_WEBHOOK_URL ??
    ''
  ).trim();
  if (!webhookUrl) {
    return 'not_configured';
  }

  let parsed: URL;
  try {
    parsed = new URL(webhookUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'failed';
    }
  } catch {
    return 'failed';
  }

  const fetchFn = deps.fetchImpl ?? fetch;
  try {
    const response = await fetchFn(parsed.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'zawq.cod_order.created',
        orderId: order.id,
        orderNumber: order.orderNumber,
        paymentMethod: order.paymentMethod,
        status: order.status,
        subtotalEgp: order.subtotalEgp,
        shippingFeeEgp: order.shippingFeeEgp,
        totalEgp: order.totalEgp,
        itemsCount: order.items.reduce((sum, i) => sum + i.quantity, 0),
        governorate: order.customer.governorateEn,
        city: order.customer.city,
        createdAt: order.createdAt,
      }),
      signal: AbortSignal.timeout(4000),
    });
    return response.ok ? 'sent' : 'failed';
  } catch (err) {
    console.warn(`Order notification webhook delivery failed for ${order.orderNumber}:`, err);
    return 'failed';
  }
}

export async function createCodOrderServerSide(
  params: {
    body: unknown;
    auth?: AuthenticatedFirebaseUser;
  },
  deps: OrderServiceDependencies
): Promise<ServiceResponse> {
  const validation = validateCreateCodOrderBody(params.body);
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

  const backend = deps.backend ?? createFirestoreOrderBackend();
  const nowFn = deps.now ?? (() => Date.now());
  const nowMs = nowFn();
  const nowIso = new Date(nowMs).toISOString();

  try {
    const shippingConfig = await resolveServerShippingConfig(deps);
    if (!shippingConfig.codEnabled) {
      return {
        ok: false,
        status: 503,
        body: {
          error: 'COD_TEMPORARILY_DISABLED',
          messageEn: 'Cash-on-Delivery ordering is currently paused by the store.',
          messageAr: 'تم إيقاف استقبال طلبات الدفع عند الاستلام مؤقتاً.',
        },
      };
    }

    const snapshots: CodOrderItemSnapshot[] = [];
    const ineligibleItems: Array<{
      productId: string;
      reasonCode: string;
      messageEn: string;
      messageAr: string;
    }> = [];

    for (const itemInput of validation.data.items) {
      let product: Product | null = null;
      try {
        product = await backend.getProduct(itemInput.productId);
      } catch (err) {
        if (!isStarterTierIamLimitationError(err)) {
          throw err;
        }
      }
      if (!product) {
        product = deps.trustedCatalogMap.get(itemInput.productId) ?? null;
      }

      const eligibility = evaluateFullSizeCodEligibility(product);
      if (!eligibility.eligible || !product || !eligibility.verifiedUnitPriceEgp || !eligibility.priceSource) {
        ineligibleItems.push({
          productId: itemInput.productId,
          reasonCode: eligibility.reasonCode || 'INELIGIBLE_PRODUCT',
          messageEn: eligibility.reasonEn || 'Product is not eligible for full-size COD purchase.',
          messageAr: eligibility.reasonAr || 'المنتج غير مؤهل للشراء بالحجم الكامل عند الاستلام.',
        });
        continue;
      }

      const unitPriceEgp = roundCurrencyEgp(eligibility.verifiedUnitPriceEgp);
      const lineTotalEgp = roundCurrencyEgp(unitPriceEgp * itemInput.quantity);
      snapshots.push({
        productId: product.id,
        productName: product.name,
        ...(product.nameAr ? { productNameAr: product.nameAr } : {}),
        brand: product.brand,
        size: product.size || 'Full Size',
        imageUrl: product.imageUrl || '',
        quantity: itemInput.quantity,
        unitPriceEgp,
        lineTotalEgp,
        priceSource: eligibility.priceSource,
      });
    }

    if (ineligibleItems.length > 0 || snapshots.length === 0) {
      return {
        ok: false,
        status: 400,
        body: {
          error: 'INELIGIBLE_ORDER_ITEMS',
          messageEn:
            ineligibleItems[0]?.messageEn ||
            'One or more items are unavailable or lack verified merchant pricing.',
          messageAr:
            ineligibleItems[0]?.messageAr ||
            'أحد المنتجات غير متوفر حالياً أو بدون سعر موثق من التاجر.',
          ineligibleItems,
        },
      };
    }

    const subtotalEgp = roundCurrencyEgp(
      snapshots.reduce((acc, item) => acc + item.lineTotalEgp, 0)
    );
    const shippingFeeEgp = roundCurrencyEgp(shippingConfig.shippingFeeEgp);
    const totalEgp = roundCurrencyEgp(subtotalEgp + shippingFeeEgp);

    const customerUid = params.auth?.uid ?? null;
    const callerScope = customerUid ? `uid:${customerUid}` : 'guest';
    const keyHash = sha256Hex(`${callerScope}:${validation.data.idempotencyKey}`);
    const requestHash = sha256Hex(
      JSON.stringify({
        callerScope,
        items: snapshots.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          unitPriceEgp: i.unitPriceEgp,
        })),
        customer: validation.data.customer,
      })
    );

    const orderId = crypto.randomUUID();
    const orderNumber = generateOrderNumber(nowMs);
    const initialOrder: CodOrder = {
      id: orderId,
      orderNumber,
      customerUid,
      customerType: customerUid ? 'authenticated' : 'guest',
      paymentMethod: 'cash_on_delivery',
      status: 'pending_confirmation',
      items: snapshots,
      subtotalEgp,
      shippingFeeEgp,
      totalEgp,
      customer: validation.data.customer,
      trackingNumber: null,
      statusHistory: [
        {
          status: 'pending_confirmation',
          timestamp: nowIso,
          actorUid: customerUid,
        },
      ],
      notificationStatus: 'not_configured',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const txResult = await backend.createOrderAtomic({
      keyHash,
      requestHash,
      order: initialOrder,
    });

    if (!txResult.ok) {
      return {
        ok: false,
        status: 409,
        body: {
          error: 'IDEMPOTENCY_CONFLICT',
          messageEn: 'This idempotency key was already used for a different order payload.',
          messageAr: 'مفتاح منع التكرار مستخدم مسبقاً لبيانات طلب مختلفة.',
        },
      };
    }

    if (txResult.deduplicated) {
      return {
        ok: true,
        status: 200,
        body: {
          order: txResult.order,
          deduplicated: true,
        },
      };
    }

    const notificationStatus = await dispatchNewOrderOwnerNotification(txResult.order, deps);
    if (notificationStatus !== txResult.order.notificationStatus) {
      await backend
        .updateNotificationStatus(txResult.order.id, notificationStatus)
        .catch((err) => console.warn('Could not persist notificationStatus update:', err));
      txResult.order.notificationStatus = notificationStatus;
    }

    return {
      ok: true,
      status: 201,
      body: {
        order: txResult.order,
        deduplicated: false,
      },
    };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: false,
        status: 503,
        body: {
          error: 'ORDER_STORAGE_UNAVAILABLE',
          iamLimitation: true,
          messageEn:
            'Order persistence requires Firestore Admin IAM permissions (roles/datastore.user) unavailable in this preview runtime.',
          messageAr:
            'تعذر حفظ الطلب في قاعدة البيانات بسبب صلاحيات الخادم في بيئة المعاينة الحالية.',
        },
      };
    }
    console.error('Failed to create COD order:', err);
    return {
      ok: false,
      status: 500,
      body: {
        error: 'ORDER_CREATE_FAILED',
        messageEn: 'Could not save your order. Please try again.',
        messageAr: 'تعذر حفظ الطلب حالياً. يرجى المحاولة مرة أخرى.',
      },
    };
  }
}

export async function listMyCodOrdersServerSide(
  auth: AuthenticatedFirebaseUser,
  deps: Pick<OrderServiceDependencies, 'backend'>
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreOrderBackend();
  try {
    const orders = await backend.listOrdersByCustomerUid(auth.uid, 50);
    return { ok: true, status: 200, body: { orders } };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: false,
        status: 503,
        body: {
          error: 'ORDER_STORAGE_UNAVAILABLE',
          iamLimitation: true,
          messageEn: 'Order history is unavailable without Firestore Admin IAM permissions.',
          messageAr: 'سجل الطلبات غير متاح حالياً بسبب صلاحيات الخادم.',
        },
      };
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'ORDER_LIST_FAILED',
        messageEn: 'Failed to load your orders.',
        messageAr: 'تعذر تحميل طلباتك.',
      },
    };
  }
}

async function requireAdmin(
  auth: AuthenticatedFirebaseUser,
  backend: OrderBackend
): Promise<ServiceResponse | null> {
  const isAdmin = await backend.isAdminUser(auth);
  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      body: {
        error: 'ADMIN_REQUIRED',
        messageEn: 'Verified administrator access is required.',
        messageAr: 'يلزم صلاحية مدير موثق للوصول إلى الطلبات.',
      },
    };
  }
  return null;
}

export async function listAdminCodOrdersServerSide(
  auth: AuthenticatedFirebaseUser,
  deps: Pick<OrderServiceDependencies, 'backend'>
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreOrderBackend();
  try {
    const denied = await requireAdmin(auth, backend);
    if (denied) return denied;
    const orders = await backend.listAllOrders(150);
    return { ok: true, status: 200, body: { orders } };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: false,
        status: 503,
        body: {
          error: 'ORDER_STORAGE_UNAVAILABLE',
          iamLimitation: true,
          messageEn: 'Admin order retrieval requires Firestore Admin IAM permissions.',
          messageAr: 'عرض طلبات المتجر يتطلب صلاحيات الخادم لقاعدة البيانات.',
        },
      };
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'ADMIN_ORDERS_LOAD_FAILED',
        messageEn: 'Failed to retrieve store orders.',
        messageAr: 'تعذر تحميل طلبات المتجر.',
      },
    };
  }
}

export async function updateAdminCodOrderStatusServerSide(
  params: {
    auth: AuthenticatedFirebaseUser;
    orderId: string;
    body: unknown;
  },
  deps: Pick<OrderServiceDependencies, 'backend' | 'now'>
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreOrderBackend();
  if (!isValidFirestoreDocId(params.orderId)) {
    return {
      ok: false,
      status: 400,
      body: {
        error: 'INVALID_ORDER_ID',
        messageEn: 'Invalid order ID format.',
        messageAr: 'معرّف الطلب غير صالح.',
      },
    };
  }

  const validation = validateAdminOrderStatusUpdateBody(params.body);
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

  try {
    const denied = await requireAdmin(params.auth, backend);
    if (denied) return denied;

    const nowMs = (deps.now ?? (() => Date.now()))();
    const res = await backend.updateOrderStatusAtomic({
      orderId: params.orderId,
      nextStatus: validation.data.status,
      actorUid: params.auth.uid,
      note: validation.data.note,
      trackingNumber: validation.data.trackingNumber,
      nowIso: new Date(nowMs).toISOString(),
    });

    if (!res.ok) {
      if (res.reason === 'NOT_FOUND') {
        return {
          ok: false,
          status: 404,
          body: {
            error: 'ORDER_NOT_FOUND',
            messageEn: 'Order was not found.',
            messageAr: 'الطلب غير موجود.',
          },
        };
      }
      return {
        ok: false,
        status: 400,
        body: {
          error: 'INVALID_STATUS_TRANSITION',
          messageEn: `Cannot transition order from "${res.currentStatus}" to "${validation.data.status}".`,
          messageAr: `لا يمكن تغيير حالة الطلب من "${res.currentStatus}" إلى "${validation.data.status}".`,
        },
      };
    }

    return { ok: true, status: 200, body: { order: res.order } };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: false,
        status: 503,
        body: {
          error: 'ORDER_STORAGE_UNAVAILABLE',
          iamLimitation: true,
          messageEn: 'Updating order status requires Firestore Admin IAM permissions.',
          messageAr: 'تحديث حالة الطلب يتطلب صلاحيات الخادم لقاعدة البيانات.',
        },
      };
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'ORDER_STATUS_UPDATE_FAILED',
        messageEn: 'Could not update order status.',
        messageAr: 'تعذر تحديث حالة الطلب.',
      },
    };
  }
}

export async function updateAdminShippingConfigServerSide(
  params: {
    auth: AuthenticatedFirebaseUser;
    body: unknown;
  },
  deps: Pick<OrderServiceDependencies, 'backend' | 'now'>
): Promise<ServiceResponse> {
  const backend = deps.backend ?? createFirestoreOrderBackend();
  const validation = validateAdminShippingConfigBody(params.body);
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

  try {
    const denied = await requireAdmin(params.auth, backend);
    if (denied) return denied;

    const nowIso = new Date((deps.now ?? (() => Date.now()))()).toISOString();
    await backend.saveShippingSettings({
      shippingFeeEgp: validation.data.shippingFeeEgp,
      codEnabled: validation.data.codEnabled,
      updatedByUid: params.auth.uid,
      updatedAt: nowIso,
    });

    const config: CodShippingConfig = {
      shippingFeeEgp: validation.data.shippingFeeEgp,
      codEnabled: validation.data.codEnabled,
      source: 'firestore',
      freeShippingThresholdEgp: null,
      updatedAt: nowIso,
    };

    return { ok: true, status: 200, body: { shippingConfig: config } };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: false,
        status: 503,
        body: {
          error: 'ORDER_STORAGE_UNAVAILABLE',
          iamLimitation: true,
          messageEn: 'Saving shipping settings requires Firestore Admin IAM permissions.',
          messageAr: 'حفظ إعدادات الشحن يتطلب صلاحيات الخادم لقاعدة البيانات.',
        },
      };
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'SHIPPING_CONFIG_UPDATE_FAILED',
        messageEn: 'Could not update shipping configuration.',
        messageAr: 'تعذر تحديث إعدادات الشحن.',
      },
    };
  }
}
