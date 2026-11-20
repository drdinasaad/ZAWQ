import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { INITIAL_PRODUCTS } from '../src/data/products.ts';
import { Product, UserProfile } from '../src/types.ts';
import {
  buildTrustedCatalogFromSources,
  classifyMerchantUrl,
  hasVerifiedRating,
  hasVerifiedReviewsCount,
  hasVerifiedStockSource,
  isVerifiedAffiliateUrl,
  mapRawCatalogRecordToAppProduct,
  sanitizeAppProduct,
  sanitizeImageUrl,
  sanitizeMerchantUrl,
} from '../src/services/catalogSanitizer.ts';
import { convertRawJsonToAppProducts } from '../src/services/firebaseUploader.ts';
import { mapDocToProduct } from '../src/services/firebase.ts';
import { zawqStore } from '../src/services/store.ts';
import { AuthProvider } from '../src/contexts/AuthContext.tsx';
import { ProductDetailModal } from '../src/components/ProductDetailModal.tsx';
import { TrendingNowSection } from '../src/components/TrendingNowSection.tsx';
import { CompareModal } from '../src/components/CompareModal.tsx';
import { OrderSampleModal } from '../src/components/OrderSampleModal.tsx';
import { RankBoard } from '../src/components/RankBoard.tsx';
import { BrandPage } from '../src/components/BrandPage.tsx';
import { PartnerWithZawq } from '../src/components/PartnerWithZawq.tsx';
import { AddProductModal } from '../src/admin/AddProductModal.tsx';
import { AdminDashboard } from '../src/admin/AdminDashboard.tsx';
import { FirebaseSyncModal } from '../src/admin/FirebaseSyncModal.tsx';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'test-product-1',
    name: 'Test Barrier Serum',
    brand: 'Test Brand',
    category: 'Skincare',
    skinTypes: ['Sensitive'],
    size: '30ml',
    sampleSize: null,
    priceEgp: 900,
    samplePriceEgp: 65,
    rating: null,
    reviewsCount: null,
    imageUrl: '',
    galleryUrls: [],
    isVegan: false,
    isCrueltyFree: false,
    inStock: null,
    availabilityStatus: 'unavailable',
    storesCount: null,
    description: 'Barrier-supporting serum.',
    benefits: [],
    ingredients: [],
    ...overrides,
  };
}

const GUEST_USER: UserProfile = {
  name: 'Guest Visitor',
  email: '',
  points: 0,
  isGuest: true,
  joinedDate: '',
  redeemedVouchers: [],
};

describe('Phase 1.7D — Product Data Integrity & Honest Merchant UI', () => {
  it('Test 1: Placeholder URLs (/placeholder, placehold.co, example.com) are rejected and render zero Buy CTAs', () => {
    const badUrls = [
      'https://amazon.eg/dp/placeholder',
      'https://www.amazon.eg/dp/placeholder',
      'https://placehold.co/600x600',
      'https://example.com/product',
      'http://amazon.eg/dp/B012345678',
    ];

    for (const url of badUrls) {
      assert.equal(sanitizeMerchantUrl(url), undefined, `Expected merchant URL rejected: ${url}`);
      assert.equal(isVerifiedAffiliateUrl({ amazonUrl: url, affiliateVerified: true }), false);
    }

    assert.equal(sanitizeImageUrl('https://placehold.co/600x600?text=No+Image'), '');
    assert.equal(sanitizeImageUrl('https://example.com/img.jpg'), '');

    const pollutedProduct = sanitizeAppProduct(
      makeProduct({
        amazonUrl: 'https://amazon.eg/dp/placeholder',
        imageUrl: 'https://placehold.co/600x600',
      })
    );
    assert.equal(pollutedProduct.amazonUrl, undefined);
    assert.equal(pollutedProduct.imageUrl, '');

    const html = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product: pollutedProduct,
        status: 'unranked',
        isOpen: true,
        onClose: () => {},
        onToggleWishlist: () => {},
        language: 'en',
        theme: 'light',
      })
    );

    assert.ok(html.includes('Verified store link unavailable'));
    assert.equal(html.includes('<a '), false, 'Expected zero clickable <a> links when merchant URL is missing');
    assert.equal(html.includes('placehold.co'), false);
    assert.equal(html.includes('dp/placeholder'), false);
  });

  it('Test 2: Amazon /s?k= search URLs and INITIAL_PRODUCTS search links are rejected with zero Buy CTAs', () => {
    const searchUrls = [
      'https://www.amazon.eg/s?k=La+Roche+Posay+Effaclar',
      'https://amazon.eg/gp/search?keywords=serum',
      'https://www.noon.com/egypt-en/search?q=niacinamide',
    ];

    for (const url of searchUrls) {
      assert.equal(classifyMerchantUrl(url), 'search_url', `Expected search_url for ${url}`);
      assert.equal(sanitizeMerchantUrl(url), undefined);
      assert.equal(isVerifiedAffiliateUrl({ amazonUrl: url, affiliateVerified: true }), false);
    }

    // All 10 INITIAL_PRODUCTS must have zero search URLs
    for (const initProd of INITIAL_PRODUCTS) {
      assert.equal(initProd.amazonUrl, undefined, `${initProd.id} must not carry search URL`);
    }

    // Even if a stale cached object passes a /s?k= URL directly into ProductDetailModal, no CTA renders
    const staleCachedProduct = makeProduct({
      id: 'stale-search',
      amazonUrl: 'https://www.amazon.eg/s?k=test+serum',
    });

    const html = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product: staleCachedProduct,
        status: 'unranked',
        isOpen: true,
        onClose: () => {},
        onToggleWishlist: () => {},
        language: 'en',
        theme: 'light',
      })
    );

    assert.equal(html.includes('/s?k='), false);
    assert.equal(html.includes('<a '), false);
    assert.ok(html.includes('Verified store link unavailable'));
  });

  it('Test 3: Fabricated ASIN/dummy URLs (B08XYZ, noon.com/egypt-en/serum, drdaoud.com/product) are rejected everywhere', () => {
    const dummyUrls = [
      'https://www.amazon.eg/dp/B08XYZ',
      'https://www.noon.com/egypt-en/serum',
      'https://www.drdaoud.com/product',
      'https://example.org/serum',
      'https://www.amazon.eg/dp/fake123',
    ];

    for (const url of dummyUrls) {
      assert.equal(classifyMerchantUrl(url), 'dummy', `Expected dummy classification for ${url}`);
      assert.equal(sanitizeMerchantUrl(url), undefined);
    }

    const mappedFromFirestore = mapDocToProduct('doc-dummy', {
      name: 'Dummy URL Product',
      brand: 'Test Brand',
      category: 'Skincare',
      amazonUrl: 'https://www.amazon.eg/dp/B08XYZ',
      imageUrl: 'https://placehold.co/400x400',
    });
    assert.equal(mappedFromFirestore.amazonUrl, undefined);
    assert.equal(mappedFromFirestore.imageUrl, '');

    const added = zawqStore.addProduct({
      name: 'Dummy Store Add Test',
      brand: 'Test Brand',
      category: 'Skincare',
      amazonUrl: 'https://www.amazon.eg/dp/B08XYZ',
      imageUrl: 'https://placehold.co/400x400',
    });
    assert.equal(added.amazonUrl, undefined);
    assert.equal(added.imageUrl, '');
    zawqStore.deleteProduct(added.id);
  });

  it('Test 4: Server (buildTrustedCatalogFromSources) and client (convertRawJsonToAppProducts) produce identical sanitized catalog fields', () => {
    const rawJsonPath = path.resolve(
      process.cwd(),
      'public/assets/aistudio/products_images_real_updated_final_c05f38d7.json'
    );
    const rawRecords = JSON.parse(fs.readFileSync(rawJsonPath, 'utf8'));

    const clientProducts = convertRawJsonToAppProducts(rawRecords);
    const serverCatalog = buildTrustedCatalogFromSources(INITIAL_PRODUCTS, rawRecords);

    // Server uses shared buildTrustedCatalogFromSources helper directly
    const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    assert.ok(serverSource.includes('buildTrustedCatalogFromSources'));
    assert.equal(serverSource.includes("sampleSize: '2ml-5ml'"), false);
    assert.equal(serverSource.includes('affiliate_amazon'), false);

    // All 109 converted JSON items must have sanitized URLs matching mapRawCatalogRecordToAppProduct
    assert.equal(clientProducts.length, 109);
    const serverById = new Map(serverCatalog.map((p) => [p.id, p]));

    for (let i = 0; i < rawRecords.length; i++) {
      const clientItem = clientProducts[i];
      const serverEquivalent = mapRawCatalogRecordToAppProduct(rawRecords[i], i);

      assert.deepEqual(clientItem, serverEquivalent);
      assert.equal(clientItem.amazonUrl, undefined);
      assert.equal(clientItem.imageUrl.includes('placehold.co'), false);

      // Every canonical JSON ID exists in server catalog
      const serverItem = serverById.get(clientItem.id);
      assert.ok(serverItem, `Missing canonical ID ${clientItem.id} in server catalog`);
      assert.equal(serverItem.sampleSize, null);
      assert.equal(serverItem.amazonUrl, undefined);
      assert.deepEqual(serverItem.skinTypes, clientItem.skinTypes);
    }
  });

  it('Test 5: Server and client catalog conversion never invent synthetic sampleSize 2ml-5ml', () => {
    const sampleWithPriceOnly = {
      brand_name: 'COSRX',
      product_name: 'Sample Tier Check Essence',
      category: 'Skincare',
      size: '100ml',
      full_price_egp: 950,
      sample_price_egp: 55,
      affiliate_amazon: 'https://amazon.eg/dp/placeholder',
    };

    const mapped = mapRawCatalogRecordToAppProduct(sampleWithPriceOnly, 0);
    assert.equal(mapped.sampleSize, null);
    assert.equal(mapped.samplePriceEgp, 55);
    assert.equal(mapped.amazonUrl, undefined);

    const clientAll = convertRawJsonToAppProducts();
    for (const p of clientAll) {
      assert.notEqual(p.sampleSize, '2ml-5ml');
      assert.equal(p.sampleSize, null);
    }
  });

  it('Test 6: Missing ratings and reviews never display 0, 4.8, 4.9, (0), or "0 reviews"', () => {
    const unratedProduct = makeProduct({
      id: 'unrated-1',
      name: 'Unrated Honest Serum',
      rating: null,
      reviewsCount: null,
      sampleSize: null,
      samplePriceEgp: 70,
      priceEgp: 980,
    });

    assert.equal(hasVerifiedRating(unratedProduct), false);
    assert.equal(hasVerifiedReviewsCount(unratedProduct), false);

    const detailHtml = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product: unratedProduct,
        status: 'unranked',
        isOpen: true,
        onClose: () => {},
        onToggleWishlist: () => {},
        language: 'en',
        theme: 'light',
      })
    );
    assert.equal(detailHtml.includes('Reviews (0)'), false);
    assert.equal(detailHtml.includes('4.8'), false);
    assert.equal(detailHtml.includes('4.9'), false);
    assert.ok(detailHtml.includes('Rating unavailable'));

    const trendingHtml = renderToStaticMarkup(
      React.createElement(TrendingNowSection, {
        products: [unratedProduct],
        userRanks: {},
        onOpenProductDetail: () => {},
        language: 'en',
        theme: 'light',
      })
    );
    assert.equal(trendingHtml.includes('0 reviews'), false);
    assert.ok(trendingHtml.includes('Reviews unavailable'));

    const compareHtml = renderToStaticMarkup(
      React.createElement(CompareModal, {
        isOpen: true,
        onClose: () => {},
        selectedProducts: [unratedProduct, makeProduct({ id: 'unrated-2', name: 'Second Unrated Cream' })],
        allProducts: [unratedProduct],
        onSelectProductAt: () => {},
        onAddProduct: () => {},
        onRemoveProductAt: () => {},
        onToggleWishlist: () => {},
        userRanks: {},
        language: 'en',
        theme: 'light',
      })
    );
    assert.ok(compareHtml.includes('Rating unavailable'));
    assert.equal(compareHtml.includes('(0)'), false);

    const rankBoardHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(RankBoard, {
          products: [unratedProduct],
          userRanks: {},
          onUpdateRank: () => {},
          onOpenSourcesModal: () => {},
          onOpenProductDetail: () => {},
          onNavigateToLibrary: () => {},
          onOpenShareModal: () => {},
          language: 'en',
          theme: 'light',
        })
      )
    );
    assert.equal(rankBoardHtml.includes('★ — (0)'), false);
    assert.equal(rankBoardHtml.includes('(0)'), false);
  });

  it('Test 7: samplePriceEgp > 0 does not imply sample availability or invent 2ml size', () => {
    const pricedSampleOnly = makeProduct({
      id: 'sample-priced-unverified',
      name: 'Snail Mucin Sample Reference',
      priceEgp: 1100,
      samplePriceEgp: 65,
      sampleSize: null,
      inStock: null,
      availabilityStatus: 'unavailable',
    });

    const detailHtml = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product: pricedSampleOnly,
        status: 'unranked',
        isOpen: true,
        onClose: () => {},
        onToggleWishlist: () => {},
        language: 'en',
        theme: 'light',
      })
    );
    assert.ok(detailHtml.includes('Indicative sample price: 65 EGP'));
    assert.ok(detailHtml.includes('sample availability unverified'));
    assert.equal(detailHtml.includes('(2ml)'), false);

    const orderSampleHtml = renderToStaticMarkup(
      React.createElement(OrderSampleModal, {
        isOpen: true,
        onClose: () => {},
        productsToSample: [pricedSampleOnly],
        userProfile: GUEST_USER,
        language: 'en',
        theme: 'light',
      })
    );
    assert.ok(orderSampleHtml.includes('Sample size unverified'));
    assert.equal(orderSampleHtml.includes('(2ml - 5ml)'), false);
  });

  it('Test 8: Unverified stock (including inStock: true without sourceSeller) never renders "Verified in Egypt" or Cairo store counts', () => {
    const unsourcedInStock = makeProduct({
      id: 'unsourced-stock',
      inStock: true,
      availabilityStatus: 'in_stock',
      sourceSeller: undefined,
      storesCount: 4,
    });
    assert.equal(hasVerifiedStockSource(unsourcedInStock), false);

    const htmlUnsourced = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product: unsourcedInStock,
        status: 'unranked',
        isOpen: true,
        onClose: () => {},
        onToggleWishlist: () => {},
        language: 'en',
        theme: 'light',
      })
    );
    assert.equal(htmlUnsourced.includes('Verified in Egypt'), false);
    assert.equal(htmlUnsourced.includes('verified stores in Cairo'), false);
    assert.ok(htmlUnsourced.includes('Availability unverified'));
    assert.ok(htmlUnsourced.includes('Store availability unverified'));

    const verifiedSourced = makeProduct({
      id: 'verified-stock',
      inStock: true,
      availabilityStatus: 'in_stock',
      sourceSeller: 'Cairo Derm Dispensary',
    });
    assert.equal(hasVerifiedStockSource(verifiedSourced), true);
  });

  it('Test 9: AddProductModal disables unsupported fields cleanly, contains zero fake defaults, and rejects bad URLs', () => {
    const modalHtml = renderToStaticMarkup(
      React.createElement(AddProductModal, {
        isOpen: true,
        onClose: () => {},
        onProductAdded: () => {},
      })
    );

    assert.equal(modalHtml.includes('dp/B08XYZ'), false);
    assert.equal(modalHtml.includes('noon.com/egypt-en/serum'), false);
    assert.equal(modalHtml.includes('drdaoud.com/product'), false);
    assert.ok(modalHtml.includes('Unsupported in current catalog schema'));
    assert.ok(modalHtml.includes('Multi-tier sample pricing unavailable'));
    assert.ok(modalHtml.includes('disabled=""'));

    const addModalSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/admin/AddProductModal.tsx'),
      'utf8'
    );
    assert.ok(addModalSource.includes('classifyMerchantUrl'));
    assert.equal(addModalSource.includes("sample2ml ? '2ml' : '5ml'"), false);
  });

  it('Test 10: Rendered components and admin views exclude all prohibited unverified commercial claims', () => {
    const product = makeProduct({
      id: 'verified-item',
      name: 'Honest Serum',
      brand: 'The Ordinary',
      priceEgp: 750,
      samplePriceEgp: 60,
    });

    const detailHtml = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product,
        status: 'unranked',
        isOpen: true,
        onClose: () => {},
        onToggleWishlist: () => {},
        language: 'en',
        theme: 'light',
      })
    );
    assert.equal(detailHtml.includes('next-day Prime'), false);

    const brandHtml = renderToStaticMarkup(
      React.createElement(BrandPage, {
        brandName: 'The Ordinary',
        products: [product],
        userRanks: {},
        onBack: () => {},
        onOpenQuickAction: () => {},
        onCardClick: () => {},
        language: 'en',
        theme: 'light',
      })
    );
    assert.equal(brandHtml.includes('Official Egyptian Stockist'), false);
    assert.ok(brandHtml.includes('Brand Catalog'));

    const partnerHtml = renderToStaticMarkup(
      React.createElement(PartnerWithZawq, {
        language: 'en',
        theme: 'light',
        onNavigateHome: () => {},
      })
    );
    assert.equal(partnerHtml.includes('Partnerships Director in Cairo will reach out within 24 hours'), false);

    const syncHtml = renderToStaticMarkup(
      React.createElement(FirebaseSyncModal, {
        isOpen: true,
        onClose: () => {},
        onSuccess: () => {},
      })
    );
    assert.equal(syncHtml.includes('Affiliate Links'), false);
    assert.equal(syncHtml.includes('Real Sample Prices'), false);
    assert.ok(syncHtml.includes('Merchant Links Pending'));

    const adminDashboardSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/admin/AdminDashboard.tsx'),
      'utf8'
    );
    assert.ok(adminDashboardSource.includes('isVerifiedAffiliateUrl'));
    assert.ok(adminDashboardSource.includes("showToast('No verified merchant link — copied catalog link')"));

    const adminHtml = renderToStaticMarkup(
      React.createElement(AdminDashboard, {
        onLogout: () => {},
        onExitToStore: () => {},
      })
    );
    assert.ok(adminHtml.includes('Products in Catalog'));
    assert.ok(adminHtml.includes('Zawq'));
  });
});
