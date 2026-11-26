import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { HERO_BANNER_IMAGE, INITIAL_PRODUCTS } from '../src/data/products.ts';
import { sanitizeAppProduct, sanitizeImageUrl } from '../src/services/catalogSanitizer.ts';
import { normalizeCustomShelves, normalizeSharedLibraryProfile } from '../src/services/productIdentity.ts';
import { zawqStore } from '../src/services/store.ts';
import { AddToShelfModal } from '../src/components/AddToShelfModal.tsx';
import { QuickActionModal } from '../src/components/QuickActionModal.tsx';
import { CompareFloatingBar } from '../src/components/CompareFloatingBar.tsx';

const EXPECTED_ASSETS = [
  'hero_skincare_bottles_stone_1792766346523.jpg',
  'product_effaclar_blue_serum_1792766347482.jpg',
  'product_glow_serum_dropper_1792766349258.jpg',
  'product_ordinary_niacinamide_1792766348241.jpg',
];

describe('Z-01 — Production Asset Paths & Missing Asset Fallback', () => {
  it('preserves originals in src/assets/images and copies all 4 JPEGs to public/assets/images', () => {
    const srcDir = path.resolve(process.cwd(), 'src/assets/images');
    const pubDir = path.resolve(process.cwd(), 'public/assets/images');

    for (const file of EXPECTED_ASSETS) {
      const srcFile = path.join(srcDir, file);
      const pubFile = path.join(pubDir, file);
      assert.ok(fs.existsSync(srcFile), `Original missing: ${srcFile}`);
      assert.ok(fs.existsSync(pubFile), `Public copy missing: ${pubFile}`);
      assert.equal(fs.statSync(srcFile).size, fs.statSync(pubFile).size, `Size mismatch for ${file}`);
    }
  });

  it('normalizes legacy /src/assets/images/ paths to /assets/images/ and clears missing moisturizer asset', () => {
    assert.equal(
      sanitizeImageUrl('/src/assets/images/hero_skincare_bottles_stone_1792766346523.jpg'),
      '/assets/images/hero_skincare_bottles_stone_1792766346523.jpg'
    );
    assert.equal(
      sanitizeImageUrl('/assets/images/product_glow_serum_dropper_1792766349258.jpg'),
      '/assets/images/product_glow_serum_dropper_1792766349258.jpg'
    );
    assert.equal(sanitizeImageUrl('/src/assets/images/moisturizer_cream_jar_1792766388410.jpg'), '');
    assert.equal(sanitizeImageUrl('/assets/images/moisturizer_cream_jar_1792766388410.jpg'), '');
    assert.equal(sanitizeImageUrl('/src/assets/images/placeholder-test.jpg'), '');

    const migratedProduct = sanitizeAppProduct({
      ...INITIAL_PRODUCTS[0],
      imageUrl: '/src/assets/images/product_effaclar_blue_serum_1792766347482.jpg',
      galleryUrls: [
        '/src/assets/images/product_effaclar_blue_serum_1792766347482.jpg',
        '/src/assets/images/moisturizer_cream_jar_1792766388410.jpg',
      ],
    });
    assert.equal(migratedProduct.imageUrl, '/assets/images/product_effaclar_blue_serum_1792766347482.jpg');
    assert.deepEqual(migratedProduct.galleryUrls, [
      '/assets/images/product_effaclar_blue_serum_1792766347482.jpg',
    ]);
  });

  it('normalizes localStorage/shared-library shelf coverImage paths cleanly', () => {
    const normalizedShelves = normalizeCustomShelves([
      {
        id: 'legacy-1',
        name: 'Legacy Shelf',
        description: 'desc',
        coverImage: '/src/assets/images/hero_skincare_bottles_stone_1792766346523.jpg',
        productIds: ['lrp-effaclar'],
        createdAt: 'May 2026',
      },
      {
        id: 'missing-1',
        name: 'Missing Cover Shelf',
        description: 'desc',
        coverImage: '/src/assets/images/moisturizer_cream_jar_1792766388410.jpg',
        productIds: ['cosrx-snail'],
        createdAt: 'May 2026',
      },
    ]);

    assert.equal(
      normalizedShelves[0].coverImage,
      '/assets/images/hero_skincare_bottles_stone_1792766346523.jpg'
    );
    assert.equal(normalizedShelves[1].coverImage, '');

    const normalizedProfile = normalizeSharedLibraryProfile({
      username: 'testuser',
      displayName: 'Test User',
      bio: '',
      avatarUrl: '',
      isPublic: true,
      shareWishlist: false,
      shareShelves: true,
      ranks: {},
      shelves: normalizedShelves,
      updatedAt: '2026-05-01T00:00:00.000Z',
    });
    assert.equal(normalizedProfile.shelves?.[1].coverImage, '');
  });

  it('uses only existing /assets/images/ files in HERO_BANNER_IMAGE, INITIAL_PRODUCTS, and store shelves', () => {
    const pubDir = path.resolve(process.cwd(), 'public');
    const assertLocalAssetExists = (assetPath: string) => {
      assert.ok(assetPath.startsWith('/assets/images/'), `Expected /assets/images/ path, got: ${assetPath}`);
      const fullPath = path.join(pubDir, assetPath);
      assert.ok(fs.existsSync(fullPath), `Referenced asset missing on disk: ${fullPath}`);
    };

    assertLocalAssetExists(HERO_BANNER_IMAGE);
    for (const product of INITIAL_PRODUCTS) {
      assertLocalAssetExists(product.imageUrl);
      for (const galleryImg of product.galleryUrls || []) {
        assertLocalAssetExists(galleryImg);
      }
    }

    for (const shelf of zawqStore.getShelves()) {
      if (shelf.coverImage) {
        assertLocalAssetExists(shelf.coverImage);
      }
    }
  });

  it('renders fallback placeholder instead of empty <img src=""> when shelf coverImage is empty', () => {
    const html = renderToStaticMarkup(
      React.createElement(AddToShelfModal, {
        isOpen: true,
        onClose: () => {},
        product: INITIAL_PRODUCTS[0],
        shelves: [
          {
            id: 'shelf-barrier',
            name: 'Barrier Repair',
            description: 'Soothing formulas',
            coverImage: '',
            productIds: [],
            createdAt: 'May 2026',
          },
        ],
        language: 'en',
        theme: 'light',
        onShelfUpdated: () => {},
      })
    );

    assert.equal(html.includes('src=""'), false);
    assert.equal(html.includes('moisturizer_cream_jar'), false);
  });

  it('never renders empty <img src=""> when a product has empty imageUrl across modals and bars', () => {
    const emptyImgProduct = {
      ...INITIAL_PRODUCTS[0],
      id: 'my-way-tender-eau-de-parfum',
      name: 'Tender Eau de Parfum',
      imageUrl: '',
    };

    const quickHtml = renderToStaticMarkup(
      React.createElement(QuickActionModal, {
        product: emptyImgProduct,
        currentStatus: 'unranked',
        isOpen: true,
        onClose: () => {},
        onSelectStatus: () => {},
        language: 'en',
        theme: 'light',
      })
    );
    const shelfHtml = renderToStaticMarkup(
      React.createElement(AddToShelfModal, {
        isOpen: true,
        onClose: () => {},
        product: emptyImgProduct,
        shelves: [],
        language: 'en',
        theme: 'dark',
        onShelfUpdated: () => {},
      })
    );
    const compareHtml = renderToStaticMarkup(
      React.createElement(CompareFloatingBar, {
        selectedProducts: [emptyImgProduct],
        onOpenCompare: () => {},
        onClear: () => {},
        onRemoveProduct: () => {},
        language: 'en',
      })
    );

    assert.equal(quickHtml.includes('src=""'), false);
    assert.equal(shelfHtml.includes('src=""'), false);
    assert.equal(compareHtml.includes('src=""'), false);
  });
});
