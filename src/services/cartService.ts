import { MAX_ITEM_QUANTITY, MAX_ORDER_ITEMS, roundCurrencyEgp } from '../shared/orderConstants';
import {
  CartItemRecord,
  Product,
  PublicProductInventorySummary,
  ResolvedCartItem,
} from '../types';
import { evaluateFullSizeCodEligibility } from './orderEligibility';
import { findProductByIdOrAlias, resolveCanonicalProductId } from './productIdentity';
import {
  StorageLike,
  StorageScope,
  USER_SCOPED_KEYS,
  getActiveStorageScope,
  getDefaultStorage,
  readScopedJson,
  removeScopedKey,
  writeScopedJson,
} from './userStorage';

function clampCartQuantity(quantity: number, maxUnits?: number | null): number {
  if (!Number.isFinite(quantity)) return 1;
  const maxAllowed =
    typeof maxUnits === 'number' && Number.isFinite(maxUnits) && maxUnits > 0
      ? Math.min(Math.floor(maxUnits), MAX_ITEM_QUANTITY)
      : MAX_ITEM_QUANTITY;
  return Math.min(Math.max(Math.floor(quantity), 1), maxAllowed);
}

export function lookupInventorySummaryForProduct(
  availabilityByProduct: Record<string, PublicProductInventorySummary> | null | undefined,
  productId: string
): PublicProductInventorySummary | null {
  if (!availabilityByProduct) return null;
  const canonicalId = resolveCanonicalProductId(productId);
  return availabilityByProduct[canonicalId] ?? availabilityByProduct[productId] ?? null;
}

export function sanitizeCartRecords(raw: unknown): CartItemRecord[] {
  if (!Array.isArray(raw)) return [];
  const merged = new Map<string, CartItemRecord>();

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Partial<CartItemRecord>;
    if (typeof rec.productId !== 'string' || !rec.productId.trim()) continue;
    const canonicalId = resolveCanonicalProductId(rec.productId.trim());
    const qty = clampCartQuantity(typeof rec.quantity === 'number' ? rec.quantity : 1);
    const addedAt =
      typeof rec.addedAt === 'string' && rec.addedAt.trim()
        ? rec.addedAt
        : new Date().toISOString();

    const existing = merged.get(canonicalId);
    if (existing) {
      merged.set(canonicalId, {
        ...existing,
        quantity: clampCartQuantity(existing.quantity + qty),
      });
    } else {
      merged.set(canonicalId, {
        productId: canonicalId,
        quantity: qty,
        addedAt,
      });
    }
    if (merged.size >= MAX_ORDER_ITEMS) break;
  }

  return Array.from(merged.values());
}

export function loadCodCart(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): CartItemRecord[] {
  const raw = readScopedJson<unknown>(scope, USER_SCOPED_KEYS.COD_CART, [], storage);
  return sanitizeCartRecords(raw);
}

export function saveCodCart(
  items: CartItemRecord[],
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): CartItemRecord[] {
  const sanitized = sanitizeCartRecords(items);
  writeScopedJson(scope, USER_SCOPED_KEYS.COD_CART, sanitized, storage);
  return sanitized;
}

export function clearCodCart(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): void {
  removeScopedKey(scope, USER_SCOPED_KEYS.COD_CART, storage);
}

export interface AddCartItemOptions {
  verifiedAvailability?: PublicProductInventorySummary | null;
  requireVerifiedBatchStock?: boolean;
}

export function addItemToCart(
  cart: CartItemRecord[],
  product: Product,
  quantityDelta = 1,
  options?: AddCartItemOptions
): { items: CartItemRecord[]; added: boolean; reasonCode?: string; reasonEn?: string; reasonAr?: string } {
  const canonicalId = resolveCanonicalProductId(product.id);
  const delta = clampCartQuantity(quantityDelta);
  const existingIdx = cart.findIndex(
    (entry) => resolveCanonicalProductId(entry.productId) === canonicalId
  );
  const currentQty = existingIdx >= 0 ? cart[existingIdx].quantity : 0;
  const targetQty = currentQty + delta;

  const eligibility = evaluateFullSizeCodEligibility(product, {
    verifiedAvailability: options?.verifiedAvailability,
    requireVerifiedBatchStock: options?.requireVerifiedBatchStock,
    requestedQuantity: targetQty,
  });

  if (!eligibility.eligible) {
    return {
      items: cart,
      added: false,
      reasonCode: eligibility.reasonCode,
      reasonEn: eligibility.reasonEn,
      reasonAr: eligibility.reasonAr,
    };
  }

  if (existingIdx >= 0) {
    const nextQty = clampCartQuantity(
      targetQty,
      eligibility.availableUnits ?? undefined
    );
    const next = cart.map((entry, idx) =>
      idx === existingIdx ? { ...entry, quantity: nextQty } : entry
    );
    return { items: next, added: true };
  }

  if (cart.length >= MAX_ORDER_ITEMS) {
    return {
      items: cart,
      added: false,
      reasonCode: 'CART_LIMIT_REACHED',
      reasonEn: `Maximum ${MAX_ORDER_ITEMS} distinct products per COD order.`,
      reasonAr: `الحد الأقصى ${MAX_ORDER_ITEMS} منتجات مختلفة لكل طلب.`,
    };
  }

  const next: CartItemRecord[] = [
    ...cart,
    {
      productId: product.id,
      quantity: delta,
      addedAt: new Date().toISOString(),
    },
  ];
  return { items: next, added: true };
}

export function setCartItemQuantity(
  cart: CartItemRecord[],
  productId: string,
  nextQuantity: number,
  maxAvailableUnits?: number | null
): CartItemRecord[] {
  const canonicalTarget = resolveCanonicalProductId(productId);
  if (!Number.isFinite(nextQuantity) || nextQuantity <= 0) {
    return cart.filter(
      (entry) => resolveCanonicalProductId(entry.productId) !== canonicalTarget
    );
  }
  const clamped = clampCartQuantity(nextQuantity, maxAvailableUnits);
  return cart.map((entry) =>
    resolveCanonicalProductId(entry.productId) === canonicalTarget
      ? { ...entry, quantity: clamped }
      : entry
  );
}

export function removeCartItem(cart: CartItemRecord[], productId: string): CartItemRecord[] {
  const canonicalTarget = resolveCanonicalProductId(productId);
  return cart.filter(
    (entry) => resolveCanonicalProductId(entry.productId) !== canonicalTarget
  );
}

export interface CodCartSummary {
  items: ResolvedCartItem[];
  eligibleItems: ResolvedCartItem[];
  ineligibleItems: ResolvedCartItem[];
  totalUnits: number;
  eligibleUnits: number;
  subtotalEgp: number;
  allEligible: boolean;
}

export interface ResolveCodCartOptions {
  availabilityByProduct?: Record<string, PublicProductInventorySummary> | null;
  availabilityLoaded?: boolean;
}

export function resolveCodCartItems(
  cart: CartItemRecord[],
  catalog: Product[],
  options?: ResolveCodCartOptions
): CodCartSummary {
  const items: ResolvedCartItem[] = cart.map((entry) => {
    const product = findProductByIdOrAlias(catalog, entry.productId) ?? null;
    const lookupId = product?.id ?? entry.productId;
    const verifiedAvailability = lookupInventorySummaryForProduct(
      options?.availabilityByProduct,
      lookupId
    );
    const eligibility = evaluateFullSizeCodEligibility(product, {
      verifiedAvailability,
      requireVerifiedBatchStock: Boolean(options?.availabilityLoaded),
      requestedQuantity: entry.quantity,
    });
    const unitPriceEgp =
      eligibility.eligible && typeof eligibility.verifiedUnitPriceEgp === 'number'
        ? roundCurrencyEgp(eligibility.verifiedUnitPriceEgp)
        : null;
    const lineTotalEgp =
      unitPriceEgp !== null ? roundCurrencyEgp(unitPriceEgp * entry.quantity) : null;

    return {
      productId: lookupId,
      quantity: entry.quantity,
      product,
      eligible: eligibility.eligible,
      reasonCode: eligibility.reasonCode,
      reasonEn: eligibility.reasonEn,
      reasonAr: eligibility.reasonAr,
      unitPriceEgp,
      lineTotalEgp,
      availableUnits:
        eligibility.availableUnits ?? verifiedAvailability?.availableUnits ?? null,
      verifiedBatchStock: eligibility.verifiedBatchStock ?? Boolean(verifiedAvailability?.hasVerifiedStock),
    };
  });

  const eligibleItems = items.filter((item) => item.eligible);
  const ineligibleItems = items.filter((item) => !item.eligible);
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
  const eligibleUnits = eligibleItems.reduce((sum, item) => sum + item.quantity, 0);
  const subtotalEgp = roundCurrencyEgp(
    eligibleItems.reduce((sum, item) => sum + (item.lineTotalEgp ?? 0), 0)
  );

  return {
    items,
    eligibleItems,
    ineligibleItems,
    totalUnits,
    eligibleUnits,
    subtotalEgp,
    allEligible: items.length > 0 && ineligibleItems.length === 0,
  };
}

export function generateCodIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cod_${crypto.randomUUID()}`;
  }
  return `cod_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}
