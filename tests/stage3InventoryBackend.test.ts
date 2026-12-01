import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { DecodedIdToken } from 'firebase-admin/auth';

import { createApp } from '../server';
import { InMemoryRateLimitStore } from '../server/middleware/rateLimit';
import { createInMemoryCommerceStore } from '../server/services/inMemoryCommerceStore';
import { createInMemoryOrderBackendFromStore } from '../server/services/orderService';
import { createInMemorySupplierBackend } from '../server/services/supplierService';
import { createInMemoryInventoryBackend } from '../server/services/inventoryService';
import { InventoryBatch, Product, PublicProductInventorySummary, Supplier } from '../src/types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-inv-1',
    name: 'Verified Moisturizing Cream',
    nameAr: 'كريم مرطب موثق',
    brand: 'Zawq Lab',
    category: 'Skincare',
    skinTypes: ['Sensitive', 'All'],
    size: '50ml Full Size',
    sampleSize: '5ml',
    priceEgp: 650,
    samplePriceEgp: 75,
    priceType: 'verified_merchant',
    priceVerified: true,
    priceSource: 'merchant_sheet_eg',
    lastVerifiedAt: '2026-11-28T00:00:00.000Z',
    rating: 4.9,
    reviewsCount: 80,
    imageUrl: '/assets/products/cream.jpg',
    isVegan: true,
    isCrueltyFree: true,
    inStock: true,
    availabilityStatus: 'in_stock',
    storesCount: 1,
    description: 'Barrier-supporting moisturizer.',
    benefits: [],
    ingredients: ['Ceramide NP', 'Panthenol'],
    ...overrides,
  };
}

function makeDecodedToken(
  uid: string,
  options: { email?: string; emailVerified?: boolean; signInProvider?: string } = {}
): DecodedIdToken {
  return {
    uid,
    email: options.email ?? `${uid}@example.com`,
    email_verified: options.emailVerified ?? true,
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
    const kind = token.includes('.') ? token.split('.')[1] : token;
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
    throw Object.assign(new Error('Invalid token'), { code: 'auth/argument-error' });
  };
}

async function withFullCommerceServer(
  seedProducts: Product[],
  options: { now?: () => number } = {},
  run: (
    baseUrl: string,
    store: ReturnType<typeof createInMemoryCommerceStore>,
    clock: { setNow: (ms: number) => void }
  ) => Promise<void>
): Promise<void> {
  const store = createInMemoryCommerceStore(seedProducts);
  let currentNowMs = options.now ? options.now() : Date.UTC(2026, 10, 30, 10, 0, 0);

  const app = createApp({
    isProduction: false,
    geminiClient: null,
    rateLimitStore: new InMemoryRateLimitStore(),
    verifyIdToken: createMockVerifier(),
    trustedCatalog: seedProducts,
    orderBackend: createInMemoryOrderBackendFromStore(store),
    supplierBackend: createInMemorySupplierBackend(store),
    inventoryBackend: createInMemoryInventoryBackend(store),
    now: () => currentNowMs,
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
    await run(baseUrl, store, {
      setNow: (ms: number) => {
        currentNowMs = ms;
      },
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const VALID_CUSTOMER = {
  fullName: 'نورهان طارق',
  phone: '01099887766',
  governorate: 'cairo',
  city: 'Nasr City',
  addressLine: '22 Abbas El Akkad St, Floor 5',
};

describe('Stage 3 — Backend Supplier, Batch Inventory, FEFO Allocation & Reservation Lifecycle', () => {
  const catalog = [
    makeProduct({ id: 'prod-inv-1', priceEgp: 650, inStock: true }),
    makeProduct({ id: 'prod-legacy-no-batch', priceEgp: 500, inStock: true }),
  ];

  it('3.1 Security & Supplier lifecycle: rejects unauthenticated/non-admin callers, starts suppliers unverified, and enforces transitions', async () => {
    await withFullCommerceServer(catalog, {}, async (baseUrl) => {
      // Unauthenticated (401)
      const unauthSup = await fetch(`${baseUrl}/api/admin/suppliers`);
      assert.equal(unauthSup.status, 401);
      const unauthInv = await fetch(`${baseUrl}/api/admin/inventory/overview`);
      assert.equal(unauthInv.status, 401);

      // Non-admin & unverified admin claim (403)
      for (const token of ['h.user-regular.s', 'h.admin-unverified-token.s']) {
        const resSup = await fetch(`${baseUrl}/api/admin/suppliers`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name: 'Unofficial Source',
            contactPerson: 'Ali',
            phone: '01012345678',
            address: 'Cairo',
            supplierType: 'importer',
          }),
        });
        assert.equal(resSup.status, 403);

        const resBatches = await fetch(`${baseUrl}/api/admin/inventory/batches`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        assert.equal(resBatches.status, 403);
      }

      // Admin cannot spoof verificationStatus during creation
      const spoofCreate = await fetch(`${baseUrl}/api/admin/suppliers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          name: 'PharmaSource EG',
          contactPerson: 'Dr. Karim',
          phone: '01011223344',
          address: 'Maadi, Cairo',
          supplierType: 'authorized_distributor',
          verificationStatus: 'verified',
        }),
      });
      assert.equal(spoofCreate.status, 400);

      // Valid supplier creation always starts unverified
      const createRes = await fetch(`${baseUrl}/api/admin/suppliers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          name: 'PharmaSource EG',
          businessName: 'PharmaSource Egypt Co.',
          contactPerson: 'Dr. Karim',
          phone: '01011223344',
          email: 'karim@pharmasource.example',
          address: '12 Degla St, Maadi, Cairo',
          supplierType: 'authorized_distributor',
          documents: [{ title: 'Brand Authorization Letter', referenceNumber: 'AUTH-2026-01' }],
        }),
      });
      assert.equal(createRes.status, 201);
      const { supplier } = (await createRes.json()) as { supplier: Supplier };
      assert.equal(supplier.verificationStatus, 'unverified');
      assert.equal(supplier.verifiedAt, null);

      // Cannot immediately approve stock while supplier is unverified
      const receiveUnverified = await fetch(`${baseUrl}/api/admin/inventory/batches/receive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          productId: 'prod-inv-1',
          supplierId: supplier.id,
          supplierInvoiceReference: 'INV-UNVER-01',
          batchNumber: 'LOT-UNVER-01',
          expiryDate: '2028-05-01',
          quantityReceived: 10,
          purchaseCostEgp: 420,
          approveImmediately: true,
        }),
      });
      assert.equal(receiveUnverified.status, 400);

      // Transition: unverified -> pending_review -> verified
      const reviewRes = await fetch(`${baseUrl}/api/admin/suppliers/${supplier.id}/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          verificationStatus: 'pending_review',
          verificationNotes: 'Reviewing distributor license',
        }),
      });
      assert.equal(reviewRes.status, 200);

      const verifyRes = await fetch(`${baseUrl}/api/admin/suppliers/${supplier.id}/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          verificationStatus: 'verified',
          verificationNotes: 'License & authorization verified',
          isActive: true,
        }),
      });
      assert.equal(verifyRes.status, 200);
      const verifiedBody = (await verifyRes.json()) as { supplier: Supplier };
      assert.equal(verifiedBody.supplier.verificationStatus, 'verified');
      assert.ok(verifiedBody.supplier.verifiedAt);

      // Invalid transition: verified -> rejected -> verified (must go through pending_review first)
      await fetch(`${baseUrl}/api/admin/suppliers/${supplier.id}/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({ verificationStatus: 'rejected' }),
      });
      const illegalRes = await fetch(`${baseUrl}/api/admin/suppliers/${supplier.id}/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({ verificationStatus: 'verified' }),
      });
      assert.equal(illegalRes.status, 400);
      const illegalErr = (await illegalRes.json()) as { error: string };
      assert.equal(illegalErr.error, 'INVALID_SUPPLIER_TRANSITION');
    });
  });

  it('3.2 Inventory receiving, inspection, quarantine, rejection, negative-stock guard & movement audit trail', async () => {
    await withFullCommerceServer(catalog, {}, async (baseUrl, store) => {
      // Seed verified active supplier via admin API
      const supRes = await fetch(`${baseUrl}/api/admin/suppliers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          name: 'Al-Shifa Pharma Supply',
          contactPerson: 'Hossam',
          phone: '01234567890',
          address: 'Giza',
          supplierType: 'pharmacy_wholesaler',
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

      // Receiving stock for nonexistent product must fail 404 (never creates catalog product)
      const badProd = await fetch(`${baseUrl}/api/admin/inventory/batches/receive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          productId: 'nonexistent-prod',
          supplierId: supplier.id,
          supplierInvoiceReference: 'INV-100',
          batchNumber: 'LOT-100',
          quantityReceived: 5,
          purchaseCostEgp: 200,
        }),
      });
      assert.equal(badProd.status, 404);
      assert.equal(store.state.products.has('nonexistent-prod'), false);

      // Receive pending batch
      const recRes = await fetch(`${baseUrl}/api/admin/inventory/batches/receive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          productId: 'prod-inv-1',
          supplierId: supplier.id,
          supplierInvoiceReference: 'INV-7788',
          batchNumber: 'LOT-A1',
          manufactureDate: '2026-01-01',
          expiryDate: '2027-06-01',
          quantityReceived: 10,
          purchaseCostEgp: 390,
          verificationEvidence: 'Sealed hologram + invoice checked',
        }),
      });
      assert.equal(recRes.status, 201);
      const { batch } = (await recRes.json()) as { batch: InventoryBatch };
      assert.equal(batch.status, 'pending_inspection');
      assert.equal(batch.quantityAvailable, 0);
      assert.equal(batch.purchaseCostEgp, 390);

      // Public availability must still be 0 before inspection approval
      const pubBefore = await fetch(`${baseUrl}/api/inventory/availability`);
      const pubBeforeBody = (await pubBefore.json()) as {
        availability: PublicProductInventorySummary[];
      };
      assert.equal(pubBeforeBody.availability.length, 0);

      // Approve batch -> makes 10 units available & writes movement
      const approveRes = await fetch(
        `${baseUrl}/api/admin/inventory/batches/${batch.id}/inspect`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer h.admin-token.s',
          },
          body: JSON.stringify({
            inspectionStatus: 'approved',
            inspectionNotes: 'All seals intact',
          }),
        }
      );
      assert.equal(approveRes.status, 200);
      const approveBody = (await approveRes.json()) as { batch: InventoryBatch };
      assert.equal(approveBody.batch.status, 'available');
      assert.equal(approveBody.batch.quantityAvailable, 10);

      // Prevent negative adjustment & require reason
      const noReasonRes = await fetch(
        `${baseUrl}/api/admin/inventory/batches/${batch.id}/adjust`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer h.admin-token.s',
          },
          body: JSON.stringify({ delta: -1, reason: '' }),
        }
      );
      assert.equal(noReasonRes.status, 400);

      const negativeRes = await fetch(
        `${baseUrl}/api/admin/inventory/batches/${batch.id}/adjust`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer h.admin-token.s',
          },
          body: JSON.stringify({ delta: -15, reason: 'Broken bottles test' }),
        }
      );
      assert.equal(negativeRes.status, 400);
      assert.equal(((await negativeRes.json()) as { error: string }).error, 'NEGATIVE_STOCK_FORBIDDEN');

      // Valid adjustment (-2 damaged) + Quarantine 3 units
      const adjRes = await fetch(`${baseUrl}/api/admin/inventory/batches/${batch.id}/adjust`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({ delta: -2, reason: '2 leaking tubes damaged in transit' }),
      });
      assert.equal(adjRes.status, 200);
      assert.equal(((await adjRes.json()) as { batch: InventoryBatch }).batch.quantityAvailable, 8);

      const quarRes = await fetch(`${baseUrl}/api/admin/inventory/batches/${batch.id}/adjust`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          delta: 3,
          quarantineAction: 'quarantine',
          reason: 'Hold 3 units for outer box check',
        }),
      });
      assert.equal(quarRes.status, 200);
      const quarBody = (await quarRes.json()) as { batch: InventoryBatch };
      assert.equal(quarBody.batch.quantityAvailable, 5);
      assert.equal(quarBody.batch.quantityQuarantined, 3);

      // Public availability exposes strictly sanitized available units (5) and hides supplier PII & purchaseCostEgp
      const pubAfter = await fetch(`${baseUrl}/api/inventory/availability`);
      const pubAfterText = await pubAfter.text();
      assert.ok(!pubAfterText.includes('purchaseCostEgp'));
      assert.ok(!pubAfterText.includes('390'));
      assert.ok(!pubAfterText.includes('Al-Shifa'));
      assert.ok(!pubAfterText.includes('INV-7788'));
      const pubParsed = JSON.parse(pubAfterText) as {
        availability: PublicProductInventorySummary[];
      };
      assert.equal(pubParsed.availability.length, 1);
      assert.equal(pubParsed.availability[0].productId, 'prod-inv-1');
      assert.equal(pubParsed.availability[0].availableUnits, 5);
      // Legacy inStock: true without batches does NOT appear as available stock
      assert.equal(
        pubParsed.availability.some((a) => a.productId === 'prod-legacy-no-batch'),
        false
      );

      // Movement audit trail recorded all 4 actions
      const movRes = await fetch(`${baseUrl}/api/admin/inventory/movements`, {
        headers: { Authorization: 'Bearer h.admin-token.s' },
      });
      const movBody = (await movRes.json()) as { movements: Array<{ movementType: string }> };
      assert.equal(movBody.movements.length, 4);
    });
  });

  it('3.3 FEFO allocation across batches, rejects legacy inStock-only product without batches, & prevents concurrent oversell', async () => {
    await withFullCommerceServer(catalog, {}, async (baseUrl, store) => {
      // Create & verify supplier
      const supRes = await fetch(`${baseUrl}/api/admin/suppliers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          name: 'Cairo Derm Wholesale',
          contactPerson: 'Salma',
          phone: '01122334455',
          address: 'Heliopolis, Cairo',
          supplierType: 'brand_official',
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

      // Product with inStock: true but zero batches MUST be rejected at checkout!
      const noBatchOrder = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_no_batch_001',
          items: [{ productId: 'prod-legacy-no-batch', quantity: 1 }],
          customer: VALID_CUSTOMER,
        }),
      });
      assert.equal(noBatchOrder.status, 409);
      assert.equal(
        ((await noBatchOrder.json()) as { error: string }).error,
        'INSUFFICIENT_VERIFIED_STOCK'
      );

      // Receive 3 batches for prod-inv-1:
      // 1) Expired batch (2025-01-01) - must remain unapproved/excluded
      // 2) Later valid batch (2028-06-01, qty 3)
      // 3) Earlier valid batch (2027-02-01, qty 2) -> FEFO should exhaust this FIRST!
      const laterRes = await fetch(`${baseUrl}/api/admin/inventory/batches/receive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          productId: 'prod-inv-1',
          supplierId: supplier.id,
          supplierInvoiceReference: 'INV-FEFO-LATER',
          batchNumber: 'LOT-2028',
          expiryDate: '2028-06-01',
          quantityReceived: 3,
          purchaseCostEgp: 400,
          approveImmediately: true,
        }),
      });
      const { batch: laterBatch } = (await laterRes.json()) as { batch: InventoryBatch };

      const earlierRes = await fetch(`${baseUrl}/api/admin/inventory/batches/receive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          productId: 'prod-inv-1',
          supplierId: supplier.id,
          supplierInvoiceReference: 'INV-FEFO-EARLIER',
          batchNumber: 'LOT-2027',
          expiryDate: '2027-02-01',
          quantityReceived: 2,
          purchaseCostEgp: 400,
          approveImmediately: true,
        }),
      });
      const { batch: earlierBatch } = (await earlierRes.json()) as { batch: InventoryBatch };

      // Try to approve an expired batch directly -> rejected
      const expiredReceive = await fetch(`${baseUrl}/api/admin/inventory/batches/receive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          productId: 'prod-inv-1',
          supplierId: supplier.id,
          supplierInvoiceReference: 'INV-OLD',
          batchNumber: 'LOT-OLD',
          expiryDate: '2025-01-01',
          quantityReceived: 10,
          purchaseCostEgp: 300,
          approveImmediately: true,
        }),
      });
      assert.equal(expiredReceive.status, 400);

      // Order 4 units -> FEFO allocates 2 from earlierBatch (2027-02-01) + 2 from laterBatch (2028-06-01)
      const orderRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_fefo_split_001',
          items: [{ productId: 'prod-inv-1', quantity: 4 }],
          customer: VALID_CUSTOMER,
        }),
      });
      assert.equal(orderRes.status, 201);
      const storedEarlier = store.state.batches.get(earlierBatch.id)!;
      const storedLater = store.state.batches.get(laterBatch.id)!;
      assert.equal(storedEarlier.quantityAvailable, 0);
      assert.equal(storedEarlier.quantityReserved, 2);
      assert.equal(storedLater.quantityAvailable, 1);
      assert.equal(storedLater.quantityReserved, 2);

      // Now only 1 unit remains available in laterBatch. Race 2 concurrent orders each asking for 1 unit!
      const [race1, race2] = await Promise.all([
        fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: 'cod_race_001',
            items: [{ productId: 'prod-inv-1', quantity: 1 }],
            customer: VALID_CUSTOMER,
          }),
        }),
        fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: 'cod_race_002',
            items: [{ productId: 'prod-inv-1', quantity: 1 }],
            customer: VALID_CUSTOMER,
          }),
        }),
      ]);
      const statuses = [race1.status, race2.status].sort();
      assert.deepEqual(statuses, [201, 409]);
      assert.equal(store.state.batches.get(laterBatch.id)!.quantityAvailable, 0);
      assert.equal(store.state.batches.get(laterBatch.id)!.quantityReserved, 3);
      assert.equal(store.state.orders.size, 2);
    });
  });

  it('3.4 Order cancellation idempotency, dispatch single-consume, reservation expiry sweep, & return quarantine/restock', async () => {
    await withFullCommerceServer(catalog, {}, async (baseUrl, store, clock) => {
      // Setup verified supplier + 10 available units
      const supRes = await fetch(`${baseUrl}/api/admin/suppliers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          name: 'Delta Beauty Supply',
          contactPerson: 'Heba',
          phone: '01555555555',
          address: 'Alexandria',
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

      const recRes = await fetch(`${baseUrl}/api/admin/inventory/batches/receive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({
          productId: 'prod-inv-1',
          supplierId: supplier.id,
          supplierInvoiceReference: 'INV-LC-01',
          batchNumber: 'LOT-LC-01',
          expiryDate: '2028-10-01',
          quantityReceived: 10,
          purchaseCostEgp: 350,
          approveImmediately: true,
        }),
      });
      const { batch } = (await recRes.json()) as { batch: InventoryBatch };

      // 1) Order 3 units -> Cancel -> Verify released ONCE even if cancelled twice
      const ordCancelRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_cancel_test_001',
          items: [{ productId: 'prod-inv-1', quantity: 3 }],
          customer: VALID_CUSTOMER,
        }),
      });
      const { order: orderToCancel } = (await ordCancelRes.json()) as { order: { id: string } };
      assert.equal(store.state.batches.get(batch.id)!.quantityAvailable, 7);
      assert.equal(store.state.batches.get(batch.id)!.quantityReserved, 3);

      const cancel1 = await fetch(`${baseUrl}/api/admin/orders/${orderToCancel.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({ status: 'cancelled' }),
      });
      assert.equal(cancel1.status, 200);
      assert.equal(store.state.batches.get(batch.id)!.quantityAvailable, 10);
      assert.equal(store.state.batches.get(batch.id)!.quantityReserved, 0);

      // Repeat cancel MUST NOT release twice
      const cancel2 = await fetch(`${baseUrl}/api/admin/orders/${orderToCancel.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({ status: 'cancelled' }),
      });
      assert.equal(cancel2.status, 200);
      assert.equal(store.state.batches.get(batch.id)!.quantityAvailable, 10);
      assert.equal(store.state.batches.get(batch.id)!.quantityReserved, 0);

      // 2) Order 4 units -> Ship -> Verify dispatched ONCE even if shipped status retried -> Return -> Quarantined -> Approve Restock
      const ordShipRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_ship_test_001',
          items: [{ productId: 'prod-inv-1', quantity: 4 }],
          customer: VALID_CUSTOMER,
        }),
      });
      const { order: orderToShip } = (await ordShipRes.json()) as { order: { id: string } };

      await fetch(`${baseUrl}/api/admin/orders/${orderToShip.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({ status: 'confirmed' }),
      });
      await fetch(`${baseUrl}/api/admin/orders/${orderToShip.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({ status: 'shipped', trackingNumber: 'AWB-123' }),
      });
      assert.equal(store.state.batches.get(batch.id)!.quantityAvailable, 6);
      assert.equal(store.state.batches.get(batch.id)!.quantityReserved, 0);
      assert.equal(store.state.batches.get(batch.id)!.quantityDispatched, 4);

      // Retry dispatch -> must NOT double-consume!
      await fetch(`${baseUrl}/api/admin/orders/${orderToShip.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({ status: 'shipped' }),
      });
      assert.equal(store.state.batches.get(batch.id)!.quantityDispatched, 4);

      // Return shipped order -> creates pending_inspection quarantine, does NOT auto-restock quantityAvailable!
      const retRes = await fetch(`${baseUrl}/api/admin/orders/${orderToShip.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer h.admin-token.s',
        },
        body: JSON.stringify({ status: 'returned', note: 'Customer unreachable' }),
      });
      assert.equal(retRes.status, 200);
      assert.equal(store.state.batches.get(batch.id)!.quantityAvailable, 6);
      assert.equal(store.state.batches.get(batch.id)!.quantityQuarantined, 4);

      const retListRes = await fetch(`${baseUrl}/api/admin/inventory/returns`, {
        headers: { Authorization: 'Bearer h.admin-token.s' },
      });
      const { returnInspections } = (await retListRes.json()) as {
        returnInspections: Array<{ id: string; status: string }>;
      };
      assert.equal(returnInspections.length, 1);
      assert.equal(returnInspections[0].status, 'pending_inspection');

      // Approve return restock -> now moves from quarantine to available (6 + 4 = 10)
      const restockRes = await fetch(
        `${baseUrl}/api/admin/inventory/returns/${returnInspections[0].id}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer h.admin-token.s',
          },
          body: JSON.stringify({
            status: 'approved_for_restock',
            inspectionNotes: 'Outer seal unopened',
          }),
        }
      );
      assert.equal(restockRes.status, 200);
      assert.equal(store.state.batches.get(batch.id)!.quantityAvailable, 10);
      assert.equal(store.state.batches.get(batch.id)!.quantityQuarantined, 0);

      // 3) Expiration cleanup: Order 2 units, advance clock past 48h TTL, run release-expired twice
      await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'cod_expire_test_001',
          items: [{ productId: 'prod-inv-1', quantity: 2 }],
          customer: VALID_CUSTOMER,
        }),
      });
      assert.equal(store.state.batches.get(batch.id)!.quantityAvailable, 8);
      assert.equal(store.state.batches.get(batch.id)!.quantityReserved, 2);

      // Advance clock +49 hours
      clock.setNow(Date.UTC(2026, 11, 2, 11, 0, 0));
      const expSweep1 = await fetch(
        `${baseUrl}/api/admin/inventory/reservations/release-expired`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer h.admin-token.s',
          },
          body: JSON.stringify({}),
        }
      );
      assert.equal(expSweep1.status, 200);
      const exp1Body = (await expSweep1.json()) as { releasedCount: number; releasedUnits: number };
      assert.equal(exp1Body.releasedCount, 1);
      assert.equal(exp1Body.releasedUnits, 2);
      assert.equal(store.state.batches.get(batch.id)!.quantityAvailable, 10);
      assert.equal(store.state.batches.get(batch.id)!.quantityReserved, 0);

      // Repeat sweep -> idempotent 0 released
      const expSweep2 = await fetch(
        `${baseUrl}/api/admin/inventory/reservations/release-expired`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer h.admin-token.s',
          },
          body: JSON.stringify({}),
        }
      );
      const exp2Body = (await expSweep2.json()) as { releasedCount: number; releasedUnits: number };
      assert.equal(exp2Body.releasedCount, 0);
      assert.equal(exp2Body.releasedUnits, 0);
    });
  });
});
