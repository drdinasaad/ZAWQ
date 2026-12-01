import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DecodedIdToken } from 'firebase-admin/auth';

import { createApp } from '../server';
import { InMemoryRateLimitStore } from '../server/middleware/rateLimit';
import {
  createInMemoryOrderBackendFromStore,
  OrderBackend,
  resolveServerShippingConfig,
  ShippingConfigUnavailableError,
  StoredShippingSettings,
} from '../server/services/orderService';
import {
  createInMemoryCommerceStore,
  InMemoryCommerceState,
} from '../server/services/inMemoryCommerceStore';
import {
  ALLOWED_ORDER_STATUS_TRANSITIONS,
  CodOrderStatus,
  DEFAULT_COD_SHIPPING_FEE_EGP,
  validateAndNormalizeEgyptianMobile,
} from '../src/shared/orderConstants';
import { evaluateFullSizeCodEligibility } from '../src/services/orderEligibility';
import {
  addItemToCart,
  clearCodCart,
  generateCodIdempotencyKey,
  loadCodCart,
  removeCartItem,
  resolveCodCartItems,
  saveCodCart,
  setCartItemQuantity,
} from '../src/services/cartService';
import { submitCodOrder } from '../src/services/orderApiService';
import { createMemoryStorage } from '../src/services/userStorage';
import { CartFloatingBar } from '../src/components/CartFloatingBar';
import { CartCheckoutDrawer } from '../src/components/CartCheckoutDrawer';
import { ProductDetailModal } from '../src/components/ProductDetailModal';
import { AdminDashboard } from '../src/admin/AdminDashboard';
import { CodOrder, Product } from '../src/types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'cod-verified-serum',
    name: 'Verified Barrier Serum',
    nameAr: 'سيروم الحاجز الموثق',
    brand: 'Zawq Select',
    category: 'Skincare',
    skinTypes: ['Sensitive', 'All'],
    size: '30ml Full Size',
    sampleSize: '5ml',
    priceEgp: 750,
    samplePriceEgp: 85,
    priceType: 'verified_merchant',
    priceVerified: true,
    priceSource: 'merchant_sheet_eg_2026',
    lastVerifiedAt: '2026-11-28T00:00:00.000Z',
    rating: 4.8,
    reviewsCount: 120,
    imageUrl: '/assets/products/serum.jpg',
    isVegan: true,
    isCrueltyFree: true,
    inStock: true,
    availabilityStatus: 'in_stock',
    storesCount: 3,
    description: 'Full-size verified skincare serum.',
    benefits: [],
    ingredients: ['Panthenol', 'Ceramide NP'],
    ...overrides,
  };
}

function makeDecodedToken(
  uid: string,
  options: { email?: string; emailVerified?: boolean; signInProvider?: string } = {}
): DecodedIdToken {
  const emailVerified = options.emailVerified ?? true;
  const email = options.email ?? `${uid}@example.com`;
  return {
    uid,
    email,
    email_verified: emailVerified,
    aud: 'demo-zawq-test',
    auth_time: 1700000000,
    exp: 1900000000,
    iat: 1700000000,
    iss: 'https://securetoken.google.com/demo-zawq-test',
    sub: uid,
    firebase: {
      identities: {},
      sign_in_provider: options.signInProvider ?? 'password',
    },
  };
}

function createMockVerifier() {
  return async (token: string): Promise<DecodedIdToken> => {
    const parts = token.split('.');
    const kind = parts.length === 3 ? parts[1] : token;
    if (kind === 'expired-token') {
      const err = new Error('Token expired') as Error & { code?: string };
      err.code = 'auth/id-token-expired';
      throw err;
    }
    if (kind === 'anon-token') {
      return makeDecodedToken('anon-uid', { signInProvider: 'anonymous', emailVerified: false });
    }
    if (kind === 'admin-token') {
      return makeDecodedToken('admin-uid-1', {
        email: 'dinasaad808@gmail.com',
        emailVerified: true,
      });
    }
    if (kind === 'admin-unverified-token') {
      return makeDecodedToken('spoof-admin-uid', {
        email: 'dinasaad808@gmail.com',
        emailVerified: false,
      });
    }
    if (kind.startsWith('user-')) {
      return makeDecodedToken(kind, {
        email: `${kind}@example.com`,
        emailVerified: true,
      });
    }
    const err = new Error('Invalid token') as Error & { code?: string };
    err.code = 'auth/argument-error';
    throw err;
  };
}

type InMemoryOrderBackendState = InMemoryCommerceState;

function createInMemoryOrderBackend(seedProducts: Product[]): {
  backend: OrderBackend;
  state: InMemoryOrderBackendState;
} {
  const verifiedSupplierId = 'sup-test-verified-1';
  const seededBatches = seedProducts
    .filter((p) => p.availabilityStatus === 'in_stock' && p.priceVerified === true)
    .map((p, idx) => ({
      id: `bat-seed-${idx + 1}`,
      productId: p.id,
      supplierId: verifiedSupplierId,
      supplierNameSnapshot: 'Zawq Verified Test Distributor',
      supplierInvoiceReference: `INV-SEED-${idx + 1}`,
      batchNumber: `LOT-SEED-${idx + 1}`,
      manufactureDate: '2026-01-15',
      expiryDate: '2028-12-31',
      quantityReceived: 50,
      quantityAvailable: 50,
      quantityReserved: 0,
      quantityDispatched: 0,
      quantityQuarantined: 0,
      purchaseCostEgp: Math.round((p.priceEgp ?? 100) * 0.6),
      status: 'available' as const,
      inspectionStatus: 'approved' as const,
      inspectedAt: '2026-02-01T00:00:00.000Z',
      inspectedBy: 'admin-uid-1',
      receivedAt: '2026-02-01T00:00:00.000Z',
      receivedBy: 'admin-uid-1',
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    }));

  const store = createInMemoryCommerceStore(seedProducts, {
    suppliers: [
      {
        id: verifiedSupplierId,
        name: 'Zawq Verified Test Distributor',
        businessName: 'Zawq Pharma Distribution LLC',
        contactPerson: 'Mona Pharmacy Lead',
        phone: '01000000001',
        email: 'supply@example.test',
        address: 'Maadi, Cairo',
        supplierType: 'authorized_distributor',
        verificationStatus: 'verified',
        documents: [],
        isActive: true,
        verifiedAt: '2026-01-10T00:00:00.000Z',
        verifiedBy: 'admin-uid-1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-10T00:00:00.000Z',
        createdBy: 'admin-uid-1',
      },
    ],
    batches: seededBatches,
  });

  return {
    backend: createInMemoryOrderBackendFromStore(store),
    state: store.state,
  };
}

async function withServer(
  options: Parameters<typeof createApp>[0],
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = createApp({
    isProduction: false,
    geminiClient: null,
    rateLimitStore: new InMemoryRateLimitStore(),
    verifyIdToken: createMockVerifier(),
    ...options,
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
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('ZAWQ Cash-on-Delivery (COD) Full-Size Ordering Suite', () => {
  const verifiedProductA = makeProduct({
    id: 'prod-cod-a',
    name: 'Barrier Cream',
    nameAr: 'كريم حاجز البشرة',
    brand: 'La Roche-Posay',
    priceEgp: 720,
    priceVerified: true,
    priceSource: 'merchant_sheet_eg',
    availabilityStatus: 'in_stock',
    inStock: true,
  });

  const verifiedProductB = makeProduct({
    id: 'prod-cod-b',
    name: 'Niacinamide Serum',
    nameAr: 'سيروم نياسيناميد',
    brand: 'The Ordinary',
    priceEgp: 490,
    priceVerified: true,
    priceSource: 'merchant_sheet_eg',
    availabilityStatus: 'in_stock',
    inStock: true,
  });

  const unverifiedEstimatedProduct = makeProduct({
    id: 'prod-est-only',
    name: 'Estimated Cleanser',
    priceEgp: 410,
    priceType: 'estimated',
    priceVerified: false,
    priceSource: null,
    availabilityStatus: 'in_stock',
    inStock: true,
  });

  const outOfStockProduct = makeProduct({
    id: 'prod-oos',
    name: 'Out of Stock Toner',
    priceEgp: 550,
    priceVerified: true,
    priceSource: 'merchant_sheet_eg',
    availabilityStatus: 'out_of_stock',
    inStock: false,
  });

  const catalog = [
    verifiedProductA,
    verifiedProductB,
    unverifiedEstimatedProduct,
    outOfStockProduct,
  ];

  const validCustomer = {
    fullName: 'سارة أحمد محمود',
    phone: '01012345678',
    governorate: 'cairo',
    city: 'المعادي',
    addressLine: '14 شارع 9، الدور الثالث، شقة 6',
    notes: 'الاتصال قبل الوصول بساعة',
  };

  it('1. Multi-item COD order creation calculates server subtotal, shipping fee, total & orderNumber', async () => {
    const { backend, state } = createInMemoryOrderBackend(catalog);

    await withServer(
      {
        orderBackend: backend,
        trustedCatalog: catalog,
        now: () => Date.UTC(2026, 10, 29, 12, 0, 0),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer h.user-member-1.s',
          },
          body: JSON.stringify({
            idempotencyKey: 'cod_multi_item_key_001',
            language: 'ar',
            items: [
              { productId: 'prod-cod-a', quantity: 2 },
              { productId: 'prod-cod-b', quantity: 1 },
            ],
            customer: validCustomer,
          }),
        });
        assert.equal(res.status, 201);
        const body = (await res.json()) as { order: CodOrder; deduplicated: boolean };
        assert.equal(body.deduplicated, false);
        assert.equal(body.order.customerUid, 'user-member-1');
        assert.equal(body.order.customerType, 'authenticated');
        assert.equal(body.order.paymentMethod, 'cash_on_delivery');
        assert.equal(body.order.status, 'pending_confirmation');
        assert.match(body.order.orderNumber, /^ZWQ-20261129-[A-F0-9]{6}$/);
        // 2 * 720 + 1 * 490 = 1930; + default shipping 65 = 1995
        assert.equal(body.order.subtotalEgp, 1930);
        assert.equal(body.order.shippingFeeEgp, DEFAULT_COD_SHIPPING_FEE_EGP);
        assert.equal(body.order.totalEgp, 1930 + DEFAULT_COD_SHIPPING_FEE_EGP);
        assert.equal(body.order.items.length, 2);
        assert.equal(state.orders.size, 1);
      }
    );
  });

  it('2. Supports guest COD checkout without requiring Firebase sign-in', async () => {
    const { backend } = createInMemoryOrderBackend(catalog);

    await withServer({ orderBackend: backend, trustedCatalog: catalog }, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_guest_key_001',
          language: 'en',
          items: [{ productId: 'prod-cod-b', quantity: 1 }],
          customer: {
            fullName: 'Mona Guest',
            phone: '+201112223344',
            governorate: 'giza',
            city: 'Sheikh Zayed',
            addressLine: 'District 4, Building 12, Apt 3',
          },
        }),
      });
      assert.equal(res.status, 201);
      const body = (await res.json()) as { order: CodOrder };
      assert.equal(body.order.customerUid, null);
      assert.equal(body.order.customerType, 'guest');
      assert.equal(body.order.customer.phone, '01112223344');
      assert.equal(body.order.customer.phoneE164, '+201112223344');
      assert.equal(body.order.customer.governorateId, 'giza');
    });
  });

  it('3. Rejects invalid/foreign/short Egyptian phone numbers and normalizes Arabic numerals', async () => {
    const arValid = validateAndNormalizeEgyptianMobile('٠١٥٥١٢٣٤٥٦٧');
    assert.equal(arValid.valid, true);
    assert.equal(arValid.normalizedLocal, '01551234567');
    assert.equal(arValid.normalizedE164, '+201551234567');

    const { backend } = createInMemoryOrderBackend(catalog);
    await withServer({ orderBackend: backend, trustedCatalog: catalog }, async (baseUrl) => {
      for (const badPhone of ['01312345678', '01012345', '+447911123456', 'abcdefghijk']) {
        const res = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: 'cod_bad_phone_001',
            items: [{ productId: 'prod-cod-a', quantity: 1 }],
            customer: { ...validCustomer, phone: badPhone },
          }),
        });
        assert.equal(res.status, 400);
        const body = (await res.json()) as { error: string };
        assert.equal(body.error, 'INVALID_EGYPTIAN_PHONE');
      }

      // Arabic digits should be accepted and normalized
      const okRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_ar_digits_phone_001',
          items: [{ productId: 'prod-cod-a', quantity: 1 }],
          customer: { ...validCustomer, phone: '٠١٢٢٣٤٥٦٧٨٩' },
        }),
      });
      assert.equal(okRes.status, 201);
      const okBody = (await okRes.json()) as { order: CodOrder };
      assert.equal(okBody.order.customer.phone, '01223456789');
      assert.equal(okBody.order.customer.phoneE164, '+201223456789');
    });
  });

  it('4. Rejects missing/short name, invalid governorate, missing city, or short address', async () => {
    const { backend } = createInMemoryOrderBackend(catalog);
    await withServer({ orderBackend: backend, trustedCatalog: catalog }, async (baseUrl) => {
      const invalidCustomers = [
        { ...validCustomer, fullName: 'A' },
        { ...validCustomer, governorate: 'atlantis' },
        { ...validCustomer, city: ' ' },
        { ...validCustomer, addressLine: 'No. 1' },
      ];
      for (let i = 0; i < invalidCustomers.length; i += 1) {
        const res = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: `cod_invalid_cust_${i}_0001`,
            items: [{ productId: 'prod-cod-a', quantity: 1 }],
            customer: invalidCustomers[i],
          }),
        });
        assert.equal(res.status, 400);
      }
    });
  });

  it('5. Rejects out-of-stock and nonexistent products', async () => {
    const { backend } = createInMemoryOrderBackend(catalog);
    await withServer({ orderBackend: backend, trustedCatalog: catalog }, async (baseUrl) => {
      for (const productId of ['prod-oos', 'nonexistent-product-id']) {
        const res = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: `cod_inelig_${productId}`,
            items: [{ productId, quantity: 1 }],
            customer: validCustomer,
          }),
        });
        assert.equal(res.status, 400);
        const body = (await res.json()) as { error: string };
        assert.equal(body.error, 'INELIGIBLE_ORDER_ITEMS');
      }
    });
  });

  it('6. Rejects unverified-price (priceVerified: false) products and sample-only attempts', async () => {
    const { backend } = createInMemoryOrderBackend(catalog);
    assert.equal(evaluateFullSizeCodEligibility(unverifiedEstimatedProduct).eligible, false);
    assert.equal(
      evaluateFullSizeCodEligibility(
        makeProduct({ priceVerified: true, priceSource: null })
      ).eligible,
      false
    );

    await withServer({ orderBackend: backend, trustedCatalog: catalog }, async (baseUrl) => {
      const resUnverified = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_unverified_price_001',
          items: [{ productId: 'prod-est-only', quantity: 1 }],
          customer: validCustomer,
        }),
      });
      assert.equal(resUnverified.status, 400);

      // Extra item property trying to request sample variant must be rejected strictly
      const resSampleAttempt = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_sample_attempt_001',
          items: [{ productId: 'prod-cod-a', quantity: 1, orderType: 'sample' }],
          customer: validCustomer,
        }),
      });
      assert.equal(resSampleAttempt.status, 400);
    });
  });

  it('7. Rejects client-tampered price, subtotal, shippingFee, total, status, and customerUid fields', async () => {
    const { backend } = createInMemoryOrderBackend(catalog);
    await withServer({ orderBackend: backend, trustedCatalog: catalog }, async (baseUrl) => {
      const tamperedPayloads: Array<Record<string, unknown>> = [
        {
          idempotencyKey: 'cod_tamper_price_001',
          items: [{ productId: 'prod-cod-a', quantity: 1, unitPriceEgp: 1 }],
          customer: validCustomer,
        },
        {
          idempotencyKey: 'cod_tamper_total_001',
          items: [{ productId: 'prod-cod-a', quantity: 1 }],
          customer: validCustomer,
          totalEgp: 1,
        },
        {
          idempotencyKey: 'cod_tamper_shipping_001',
          items: [{ productId: 'prod-cod-a', quantity: 1 }],
          customer: validCustomer,
          shippingFeeEgp: 0,
        },
        {
          idempotencyKey: 'cod_tamper_status_001',
          items: [{ productId: 'prod-cod-a', quantity: 1 }],
          customer: validCustomer,
          status: 'delivered',
        },
        {
          idempotencyKey: 'cod_tamper_uid_001',
          items: [{ productId: 'prod-cod-a', quantity: 1 }],
          customer: validCustomer,
          customerUid: 'victim-uid',
        },
      ];

      for (const payload of tamperedPayloads) {
        const res = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        assert.equal(res.status, 400);
        const body = (await res.json()) as { error: string };
        assert.equal(body.error, 'INVALID_ORDER_INPUT');
      }
    });
  });

  it('8. Duplicate idempotencyKey retry deduplicates order cleanly and conflicts on different payload', async () => {
    const { backend, state } = createInMemoryOrderBackend(catalog);
    await withServer({ orderBackend: backend, trustedCatalog: catalog }, async (baseUrl) => {
      const payload = {
        idempotencyKey: 'cod_idem_retry_0001',
        items: [{ productId: 'prod-cod-a', quantity: 1 }],
        customer: validCustomer,
      };
      const first = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(first.status, 201);
      const firstBody = (await first.json()) as { order: CodOrder; deduplicated: boolean };
      assert.equal(firstBody.deduplicated, false);

      const retry = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(retry.status, 200);
      const retryBody = (await retry.json()) as { order: CodOrder; deduplicated: boolean };
      assert.equal(retryBody.deduplicated, true);
      assert.equal(retryBody.order.id, firstBody.order.id);
      assert.equal(state.orders.size, 1);

      const conflict = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          items: [{ productId: 'prod-cod-a', quantity: 2 }],
        }),
      });
      assert.equal(conflict.status, 409);
      const conflictBody = (await conflict.json()) as { error: string };
      assert.equal(conflictBody.error, 'IDEMPOTENCY_CONFLICT');
    });
  });

  it('9. Exposes explicit server-configured shipping fee via GET /api/orders/shipping-config (never silent 0)', async () => {
    const { backend } = createInMemoryOrderBackend(catalog);
    await withServer(
      { orderBackend: backend, trustedCatalog: catalog, shippingFeeEnvOverride: '85' },
      async (baseUrl) => {
        const envRes = await fetch(`${baseUrl}/api/orders/shipping-config`);
        assert.equal(envRes.status, 200);
        const envBody = (await envRes.json()) as {
          shippingConfig: { shippingFeeEgp: number; source: string; codEnabled: boolean };
        };
        assert.equal(envBody.shippingConfig.shippingFeeEgp, 85);
        assert.equal(envBody.shippingConfig.source, 'env');

        // Firestore/admin setting overrides env when saved
        const patchRes = await fetch(`${baseUrl}/api/admin/shipping-config`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer h.admin-token.s',
          },
          body: JSON.stringify({ shippingFeeEgp: 75, codEnabled: true }),
        });
        assert.equal(patchRes.status, 200);

        const fsRes = await fetch(`${baseUrl}/api/orders/shipping-config`);
        const fsBody = (await fsRes.json()) as {
          shippingConfig: { shippingFeeEgp: number; source: string };
        };
        assert.equal(fsBody.shippingConfig.shippingFeeEgp, 75);
        assert.equal(fsBody.shippingConfig.source, 'firestore');
      }
    );
  });

  it('10. Rejects missing/invalid/expired/anonymous tokens with 401 on protected routes & invalid Bearer on POST /api/orders', async () => {
    const { backend } = createInMemoryOrderBackend(catalog);
    await withServer({ orderBackend: backend, trustedCatalog: catalog }, async (baseUrl) => {
      for (const [method, endpoint] of [
        ['GET', '/api/orders/my'],
        ['GET', '/api/admin/orders'],
        ['PATCH', '/api/admin/orders/order_1/status'],
        ['PATCH', '/api/admin/shipping-config'],
      ] as const) {
        const unauth = await fetch(`${baseUrl}${endpoint}`, {
          method,
          ...(method === 'PATCH'
            ? { headers: { 'Content-Type': 'application/json' }, body: '{}' }
            : {}),
        });
        assert.equal(unauth.status, 401);

        for (const badToken of ['h.invalid-token.s', 'h.expired-token.s', 'h.anon-token.s', 'not-jwt']) {
          const res = await fetch(`${baseUrl}${endpoint}`, {
            method,
            headers: {
              Authorization: `Bearer ${badToken}`,
              ...(method === 'PATCH' ? { 'Content-Type': 'application/json' } : {}),
            },
            ...(method === 'PATCH' ? { body: '{}' } : {}),
          });
          assert.equal(res.status, 401);
        }
      }

      // Spoofed/expired Authorization header sent to POST /api/orders must fail 401 instead of falling back to guest
      for (const badToken of ['h.invalid-token.s', 'h.expired-token.s', 'h.anon-token.s']) {
        const res = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${badToken}`,
          },
          body: JSON.stringify({
            idempotencyKey: 'cod_bad_bearer_001',
            items: [{ productId: 'prod-cod-a', quantity: 1 }],
            customer: validCustomer,
          }),
        });
        assert.equal(res.status, 401);
      }
    });
  });

  it('11. Enforces cross-customer isolation on GET /api/orders/my', async () => {
    const { backend } = createInMemoryOrderBackend(catalog);
    await withServer({ orderBackend: backend, trustedCatalog: catalog }, async (baseUrl) => {
      await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.user-alice.s',
        },
        body: JSON.stringify({
          idempotencyKey: 'cod_alice_order_001',
          items: [{ productId: 'prod-cod-a', quantity: 1 }],
          customer: validCustomer,
        }),
      });
      await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.user-bob.s',
        },
        body: JSON.stringify({
          idempotencyKey: 'cod_bob_order_001',
          items: [{ productId: 'prod-cod-b', quantity: 1 }],
          customer: validCustomer,
        }),
      });

      const aliceRes = await fetch(`${baseUrl}/api/orders/my`, {
        headers: { Authorization: 'Bearer h.user-alice.s' },
      });
      assert.equal(aliceRes.status, 200);
      const aliceBody = (await aliceRes.json()) as { orders: CodOrder[] };
      assert.equal(aliceBody.orders.length, 1);
      assert.equal(aliceBody.orders[0].customerUid, 'user-alice');
    });
  });

  it('12. Denies non-admins & unverified admins (403) and enforces valid admin lifecycle status transitions', async () => {
    const { backend } = createInMemoryOrderBackend(catalog);
    await withServer({ orderBackend: backend, trustedCatalog: catalog }, async (baseUrl) => {
      const createRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_admin_lifecycle_001',
          items: [{ productId: 'prod-cod-a', quantity: 1 }],
          customer: validCustomer,
        }),
      });
      const { order } = (await createRes.json()) as { order: CodOrder };

      // Non-admin & unverified admin claim blocked with 403
      for (const token of ['h.user-regular.s', 'h.admin-unverified-token.s']) {
        const listRes = await fetch(`${baseUrl}/api/admin/orders`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        assert.equal(listRes.status, 403);

        const patchRes = await fetch(`${baseUrl}/api/admin/orders/${order.id}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status: 'confirmed' }),
        });
        assert.equal(patchRes.status, 403);
      }

      // Verified admin sees live order and steps pending_confirmation -> confirmed -> preparing -> shipped -> delivered
      const adminListRes = await fetch(`${baseUrl}/api/admin/orders`, {
        headers: { Authorization: 'Bearer h.admin-token.s' },
      });
      assert.equal(adminListRes.status, 200);
      const adminListBody = (await adminListRes.json()) as { orders: CodOrder[] };
      assert.equal(adminListBody.orders.length, 1);
      assert.equal(adminListBody.orders[0].orderNumber, order.orderNumber);

      for (const nextStatus of ['confirmed', 'preparing', 'shipped', 'delivered'] as CodOrderStatus[]) {
        const res = await fetch(`${baseUrl}/api/admin/orders/${order.id}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer h.admin-token.s',
          },
          body: JSON.stringify({
            status: nextStatus,
            ...(nextStatus === 'shipped' ? { trackingNumber: 'BOSTA-998811' } : {}),
            note: `Moved to ${nextStatus}`,
          }),
        });
        assert.equal(res.status, 200);
        const body = (await res.json()) as { order: CodOrder };
        assert.equal(body.order.status, nextStatus);
      }

      // Invalid reverse transition delivered -> pending_confirmation rejected cleanly
      const badTransitionRes = await fetch(`${baseUrl}/api/admin/orders/${order.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({ status: 'pending_confirmation' }),
      });
      assert.equal(badTransitionRes.status, 400);
      const badBody = (await badTransitionRes.json()) as { error: string };
      assert.equal(badBody.error, 'INVALID_STATUS_TRANSITION');
    });
  });

  it('13. Webhook notification failure or missing webhook never prevents order creation', async () => {
    const { backend } = createInMemoryOrderBackend(catalog);
    const failingFetch: typeof fetch = async () => {
      throw new Error('Simulated webhook timeout');
    };

    await withServer(
      {
        orderBackend: backend,
        trustedCatalog: catalog,
        notificationWebhookUrl: 'https://hooks.example.test/zawq-orders',
        fetchImpl: failingFetch,
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: 'cod_webhook_fail_001',
            items: [{ productId: 'prod-cod-a', quantity: 1 }],
            customer: validCustomer,
          }),
        });
        assert.equal(res.status, 201);
        const body = (await res.json()) as { order: CodOrder };
        assert.equal(body.order.notificationStatus, 'failed');
      }
    );

    const { backend: backendNoHook } = createInMemoryOrderBackend(catalog);
    await withServer(
      { orderBackend: backendNoHook, trustedCatalog: catalog, notificationWebhookUrl: '' },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: 'cod_webhook_none_001',
            items: [{ productId: 'prod-cod-b', quantity: 1 }],
            customer: validCustomer,
          }),
        });
        assert.equal(res.status, 201);
        const body = (await res.json()) as { order: CodOrder };
        assert.equal(body.order.notificationStatus, 'not_configured');
      }
    );
  });

  it('14. Client cartService & orderApiService preserve cart on failed submit and support guest checkout', async () => {
    const mem = createMemoryStorage();
    const scope = 'guest' as const;

    // Add verified product A & reject unverified product
    const addOk = addItemToCart([], verifiedProductA, 1);
    assert.equal(addOk.added, true);
    const addDenied = addItemToCart(addOk.items, unverifiedEstimatedProduct, 1);
    assert.equal(addDenied.added, false);

    const withTwo = addItemToCart(addOk.items, verifiedProductB, 2);
    saveCodCart(withTwo.items, scope, mem);
    const reloaded = loadCodCart(scope, mem);
    assert.equal(reloaded.length, 2);

    const summary = resolveCodCartItems(setCartItemQuantity(reloaded, 'prod-cod-a', 3), catalog);
    // 3*720 + 2*490 = 2160 + 980 = 3140
    assert.equal(summary.subtotalEgp, 3140);
    assert.equal(summary.totalUnits, 5);
    assert.equal(summary.allEligible, true);

    // Failed submission returns error; caller preserves cart
    let authModalTriggered = false;
    const failedRes = await submitCodOrder(
      {
        idempotencyKey: generateCodIdempotencyKey(),
        items: [{ productId: 'prod-cod-a', quantity: 1 }],
        customer: validCustomer,
      },
      {
        getCurrentUser: () => {
          authModalTriggered = false;
          return null;
        },
        fetchImpl: async () =>
          new Response(
            JSON.stringify({ error: 'ORDER_STORAGE_UNAVAILABLE', iamLimitation: true }),
            { status: 503 }
          ),
      }
    );
    assert.equal(failedRes.ok, false);
    assert.equal(failedRes.status, 503);
    assert.equal(failedRes.iamLimitation, true);
    assert.equal(authModalTriggered, false);
    assert.equal(loadCodCart(scope, mem).length, 2);

    // Only after confirmed server creation does caller clear cart
    clearCodCart(scope, mem);
    assert.equal(loadCodCart(scope, mem).length, 0);
    assert.equal(removeCartItem(reloaded, 'prod-cod-a').length, 1);
  });

  it('15. SSR rendering verifies CartFloatingBar, CartCheckoutDrawer, ProductDetailModal COD eligibility & AdminDashboard live orders (no demo leakage)', () => {
    const bagHtml = renderToStaticMarkup(
      React.createElement(CartFloatingBar, {
        totalUnits: 2,
        subtotalEgp: 1210,
        onOpenCart: () => undefined,
        language: 'ar',
      })
    );
    assert.ok(bagHtml.includes('حقيبة الطلب'));
    assert.ok(bagHtml.includes('1210 EGP'));

    const summary = resolveCodCartItems(
      [{ productId: 'prod-cod-a', quantity: 1, addedAt: '2026-11-29T00:00:00.000Z' }],
      catalog
    );
    const drawerHtmlAr = renderToStaticMarkup(
      React.createElement(CartCheckoutDrawer, {
        isOpen: true,
        onClose: () => undefined,
        cartSummary: summary,
        onUpdateQuantity: () => undefined,
        onRemoveItem: () => undefined,
        onClearCart: () => undefined,
        isAuthenticated: false,
        language: 'ar',
        theme: 'dark',
      })
    );
    assert.ok(drawerHtmlAr.includes('dir="rtl"'));
    assert.ok(drawerHtmlAr.includes('الدفع عند الاستلام فقط'));
    assert.ok(drawerHtmlAr.includes('720 EGP'));

    const detailVerifiedHtml = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product: verifiedProductA,
        status: 'unranked',
        isOpen: true,
        onClose: () => undefined,
        onToggleWishlist: () => undefined,
        onAddToCart: () => undefined,
        onOpenCart: () => undefined,
        language: 'en',
        theme: 'dark',
      })
    );
    assert.ok(detailVerifiedHtml.includes('Add Full Size to Bag'));
    assert.ok(detailVerifiedHtml.includes('720 EGP'));

    const detailUnverifiedHtml = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product: unverifiedEstimatedProduct,
        status: 'unranked',
        isOpen: true,
        onClose: () => undefined,
        onToggleWishlist: () => undefined,
        onAddToCart: () => undefined,
        language: 'en',
        theme: 'dark',
      })
    );
    assert.ok(!detailUnverifiedHtml.includes('data-testid="add-fullsize-cod-btn"'));

    const liveOrder: CodOrder = {
      id: 'ord-live-1',
      orderNumber: 'ZWQ-20261129-A1B2C3',
      customerUid: null,
      customerType: 'guest',
      paymentMethod: 'cash_on_delivery',
      status: 'pending_confirmation',
      items: [
        {
          productId: 'prod-cod-a',
          productName: 'Barrier Cream',
          brand: 'La Roche-Posay',
          size: '30ml Full Size',
          imageUrl: '/assets/products/serum.jpg',
          quantity: 1,
          unitPriceEgp: 720,
          lineTotalEgp: 720,
          priceSource: 'merchant_sheet_eg',
        },
      ],
      subtotalEgp: 720,
      shippingFeeEgp: 65,
      totalEgp: 785,
      customer: {
        fullName: 'Heba Live Order',
        phone: '01012345678',
        phoneE164: '+201012345678',
        governorateId: 'cairo',
        governorateEn: 'Cairo',
        governorateAr: 'القاهرة',
        city: 'Maadi',
        addressLine: '14 Street 9, Apt 4',
      },
      trackingNumber: null,
      statusHistory: [
        {
          status: 'pending_confirmation',
          timestamp: '2026-11-29T10:00:00.000Z',
          actorUid: null,
        },
      ],
      notificationStatus: 'not_configured',
      createdAt: '2026-11-29T10:00:00.000Z',
      updatedAt: '2026-11-29T10:00:00.000Z',
    };

    const adminLiveHtml = renderToStaticMarkup(
      React.createElement(AdminDashboard, {
        onLogout: () => undefined,
        onExitToStore: () => undefined,
        initialTab: 'orders',
        initialCodOrders: [liveOrder],
      })
    );
    assert.ok(adminLiveHtml.includes('ZWQ-20261129-A1B2C3'));
    assert.ok(adminLiveHtml.includes('Heba Live Order'));
    assert.ok(adminLiveHtml.includes('785 EGP'));
    // Must never render hardcoded demo order numbers
    assert.ok(!adminLiveHtml.includes('#2101001'));
    assert.ok(!adminLiveHtml.includes('#2101002'));

    const adminEmptyHtml = renderToStaticMarkup(
      React.createElement(AdminDashboard, {
        onLogout: () => undefined,
        onExitToStore: () => undefined,
        initialTab: 'orders',
        initialCodOrders: [],
      })
    );
    assert.ok(adminEmptyHtml.includes('No Matching COD Orders'));
    assert.ok(!adminEmptyHtml.includes('#2101001'));
  });

  it('16. Shipping config: missing settings uses safe default only when doc does not exist, and respects valid & COD-disabled docs in production', async () => {
    // (a) Missing settings document (returns null) -> safe fallback in production
    const { backend: missingBackend, state: missingState } = createInMemoryOrderBackend(catalog);
    const missingResolved = await resolveServerShippingConfig({
      backend: missingBackend,
      isProduction: true,
    });
    assert.equal(missingResolved.shippingFeeEgp, DEFAULT_COD_SHIPPING_FEE_EGP);
    assert.equal(missingResolved.codEnabled, true);
    assert.equal(missingResolved.source, 'default_courier');

    await withServer(
      { isProduction: true, orderBackend: missingBackend, trustedCatalog: catalog },
      async (baseUrl) => {
        const cfgRes = await fetch(`${baseUrl}/api/orders/shipping-config`);
        assert.equal(cfgRes.status, 200);
        const cfgBody = (await cfgRes.json()) as {
          shippingConfig: { shippingFeeEgp: number; codEnabled: boolean; source: string };
        };
        assert.equal(cfgBody.shippingConfig.shippingFeeEgp, DEFAULT_COD_SHIPPING_FEE_EGP);
        assert.equal(cfgBody.shippingConfig.codEnabled, true);
        assert.equal(cfgBody.shippingConfig.source, 'default_courier');

        const orderRes = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: 'cod_prod_missing_doc_001',
            items: [{ productId: 'prod-cod-a', quantity: 1 }],
            customer: validCustomer,
          }),
        });
        assert.equal(orderRes.status, 201);
        assert.equal(missingState.orders.size, 1);
      }
    );

    // Invalid explicit env override must fail closed rather than silently defaulting to 65
    await assert.rejects(
      () =>
        resolveServerShippingConfig({
          backend: missingBackend,
          shippingFeeEnvOverride: 'not-a-number',
          isProduction: true,
        }),
      (err: unknown) => err instanceof ShippingConfigUnavailableError
    );

    // (b) Valid Firestore settings document -> uses stored fee & codEnabled: true
    const { backend: validBackend, state: validState } = createInMemoryOrderBackend(catalog);
    validState.shippingSettings = {
      shippingFeeEgp: 90,
      codEnabled: true,
      updatedAt: '2026-11-30T00:00:00.000Z',
    };
    const validResolved = await resolveServerShippingConfig({
      backend: validBackend,
      isProduction: true,
    });
    assert.equal(validResolved.shippingFeeEgp, 90);
    assert.equal(validResolved.codEnabled, true);
    assert.equal(validResolved.source, 'firestore');

    await withServer(
      { isProduction: true, orderBackend: validBackend, trustedCatalog: catalog },
      async (baseUrl) => {
        const orderRes = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: 'cod_prod_valid_doc_001',
            items: [{ productId: 'prod-cod-a', quantity: 1 }],
            customer: validCustomer,
          }),
        });
        assert.equal(orderRes.status, 201);
        const orderBody = (await orderRes.json()) as { order: CodOrder };
        assert.equal(orderBody.order.shippingFeeEgp, 90);
        assert.equal(orderBody.order.totalEgp, 720 + 90);
      }
    );

    // (c) COD disabled in Firestore -> GET exposes codEnabled: false and POST refuses with 503
    const { backend: disabledBackend, state: disabledState } = createInMemoryOrderBackend(catalog);
    disabledState.shippingSettings = {
      shippingFeeEgp: 65,
      codEnabled: false,
      updatedAt: '2026-11-30T00:00:00.000Z',
    };

    await withServer(
      { isProduction: true, orderBackend: disabledBackend, trustedCatalog: catalog },
      async (baseUrl) => {
        const cfgRes = await fetch(`${baseUrl}/api/orders/shipping-config`);
        assert.equal(cfgRes.status, 200);
        const cfgBody = (await cfgRes.json()) as {
          shippingConfig: { codEnabled: boolean; source: string };
        };
        assert.equal(cfgBody.shippingConfig.codEnabled, false);
        assert.equal(cfgBody.shippingConfig.source, 'firestore');

        const orderRes = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: 'cod_prod_disabled_001',
            items: [{ productId: 'prod-cod-a', quantity: 1 }],
            customer: validCustomer,
          }),
        });
        assert.equal(orderRes.status, 503);
        const errBody = (await orderRes.json()) as { error: string };
        assert.equal(errBody.error, 'COD_TEMPORARILY_DISABLED');
        assert.equal(disabledState.orders.size, 0);
      }
    );

    // Malformed stored doc with codEnabled: false still stays disabled; malformed codEnabled: true fails closed
    const { backend: malformedDisabledBackend, state: malformedDisabledState } =
      createInMemoryOrderBackend(catalog);
    malformedDisabledState.shippingSettings = {
      shippingFeeEgp: Number.NaN,
      codEnabled: false,
      updatedAt: '2026-11-30T00:00:00.000Z',
    };
    const stillDisabled = await resolveServerShippingConfig({
      backend: malformedDisabledBackend,
      isProduction: true,
    });
    assert.equal(stillDisabled.codEnabled, false);

    const { backend: malformedEnabledBackend, state: malformedEnabledState } =
      createInMemoryOrderBackend(catalog);
    malformedEnabledState.shippingSettings = {
      shippingFeeEgp: Number.NaN,
      codEnabled: true,
      updatedAt: '2026-11-30T00:00:00.000Z',
    };
    await assert.rejects(
      () =>
        resolveServerShippingConfig({
          backend: malformedEnabledBackend,
          isProduction: true,
        }),
      (err: unknown) => err instanceof ShippingConfigUnavailableError
    );
  });

  it('17. Shipping config: Firestore permission failure fails closed in production and preserves dev/preview fallback', async () => {
    const { backend: baseBackend, state } = createInMemoryOrderBackend(catalog);
    const permissionError = Object.assign(
      new Error('7 PERMISSION_DENIED: Missing or insufficient permissions'),
      { code: 7 }
    );
    const permissionDeniedBackend: OrderBackend = {
      ...baseBackend,
      async getShippingSettings() {
        throw permissionError;
      },
    };

    // Production: fail closed (never silently enable COD)
    await assert.rejects(
      () =>
        resolveServerShippingConfig({
          backend: permissionDeniedBackend,
          isProduction: true,
        }),
      (err: unknown) =>
        err instanceof ShippingConfigUnavailableError && err.iamLimitation === true
    );

    await withServer(
      {
        isProduction: true,
        orderBackend: permissionDeniedBackend,
        trustedCatalog: catalog,
      },
      async (baseUrl) => {
        const cfgRes = await fetch(`${baseUrl}/api/orders/shipping-config`);
        assert.equal(cfgRes.status, 503);
        const cfgBody = (await cfgRes.json()) as {
          error: string;
          iamLimitation?: boolean;
          shippingConfig?: unknown;
        };
        assert.equal(cfgBody.error, 'SHIPPING_CONFIG_UNAVAILABLE');
        assert.equal(cfgBody.iamLimitation, true);
        assert.equal(cfgBody.shippingConfig, undefined);

        const orderRes = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: 'cod_prod_perm_denied_001',
            items: [{ productId: 'prod-cod-a', quantity: 1 }],
            customer: validCustomer,
          }),
        });
        assert.equal(orderRes.status, 503);
        const orderErr = (await orderRes.json()) as { error: string; iamLimitation?: boolean };
        assert.equal(orderErr.error, 'SHIPPING_CONFIG_UNAVAILABLE');
        assert.equal(orderErr.iamLimitation, true);
        assert.equal(state.orders.size, 0);
      }
    );

    // Development / Starter-Tier preview: IAM limitation preserves fallback
    const devResolved = await resolveServerShippingConfig({
      backend: permissionDeniedBackend,
      isProduction: false,
    });
    assert.equal(devResolved.shippingFeeEgp, DEFAULT_COD_SHIPPING_FEE_EGP);
    assert.equal(devResolved.codEnabled, true);
    assert.equal(devResolved.source, 'default_courier');
  });

  it('18. Shipping config: unexpected Firestore/network errors fail closed (503) in both production and non-production', async () => {
    const { backend: baseBackend, state } = createInMemoryOrderBackend(catalog);
    const networkError = Object.assign(
      new Error('14 UNAVAILABLE: Transient Firestore network timeout'),
      { code: 'UNAVAILABLE' }
    );
    const failingBackend: OrderBackend = {
      ...baseBackend,
      async getShippingSettings() {
        throw networkError;
      },
    };

    for (const isProd of [true, false]) {
      await assert.rejects(
        () =>
          resolveServerShippingConfig({
            backend: failingBackend,
            isProduction: isProd,
          }),
        (err: unknown) =>
          err instanceof ShippingConfigUnavailableError && err.iamLimitation === false
      );

      await withServer(
        {
          isProduction: isProd,
          orderBackend: failingBackend,
          trustedCatalog: catalog,
        },
        async (baseUrl) => {
          const cfgRes = await fetch(`${baseUrl}/api/orders/shipping-config`);
          assert.equal(cfgRes.status, 503);
          const cfgBody = (await cfgRes.json()) as {
            error: string;
            shippingConfig?: unknown;
            messageEn?: string;
            messageAr?: string;
          };
          assert.equal(cfgBody.error, 'SHIPPING_CONFIG_UNAVAILABLE');
          assert.equal(cfgBody.shippingConfig, undefined);
          assert.ok(cfgBody.messageEn && cfgBody.messageAr);

          const orderRes = await fetch(`${baseUrl}/api/orders`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              idempotencyKey: `cod_unexpected_err_${String(isProd)}_001`,
              items: [{ productId: 'prod-cod-a', quantity: 1 }],
              customer: validCustomer,
            }),
          });
          assert.equal(orderRes.status, 503);
          const orderErr = (await orderRes.json()) as { error: string };
          assert.equal(orderErr.error, 'SHIPPING_CONFIG_UNAVAILABLE');
          assert.equal(state.orders.size, 0);
        }
      );
    }
  });
});
