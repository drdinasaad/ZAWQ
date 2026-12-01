import {
  CodOrder,
  InventoryBatch,
  InventoryMovement,
  InventoryReservation,
  Product,
  ReturnInspectionRecord,
  Supplier,
} from '../../src/types';
import type { StoredShippingSettings } from './orderService';

export interface InMemoryCommerceState {
  products: Map<string, Product>;
  suppliers: Map<string, Supplier>;
  batches: Map<string, InventoryBatch>;
  movements: Map<string, InventoryMovement>;
  reservations: Map<string, InventoryReservation>;
  returnInspections: Map<string, ReturnInspectionRecord>;
  orders: Map<string, CodOrder>;
  idempotency: Map<string, { orderId: string; requestHash: string }>;
  shippingSettings: StoredShippingSettings | null;
  adminUids: Set<string>;
}

export interface InMemoryCommerceStore {
  state: InMemoryCommerceState;
  runExclusive: <T>(fn: () => Promise<T> | T) => Promise<T>;
}

export function cloneRecord<T>(value: T): T {
  return structuredClone(value);
}

export function createInMemoryCommerceStore(
  seedProducts: Product[] = [],
  options: {
    suppliers?: Supplier[];
    batches?: InventoryBatch[];
    movements?: InventoryMovement[];
    reservations?: InventoryReservation[];
    returnInspections?: ReturnInspectionRecord[];
    orders?: CodOrder[];
    shippingSettings?: StoredShippingSettings | null;
    adminUids?: string[];
  } = {}
): InMemoryCommerceStore {
  const state: InMemoryCommerceState = {
    products: new Map(seedProducts.map((p) => [p.id, cloneRecord(p)])),
    suppliers: new Map((options.suppliers ?? []).map((s) => [s.id, cloneRecord(s)])),
    batches: new Map((options.batches ?? []).map((b) => [b.id, cloneRecord(b)])),
    movements: new Map((options.movements ?? []).map((m) => [m.id, cloneRecord(m)])),
    reservations: new Map((options.reservations ?? []).map((r) => [r.id, cloneRecord(r)])),
    returnInspections: new Map(
      (options.returnInspections ?? []).map((ri) => [ri.id, cloneRecord(ri)])
    ),
    orders: new Map((options.orders ?? []).map((o) => [o.id, cloneRecord(o)])),
    idempotency: new Map(),
    shippingSettings: options.shippingSettings ? cloneRecord(options.shippingSettings) : null,
    adminUids: new Set(options.adminUids ?? []),
  };

  let lockQueue: Promise<void> = Promise.resolve();

  async function runExclusive<T>(fn: () => Promise<T> | T): Promise<T> {
    let releaseLock: () => void = () => undefined;
    const nextTurn = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const prevTurn = lockQueue;
    lockQueue = prevTurn.then(() => nextTurn);
    await prevTurn;
    try {
      return await fn();
    } finally {
      releaseLock();
    }
  }

  return { state, runExclusive };
}
