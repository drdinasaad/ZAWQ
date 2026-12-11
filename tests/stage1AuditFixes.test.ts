import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { zawqStore } from '../src/services/store';
import { sanitizeAppProduct } from '../src/services/catalogSanitizer';
import {
  PHASE_17B_VALIDATION_ONLY,
  uploadProductsToFirestoreClient,
  validateCatalogUploadPayloads,
} from '../src/services/firebaseUploader';
import { AddProductModal } from '../src/admin/AddProductModal';
import { FirebaseSyncModal } from '../src/admin/FirebaseSyncModal';
import { AdminDashboard } from '../src/admin/AdminDashboard';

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

describe('Stage 1 Audit Fixes — Price Verification Persistence & Honest Persistence Feedback', () => {
  it('1A-1: zawqStore.addProduct preserves priceVerified, priceType, priceSource, and lastVerifiedAt across sanitization, localStorage persistence, and retrieval', () => {
    const backing = installMockLocalStorage();
    const verifiedAt = '2026-11-30T10:15:00.000Z';

    const added = zawqStore.addProduct({
      id: 'stage1-verified-prod',
      name: 'Stage 1 Verified Barrier Cream',
      brand: 'La Roche-Posay',
      category: 'Skincare',
      size: '40ml',
      priceEgp: 790,
      inStock: true,
      availabilityStatus: 'in_stock',
      priceVerified: true,
      priceType: 'verified_merchant',
      priceSource: 'Verified Cairo Distributor Invoice #401',
      lastVerifiedAt: verifiedAt,
    });

    try {
      assert.equal(added.priceVerified, true);
      assert.equal(added.priceType, 'verified_merchant');
      assert.equal(added.priceSource, 'Verified Cairo Distributor Invoice #401');
      assert.equal(added.lastVerifiedAt, verifiedAt);

      // Verify raw persisted JSON inside localStorage retains verification metadata
      const persistedRaw = backing.get('zawq_catalog_products');
      assert.ok(persistedRaw, 'Expected zawq_catalog_products to be written to localStorage');
      const persistedList = JSON.parse(persistedRaw) as Array<Record<string, unknown>>;
      const storedItem = persistedList.find((p) => p.id === 'stage1-verified-prod');
      assert.ok(storedItem);
      assert.equal(storedItem.priceVerified, true);
      assert.equal(storedItem.priceType, 'verified_merchant');
      assert.equal(storedItem.priceSource, 'Verified Cairo Distributor Invoice #401');
      assert.equal(storedItem.lastVerifiedAt, verifiedAt);

      // Reload from localStorage (which re-runs sanitizeAppProduct) and confirm retrieval preserves fields
      zawqStore.reloadFromStorage();
      const retrieved = zawqStore.getProducts().find((p) => p.id === 'stage1-verified-prod');
      assert.ok(retrieved);
      assert.equal(retrieved.priceVerified, true);
      assert.equal(retrieved.priceType, 'verified_merchant');
      assert.equal(retrieved.priceSource, 'Verified Cairo Distributor Invoice #401');
      assert.equal(retrieved.lastVerifiedAt, verifiedAt);
    } finally {
      zawqStore.deleteProduct('stage1-verified-prod');
    }
  });

  it('1A-2: Missing or placeholder priceSource prevents verified classification, and omitted/false priceVerified never auto-verifies', () => {
    installMockLocalStorage();

    // Missing priceSource even when priceVerified: true -> must downgrade to estimated
    const missingSource = zawqStore.addProduct({
      id: 'stage1-missing-source',
      name: 'No Source Serum',
      brand: 'CeraVe',
      category: 'Skincare',
      priceEgp: 500,
      priceVerified: true,
      priceSource: '   ',
      lastVerifiedAt: '2026-11-30T10:15:00.000Z',
    });

    // Placeholder priceSource -> must downgrade to estimated
    const placeholderSource = zawqStore.addProduct({
      id: 'stage1-placeholder-source',
      name: 'Placeholder Source Serum',
      brand: 'CeraVe',
      category: 'Skincare',
      priceEgp: 500,
      priceVerified: true,
      priceSource: 'placeholder_merchant',
      lastVerifiedAt: '2026-11-30T10:15:00.000Z',
    });

    // Unverified flag even with non-empty priceSource -> must never auto-verify
    const unverifiedFlag = zawqStore.addProduct({
      id: 'stage1-unverified-flag',
      name: 'Estimated Price Lotion',
      brand: 'CeraVe',
      category: 'Skincare',
      priceEgp: 420,
      priceSource: 'Pharmacy Window',
      lastVerifiedAt: '2026-11-30T10:15:00.000Z',
    });

    try {
      for (const item of [missingSource, placeholderSource, unverifiedFlag]) {
        assert.equal(item.priceVerified, false);
        assert.equal(item.priceType, 'estimated');
        assert.equal(item.priceSource, null);
        assert.equal(item.lastVerifiedAt, null);

        // Re-sanitizing yields the same safe estimated status
        const resanitized = sanitizeAppProduct(item);
        assert.equal(resanitized.priceVerified, false);
        assert.equal(resanitized.priceType, 'estimated');
        assert.equal(resanitized.priceSource, null);
      }
    } finally {
      zawqStore.deleteProduct('stage1-missing-source');
      zawqStore.deleteProduct('stage1-placeholder-source');
      zawqStore.deleteProduct('stage1-unverified-flag');
    }
  });

  it('1A-3: AddProductModal does not auto-generate unsupported authenticity claims', () => {
    const addModalSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/admin/AddProductModal.tsx'),
      'utf8'
    );
    assert.equal(addModalSource.includes('Original ${brand} formula'), false);

    const addModalHtml = renderToStaticMarkup(
      React.createElement(AddProductModal, {
        isOpen: true,
        onClose: () => undefined,
        onProductAdded: () => undefined,
      })
    );
    assert.ok(addModalHtml.includes("Firestore &#x27;products&#x27; catalog") || addModalHtml.includes("Firestore 'products' catalog"));
  });

  it('1B-1: AdminDashboard and FirebaseSyncModal never claim localStorage operations wrote to Firestore', async () => {
    const adminSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/admin/AdminDashboard.tsx'),
      'utf8'
    );
    assert.equal(adminSource.includes('to Firestore Catalog!'), false);
    assert.ok(adminSource.includes('to local catalog cache only (not uploaded to Firestore)'));

    const syncSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/admin/FirebaseSyncModal.tsx'),
      'utf8'
    );
    assert.ok(syncSource.includes('local_saved'));
    assert.ok(syncSource.includes('validated_only'));
    assert.ok(syncSource.includes('firestore_uploaded'));
    assert.ok(syncSource.includes("kind === 'error'"));

    const syncHtml = renderToStaticMarkup(
      React.createElement(FirebaseSyncModal, {
        isOpen: true,
        onClose: () => undefined,
        onSuccess: () => undefined,
      })
    );
    assert.ok(syncHtml.includes('Local Browser Catalog Cache Activation'));
    assert.ok(syncHtml.includes('Save 109 Products to Local Browser Cache'));
    assert.equal(syncHtml.includes('Instant App Catalog Activation'), false);

    const adminHtml = renderToStaticMarkup(
      React.createElement(AdminDashboard, {
        onLogout: () => undefined,
        onExitToStore: () => undefined,
        initialTab: 'products',
      })
    );
    assert.ok(adminHtml.includes('Catalog Sync &amp; Validation'));

    // Validation helper passes on canonical payloads while live client write remains locked
    const validation = validateCatalogUploadPayloads();
    assert.equal(validation.valid, true);
    assert.equal(validation.count, 109);
    assert.equal(validation.validationOnly, true);
    assert.equal(PHASE_17B_VALIDATION_ONLY, true);
    await assert.rejects(
      () => uploadProductsToFirestoreClient({}),
      /validation-only mode for Phase 1\.7B/
    );
  });
});
