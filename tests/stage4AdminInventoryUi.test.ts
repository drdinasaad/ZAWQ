import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { INITIAL_PRODUCTS } from '../src/data/products';
import { zawqStore } from '../src/services/store';
import {
  fetchPublicInventoryAvailability,
  fetchAdminSuppliers,
  createAdminSupplier,
  verifyAdminSupplier,
  fetchAdminInventoryOverview,
  receiveAdminStockBatch,
  inspectAdminBatch,
  adjustAdminBatchStock,
  releaseExpiredAdminReservations,
  createAdminReturnInspection,
  decideAdminReturnInspection,
  AdminInventoryOverviewStats,
} from '../src/services/inventoryApiService';
import { SuppliersTab } from '../src/admin/SuppliersTab';
import { InventoryTab } from '../src/admin/InventoryTab';
import { EditProductModal } from '../src/admin/EditProductModal';
import { AdminDashboard } from '../src/admin/AdminDashboard';
import type {
  InventoryBatch,
  InventoryMovement,
  InventoryReservation,
  ReturnInspectionRecord,
  Supplier,
} from '../src/types';

function installMockLocalStorage(): Map<string, string> {
  const backing = new Map<string, string>();
  const mockStorage = {
    get length() {
      return backing.size;
    },
    clear() {
      backing.clear();
    },
    getItem(key: string) {
      return backing.has(key) ? backing.get(key)! : null;
    },
    key(index: number) {
      return Array.from(backing.keys())[index] ?? null;
    },
    removeItem(key: string) {
      backing.delete(key);
    },
    setItem(key: string, value: string) {
      backing.set(key, String(value));
    },
  };
  (globalThis as unknown as { window?: { localStorage: Storage } }).window = {
    localStorage: mockStorage as Storage,
  };
  (globalThis as unknown as { localStorage?: Storage }).localStorage = mockStorage as Storage;
  return backing;
}

function buildSampleSupplier(overrides: Partial<Supplier> = {}): Supplier {
  return {
    id: 'sup-cairo-01',
    name: 'Nile Derma Distribution',
    businessName: 'Nile Derma LLC',
    contactPerson: 'Hossam El-Din',
    phone: '01012345678',
    email: 'supply@nilederma.example',
    address: '14 El-Tahrir St, Dokki, Giza',
    supplierType: 'authorized_distributor',
    verificationStatus: 'verified',
    verificationNotes: 'Verified authorization letter on file.',
    documents: [
      {
        id: 'doc-1',
        title: 'Commercial Register',
        referenceNumber: 'CR-99412',
        uploadedAt: '2026-11-25T10:00:00.000Z',
        uploadedBy: 'dinasaad808@gmail.com',
      },
    ],
    isActive: true,
    createdBy: 'dinasaad808@gmail.com',
    verifiedBy: 'dinasaad808@gmail.com',
    verifiedAt: '2026-11-25T12:00:00.000Z',
    createdAt: '2026-11-25T10:00:00.000Z',
    updatedAt: '2026-11-25T12:00:00.000Z',
    ...overrides,
  };
}

function buildSampleBatch(overrides: Partial<InventoryBatch> = {}): InventoryBatch {
  return {
    id: 'batch-to-niac-01',
    productId: INITIAL_PRODUCTS[0].id,
    supplierId: 'sup-cairo-01',
    supplierNameSnapshot: 'Nile Derma Distribution',
    supplierInvoiceReference: 'INV-2026-8841',
    batchNumber: 'LOT-ND-2026A',
    manufactureDate: '2026-06-01',
    expiryDate: '2028-06-01',
    receivedAt: '2026-11-25T14:00:00.000Z',
    receivedBy: 'dinasaad808@gmail.com',
    quantityReceived: 24,
    quantityAvailable: 18,
    quantityReserved: 2,
    quantityDispatched: 4,
    quantityQuarantined: 0,
    purchaseCostEgp: 390,
    inspectionStatus: 'approved',
    inspectedBy: 'dinasaad808@gmail.com',
    inspectedAt: '2026-11-25T14:30:00.000Z',
    inspectionNotes: 'Sealed cartons & valid batch stamps.',
    verificationEvidence: 'Invoice scan #INV-2026-8841',
    status: 'available',
    createdAt: '2026-11-25T14:00:00.000Z',
    updatedAt: '2026-11-28T09:00:00.000Z',
    ...overrides,
  };
}

function buildSampleOverviewData(): {
  overview: AdminInventoryOverviewStats;
  batches: InventoryBatch[];
  movements: InventoryMovement[];
  reservations: InventoryReservation[];
  returnInspections: ReturnInspectionRecord[];
} {
  const sampleBatch = buildSampleBatch();
  return {
    overview: {
      totalCatalogProducts: INITIAL_PRODUCTS.length,
      productsWithVerifiedStock: 1,
      productsWithoutVerifiedStock: INITIAL_PRODUCTS.length - 1,
      productsLowStock: 0,
      totalBatches: 1,
      totalAvailableUnits: 18,
      totalReservedUnits: 2,
      pendingInspectionBatches: 0,
      quarantinedBatches: 0,
      expiredBatches: 0,
      expiringSoonBatches: 0,
      activeReservationsCount: 1,
      pendingReturnInspectionsCount: 1,
      availableUnitsByProduct: {
        [sampleBatch.productId]: 18,
      },
    },
    batches: [sampleBatch],
    movements: [
      {
        id: 'mov-1',
        batchId: sampleBatch.id,
        productId: sampleBatch.productId,
        movementType: 'stock_received',
        quantity: 24,
        previousQuantity: 0,
        newQuantity: 24,
        reason: 'Initial supplier delivery',
        performedBy: 'dinasaad808@gmail.com',
        createdAt: '2026-11-25T14:00:00.000Z',
      },
    ],
    reservations: [
      {
        id: 'res-1',
        orderId: 'order-cod-1001',
        productId: sampleBatch.productId,
        batchId: sampleBatch.id,
        quantity: 2,
        status: 'active',
        reservedAt: '2026-11-28T09:00:00.000Z',
        expiresAt: '2026-12-01T09:00:00.000Z',
        createdAt: '2026-11-28T09:00:00.000Z',
        updatedAt: '2026-11-28T09:00:00.000Z',
      },
    ],
    returnInspections: [
      {
        id: 'ret-1',
        orderId: 'order-cod-0999',
        productId: sampleBatch.productId,
        batchId: sampleBatch.id,
        quantity: 1,
        status: 'pending_inspection',
        reason: 'Customer refused parcel at door; awaiting seal check.',
        createdBy: 'dinasaad808@gmail.com',
        createdAt: '2026-11-28T10:00:00.000Z',
        updatedAt: '2026-11-28T10:00:00.000Z',
      },
    ],
  };
}

describe('Stage 4 — Admin Inventory API Wrapper & UI Components', () => {
  it('4A-1: fetchPublicInventoryAvailability parses public sanitized summaries and reports server errors gracefully', async () => {
    const okRes = await fetchPublicInventoryAvailability({
      getCurrentUser: () => null,
      fetchImpl: (async (url) => {
        assert.equal(url, '/api/inventory/availability');
        return new Response(
          JSON.stringify({
            availability: [
              {
                productId: ' ordinary-niacinamide-10-zinc-1 ',
                availableUnits: 12,
                hasVerifiedStock: true,
                nearestExpiryDate: '2028-06-01',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch,
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.availability.length, 1);
    assert.equal(okRes.availability[0].availableUnits, 12);

    const errRes = await fetchPublicInventoryAvailability({
      getCurrentUser: () => null,
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            error: 'FIRESTORE_IAM_UNAVAILABLE',
            messageEn: 'IAM permission missing',
            iamLimitation: true,
          }),
          { status: 503 }
        )) as typeof fetch,
    });
    assert.equal(errRes.ok, false);
    assert.equal(errRes.iamLimitation, true);
    assert.equal(errRes.errorCode, 'FIRESTORE_IAM_UNAVAILABLE');
  });

  it('4A-2: Admin supplier & inventory wrappers enforce signed-in token, retry once on 401, and target exact Stage 3 routes', async () => {
    const unauth = await fetchAdminSuppliers({
      getCurrentUser: () => null,
      fetchImpl: fetch,
    });
    assert.equal(unauth.ok, false);
    assert.equal(unauth.authRequired, true);

    const anon = await fetchAdminInventoryOverview({
      getCurrentUser: () => ({
        uid: 'anon-1',
        isAnonymous: true,
        getIdToken: async () => 'tok',
      }),
      fetchImpl: fetch,
    });
    assert.equal(anon.ok, false);
    assert.equal(anon.authRequired, true);

    const calls: Array<{ url: string; method: string; authHeader: string | null }> = [];
    let attempt = 0;
    const deps = {
      getCurrentUser: () => ({
        uid: 'admin-1',
        isAnonymous: false,
        getIdToken: async (force?: boolean) => (force ? 'fresh-token' : 'stale-token'),
      }),
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method || 'GET';
        const headers = new Headers(init?.headers);
        calls.push({ url, method, authHeader: headers.get('Authorization') });

        if (url === '/api/admin/suppliers' && method === 'GET') {
          attempt += 1;
          if (attempt === 1) {
            return new Response(JSON.stringify({ error: 'AUTH_REQUIRED' }), { status: 401 });
          }
          return new Response(JSON.stringify({ suppliers: [buildSampleSupplier()] }), { status: 200 });
        }
        if (url === '/api/admin/suppliers' && method === 'POST') {
          return new Response(JSON.stringify({ supplier: buildSampleSupplier() }), { status: 201 });
        }
        if (url === '/api/admin/suppliers/sup-cairo-01/verify' && method === 'POST') {
          return new Response(JSON.stringify({ supplier: buildSampleSupplier() }), { status: 200 });
        }
        if (url === '/api/admin/inventory/batches/receive' && method === 'POST') {
          return new Response(
            JSON.stringify({
              batch: buildSampleBatch(),
              movement: buildSampleOverviewData().movements[0],
            }),
            { status: 201 }
          );
        }
        if (url === '/api/admin/inventory/batches/b1/inspect' && method === 'POST') {
          return new Response(JSON.stringify({ batch: buildSampleBatch() }), { status: 200 });
        }
        if (url === '/api/admin/inventory/batches/b1/adjust' && method === 'POST') {
          return new Response(JSON.stringify({ batch: buildSampleBatch() }), { status: 200 });
        }
        if (url === '/api/admin/inventory/reservations/release-expired' && method === 'POST') {
          return new Response(
            JSON.stringify({ releasedCount: 1, releasedUnits: 2, reservationIds: ['r1'] }),
            { status: 200 }
          );
        }
        if (url === '/api/admin/inventory/returns' && method === 'POST') {
          return new Response(
            JSON.stringify({ returnInspection: buildSampleOverviewData().returnInspections[0] }),
            { status: 201 }
          );
        }
        if (url === '/api/admin/inventory/returns/ret-1' && method === 'PATCH') {
          return new Response(
            JSON.stringify({ returnInspection: buildSampleOverviewData().returnInspections[0] }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
      }) as typeof fetch,
    };

    const listRes = await fetchAdminSuppliers(deps);
    assert.equal(listRes.ok, true);
    assert.equal(listRes.suppliers.length, 1);
    assert.equal(calls[0].authHeader, 'Bearer stale-token');
    assert.equal(calls[1].authHeader, 'Bearer fresh-token');

    const createSup = await createAdminSupplier(
      {
        name: 'Nile Derma Distribution',
        contactPerson: 'Hossam',
        phone: '01012345678',
        address: 'Giza',
        supplierType: 'authorized_distributor',
      },
      deps
    );
    assert.equal(createSup.ok, true);

    const verifySup = await verifyAdminSupplier(
      'sup-cairo-01',
      { verificationStatus: 'verified', isActive: true },
      deps
    );
    assert.equal(verifySup.ok, true);

    const receiveRes = await receiveAdminStockBatch(
      {
        productId: INITIAL_PRODUCTS[0].id,
        supplierId: 'sup-cairo-01',
        supplierInvoiceReference: 'INV-1',
        batchNumber: 'LOT-1',
        quantityReceived: 10,
        purchaseCostEgp: 350,
      },
      deps
    );
    assert.equal(receiveRes.ok, true);

    const inspectRes = await inspectAdminBatch(
      'b1',
      { inspectionStatus: 'approved' },
      deps
    );
    assert.equal(inspectRes.ok, true);

    const adjustRes = await adjustAdminBatchStock(
      'b1',
      { delta: -1, reason: 'Damaged seal' },
      deps
    );
    assert.equal(adjustRes.ok, true);

    const releaseRes = await releaseExpiredAdminReservations(deps);
    assert.equal(releaseRes.releasedCount, 1);
    assert.equal(releaseRes.releasedUnits, 2);

    const createReturnRes = await createAdminReturnInspection(
      {
        orderId: 'order-1',
        productId: INITIAL_PRODUCTS[0].id,
        batchId: 'b1',
        quantity: 1,
        reason: 'Customer refused',
      },
      deps
    );
    assert.equal(createReturnRes.ok, true);

    const decideReturnRes = await decideAdminReturnInspection(
      'ret-1',
      { status: 'approved_for_restock' },
      deps
    );
    assert.equal(decideReturnRes.ok, true);
  });

  it('4B-1: SuppliersTab renders private directory safeguard, supplier PII, compliance documents, and linked batches', () => {
    const supplier = buildSampleSupplier();
    const batch = buildSampleBatch();
    const html = renderToStaticMarkup(
      React.createElement(SuppliersTab, {
        products: INITIAL_PRODUCTS,
        onShowToast: () => undefined,
        onNavigateToProductBatches: () => undefined,
        initialSuppliers: [supplier],
        initialSelectedDetail: { supplier, batches: [batch] },
      })
    );

    assert.ok(html.includes('Private Admin Directory:'));
    assert.ok(html.includes('Nile Derma Distribution'));
    assert.ok(html.includes('Hossam El-Din'));
    assert.ok(html.includes('supply@nilederma.example'));
    assert.ok(html.includes('CR-99412'));
    assert.ok(html.includes('LOT-ND-2026A'));
    assert.ok(html.includes('Verified'));
  });

  it('4B-2: InventoryTab renders KPIs from verified batches, cost/invoice/expiry traceability, and sub-tab counts', () => {
    const overviewData = buildSampleOverviewData();
    const html = renderToStaticMarkup(
      React.createElement(InventoryTab, {
        products: INITIAL_PRODUCTS,
        suppliers: [buildSampleSupplier()],
        onShowToast: () => undefined,
        initialOverviewData: overviewData,
      })
    );

    assert.ok(html.includes('inventory-overview-kpis'));
    assert.ok(html.includes('18 sellable units'));
    assert.ok(html.includes('LOT-ND-2026A'));
    assert.ok(html.includes('INV-2026-8841'));
    assert.ok(html.includes('390 EGP'));
    assert.ok(html.includes('2028-06-01'));
    assert.ok(html.includes('Movement Audit (1)'));
    assert.ok(html.includes('Reservations (1 active)'));
    assert.ok(html.includes('Return Quarantine (1)'));
  });

  it('4B-3: EditProductModal preserves canonical ID & aliases, separates physical stock from inStock boolean, and updates zawqStore safely', () => {
    installMockLocalStorage();
    const added = zawqStore.addProduct({
      id: 'ordinary-niacinamide-edit-test',
      name: 'Niacinamide Test Serum',
      brand: 'The Ordinary',
      category: 'Skincare',
      size: '30ml',
      priceEgp: 520,
      inStock: true,
      priceVerified: false,
    });

    try {
      const html = renderToStaticMarkup(
        React.createElement(EditProductModal, {
          product: added,
          verifiedBatchUnits: 14,
          onClose: () => undefined,
          onProductUpdated: () => undefined,
          onManageBatches: () => undefined,
        })
      );

      assert.ok(html.includes('Edit Catalog Product'));
      assert.ok(html.includes('ordinary-niacinamide-edit-test'));
      assert.ok(html.includes('14 sellable unit(s) across approved batches'));
      assert.ok(html.includes('Manage Stock Batches'));
      assert.ok(
        html.includes("Updates the Firestore &#x27;products&#x27; catalog") ||
          html.includes("Updates the Firestore 'products' catalog")
      );
      assert.equal(html.includes('Mark In Stock'), false);

      // Update via zawqStore.updateProduct: ID cannot drift, and unverified source still blocks verification
      const rejectedVerify = zawqStore.updateProduct(added.id, {
        priceVerified: true,
        priceSource: 'placeholder_merchant',
      });
      assert.ok(rejectedVerify);
      assert.equal(rejectedVerify.id, added.id);
      assert.equal(rejectedVerify.priceVerified, false);

      const acceptedVerify = zawqStore.updateProduct(added.id, {
        priceEgp: 590,
        priceVerified: true,
        priceType: 'verified_merchant',
        priceSource: 'ZAWQ Official Distributor Sheet',
        lastVerifiedAt: '2026-11-30T11:00:00.000Z',
      });
      assert.ok(acceptedVerify);
      assert.equal(acceptedVerify.id, added.id);
      assert.equal(acceptedVerify.priceEgp, 590);
      assert.equal(acceptedVerify.priceVerified, true);
      assert.equal(acceptedVerify.priceSource, 'ZAWQ Official Distributor Sheet');
    } finally {
      zawqStore.deleteProduct(added.id);
    }
  });

  it('4B-4: AdminDashboard Products tab displays verified batch stock, price verification badges, and Not COD Eligible warnings even when legacy inStock=true', () => {
    const overviewData = buildSampleOverviewData();
    const suppliers = [buildSampleSupplier()];

    const productsHtml = renderToStaticMarkup(
      React.createElement(AdminDashboard, {
        onLogout: () => undefined,
        onExitToStore: () => undefined,
        initialTab: 'products',
        initialSuppliers: suppliers,
        initialInventoryOverview: overviewData,
      })
    );

    assert.ok(productsHtml.includes('Suppliers'));
    assert.ok(productsHtml.includes('Inventory'));
    assert.ok(productsHtml.includes('Full Price &amp; Verification'));
    assert.ok(productsHtml.includes('Verified Batch Stock'));
    assert.ok(productsHtml.includes('18 sellable unit(s)'));
    assert.ok(productsHtml.includes('Not COD Eligible'));
    assert.ok(productsHtml.includes('0 physical batches (legacy flag ignored)'));

    const suppliersTabHtml = renderToStaticMarkup(
      React.createElement(AdminDashboard, {
        onLogout: () => undefined,
        onExitToStore: () => undefined,
        initialTab: 'suppliers',
        initialSuppliers: suppliers,
        initialInventoryOverview: overviewData,
      })
    );
    assert.ok(suppliersTabHtml.includes('admin-suppliers-panel'));
    assert.ok(suppliersTabHtml.includes('Nile Derma Distribution'));

    const inventoryTabHtml = renderToStaticMarkup(
      React.createElement(AdminDashboard, {
        onLogout: () => undefined,
        onExitToStore: () => undefined,
        initialTab: 'inventory',
        initialSuppliers: suppliers,
        initialInventoryOverview: overviewData,
      })
    );
    assert.ok(inventoryTabHtml.includes('inventory-overview-kpis'));
    assert.ok(inventoryTabHtml.includes('LOT-ND-2026A'));
  });
});
