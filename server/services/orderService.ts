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
import {
  isBatchExpired,
} from '../../src/shared/inventoryConstants';
import { evaluateFullSizeCodEligibility } from '../../src/services/orderEligibility';
import {
  CodOrder,
  CodOrderItemSnapshot,
  CodOrderStatusHistoryEntry,
  CodShippingConfig,
  InventoryBatch,
  InventoryMovement,
  InventoryReservation,
  Product,
  ReturnInspectionRecord,
  Supplier,
} from '../../src/types';
import {
  isStarterTierIamLimitationError,
  isValidFirestoreDocId,
  ServiceResponse,
} from './accountAndPostCleanupService';
import { cloneRecord, InMemoryCommerceStore } from './inMemoryCommerceStore';
import {
  buildReservationExpiresIso,
  normalizeStoredBatch,
  normalizeStoredReservation,
  planFefoAllocations,
} from './inventoryService';
import { normalizeStoredSupplier } from './supplierService';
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

export type CreateOrderAtomicResult =
  | { ok: true; order: CodOrder; deduplicated: boolean }
  | { ok: false; conflict: true }
  | {
      ok: false;
      insufficientStock: true;
      productId: string;
      requestedQuantity: number;
      availableQuantity: number;
    };

export interface OrderBackend {
  getProduct(productId: string): Promise<Product | null>;
  isAdminUser(auth: AuthenticatedFirebaseUser): Promise<boolean>;
  getShippingSettings(): Promise<StoredShippingSettings | null>;
  saveShippingSettings(settings: StoredShippingSettings): Promise<void>;
  createOrderAtomic(params: {
    keyHash: string;
    requestHash: string;
    order: CodOrder;
    reservationExpiresAt?: string;
    nowIso?: string;
  }): Promise<CreateOrderAtomicResult>;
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
    ...(Array.isArray(data.inventoryReservationIds)
      ? {
          inventoryReservationIds: data.inventoryReservationIds.filter(
            (x): x is string => typeof x === 'string'
          ),
        }
      : {}),
    ...(data.inventoryStatus === 'untracked_legacy' ||
    data.inventoryStatus === 'reserved' ||
    data.inventoryStatus === 'dispatched' ||
    data.inventoryStatus === 'released' ||
    data.inventoryStatus === 'returned_quarantined'
      ? { inventoryStatus: data.inventoryStatus }
      : {}),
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
      const updatedAt = toIsoTimestamp(d.updatedAt, new Date().toISOString());
      const updatedByUid = typeof d.updatedByUid === 'string' ? d.updatedByUid : undefined;
      const hasValidFee =
        typeof d.shippingFeeEgp === 'number' &&
        Number.isFinite(d.shippingFeeEgp) &&
        d.shippingFeeEgp >= 0 &&
        d.shippingFeeEgp <= 10000;

      if (d.codEnabled === false) {
        return {
          shippingFeeEgp: hasValidFee ? d.shippingFeeEgp : DEFAULT_COD_SHIPPING_FEE_EGP,
          codEnabled: false,
          updatedByUid,
          updatedAt,
        };
      }

      if (d.codEnabled !== true && d.codEnabled !== undefined) {
        throw new ShippingConfigUnavailableError(
          'Stored COD shipping configuration has an invalid codEnabled value.'
        );
      }

      if (!hasValidFee) {
        throw new ShippingConfigUnavailableError(
          'Stored COD shipping configuration is missing a valid shipping fee.'
        );
      }

      return {
        shippingFeeEgp: d.shippingFeeEgp as number,
        codEnabled: true,
        updatedByUid,
        updatedAt,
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

    async createOrderAtomic({ keyHash, requestHash, order, reservationExpiresAt, nowIso }) {
      const db = getDb();
      const idempotencyRef = db.collection('order_idempotency').doc(keyHash);
      const orderRef = db.collection('orders').doc(order.id);
      const txNowIso = nowIso || order.createdAt || new Date().toISOString();
      const txNowDate = new Date(txNowIso);
      const expiresAt =
        reservationExpiresAt || buildReservationExpiresIso(txNowDate.getTime());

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

        // Read all candidate batches per ordered product inside the transaction
        const distinctProductIds = Array.from(
          new Set(order.items.map((item) => item.productId))
        );
        const batchesByProductId = new Map<string, InventoryBatch[]>();
        const referencedSupplierIds = new Set<string>();

        for (const productId of distinctProductIds) {
          const batchQuery = db
            .collection('inventory_batches')
            .where('productId', '==', productId)
            .where('status', '==', 'available');
          const batchSnap = await tx.get(batchQuery);
          const list = batchSnap.docs.map((d) => {
            const normalized = normalizeStoredBatch(
              d.id,
              (d.data() || {}) as Record<string, unknown>
            );
            if (normalized.supplierId) {
              referencedSupplierIds.add(normalized.supplierId);
            }
            return normalized;
          });
          batchesByProductId.set(productId, list);
        }

        const suppliersById = new Map<string, Supplier>();
        for (const supplierId of referencedSupplierIds) {
          const supSnap = await tx.get(db.collection('suppliers').doc(supplierId));
          if (supSnap.exists) {
            suppliersById.set(
              supplierId,
              normalizeStoredSupplier(
                supSnap.id,
                (supSnap.data() || {}) as Record<string, unknown>
              )
            );
          }
        }

        const plan = planFefoAllocations({
          items: order.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          batchesByProductId,
          suppliersById,
          referenceDate: txNowDate,
        });

        if (!plan.ok) {
          return {
            ok: false,
            insufficientStock: true,
            productId: plan.productId,
            requestedQuantity: plan.requestedQuantity,
            availableQuantity: plan.availableQuantity,
          } as const;
        }

        const reservationIds: string[] = [];
        const actor = order.customerUid || 'guest_checkout';

        for (const alloc of plan.allocations) {
          const reservationId = `res_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
          const movementId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
          reservationIds.push(reservationId);

          const batchRef = db.collection('inventory_batches').doc(alloc.batch.id);
          tx.update(batchRef, {
            quantityAvailable: alloc.newAvailable,
            quantityReserved: alloc.newReserved,
            updatedAt: FieldValue.serverTimestamp(),
          });

          const reservationDoc: InventoryReservation = {
            id: reservationId,
            orderId: order.id,
            productId: alloc.productId,
            batchId: alloc.batch.id,
            quantity: alloc.quantity,
            status: 'active',
            reservedAt: txNowIso,
            expiresAt,
            releasedAt: null,
            dispatchedAt: null,
            releaseReason: null,
            createdAt: txNowIso,
            updatedAt: txNowIso,
          };
          tx.set(db.collection('inventory_reservations').doc(reservationId), {
            ...reservationDoc,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });

          const movementDoc: InventoryMovement = {
            id: movementId,
            batchId: alloc.batch.id,
            productId: alloc.productId,
            orderId: order.id,
            returnInspectionId: null,
            movementType: 'stock_reserved',
            quantity: alloc.quantity,
            previousQuantity: alloc.previousAvailable,
            newQuantity: alloc.newAvailable,
            reason: `Reserved ${alloc.quantity} unit(s) for COD order ${order.orderNumber} (FEFO)`,
            performedBy: actor,
            createdAt: txNowIso,
          };
          tx.set(db.collection('inventory_movements').doc(movementId), {
            ...movementDoc,
            createdAt: FieldValue.serverTimestamp(),
          });
        }

        const finalOrder: CodOrder = {
          ...order,
          inventoryReservationIds: reservationIds,
          inventoryStatus: 'reserved',
        };

        tx.set(orderRef, {
          ...finalOrder,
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

        return { ok: true, order: finalOrder, deduplicated: false } as const;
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
      const nowDate = new Date(nowIso);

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

        const resSnap = await tx.get(
          db.collection('inventory_reservations').where('orderId', '==', orderId)
        );
        const orderReservations = resSnap.docs.map((d) =>
          normalizeStoredReservation(d.id, (d.data() || {}) as Record<string, unknown>)
        );

        const existingReturnsSnap =
          nextStatus === 'returned'
            ? await tx.get(
                db.collection('return_inspections').where('orderId', '==', orderId)
              )
            : null;

        // Read all referenced batches BEFORE any writes
        const batchIds = Array.from(new Set(orderReservations.map((r) => r.batchId)));
        const batchesById = new Map<string, InventoryBatch>();
        for (const batchId of batchIds) {
          const bSnap = await tx.get(db.collection('inventory_batches').doc(batchId));
          if (bSnap.exists) {
            batchesById.set(
              batchId,
              normalizeStoredBatch(batchId, (bSnap.data() || {}) as Record<string, unknown>)
            );
          }
        }

        let nextInventoryStatus = current.inventoryStatus;

        if (nextStatus === 'cancelled') {
          const activeRes = orderReservations.filter((r) => r.status === 'active');
          for (const res of activeRes) {
            const batch = batchesById.get(res.batchId);
            if (batch) {
              const prevAvail = batch.quantityAvailable;
              const nextAvail = prevAvail + res.quantity;
              const nextReserved = Math.max(0, batch.quantityReserved - res.quantity);
              let nextBatchStatus = batch.status;
              if (batch.status !== 'quarantined' && batch.status !== 'rejected') {
                nextBatchStatus = isBatchExpired(batch.expiryDate, nowDate)
                  ? 'expired'
                  : 'available';
              }
              batch.quantityAvailable = nextAvail;
              batch.quantityReserved = nextReserved;
              batch.status = nextBatchStatus;

              tx.update(db.collection('inventory_batches').doc(batch.id), {
                quantityAvailable: nextAvail,
                quantityReserved: nextReserved,
                status: nextBatchStatus,
                updatedAt: FieldValue.serverTimestamp(),
              });

              const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
              tx.set(db.collection('inventory_movements').doc(movId), {
                id: movId,
                batchId: batch.id,
                productId: res.productId,
                orderId,
                returnInspectionId: null,
                movementType: 'stock_released',
                quantity: res.quantity,
                previousQuantity: prevAvail,
                newQuantity: nextAvail,
                reason: 'Order cancelled — reserved units released back to available stock',
                performedBy: actorUid,
                createdAt: FieldValue.serverTimestamp(),
              });
            }

            tx.update(db.collection('inventory_reservations').doc(res.id), {
              status: 'released',
              releasedAt: nowIso,
              releaseReason: 'Order cancelled',
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
          if (activeRes.length > 0) {
            nextInventoryStatus = 'released';
          }
        } else if (nextStatus === 'shipped') {
          const activeRes = orderReservations.filter((r) => r.status === 'active');
          for (const res of activeRes) {
            const batch = batchesById.get(res.batchId);
            if (batch) {
              const onHandBefore = batch.quantityAvailable + batch.quantityReserved;
              const nextReserved = Math.max(0, batch.quantityReserved - res.quantity);
              const nextDispatched = batch.quantityDispatched + res.quantity;
              const nextBatchStatus =
                batch.quantityAvailable === 0 &&
                nextReserved === 0 &&
                batch.status === 'available'
                  ? 'depleted'
                  : batch.status;
              batch.quantityReserved = nextReserved;
              batch.quantityDispatched = nextDispatched;
              batch.status = nextBatchStatus;

              tx.update(db.collection('inventory_batches').doc(batch.id), {
                quantityReserved: nextReserved,
                quantityDispatched: nextDispatched,
                status: nextBatchStatus,
                updatedAt: FieldValue.serverTimestamp(),
              });

              const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
              tx.set(db.collection('inventory_movements').doc(movId), {
                id: movId,
                batchId: batch.id,
                productId: res.productId,
                orderId,
                returnInspectionId: null,
                movementType: 'stock_dispatched',
                quantity: res.quantity,
                previousQuantity: onHandBefore,
                newQuantity: Math.max(0, onHandBefore - res.quantity),
                reason: `Order ${current.orderNumber} dispatched`,
                performedBy: actorUid,
                createdAt: FieldValue.serverTimestamp(),
              });
            }

            tx.update(db.collection('inventory_reservations').doc(res.id), {
              status: 'consumed',
              dispatchedAt: nowIso,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
          if (activeRes.length > 0) {
            nextInventoryStatus = 'dispatched';
          }
        } else if (
          nextStatus === 'returned' &&
          (!existingReturnsSnap || existingReturnsSnap.empty)
        ) {
          const consumedRes = orderReservations.filter((r) => r.status === 'consumed');
          for (const res of consumedRes) {
            const batch = batchesById.get(res.batchId);
            const inspId = `ret_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
            const inspDoc: ReturnInspectionRecord = {
              id: inspId,
              orderId,
              productId: res.productId,
              batchId: res.batchId,
              quantity: res.quantity,
              status: 'pending_inspection',
              reason: note || 'Order returned by customer/courier',
              inspectedBy: null,
              inspectedAt: null,
              createdBy: actorUid,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            tx.set(db.collection('return_inspections').doc(inspId), {
              ...inspDoc,
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });

            if (batch) {
              const nextQuarantined = batch.quantityQuarantined + res.quantity;
              batch.quantityQuarantined = nextQuarantined;
              tx.update(db.collection('inventory_batches').doc(batch.id), {
                quantityQuarantined: nextQuarantined,
                updatedAt: FieldValue.serverTimestamp(),
              });
              const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
              tx.set(db.collection('inventory_movements').doc(movId), {
                id: movId,
                batchId: batch.id,
                productId: res.productId,
                orderId,
                returnInspectionId: inspId,
                movementType: 'stock_returned',
                quantity: res.quantity,
                previousQuantity: batch.quantityAvailable,
                newQuantity: batch.quantityAvailable,
                reason: `Returned order ${current.orderNumber} quarantined pending inspection`,
                performedBy: actorUid,
                createdAt: FieldValue.serverTimestamp(),
              });
            }
          }
          if (consumedRes.length > 0) {
            nextInventoryStatus = 'returned_quarantined';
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

        const updateFields: Record<string, unknown> = {
          status: nextStatus,
          trackingNumber: nextTracking,
          statusHistory: updatedHistory,
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (nextInventoryStatus !== undefined) {
          updateFields.inventoryStatus = nextInventoryStatus;
        }
        tx.update(orderRef, updateFields);

        return {
          ok: true,
          order: {
            ...current,
            status: nextStatus,
            trackingNumber: nextTracking,
            ...(nextInventoryStatus !== undefined
              ? { inventoryStatus: nextInventoryStatus }
              : {}),
            statusHistory: updatedHistory,
            updatedAt: nowIso,
          },
        } as const;
      });
    },
  };
}

export function createInMemoryOrderBackendFromStore(
  store: InMemoryCommerceStore
): OrderBackend {
  return {
    async getProduct(productId) {
      const p = store.state.products.get(productId);
      return p ? cloneRecord(p) : null;
    },

    async isAdminUser(auth) {
      if (!auth.emailVerified) return false;
      if (auth.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) return true;
      return store.state.adminUids.has(auth.uid);
    },

    async getShippingSettings() {
      return store.state.shippingSettings
        ? cloneRecord(store.state.shippingSettings)
        : null;
    },

    async saveShippingSettings(settings) {
      store.state.shippingSettings = cloneRecord(settings);
    },

    async createOrderAtomic({ keyHash, requestHash, order, reservationExpiresAt, nowIso }) {
      return store.runExclusive(() => {
        const existingIdem = store.state.idempotency.get(keyHash);
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            return { ok: false, conflict: true } as const;
          }
          const existingOrder = store.state.orders.get(existingIdem.orderId);
          if (existingOrder) {
            return {
              ok: true,
              order: cloneRecord(existingOrder),
              deduplicated: true,
            } as const;
          }
        }

        const txNowIso = nowIso || order.createdAt || new Date().toISOString();
        const txNowDate = new Date(txNowIso);
        const expiresAt =
          reservationExpiresAt || buildReservationExpiresIso(txNowDate.getTime());

        const batchesByProductId = new Map<string, InventoryBatch[]>();
        for (const batch of store.state.batches.values()) {
          const list = batchesByProductId.get(batch.productId) ?? [];
          list.push(cloneRecord(batch));
          batchesByProductId.set(batch.productId, list);
        }

        const plan = planFefoAllocations({
          items: order.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          batchesByProductId,
          suppliersById: store.state.suppliers,
          referenceDate: txNowDate,
        });

        if (!plan.ok) {
          return {
            ok: false,
            insufficientStock: true,
            productId: plan.productId,
            requestedQuantity: plan.requestedQuantity,
            availableQuantity: plan.availableQuantity,
          } as const;
        }

        const reservationIds: string[] = [];
        const actor = order.customerUid || 'guest_checkout';

        for (const alloc of plan.allocations) {
          const batch = store.state.batches.get(alloc.batch.id);
          if (!batch) continue;
          const prevAvail = batch.quantityAvailable;
          batch.quantityAvailable -= alloc.quantity;
          batch.quantityReserved += alloc.quantity;
          batch.updatedAt = txNowIso;

          const reservationId = `res_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
          reservationIds.push(reservationId);
          store.state.reservations.set(reservationId, {
            id: reservationId,
            orderId: order.id,
            productId: alloc.productId,
            batchId: alloc.batch.id,
            quantity: alloc.quantity,
            status: 'active',
            reservedAt: txNowIso,
            expiresAt,
            releasedAt: null,
            dispatchedAt: null,
            releaseReason: null,
            createdAt: txNowIso,
            updatedAt: txNowIso,
          });

          const movementId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
          store.state.movements.set(movementId, {
            id: movementId,
            batchId: alloc.batch.id,
            productId: alloc.productId,
            orderId: order.id,
            returnInspectionId: null,
            movementType: 'stock_reserved',
            quantity: alloc.quantity,
            previousQuantity: prevAvail,
            newQuantity: batch.quantityAvailable,
            reason: `Reserved ${alloc.quantity} unit(s) for COD order ${order.orderNumber} (FEFO)`,
            performedBy: actor,
            createdAt: txNowIso,
          });
        }

        const saved: CodOrder = {
          ...cloneRecord(order),
          inventoryReservationIds: reservationIds,
          inventoryStatus: 'reserved',
        };
        store.state.orders.set(saved.id, saved);
        store.state.idempotency.set(keyHash, { orderId: saved.id, requestHash });
        return { ok: true, order: cloneRecord(saved), deduplicated: false } as const;
      });
    },

    async updateNotificationStatus(orderId, notificationStatus) {
      const existing = store.state.orders.get(orderId);
      if (existing) {
        store.state.orders.set(orderId, { ...existing, notificationStatus });
      }
    },

    async listOrdersByCustomerUid(uid, limit = 50) {
      return Array.from(store.state.orders.values())
        .filter((o) => o.customerUid === uid)
        .map(cloneRecord)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    },

    async listAllOrders(limit = 150) {
      return Array.from(store.state.orders.values())
        .map(cloneRecord)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    },

    async updateOrderStatusAtomic({
      orderId,
      nextStatus,
      actorUid,
      note,
      trackingNumber,
      nowIso,
    }) {
      return store.runExclusive(() => {
        const current = store.state.orders.get(orderId);
        if (!current) {
          return { ok: false, reason: 'NOT_FOUND' } as const;
        }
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

        const nowDate = new Date(nowIso);
        const orderReservations = Array.from(store.state.reservations.values()).filter(
          (r) => r.orderId === orderId
        );
        let nextInventoryStatus = current.inventoryStatus;

        if (nextStatus === 'cancelled') {
          const activeRes = orderReservations.filter((r) => r.status === 'active');
          for (const res of activeRes) {
            const batch = store.state.batches.get(res.batchId);
            if (batch) {
              const prevAvail = batch.quantityAvailable;
              const nextAvail = prevAvail + res.quantity;
              const nextReserved = Math.max(0, batch.quantityReserved - res.quantity);
              let nextBatchStatus = batch.status;
              if (batch.status !== 'quarantined' && batch.status !== 'rejected') {
                nextBatchStatus = isBatchExpired(batch.expiryDate, nowDate)
                  ? 'expired'
                  : 'available';
              }
              batch.quantityAvailable = nextAvail;
              batch.quantityReserved = nextReserved;
              batch.status = nextBatchStatus;
              batch.updatedAt = nowIso;

              const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
              store.state.movements.set(movId, {
                id: movId,
                batchId: batch.id,
                productId: res.productId,
                orderId,
                returnInspectionId: null,
                movementType: 'stock_released',
                quantity: res.quantity,
                previousQuantity: prevAvail,
                newQuantity: nextAvail,
                reason: 'Order cancelled — reserved units released back to available stock',
                performedBy: actorUid,
                createdAt: nowIso,
              });
            }

            res.status = 'released';
            res.releasedAt = nowIso;
            res.releaseReason = 'Order cancelled';
            res.updatedAt = nowIso;
          }
          if (activeRes.length > 0) {
            nextInventoryStatus = 'released';
          }
        } else if (nextStatus === 'shipped') {
          const activeRes = orderReservations.filter((r) => r.status === 'active');
          for (const res of activeRes) {
            const batch = store.state.batches.get(res.batchId);
            if (batch) {
              const onHandBefore = batch.quantityAvailable + batch.quantityReserved;
              const nextReserved = Math.max(0, batch.quantityReserved - res.quantity);
              const nextDispatched = batch.quantityDispatched + res.quantity;
              const nextBatchStatus =
                batch.quantityAvailable === 0 &&
                nextReserved === 0 &&
                batch.status === 'available'
                  ? 'depleted'
                  : batch.status;
              batch.quantityReserved = nextReserved;
              batch.quantityDispatched = nextDispatched;
              batch.status = nextBatchStatus;
              batch.updatedAt = nowIso;

              const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
              store.state.movements.set(movId, {
                id: movId,
                batchId: batch.id,
                productId: res.productId,
                orderId,
                returnInspectionId: null,
                movementType: 'stock_dispatched',
                quantity: res.quantity,
                previousQuantity: onHandBefore,
                newQuantity: Math.max(0, onHandBefore - res.quantity),
                reason: `Order ${current.orderNumber} dispatched`,
                performedBy: actorUid,
                createdAt: nowIso,
              });
            }

            res.status = 'consumed';
            res.dispatchedAt = nowIso;
            res.updatedAt = nowIso;
          }
          if (activeRes.length > 0) {
            nextInventoryStatus = 'dispatched';
          }
        } else if (nextStatus === 'returned') {
          const hasExistingReturn = Array.from(store.state.returnInspections.values()).some(
            (ri) => ri.orderId === orderId
          );
          if (!hasExistingReturn) {
            const consumedRes = orderReservations.filter((r) => r.status === 'consumed');
            for (const res of consumedRes) {
              const inspId = `ret_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
              store.state.returnInspections.set(inspId, {
                id: inspId,
                orderId,
                productId: res.productId,
                batchId: res.batchId,
                quantity: res.quantity,
                status: 'pending_inspection',
                reason: note || 'Order returned by customer/courier',
                inspectedBy: null,
                inspectedAt: null,
                createdBy: actorUid,
                createdAt: nowIso,
                updatedAt: nowIso,
              });
              const batch = store.state.batches.get(res.batchId);
              if (batch) {
                batch.quantityQuarantined += res.quantity;
                batch.updatedAt = nowIso;
                const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
                store.state.movements.set(movId, {
                  id: movId,
                  batchId: batch.id,
                  productId: res.productId,
                  orderId,
                  returnInspectionId: inspId,
                  movementType: 'stock_returned',
                  quantity: res.quantity,
                  previousQuantity: batch.quantityAvailable,
                  newQuantity: batch.quantityAvailable,
                  reason: `Returned order ${current.orderNumber} quarantined pending inspection`,
                  performedBy: actorUid,
                  createdAt: nowIso,
                });
              }
            }
            if (consumedRes.length > 0) {
              nextInventoryStatus = 'returned_quarantined';
            }
          }
        }

        const updated: CodOrder = {
          ...cloneRecord(current),
          status: nextStatus,
          trackingNumber:
            trackingNumber !== undefined ? trackingNumber : current.trackingNumber ?? null,
          ...(nextInventoryStatus !== undefined
            ? { inventoryStatus: nextInventoryStatus }
            : {}),
          statusHistory: [
            ...current.statusHistory,
            {
              status: nextStatus,
              timestamp: nowIso,
              ...(note ? { note } : {}),
              actorUid,
            },
          ],
          updatedAt: nowIso,
        };
        store.state.orders.set(orderId, updated);
        return { ok: true, order: cloneRecord(updated) } as const;
      });
    },
  };
}

export class ShippingConfigUnavailableError extends Error {
  readonly code = 'SHIPPING_CONFIG_UNAVAILABLE';
  readonly iamLimitation: boolean;

  constructor(message: string, options: { iamLimitation?: boolean; cause?: unknown } = {}) {
    super(message);
    this.name = 'ShippingConfigUnavailableError';
    this.iamLimitation = Boolean(options.iamLimitation);
    if (options.cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = options.cause;
    }
  }
}

export interface OrderServiceDependencies {
  backend?: OrderBackend;
  trustedCatalogMap: Map<string, Product>;
  now?: () => number;
  isProduction?: boolean;
  shippingFeeEnvOverride?: string;
  notificationWebhookUrl?: string;
  fetchImpl?: typeof fetch;
}

function isValidShippingFeeEgp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10000;
}

function resolveSafeFallbackShippingConfig(rawEnv?: string): CodShippingConfig {
  const candidate = (rawEnv ?? process.env.ZAWQ_SHIPPING_FEE_EGP ?? '').trim();
  if (candidate) {
    const parsed = Number(candidate);
    if (!isValidShippingFeeEgp(parsed)) {
      throw new ShippingConfigUnavailableError(
        'Configured ZAWQ_SHIPPING_FEE_EGP fallback value is invalid.'
      );
    }
    return {
      shippingFeeEgp: roundCurrencyEgp(parsed),
      codEnabled: true,
      source: 'env',
      freeShippingThresholdEgp: null,
    };
  }

  if (!isValidShippingFeeEgp(DEFAULT_COD_SHIPPING_FEE_EGP)) {
    throw new ShippingConfigUnavailableError(
      'Default COD shipping configuration is invalid.'
    );
  }

  return {
    shippingFeeEgp: DEFAULT_COD_SHIPPING_FEE_EGP,
    codEnabled: true,
    source: 'default_courier',
    freeShippingThresholdEgp: null,
  };
}

export async function resolveServerShippingConfig(
  deps: Pick<OrderServiceDependencies, 'backend' | 'shippingFeeEnvOverride' | 'isProduction'>
): Promise<CodShippingConfig> {
  const backend = deps.backend ?? createFirestoreOrderBackend();
  const isProduction = deps.isProduction ?? process.env.NODE_ENV === 'production';

  let stored: StoredShippingSettings | null = null;
  try {
    stored = await backend.getShippingSettings();
  } catch (err) {
    if (err instanceof ShippingConfigUnavailableError) {
      throw err;
    }
    const iamLimitation = isStarterTierIamLimitationError(err);
    if (!isProduction && iamLimitation) {
      return resolveSafeFallbackShippingConfig(deps.shippingFeeEnvOverride);
    }
    console.error('Failed to read store_settings/shipping from Firestore:', err);
    throw new ShippingConfigUnavailableError(
      'Cash-on-Delivery shipping configuration could not be verified.',
      { iamLimitation, cause: err }
    );
  }

  if (stored !== null) {
    if (stored.codEnabled === false) {
      return {
        shippingFeeEgp: isValidShippingFeeEgp(stored.shippingFeeEgp)
          ? roundCurrencyEgp(stored.shippingFeeEgp)
          : DEFAULT_COD_SHIPPING_FEE_EGP,
        codEnabled: false,
        source: 'firestore',
        freeShippingThresholdEgp: null,
        updatedAt: stored.updatedAt,
      };
    }

    if (stored.codEnabled !== true || !isValidShippingFeeEgp(stored.shippingFeeEgp)) {
      throw new ShippingConfigUnavailableError(
        'Stored Cash-on-Delivery shipping configuration is invalid.'
      );
    }

    return {
      shippingFeeEgp: roundCurrencyEgp(stored.shippingFeeEgp),
      codEnabled: true,
      source: 'firestore',
      freeShippingThresholdEgp: null,
      updatedAt: stored.updatedAt,
    };
  }

  return resolveSafeFallbackShippingConfig(deps.shippingFeeEnvOverride);
}

export async function getShippingConfigServerSide(
  deps: Pick<OrderServiceDependencies, 'backend' | 'shippingFeeEnvOverride' | 'isProduction'>
): Promise<ServiceResponse> {
  try {
    const shippingConfig = await resolveServerShippingConfig(deps);
    return {
      ok: true,
      status: 200,
      body: { shippingConfig },
    };
  } catch (err) {
    const iamLimitation =
      err instanceof ShippingConfigUnavailableError
        ? err.iamLimitation
        : isStarterTierIamLimitationError(err);
    return {
      ok: false,
      status: 503,
      body: {
        error: 'SHIPPING_CONFIG_UNAVAILABLE',
        ...(iamLimitation ? { iamLimitation: true } : {}),
        messageEn:
          'Shipping and Cash-on-Delivery availability could not be verified right now. Please try again shortly.',
        messageAr:
          'تعذر التحقق من إعدادات الشحن والدفع عند الاستلام حالياً. يرجى المحاولة مرة أخرى.',
      },
    };
  }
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

      const eligibility = evaluateFullSizeCodEligibility(product, {
        deferStockCheckToServer: true,
      });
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
      reservationExpiresAt: buildReservationExpiresIso(nowMs),
      nowIso,
    });

    if (!txResult.ok) {
      if ('insufficientStock' in txResult && txResult.insufficientStock) {
        return {
          ok: false,
          status: 409,
          body: {
            error: 'INSUFFICIENT_VERIFIED_STOCK',
            productId: txResult.productId,
            requestedQuantity: txResult.requestedQuantity,
            availableQuantity: txResult.availableQuantity,
            messageEn:
              'One or more products do not have enough verified stock available right now.',
            messageAr:
              'الكمية المتوفرة حالياً في المخزون الموثق غير كافية لأحد المنتجات المطلوبة.',
          },
        };
      }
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
    if (err instanceof ShippingConfigUnavailableError) {
      return {
        ok: false,
        status: 503,
        body: {
          error: 'SHIPPING_CONFIG_UNAVAILABLE',
          ...(err.iamLimitation ? { iamLimitation: true } : {}),
          messageEn:
            'Cash-on-Delivery ordering is temporarily unavailable because store shipping settings could not be verified.',
          messageAr:
            'تعذر تأكيد إعدادات الشحن والدفع عند الاستلام حالياً. يرجى المحاولة مرة أخرى.',
        },
      };
    }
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
