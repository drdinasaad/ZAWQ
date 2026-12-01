import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DecodedIdToken } from 'firebase-admin/auth';

import { createApp } from '../server';
import { InMemoryRateLimitStore } from '../server/middleware/rateLimit';
import { createInMemoryCommerceStore } from '../server/services/inMemoryCommerceStore';
import { createInMemoryOrderBackendFromStore } from '../server/services/orderService';
import { createInMemorySupplierBackend } from '../server/services/supplierService';
import { createInMemoryInventoryBackend } from '../server/services/inventoryService';
import { evaluateFullSizeCodEligibility } from '../src/services/orderEligibility';
import {
  addItemToCart,
  lookupInventorySummaryForProduct,
  resolveCodCartItems,
  setCartItemQuantity,
} from '../src/services/cartService';
import { ProductDetailModal } from '../src/components/ProductDetailModal';
import { CartCheckoutDrawer } from '../src/components/CartCheckoutDrawer';
import type {
  CartItemRecord,
  InventoryBatch,
  Product,
  PublicProductInventorySummary,
  Supplier,
} from '../src/types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'la-roche-posay-cicaplast-baume-b5',
    name: 'Cicaplast Baume B5+',
    nameAr: 'سيكابلاست بوم B5+',
    brand: 'La Roche-Posay',
    category: 'Skincare',
    skinTypes: ['Sensitive', 'Dry'],
    size: '40ml Full Size',
    sampleSize: '5ml',
    priceEgp: 720,
    samplePriceEgp: 90,
    priceType: 'verified_merchant',
    priceVerified: true,
    priceSource: 'merchant_sheet_eg',
    lastVerifiedAt: '2026-11-30T00:00:00.000Z',
    rating: 4.9,
    reviewsCount: 120,
    imageUrl: '/assets/products/cicaplast.jpg',
    isVegan: false,
    isCrueltyFree: false,
    inStock: false,
    availabilityStatus: 'unavailable',
    storesCount: null,
    description: 'Barrier soothing balm.',
    benefits: [],
    ingredients: ['Panthenol', 'Madecassoside'],
    amazonUrl: 'https://www.amazon.eg/dp/B09CICAP55?tag=zawq-21',
    ...overrides,
  };
}

function makeDecodedToken(uid: string, email: string): DecodedIdToken {
  return {
    uid,
    email,
    email_verified: true,
    aud: 'demo-zawq-test',
    auth_time: 1700000000,
    exp: 1900000000,
    iat: 1700000000,
    iss: 'https://securetoken.google.com/demo-zawq-test',
    sub: uid,
    firebase: { identities: {}, sign_in_provider: 'password' },
  };
}

function createMockVerifier() {
  return async (token: string): Promise<DecodedIdToken> => {
    const kind = token.includes('.') ? token.split('.')[1] : token;
    if (kind === 'admin-token') {
      return makeDecodedToken('admin-uid-1', 'dinasaad808@gmail.com');
    }
    throw Object.assign(new Error('Invalid token'), { code: 'auth/argument-error' });
  };
}

describe('Stage 5 — Storefront Verified Warehouse Inventory Integration', () => {
  it('5.1 Eligibility gate requires verified physical batch stock once inventory loads and preserves legacy 1-arg behavior', () => {
    const legacyFlagOnly = makeProduct({
      id: 'legacy-flag-only',
      inStock: true,
      availabilityStatus: 'in_stock',
      priceVerified: true,
      priceSource: 'merchant_sheet_eg',
    });

    // Legacy 1-arg call remains backward-compatible when inventory availability has not loaded
    const legacySingleArg = evaluateFullSizeCodEligibility(legacyFlagOnly);
    assert.equal(legacySingleArg.eligible, true);

    // Stage 5 live inventory loaded with 0 verified batch units -> legacy inStock=true is BLOCKED
    const blockedWithoutBatch = evaluateFullSizeCodEligibility(legacyFlagOnly, {
      verifiedAvailability: null,
      requireVerifiedBatchStock: true,
    });
    assert.equal(blockedWithoutBatch.eligible, false);
    assert.equal(blockedWithoutBatch.reasonCode, 'OUT_OF_STOCK');
    assert.equal(blockedWithoutBatch.availableUnits, 0);

    // Catalog product marked availabilityStatus='unavailable' BECOMES eligible when approved batch stock exists
    const catalogProductWithBatches = makeProduct({
      id: 'the-ordinary-niacinamide-10-zinc-1',
      inStock: false,
      availabilityStatus: 'unavailable',
      priceVerified: true,
      priceSource: 'merchant_sheet_eg',
    });
    const avail: PublicProductInventorySummary = {
      productId: 'the-ordinary-niacinamide-10-zinc-1',
      availableUnits: 4,
      hasVerifiedStock: true,
      nearestExpiryDate: '2028-06-01',
    };

    const allowedWithBatch = evaluateFullSizeCodEligibility(catalogProductWithBatches, {
      verifiedAvailability: avail,
      requireVerifiedBatchStock: true,
      requestedQuantity: 3,
    });
    assert.equal(allowedWithBatch.eligible, true);
    assert.equal(allowedWithBatch.availableUnits, 4);
    assert.equal(allowedWithBatch.verifiedBatchStock, true);

    const exceededBatch = evaluateFullSizeCodEligibility(catalogProductWithBatches, {
      verifiedAvailability: avail,
      requireVerifiedBatchStock: true,
      requestedQuantity: 5,
    });
    assert.equal(exceededBatch.eligible, false);
    assert.equal(exceededBatch.reasonCode, 'INSUFFICIENT_VERIFIED_STOCK');
    assert.equal(exceededBatch.availableUnits, 4);

    // Explicit out_of_stock remains blocked even if a summary were passed
    const outOfStockProduct = makeProduct({
      id: 'oos-prod',
      inStock: false,
      availabilityStatus: 'out_of_stock',
    });
    const blockedOos = evaluateFullSizeCodEligibility(outOfStockProduct, {
      verifiedAvailability: { ...avail, productId: 'oos-prod' },
      requireVerifiedBatchStock: true,
    });
    assert.equal(blockedOos.eligible, false);
    assert.equal(blockedOos.reasonCode, 'OUT_OF_STOCK');
  });

  it('5.2 Cart helpers cap quantities at verified units, resolve canonical aliases, and preserve affiliate URLs', () => {
    const product = makeProduct({
      id: 'the-ordinary-niacinamide-10-zinc-1',
      priceEgp: 540,
      availabilityStatus: 'unavailable',
      inStock: false,
    });
    const availabilityByProduct: Record<string, PublicProductInventorySummary> = {
      [product.id]: {
        productId: product.id,
        availableUnits: 2,
        hasVerifiedStock: true,
        nearestExpiryDate: '2028-05-01',
      },
    };

    // Alias lookup resolves legacy ID 'ordinary-niacinamide' -> canonical batch summary
    const aliasLookup = lookupInventorySummaryForProduct(
      availabilityByProduct,
      'ordinary-niacinamide'
    );
    assert.equal(aliasLookup?.availableUnits, 2);

    // Adding unit 1 and unit 2 succeeds; attempting unit 3 is blocked by verified stock cap
    let cart: CartItemRecord[] = [];
    const add1 = addItemToCart(cart, product, 1, {
      verifiedAvailability: aliasLookup,
      requireVerifiedBatchStock: true,
    });
    assert.equal(add1.added, true);
    cart = add1.items;

    const add2 = addItemToCart(cart, product, 1, {
      verifiedAvailability: aliasLookup,
      requireVerifiedBatchStock: true,
    });
    assert.equal(add2.added, true);
    cart = add2.items;

    const add3Blocked = addItemToCart(cart, product, 1, {
      verifiedAvailability: aliasLookup,
      requireVerifiedBatchStock: true,
    });
    assert.equal(add3Blocked.added, false);
    assert.equal(add3Blocked.reasonCode, 'INSUFFICIENT_VERIFIED_STOCK');
    assert.equal(cart[0].quantity, 2);

    // setCartItemQuantity clamps to maxAvailableUnits=2
    const clampedCart = setCartItemQuantity(cart, product.id, 9, 2);
    assert.equal(clampedCart[0].quantity, 2);

    // Resolving cart against reduced live stock (only 1 left) flags item as ineligible
    const shrunkSummary = resolveCodCartItems(clampedCart, [product], {
      availabilityByProduct: {
        [product.id]: {
          productId: product.id,
          availableUnits: 1,
          hasVerifiedStock: true,
          nearestExpiryDate: '2028-05-01',
        },
      },
      availabilityLoaded: true,
    });
    assert.equal(shrunkSummary.allEligible, false);
    assert.equal(shrunkSummary.items[0].reasonCode, 'INSUFFICIENT_VERIFIED_STOCK');
    assert.equal(shrunkSummary.items[0].availableUnits, 1);
    // External affiliate URL stays intact on the product
    assert.equal(
      shrunkSummary.items[0].product?.amazonUrl,
      'https://www.amazon.eg/dp/B09CICAP55?tag=zawq-21'
    );
  });

  it('5.3 Server end-to-end: canonical catalog item with availabilityStatus="unavailable" succeeds with approved batch and decrements live availability', async () => {
    const verifiedBatchProd = makeProduct({
      id: 'la-roche-posay-cicaplast-baume-b5',
      priceEgp: 720,
      inStock: false,
      availabilityStatus: 'unavailable',
      priceVerified: true,
      priceSource: 'merchant_sheet_eg',
    });
    const legacyNoBatchProd = makeProduct({
      id: 'legacy-in-stock-no-batches',
      name: 'Legacy InStock Only Item',
      priceEgp: 500,
      inStock: true,
      availabilityStatus: 'in_stock',
      priceVerified: true,
      priceSource: 'merchant_sheet_eg',
    });
    const catalog = [verifiedBatchProd, legacyNoBatchProd];

    const store = createInMemoryCommerceStore(catalog);
    const app = createApp({
      isProduction: false,
      geminiClient: null,
      rateLimitStore: new InMemoryRateLimitStore(),
      verifyIdToken: createMockVerifier(),
      trustedCatalog: catalog,
      orderBackend: createInMemoryOrderBackendFromStore(store),
      supplierBackend: createInMemorySupplierBackend(store),
      inventoryBackend: createInMemoryInventoryBackend(store),
    });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') {
      server.close();
      throw new Error('Failed to bind ephemeral port');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      // Seed verified supplier & approve 3 units for canonical product
      const supRes = await fetch(`${baseUrl}/api/admin/suppliers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          name: 'Nile Derma Supply',
          contactPerson: 'Hossam',
          phone: '01012345678',
          address: 'Cairo',
          supplierType: 'authorized_distributor',
        }),
      });
      const { supplier } = (await supRes.json()) as { supplier: Supplier };

      await fetch(`${baseUrl}/api/admin/suppliers/${supplier.id}/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({ verificationStatus: 'verified', isActive: true }),
      });

      const batchRes = await fetch(`${baseUrl}/api/admin/inventory/batches/receive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          productId: verifiedBatchProd.id,
          supplierId: supplier.id,
          supplierInvoiceReference: 'INV-STAGE5-01',
          batchNumber: 'LOT-STG5',
          expiryDate: '2028-09-01',
          quantityReceived: 3,
          purchaseCostEgp: 420,
          approveImmediately: true,
        }),
      });
      assert.equal(batchRes.status, 201);
      const { batch } = (await batchRes.json()) as { batch: InventoryBatch };
      assert.equal(batch.quantityAvailable, 3);

      // Public inventory lists canonical product (3 units) and excludes legacy zero-batch item
      const availBefore = (await (await fetch(`${baseUrl}/api/inventory/availability`)).json()) as {
        availability: PublicProductInventorySummary[];
      };
      assert.equal(availBefore.availability.length, 1);
      assert.equal(availBefore.availability[0].productId, verifiedBatchProd.id);
      assert.equal(availBefore.availability[0].availableUnits, 3);

      // Ordering canonical product with availabilityStatus="unavailable" SUCCEEDS because batch stock is verified
      const orderRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_stage5_avail_001',
          items: [{ productId: verifiedBatchProd.id, quantity: 2 }],
          customer: {
            fullName: 'Sara Hassan',
            phone: '01012345678',
            governorate: 'cairo',
            city: 'Maadi',
            addressLine: '14 Street 9, Apt 4',
          },
        }),
      });
      assert.equal(orderRes.status, 201);

      // Public availability immediately drops from 3 to 1 remaining unit
      const availAfter = (await (await fetch(`${baseUrl}/api/inventory/availability`)).json()) as {
        availability: PublicProductInventorySummary[];
      };
      assert.equal(availAfter.availability[0].availableUnits, 1);

      // Legacy inStock=true with 0 physical batches fails closed (409 INSUFFICIENT_VERIFIED_STOCK)
      const legacyBlockedRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_stage5_legacy_blocked_001',
          items: [{ productId: legacyNoBatchProd.id, quantity: 1 }],
          customer: {
            fullName: 'Sara Hassan',
            phone: '01012345678',
            governorate: 'cairo',
            city: 'Maadi',
            addressLine: '14 Street 9, Apt 4',
          },
        }),
      });
      assert.equal(legacyBlockedRes.status, 409);
      assert.equal(
        ((await legacyBlockedRes.json()) as { error: string }).error,
        'INSUFFICIENT_VERIFIED_STOCK'
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('5.4 Storefront SSR UI renders live verified units, enforces max-bag cap, and disables + increment at warehouse stock limit', () => {
    const product = makeProduct({
      id: 'la-roche-posay-cicaplast-baume-b5',
      priceEgp: 720,
      inStock: false,
      availabilityStatus: 'unavailable',
      priceVerified: true,
      priceSource: 'merchant_sheet_eg',
    });
    const verifiedSummary: PublicProductInventorySummary = {
      productId: product.id,
      availableUnits: 3,
      hasVerifiedStock: true,
      nearestExpiryDate: '2028-09-01',
    };

    // 1. ProductDetailModal when qty in cart reaches warehouse limit (3/3)
    const modalAtCapHtml = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product,
        status: 'unranked',
        isOpen: true,
        onClose: () => undefined,
        onToggleWishlist: () => undefined,
        verifiedInventory: verifiedSummary,
        inventoryAvailabilityLoaded: true,
        quantityInCart: 3,
        cartItemsCount: 3,
        onAddToCart: () => undefined,
        language: 'en',
        theme: 'dark',
      })
    );
    assert.ok(modalAtCapHtml.includes('Verified warehouse stock: 3 unit(s)'));
    assert.ok(modalAtCapHtml.includes('Max Available in Bag (3/3)'));
    assert.ok(modalAtCapHtml.includes('disabled=""'));

    // 2. ProductDetailModal when inventory loaded with 0 batches (blocks even legacy inStock=true)
    const legacyZeroBatchHtml = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product: makeProduct({
          id: 'legacy-zero-batch-ssr',
          inStock: true,
          availabilityStatus: 'in_stock',
          priceVerified: true,
          priceSource: 'merchant_sheet_eg',
        }),
        status: 'unranked',
        isOpen: true,
        onClose: () => undefined,
        onToggleWishlist: () => undefined,
        verifiedInventory: null,
        inventoryAvailabilityLoaded: true,
        onAddToCart: () => undefined,
        language: 'en',
        theme: 'dark',
      })
    );
    assert.ok(
      legacyZeroBatchHtml.includes('No verified warehouse batch stock is currently available for COD.')
    );
    assert.equal(legacyZeroBatchHtml.includes('add-fullsize-cod-btn'), false);

    // 3. CartCheckoutDrawer displays availableUnits and disables '+' button when quantity === availableUnits
    const cartSummary = resolveCodCartItems(
      [{ productId: product.id, quantity: 3, addedAt: '2026-11-30T10:00:00.000Z' }],
      [product],
      {
        availabilityByProduct: { [product.id]: verifiedSummary },
        availabilityLoaded: true,
      }
    );
    const drawerHtml = renderToStaticMarkup(
      React.createElement(CartCheckoutDrawer, {
        isOpen: true,
        onClose: () => undefined,
        cartSummary,
        onUpdateQuantity: () => undefined,
        onRemoveItem: () => undefined,
        onClearCart: () => undefined,
        isAuthenticated: false,
        language: 'en',
        theme: 'dark',
      })
    );
    assert.ok(drawerHtml.includes('3 in stock'));
    assert.match(drawerHtml, /disabled=""[^>]*aria-label="Increase quantity"/);
  });
});
