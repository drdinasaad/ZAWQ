import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DecodedIdToken } from 'firebase-admin/auth';

import { createApp } from '../server';
import { InMemoryCatalogAuditStore } from '../server/services/catalogAuditService';
import { InMemoryRateLimitStore } from '../server/middleware/rateLimit';
import { mapDocToProductSafe } from '../server/firebaseAdmin';
import { mapDocToProduct } from '../src/services/firebase';
import { zawqStore } from '../src/services/store';
import {
  applyApprovedBulkObfFields,
  buildFirestoreProductPayload,
  persistNewProduct,
  persistProductUpdate,
  ProductPersistenceDeps,
} from '../src/services/productPersistenceService';
import {
  buildApprovedBulkObfPatch,
  buildBulkFieldComparisons,
  buildDefaultFieldSelectionForComparison,
  categorizeCatalogForBulkObf,
  runBulkObfLookupQueue,
  saveApprovedBulkEnrichments,
} from '../src/services/bulkObfEnrichmentService';
import { AddProductModal } from '../src/admin/AddProductModal';
import { EditProductModal } from '../src/admin/EditProductModal';
import { BulkEnrichmentTab } from '../src/admin/BulkEnrichmentTab';
import { AdminDashboard } from '../src/admin/AdminDashboard';
import { ProductDetailModal } from '../src/components/ProductDetailModal';
import type { CatalogAuditEntry } from '../src/shared/catalogAuditTypes';
import type { OpenBeautyFactsLookupResult } from '../src/shared/openBeautyFactsTypes';
import type { Product } from '../src/types';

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

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'test-prod-persist-1',
    name: 'Verified Hyaluronic Serum',
    nameAr: 'سيروم هيالورونيك',
    brand: 'La Roche-Posay',
    category: 'Skincare',
    skinTypes: ['Dry', 'Sensitive'],
    size: '30ml',
    sampleSize: '2ml',
    priceEgp: 980,
    samplePriceEgp: 85,
    priceVerified: true,
    priceType: 'verified_merchant',
    priceSource: 'ZAWQ Cairo Official Distributor',
    lastVerifiedAt: '2026-12-01T00:00:00.000Z',
    rating: 4.9,
    reviewsCount: 19,
    imageUrl: '/assets/images/product_effaclar_blue_serum_1792766347482.jpg',
    isVegan: false,
    isCrueltyFree: false,
    inStock: true,
    availabilityStatus: 'in_stock',
    storesCount: 1,
    description: 'Verified ZAWQ description.',
    descriptionAr: 'وصف موثق.',
    benefits: [{ title: 'Hydrating', subtitle: 'B5 barrier care', icon: 'sparkles' }],
    ingredients: ['Aqua', 'Panthenol'],
    sourceSeller: 'Cairo Derma Authorized',
    claims: ['Dermatologist tested'],
    limitations: ['Contains fragrance'],
    ...overrides,
  };
}

function makeObfResult(
  barcode: string,
  overrides: Partial<OpenBeautyFactsLookupResult> = {}
): OpenBeautyFactsLookupResult {
  return {
    found: true,
    status: 'found',
    normalizedBarcode: barcode,
    gtinType: barcode.length === 12 ? 'UPC-A' : barcode.length === 8 ? 'GTIN-8' : 'EAN-13',
    cached: false,
    product: {
      productName: 'OBF External Name',
      productNameAr: 'اسم خارجي',
      brand: 'OBF Brand',
      imageUrl: 'https://images.openbeautyfacts.org/images/products/333/787/559/7388/front_en.12.400.jpg',
      ingredients: ['Aqua', 'Glycerin', 'Niacinamide'],
      ingredientsTextRaw: 'Aqua, Glycerin, Niacinamide',
      quantity: '50 ml',
      categories: ['Serums', 'Face care'],
      languageCode: 'en',
    },
    incompleteFields: [],
    catalogConflicts: [],
    externalMetadataSource: {
      provider: 'open_beauty_facts',
      externalId: barcode,
      attribution: 'Open Beauty Facts (ODbL)',
      syncedAt: '2026-12-10T10:00:00.000Z',
    },
    licensing: {
      dataLicense: 'Open Database License (ODbL 1.0)',
      imageLicense: 'CC-BY-SA',
      attributionText: 'Data from Open Beauty Facts (ODbL)',
      externalProductUrl: `https://world.openbeautyfacts.org/product/${barcode}`,
    },
    disclaimer: 'External data from Open Beauty Facts.',
    messageEn: 'Found in Open Beauty Facts.',
    messageAr: 'تم العثور على المنتج.',
    ...overrides,
  };
}

function makeMockPersistenceEnv(options: {
  initialDocs?: Record<string, Record<string, unknown>>;
  user?: {
    uid: string;
    email?: string;
    emailVerified?: boolean;
    isAnonymous?: boolean;
  } | null;
  isAdmin?: boolean;
  failWriteError?: Error | ((productId: string, attempt: number) => Error | null);
} = {}) {
  const firestoreDocs = new Map<string, Record<string, unknown>>(
    Object.entries(options.initialDocs ?? {})
  );
  const storeMap = new Map<string, Product>();
  const auditLogs: CatalogAuditEntry[] = [];
  let writeAttempts = 0;

  const user =
    options.user === undefined
      ? {
          uid: 'admin-uid-1',
          email: 'dinasaad808@gmail.com',
          emailVerified: true,
          isAnonymous: false,
        }
      : options.user;

  const deps: ProductPersistenceDeps = {
    getCurrentUser: () => user,
    verifyAdmin: async (u) => {
      if (!u || u.isAnonymous) return { isAdmin: false, reason: 'not-signed-in' };
      if (!u.emailVerified) return { isAdmin: false, reason: 'email-not-verified' };
      if (options.isAdmin === false) return { isAdmin: false, reason: 'not-authorized' };
      return { isAdmin: true };
    },
    getProductDoc: async (productId) => {
      const data = firestoreDocs.get(productId);
      return {
        exists: Boolean(data),
        id: productId,
        data: data ? structuredClone(data) : null,
      };
    },
    writeProductDoc: async (productId, payload) => {
      writeAttempts += 1;
      if (options.failWriteError) {
        const err =
          typeof options.failWriteError === 'function'
            ? options.failWriteError(productId, writeAttempts)
            : options.failWriteError;
        if (err) throw err;
      }
      firestoreDocs.set(productId, structuredClone(payload));
    },
    upsertStoreProduct: (product) => {
      storeMap.set(product.id, structuredClone(product));
      return product;
    },
    getStoreProducts: () => Array.from(storeMap.values()),
    recordAuditLog: async (payload, actor) => {
      const entry: CatalogAuditEntry = {
        id: `audit-${auditLogs.length + 1}`,
        action: payload.action,
        productId: payload.productId,
        productName: payload.productName,
        actorUid: actor.uid,
        actorEmail: actor.email || actor.uid,
        approvedBy: actor.email || actor.uid,
        timestamp: payload.timestamp || '2026-12-10T12:00:00.000Z',
        changedFields: payload.changedFields,
        fieldDiffs: payload.fieldDiffs ?? {},
        externalSource: payload.externalSource ?? null,
      };
      auditLogs.push(entry);
      return { ok: true, entry };
    },
    now: () => Date.parse('2026-12-10T12:00:00.000Z'),
  };

  return { deps, firestoreDocs, storeMap, auditLogs };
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
    if (kind === 'user-token') {
      return makeDecodedToken('user-uid-1', {
        email: 'customer@example.com',
        emailVerified: true,
      });
    }
    throw Object.assign(new Error('Invalid token'), { code: 'auth/argument-error' });
  };
}

describe('Product Persistence, Audit Trail & Bulk Open Beauty Facts Enrichment', () => {
  it('P1: persistNewProduct writes valid Firestore doc, updates store ONLY after write succeeds, and records audit log', async () => {
    const { deps, firestoreDocs, storeMap, auditLogs } = makeMockPersistenceEnv();

    const res = await persistNewProduct(
      {
        name: 'Anthelios UVmune 400 Fluid',
        nameAr: 'أنثيليوس فلويد 400',
        brand: 'La Roche-Posay',
        category: 'Skincare',
        size: '50ml',
        priceEgp: 890,
        barcode: '3337875797597',
        ingredients: ['Aqua', 'Alcohol Denat'],
        externalMetadataSource: {
          provider: 'open_beauty_facts',
          externalId: '3337875797597',
          attribution: 'Open Beauty Facts (ODbL)',
          syncedAt: '2026-12-10T11:55:00.000Z',
        },
      },
      deps
    );

    assert.equal(res.ok, true);
    assert.ok(res.product);
    assert.equal(res.product.id, 'la-roche-posay-anthelios-uvmune-400-fluid');
    assert.equal(firestoreDocs.has(res.product.id), true);
    assert.equal(storeMap.has(res.product.id), true);
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'create');
    assert.equal(auditLogs[0].approvedBy, 'dinasaad808@gmail.com');
    assert.equal(auditLogs[0].externalSource?.provider, 'open_beauty_facts');

    // Confirm round-trip through Firestore mappers & zawqStore storefront sync
    const writtenDoc = firestoreDocs.get(res.product.id)!;
    assert.equal('undefined' in writtenDoc, false);
    const mappedClient = mapDocToProduct(res.product.id, writtenDoc);
    const mappedServer = mapDocToProductSafe(res.product.id, writtenDoc);
    assert.equal(mappedClient.normalizedBarcode, '3337875797597');
    assert.equal(mappedServer.normalizedBarcode, '3337875797597');
    assert.equal(mappedClient.externalMetadataSource?.provider, 'open_beauty_facts');
    assert.deepEqual(mappedClient.ingredients, ['Aqua', 'Alcohol Denat']);
  });

  it('P2: Authorization enforcement blocks unauthenticated, anonymous, unverified, and non-admin mutations before Firestore write', async () => {
    for (const scenario of [
      { label: 'unauthenticated', user: null, isAdmin: false, expectedErr: 'AUTH_REQUIRED' },
      {
        label: 'anonymous',
        user: { uid: 'anon', isAnonymous: true, emailVerified: false },
        isAdmin: false,
        expectedErr: 'AUTH_REQUIRED',
      },
      {
        label: 'unverified email',
        user: { uid: 'u1', email: 'dinasaad808@gmail.com', emailVerified: false, isAnonymous: false },
        isAdmin: false,
        expectedErr: 'EMAIL_NOT_VERIFIED',
      },
      {
        label: 'non-admin',
        user: { uid: 'u2', email: 'shopper@example.com', emailVerified: true, isAnonymous: false },
        isAdmin: false,
        expectedErr: 'ADMIN_REQUIRED',
      },
    ]) {
      const env = makeMockPersistenceEnv({ user: scenario.user, isAdmin: scenario.isAdmin });
      const createRes = await persistNewProduct(
        { name: 'Unauthorized Product', brand: 'CeraVe', category: 'Skincare' },
        env.deps
      );
      assert.equal(createRes.ok, false, scenario.label);
      assert.equal(createRes.errorCode, scenario.expectedErr, scenario.label);
      assert.equal(env.firestoreDocs.size, 0, `${scenario.label} must not write Firestore`);
      assert.equal(env.storeMap.size, 0, `${scenario.label} must not write store`);
      assert.equal(env.auditLogs.length, 0, `${scenario.label} must not write audit`);
    }
  });

  it('P3: Failed Firestore writes do NOT mutate local store and allow safe retry when backend recovers', async () => {
    let shouldFail = true;
    const env = makeMockPersistenceEnv({
      failWriteError: () =>
        shouldFail
          ? Object.assign(new Error('Client is offline'), { code: 'unavailable' })
          : null,
    });

    const failedRes = await persistNewProduct(
      {
        name: 'Retryable Serum',
        brand: 'COSRX',
        category: 'Skincare',
      },
      env.deps
    );

    assert.equal(failedRes.ok, false);
    assert.equal(failedRes.retryable, true);
    assert.equal(failedRes.errorCode, 'FIRESTORE_UNAVAILABLE');
    assert.equal(env.firestoreDocs.size, 0);
    assert.equal(env.storeMap.size, 0);
    assert.equal(env.auditLogs.length, 0);

    // Retry after transient issue resolves
    shouldFail = false;
    const retryRes = await persistNewProduct(
      {
        name: 'Retryable Serum',
        brand: 'COSRX',
        category: 'Skincare',
      },
      env.deps
    );
    assert.equal(retryRes.ok, true);
    assert.equal(env.firestoreDocs.size, 1);
    assert.equal(env.storeMap.size, 1);
    assert.equal(env.auditLogs.length, 1);
  });

  it('P4: persistProductUpdate preserves immutable Product ID, verified pricing, stock/seller fields, and unedited metadata', async () => {
    const existing = makeProduct();
    const payload = buildFirestoreProductPayload(existing);
    const env = makeMockPersistenceEnv({
      initialDocs: { [existing.id]: payload },
    });

    const res = await persistProductUpdate(
      {
        productId: existing.id,
        baseProduct: existing,
        updates: {
          name: 'Verified Hyaluronic Serum Pro',
          ingredients: ['Aqua', 'Panthenol', 'Sodium Hyaluronate'],
        },
        existingProducts: [existing],
      },
      env.deps
    );

    assert.equal(res.ok, true);
    assert.ok(res.product);
    assert.equal(res.product.id, existing.id);
    assert.equal(res.product.name, 'Verified Hyaluronic Serum Pro');
    assert.equal(res.product.priceVerified, true);
    assert.equal(res.product.priceEgp, 980);
    assert.equal(res.product.priceSource, 'ZAWQ Cairo Official Distributor');
    assert.equal(res.product.sourceSeller, 'Cairo Derma Authorized');
    assert.deepEqual(res.product.benefits, existing.benefits);
    assert.deepEqual(res.product.claims, existing.claims);
    assert.deepEqual(res.product.limitations, existing.limitations);
    assert.equal(env.auditLogs.length, 1);
    assert.deepEqual(env.auditLogs[0].changedFields, ['name', 'ingredients']);

    // Also confirm storefront sync (zawqStore + ProductDetailModal) preserves all fields & OBF attribution
    installMockLocalStorage();
    const enrichedDoc = {
      ...env.firestoreDocs.get(existing.id)!,
      externalMetadataSource: {
        provider: 'open_beauty_facts',
        externalId: '3337875597388',
        attribution: 'Open Beauty Facts (ODbL)',
      },
      normalizedBarcode: '3337875597388',
      gtinType: 'EAN-13',
      barcode: '3337875597388',
    };
    const syncedProduct = mapDocToProduct(existing.id, enrichedDoc);
    zawqStore.syncProducts([syncedProduct]);
    const fromStore = zawqStore.getProducts().find((p) => p.id === existing.id);
    assert.ok(fromStore);
    assert.equal(fromStore.name, 'Verified Hyaluronic Serum Pro');
    assert.equal(fromStore.externalMetadataSource?.provider, 'open_beauty_facts');

    const detailHtml = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product: fromStore,
        status: 'unranked',
        isOpen: true,
        onClose: () => undefined,
        onToggleWishlist: () => undefined,
        language: 'en',
        theme: 'light',
      })
    );
    assert.deepEqual(fromStore.ingredients, ['Aqua', 'Panthenol', 'Sodium Hyaluronate']);
    assert.ok(detailHtml.includes('Verified Hyaluronic Serum Pro'));
    assert.ok(detailHtml.includes('Open Beauty Facts (ODbL)'));
    assert.ok(detailHtml.includes('3337875597388'));
    zawqStore.deleteProduct(existing.id);
  });

  it('P5: Storefront sync (zawqStore.syncProducts) updates existing catalog products with Firestore barcode/OBF metadata', () => {
    installMockLocalStorage();
    const base = makeProduct({ id: 'sync-test-prod-1', ingredients: ['Aqua'] });
    zawqStore.upsertProduct(base);

    try {
      const firestoreMapped = mapDocToProduct('sync-test-prod-1', {
        ...buildFirestoreProductPayload(base),
        ingredients: ['Aqua', 'Ceramide NP'],
        barcode: '3600550964707',
        gtinType: 'EAN-13',
        normalizedBarcode: '3600550964707',
        externalMetadataSource: {
          provider: 'open_beauty_facts',
          externalId: '3600550964707',
          attribution: 'Open Beauty Facts (ODbL)',
        },
      });
      zawqStore.syncProducts([firestoreMapped]);

      const reloaded = zawqStore.getProducts().find((p) => p.id === 'sync-test-prod-1');
      assert.ok(reloaded);
      assert.deepEqual(reloaded.ingredients, ['Aqua', 'Ceramide NP']);
      assert.equal(reloaded.normalizedBarcode, '3600550964707');
      assert.equal(reloaded.externalMetadataSource?.provider, 'open_beauty_facts');
    } finally {
      zawqStore.deleteProduct('sync-test-prod-1');
    }
  });

  it('B1: Categorizes catalog into all 6 buckets (valid unchecked, already enriched, missing, invalid, conflicts, failed)', () => {
    const products: Product[] = [
      makeProduct({ id: 'p-valid', barcode: '3337875597388', normalizedBarcode: '3337875597388' }),
      makeProduct({
        id: 'p-enriched',
        barcode: '3600550964707',
        normalizedBarcode: '3600550964707',
        externalMetadataSource: { provider: 'open_beauty_facts', externalId: '3600550964707' },
      }),
      makeProduct({ id: 'p-missing', barcode: undefined, normalizedBarcode: null }),
      makeProduct({ id: 'p-invalid', barcode: '1234567890129', normalizedBarcode: null }),
      makeProduct({ id: 'p-conflict-a', barcode: '3017620422003', normalizedBarcode: '3017620422003' }),
      // Formatted EAN-13 normalizing to the exact same GTIN as p-conflict-a
      makeProduct({ id: 'p-conflict-b', barcode: '3017-6204-2200-3' }),
      makeProduct({ id: 'p-failed', barcode: '4006381333931', normalizedBarcode: '4006381333931' }),
    ];

    const lookupMap = new Map([
      [
        'p-failed',
        {
          productId: 'p-failed',
          normalizedBarcode: '4006381333931',
          gtinType: 'EAN-13' as const,
          outcome: 'error' as const,
          lookupResult: null,
          errorMessage: 'Upstream timeout',
          checkedAt: '2026-12-10T10:00:00.000Z',
        },
      ],
    ]);

    const summary = categorizeCatalogForBulkObf(products, lookupMap);
    assert.equal(summary.counts.valid_unchecked, 1);
    assert.equal(summary.counts.already_enriched, 1);
    assert.equal(summary.counts.missing_barcode, 1);
    assert.equal(summary.counts.invalid_barcode, 1);
    assert.equal(summary.counts.barcode_conflict, 2);
    assert.equal(summary.counts.lookup_failed, 1);
    assert.equal(summary.byBucket.valid_unchecked[0].product.id, 'p-valid');
    assert.equal(summary.byBucket.missing_barcode[0].product.id, 'p-missing');
    assert.equal(summary.byBucket.invalid_barcode[0].product.id, 'p-invalid');
    assert.equal(summary.byBucket.lookup_failed[0].product.id, 'p-failed');
  });

  it('B2: Bulk OBF queue supports cancellation, rate-limit pause, and preserves partial results without auto-saving', async () => {
    const p1 = makeProduct({ id: 'q-1', barcode: '3337875597388' });
    const p2 = makeProduct({ id: 'q-2', barcode: '3600550964707' });
    const p3 = makeProduct({ id: 'q-3', barcode: '4006381333931' });
    const controller = new AbortController();

    const cancelRun = await runBulkObfLookupQueue({
      products: [p1, p2, p3],
      allCatalogProducts: [p1, p2, p3],
      concurrency: 1,
      delayMs: 0,
      signal: controller.signal,
      lookupImpl: async (barcode) => {
        if (barcode === '3337875597388') {
          controller.abort();
          return {
            ok: true,
            status: 200,
            authRequired: false,
            adminRequired: false,
            data: makeObfResult(barcode),
          };
        }
        return {
          ok: true,
          status: 200,
          authRequired: false,
          adminRequired: false,
          data: makeObfResult(barcode),
        };
      },
    });

    assert.equal(cancelRun.aborted, true);
    assert.equal(cancelRun.completed.length, 1);
    assert.equal(cancelRun.completed[0].productId, 'q-1');
    assert.deepEqual(cancelRun.remainingProductIds, ['q-2', 'q-3']);

    // Rate limit 429 test
    const rateLimitRun = await runBulkObfLookupQueue({
      products: [p1, p2, p3],
      allCatalogProducts: [p1, p2, p3],
      concurrency: 1,
      delayMs: 0,
      lookupImpl: async (barcode) => {
        if (barcode === '3600550964707') {
          return {
            ok: false,
            status: 429,
            authRequired: false,
            adminRequired: false,
            errorCode: 'OBF_RATE_LIMITED',
            retryAfterSeconds: 45,
            messageEn: 'Rate limited',
            data: null,
          };
        }
        return {
          ok: true,
          status: 200,
          authRequired: false,
          adminRequired: false,
          data: makeObfResult(barcode),
        };
      },
    });

    assert.equal(rateLimitRun.rateLimited, true);
    assert.equal(rateLimitRun.retryAfterSeconds, 45);
    assert.equal(rateLimitRun.completed.length, 2);
    assert.deepEqual(rateLimitRun.remainingProductIds, ['q-2', 'q-3']);
  });

  it('B3: Non-overwrite safeguard — differing ZAWQ values unchecked by default; verified price, category & IDs cannot be mutated by bulk OBF', async () => {
    const existing = makeProduct({
      id: 'bulk-safe-1',
      name: 'ZAWQ Curated Name',
      nameAr: '',
      brand: 'La Roche-Posay',
      category: 'Skincare',
      size: '30ml',
      ingredients: [],
      barcode: '3337875597388',
      normalizedBarcode: '3337875597388',
      priceVerified: true,
      priceEgp: 980,
      priceSource: 'ZAWQ Official',
    });

    const obf = makeObfResult('3337875597388', {
      status: 'incomplete',
      incompleteFields: ['imageUrl'],
      product: {
        productName: 'Different OBF Name',
        productNameAr: 'اسم عربي جديد',
        brand: 'Different OBF Brand',
        imageUrl: null,
        ingredients: ['Aqua', 'Niacinamide'],
        ingredientsTextRaw: 'Aqua, Niacinamide',
        quantity: '50ml',
        categories: ['Makeup'],
        languageCode: 'en',
      },
    });

    const comparisons = buildBulkFieldComparisons(existing, obf);
    const defaults = buildDefaultFieldSelectionForComparison(comparisons);

    // Differing existing ZAWQ fields (productName, brand, quantity) MUST be false by default!
    assert.equal(defaults.productName, false);
    assert.equal(defaults.brand, false);
    assert.equal(defaults.quantity, false);
    // Missing ZAWQ fields (productNameAr, ingredients) are pre-selectable
    assert.equal(defaults.productNameAr, true);
    assert.equal(defaults.ingredients, true);
    assert.equal(defaults.imageUrl, false);

    const patch = buildApprovedBulkObfPatch(obf, defaults)!;
    assert.ok(patch);
    assert.equal(patch.productName, undefined);
    assert.equal(patch.brand, undefined);
    assert.deepEqual(patch.ingredients, ['Aqua', 'Niacinamide']);
    assert.equal(patch.productNameAr, 'اسم عربي جديد');

    const env = makeMockPersistenceEnv({
      initialDocs: { [existing.id]: buildFirestoreProductPayload(existing) },
    });

    // Requires explicit confirmation
    const unconfirmed = await saveApprovedBulkEnrichments(
      {
        candidates: [{ product: existing, lookupResult: obf, selectedFields: defaults }],
        allCatalogProducts: [existing],
        confirmedByAdmin: false,
      },
      env.deps
    );
    assert.equal(unconfirmed.savedCount, 0);
    assert.equal(env.firestoreDocs.get(existing.id)?.name, 'ZAWQ Curated Name');

    // Attempt direct malicious mutation via bulk action on verified price & category -> blocked!
    const bulkSaveRes = await applyApprovedBulkObfFields(
      {
        existingProduct: existing,
        approvedPatch: patch,
        existingProducts: [existing],
      },
      env.deps
    );
    assert.equal(bulkSaveRes.ok, true);
    assert.equal(bulkSaveRes.product?.id, 'bulk-safe-1');
    assert.equal(bulkSaveRes.product?.name, 'ZAWQ Curated Name');
    assert.equal(bulkSaveRes.product?.category, 'Skincare');
    assert.equal(bulkSaveRes.product?.priceEgp, 980);
    assert.equal(bulkSaveRes.product?.priceVerified, true);
    assert.equal(bulkSaveRes.product?.priceSource, 'ZAWQ Official');
    assert.deepEqual(bulkSaveRes.product?.ingredients, ['Aqua', 'Niacinamide']);
    assert.equal(bulkSaveRes.product?.externalMetadataSource?.provider, 'open_beauty_facts');
    assert.equal(env.auditLogs[0].action, 'bulk_obf_enrichment');
  });

  it('B4: Conflict blocking and partial failure recovery in bulk enrichment save', async () => {
    const conflictA = makeProduct({ id: 'conf-a', barcode: '3337875597388', normalizedBarcode: '3337875597388' });
    const conflictB = makeProduct({ id: 'conf-b', barcode: '3337875597388', normalizedBarcode: '3337875597388' });
    const okProd = makeProduct({ id: 'ok-1', name: 'OK Prod', barcode: '3600550964707', ingredients: [] });
    const failProd = makeProduct({ id: 'fail-1', name: 'Fail Prod', barcode: '4006381333931', ingredients: [] });

    const env = makeMockPersistenceEnv({
      failWriteError: (productId) =>
        productId === 'fail-1'
          ? Object.assign(new Error('Temporary timeout'), { code: 'unavailable' })
          : null,
    });

    const summary = await saveApprovedBulkEnrichments(
      {
        confirmedByAdmin: true,
        allCatalogProducts: [conflictA, conflictB, okProd, failProd],
        candidates: [
          {
            product: conflictA,
            lookupResult: makeObfResult('3337875597388'),
            selectedFields: { productName: false, productNameAr: false, brand: false, quantity: false, imageUrl: false, ingredients: true },
          },
          {
            product: okProd,
            lookupResult: makeObfResult('3600550964707'),
            selectedFields: { productName: false, productNameAr: false, brand: false, quantity: false, imageUrl: false, ingredients: true },
          },
          {
            product: failProd,
            lookupResult: makeObfResult('4006381333931'),
            selectedFields: { productName: false, productNameAr: false, brand: false, quantity: false, imageUrl: false, ingredients: true },
          },
        ],
      },
      env.deps
    );

    assert.equal(summary.savedCount, 1);
    assert.equal(summary.failedCount, 1);
    assert.equal(summary.skippedCount, 1);
    assert.equal(env.firestoreDocs.has('conf-a'), false);
    assert.equal(env.firestoreDocs.has('ok-1'), true);
    assert.equal(env.firestoreDocs.has('fail-1'), false);
  });

  it('B5: Server /api/admin/catalog/audit-log enforces admin auth, rejects spoofed actor, and records/lists entries', async () => {
    const store = new InMemoryCatalogAuditStore();
    const app = createApp({
      verifyIdToken: createMockVerifier(),
      rateLimitStore: new InMemoryRateLimitStore(),
      isAdminUser: async (auth) => auth.email === 'dinasaad808@gmail.com' && auth.emailVerified,
      catalogAuditBackend: {
        isAdminUser: async (auth) => auth.email === 'dinasaad808@gmail.com' && auth.emailVerified,
        saveEntry: async (entry) => {
          store.append(entry);
          return 'memory';
        },
        listEntries: async (limit) => ({ entries: store.list(limit), storage: 'memory' }),
      },
    });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;

    try {
      // Unauthenticated -> 401
      const unauth = await fetch(`${baseUrl}/api/admin/catalog/audit-log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', productId: 'p1', productName: 'P1', changedFields: ['name'] }),
      });
      assert.equal(unauth.status, 401);

      // Non-admin -> 403
      const nonAdmin = await fetch(`${baseUrl}/api/admin/catalog/audit-log`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer header.user-token.sig',
        },
        body: JSON.stringify({ action: 'create', productId: 'p1', productName: 'P1', changedFields: ['name'] }),
      });
      assert.equal(nonAdmin.status, 403);

      // Admin -> 201 and actor derived from verified token, not spoofed payload
      const okPost = await fetch(`${baseUrl}/api/admin/catalog/audit-log`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer header.admin-token.sig',
        },
        body: JSON.stringify({
          action: 'bulk_obf_enrichment',
          productId: 'ordinary-niacinamide',
          productName: 'Niacinamide 10%',
          changedFields: ['ingredients'],
          externalSource: {
            provider: 'open_beauty_facts',
            externalId: '3337875597388',
            attribution: 'Open Beauty Facts (ODbL)',
          },
        }),
      });
      assert.equal(okPost.status, 201);
      const createdJson = (await okPost.json()) as { entry: CatalogAuditEntry };
      assert.equal(createdJson.entry.actorUid, 'admin-uid-1');
      assert.equal(createdJson.entry.approvedBy, 'dinasaad808@gmail.com');

      const listRes = await fetch(`${baseUrl}/api/admin/catalog/audit-log`, {
        headers: { Authorization: 'Bearer header.admin-token.sig' },
      });
      assert.equal(listRes.status, 200);
      const listJson = (await listRes.json()) as { entries: CatalogAuditEntry[] };
      assert.equal(listJson.entries.length, 1);
      assert.equal(listJson.entries[0].productId, 'ordinary-niacinamide');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('U1: AddProductModal, EditProductModal, and BulkEnrichmentTab render Firestore persistence controls & audit trail cleanly', () => {
    const prod = makeProduct({ barcode: '3337875597388', normalizedBarcode: '3337875597388' });
    const addHtml = renderToStaticMarkup(
      React.createElement(AddProductModal, {
        isOpen: true,
        onClose: () => undefined,
        onProductAdded: () => undefined,
      })
    );
    assert.ok(addHtml.includes('Save to Firestore Catalog'));

    const editHtml = renderToStaticMarkup(
      React.createElement(EditProductModal, {
        product: prod,
        onClose: () => undefined,
        onProductUpdated: () => undefined,
      })
    );
    assert.ok(editHtml.includes('Save to Firestore Catalog'));

    const bulkHtml = renderToStaticMarkup(
      React.createElement(BulkEnrichmentTab, {
        products: [prod],
        onShowToast: () => undefined,
        initialLookupRecords: [
          {
            productId: prod.id,
            normalizedBarcode: '3337875597388',
            gtinType: 'EAN-13',
            outcome: 'found',
            lookupResult: makeObfResult('3337875597388'),
            checkedAt: '2026-12-10T10:00:00.000Z',
          },
        ],
        initialAuditEntries: [
          {
            id: 'aud-ui-1',
            action: 'bulk_obf_enrichment',
            productId: prod.id,
            productName: prod.name,
            actorUid: 'admin-uid-1',
            actorEmail: 'dinasaad808@gmail.com',
            approvedBy: 'dinasaad808@gmail.com',
            timestamp: '2026-12-10T12:00:00.000Z',
            changedFields: ['ingredients'],
            fieldDiffs: {},
            externalSource: {
              provider: 'open_beauty_facts',
              attribution: 'Open Beauty Facts (ODbL)',
            },
          },
        ],
      })
    );
    assert.ok(bulkHtml.includes('Bulk Open Beauty Facts Enrichment'));
    assert.ok(bulkHtml.includes('Valid Barcode (Unchecked)'));
    assert.ok(bulkHtml.includes('Existing OBF Metadata'));
    assert.ok(bulkHtml.includes('Missing Barcode'));
    assert.ok(bulkHtml.includes('Invalid Barcode'));
    assert.ok(bulkHtml.includes('Barcode Conflict'));
    assert.ok(bulkHtml.includes('Lookup Unavailable / Not Found'));
    assert.ok(bulkHtml.includes('Save Approved Changes to Firestore'));
    assert.ok(bulkHtml.includes('Catalog Persistence Audit Trail (1)'));
    assert.ok(bulkHtml.includes('Open Beauty Facts (ODbL)'));

    const dashHtml = renderToStaticMarkup(
      React.createElement(AdminDashboard, {
        onLogout: () => undefined,
        onExitToStore: () => undefined,
        initialTab: 'bulk-enrichment',
      })
    );
    assert.ok(dashHtml.includes('bulk-obf-enrichment-panel'));
    assert.ok(dashHtml.includes('OBF Enrichment'));
  });
});
