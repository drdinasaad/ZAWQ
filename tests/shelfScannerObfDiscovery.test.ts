import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { GoogleGenAI } from '@google/genai';

import { createApp } from '../server';
import {
  buildObfTextSearchQuery,
  createScanObfDiscoveryContext,
  discoverExternalProductWithObf,
  OpenBeautyFactsCache,
  OpenBeautyFactsSearchCache,
  sanitizeExternalObfImageUrl,
  searchOpenBeautyFactsProductsByName,
} from '../server/services/openBeautyFactsService';
import {
  BathroomShelfScanner,
  normalizeShelfScanResult,
  sanitizeClientExternalObfUrl,
  sanitizeClientExternalWebUrl,
} from '../src/components/BathroomShelfScanner';
import { promoteGenericNameWithVariant } from '../server/services/shelfScanAi';
import {
  createGeminiWebSearchRunner,
  sanitizeExternalWebUrl,
  WebProductSearchCache,
  WebProductSearchRunner,
} from '../server/services/webProductSearchService';
import {
  extractConcentrationTokens,
  findStrictCatalogMatch,
  verifyObfCandidateAgainstDetectedItem,
} from '../src/shared/catalogMatcher';
import { INITIAL_PRODUCTS } from '../src/data/products';
import { zawqStore } from '../src/services/store';
import type { Product } from '../src/types';

const PNG_MAGIC = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

function createVerifier() {
  return async (token: string): Promise<DecodedIdToken> => {
    const uid = token.split('.')[1] || 'obf-shelf-user-1';
    return {
      uid,
      email: `${uid}@example.com`,
      email_verified: true,
      aud: 'demo-zawq-ci-nonprod',
      auth_time: 1700000000,
      exp: 1900000000,
      iat: 1700000000,
      iss: 'https://securetoken.google.com/demo-zawq-ci-nonprod',
      sub: uid,
      firebase: { identities: {}, sign_in_provider: 'password' },
    };
  };
}

async function withServer(
  expressApp: express.Express,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const srv = await new Promise<ReturnType<express.Express['listen']>>((resolve) => {
    const s = expressApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = srv.address();
    assert.ok(addr && typeof addr === 'object');
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      srv.close((err) => (err ? reject(err) : resolve()));
      if (typeof (srv as { closeAllConnections?: () => void }).closeAllConnections === 'function') {
        (srv as { closeAllConnections: () => void }).closeAllConnections();
      }
    });
  }
}

function makeMockGemini(payload: unknown): GoogleGenAI {
  return {
    models: {
      generateContent: async () => ({
        text: JSON.stringify(payload),
      }),
    },
  } as unknown as GoogleGenAI;
}

function makeScanBody(language: 'en' | 'ar' = 'en') {
  return JSON.stringify({
    imageBase64: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
    mimeType: 'image/png',
    language,
  });
}

describe('Bathroom Shelf Scanner — External Product Discovery via Open Beauty Facts', () => {
  it('Tests 1–6: Strict ZAWQ catalog matching gates OBF lookup (exact skips OBF; brand-only/variant/size/low-conf/duplicate stay unmatched & respect confidence)', async () => {
    // Catalog tests (1–6)
    const duplicateCatalog: Product[] = [
      ...INITIAL_PRODUCTS,
      { ...INITIAL_PRODUCTS[0], id: 'dup-hydrator-a', name: 'Hydro Silk Gel', brand: 'AquaLab', size: '50ml' },
      { ...INITIAL_PRODUCTS[0], id: 'dup-hydrator-b', name: 'Hydro Silk Gel', brand: 'AquaLab', size: '50ml' },
    ];

    // 6. Ambiguous catalog duplicate never guesses
    assert.equal(
      findStrictCatalogMatch({ name: 'Hydro Silk Gel', brand: 'AquaLab', size: '50ml' }, duplicateCatalog),
      undefined
    );

    let obfFetchCalls = 0;
    const obfFetch = (async (input: RequestInfo | URL) => {
      obfFetchCalls += 1;
      const url = String(input);
      if (url.includes('/cgi/search.pl')) {
        return new Response(JSON.stringify({ count: 0, products: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: 'failure' }), { status: 404 });
    }) as typeof fetch;

    const firstProd = INITIAL_PRODUCTS[0];
    // 1. Exact catalog match returns catalog_match and does NOT call OBF
    const appExact = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: makeMockGemini({
        analysisStatus: 'MATCHES_FOUND',
        detectedItems: [
          {
            name: firstProd.name,
            brand: firstProd.brand,
            category: firstProd.category,
            size: firstProd.size,
            confidenceScore: 0.94,
          },
        ],
        routineGaps: [],
        diagnosisSummary: 'Catalog product detected.',
        recommendedProductIds: [firstProd.id],
      }),
      obfFetchImpl: obfFetch,
      obfCache: new OpenBeautyFactsCache(),
      obfSearchCache: new OpenBeautyFactsSearchCache(),
    });

    await withServer(appExact, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.cat1.jwt' },
        body: makeScanBody('en'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.detectedItems[0].matchType, 'catalog_match');
      assert.equal(body.detectedItems[0].inCatalog, true);
      assert.equal(body.detectedItems[0].externalDiscovery, undefined);
      assert.equal(obfFetchCalls, 0);
    });

    // 2–5: Same-brand different product, variant mismatch (B5+ vs B5, 5% vs 10%), size mismatch (50ml vs 30ml), and confidence 0.59
    obfFetchCalls = 0;
    const appNonCatalogCases = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: makeMockGemini({
        analysisStatus: 'PARTIAL_MATCHES',
        detectedItems: [
          // 2. Same brand, different product + poisoned catalog hint
          {
            name: 'Glycolic Acid 7% Exfoliating Toner',
            brand: 'The Ordinary',
            category: 'Skincare',
            confidenceScore: 0.9,
            matchedProductId: firstProd.id,
          },
          // 3. Variant mismatch (B5+ vs B5 or 5% vs 10%)
          {
            name: 'Cicaplast Baume',
            variant: 'B5+',
            brand: 'La Roche-Posay',
            category: 'Skincare',
            confidenceScore: 0.88,
          },
          // 4. Size mismatch (50ml vs catalog 30ml)
          {
            name: firstProd.name,
            brand: firstProd.brand,
            size: '50ml',
            category: firstProd.category,
            confidenceScore: 0.91,
          },
          // 5. Low confidence 0.59 -> rejected completely (never matches catalog and never triggers OBF)
          {
            name: 'Blurry Bottle Zero OBF',
            brand: 'MysteryBrand',
            category: 'Skincare',
            confidenceScore: 0.59,
          },
        ],
        additionalUnidentifiedCount: 0,
        routineGaps: [],
        diagnosisSummary: 'Mixed scan.',
        recommendedProductIds: [],
      }),
      obfFetchImpl: obfFetch,
      obfCache: new OpenBeautyFactsCache(),
      obfSearchCache: new OpenBeautyFactsSearchCache(),
    });

    await withServer(appNonCatalogCases, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.cat2.jwt' },
        body: makeScanBody('en'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.analysisStatus, 'PARTIAL_MATCHES');
      assert.equal(body.detectedItems.length, 3);
      assert.equal(body.unidentifiedCount, 1);
      for (const item of body.detectedItems) {
        assert.equal(item.inCatalog, false);
        assert.equal(item.matchedProductId, undefined);
      }
      // Exactly 3 OBF search calls (items 2, 3, 4); item 5 (0.59 confidence) never triggered OBF
      assert.equal(obfFetchCalls, 3);
    });
  });

  it('Tests 7–11: OBF barcode lookup, invalid barcode fallback, not-found fallback, wrong-barcode rejection fallback, and clean name-search match', async () => {
    assert.equal(
      buildObfTextSearchQuery({ name: 'Niacinamide 10% + Zinc 1% 30ml', brand: 'The Ordinary' }),
      'The Ordinary Niacinamide 10 Zinc'
    );

    const requestedUrls: string[] = [];
    const obfFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);

      // Test 7: valid GTIN 0769915195712 -> exact OBF match
      if (url.includes('/api/v3/product/0769915195712.json')) {
        return new Response(
          JSON.stringify({
            status: 'success',
            code: '0769915195712',
            product: {
              code: '0769915195712',
              product_name_en: 'Glycolic Acid 7% Toning Solution',
              brands: 'The Ordinary',
              quantity: '240 ml',
              categories: 'Skincare, Toners',
              ingredients_text_en: 'Aqua (Water), Glycolic Acid, Rosa Damascena Flower Water',
              image_front_url: 'https://images.openbeautyfacts.org/images/products/076/991/519/5712/front_en.jpg',
              url: 'https://world.openbeautyfacts.org/product/0769915195712',
            },
          }),
          { status: 200 }
        );
      }

      // Test 9: barcode 4006381333931 -> 404 not found -> fallback to name search
      if (url.includes('/api/v3/product/4006381333931.json')) {
        return new Response('Not found', { status: 404 });
      }

      // Test 10: wrong barcode 3337875597388 returns conflicting brand -> rejected -> fallback to name search
      if (url.includes('/api/v3/product/3337875597388.json')) {
        return new Response(
          JSON.stringify({
            status: 'success',
            code: '3337875597388',
            product: {
              code: '3337875597388',
              product_name_en: 'Unrelated Shampoo',
              brands: 'Different Brand Co',
              quantity: '400 ml',
            },
          }),
          { status: 200 }
        );
      }

      // Name searches
      if (url.includes('/cgi/search.pl')) {
        const searchParams = new URL(url).searchParams;
        const terms = (searchParams.get('search_terms') || '').toLowerCase();
        if (terms.includes('azelaic')) {
          return new Response(
            JSON.stringify({
              count: 1,
              products: [
                {
                  code: '0769915190380',
                  product_name_en: 'Azelaic Acid Suspension 10%',
                  brands: 'The Ordinary',
                  quantity: '30 ml',
                  categories: 'Serums',
                  ingredients_text_en: 'Aqua, Isodecyl Neopentanoate, Azelaic Acid',
                  image_front_url: 'https://images.openbeautyfacts.org/images/products/076/991/519/0380/front.jpg',
                  url: 'https://world.openbeautyfacts.org/product/0769915190380',
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (terms.includes('hydrabio')) {
          return new Response(
            JSON.stringify({
              count: 1,
              products: [
                {
                  code: '3401399373640',
                  product_name_en: 'Hydrabio Serum Moisturising Concentrate',
                  brands: 'Bioderma',
                  quantity: '40 ml',
                  categories: 'Moisturizers',
                  url: 'https://world.openbeautyfacts.org/product/3401399373640',
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (terms.includes('caffeine')) {
          return new Response(
            JSON.stringify({
              count: 1,
              products: [
                {
                  code: '0769915190670',
                  product_name_en: 'Caffeine Solution 5% + EGCG',
                  brands: 'The Ordinary',
                  quantity: '30 ml',
                  categories: 'Eye care',
                  url: 'https://world.openbeautyfacts.org/product/0769915190670',
                },
              ],
            }),
            { status: 200 }
          );
        }
      }

      return new Response(JSON.stringify({ count: 0, products: [] }), { status: 200 });
    }) as typeof fetch;

    const app = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: makeMockGemini({
        analysisStatus: 'MATCHES_FOUND',
        detectedItems: [
          // Item 0 (Test 7): Valid barcode -> OBF barcode match
          {
            name: 'Glycolic Acid 7% Toning Solution',
            brand: 'The Ordinary',
            category: 'Skincare',
            size: '240ml',
            barcode: '0769-9151-95712',
            confidenceScore: 0.93,
          },
          // Item 1 (Test 8): Invalid barcode -> name search fallback
          {
            name: 'Azelaic Acid Suspension 10%',
            brand: 'The Ordinary',
            category: 'Skincare',
            barcode: '1234567890123',
            confidenceScore: 0.9,
          },
          // Item 2 (Test 9): Valid barcode not in OBF -> name search fallback
          {
            name: 'Hydrabio Serum Moisturising Concentrate',
            brand: 'Bioderma',
            category: 'Skincare',
            size: '40ml',
            barcode: '4006381333931',
            confidenceScore: 0.89,
          },
          // Item 3 (Test 10): Valid barcode returns wrong product -> rejected & falls back to name search
          {
            name: 'Caffeine Solution 5% + EGCG',
            brand: 'The Ordinary',
            category: 'Skincare',
            size: '30ml',
            barcode: '3337875597388',
            confidenceScore: 0.91,
          },
        ],
        routineGaps: [],
        diagnosisSummary: 'All external products discovered cleanly.',
        recommendedProductIds: [],
      }),
      obfFetchImpl: obfFetch,
      obfCache: new OpenBeautyFactsCache(),
      obfSearchCache: new OpenBeautyFactsSearchCache(),
    });

    await withServer(app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.obf7to11.jwt' },
        body: makeScanBody('en'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.analysisStatus, 'MATCHES_FOUND');
      assert.equal(body.detectedItems.length, 4);

      // Test 7
      assert.equal(body.detectedItems[0].matchType, 'external_match');
      assert.equal(body.detectedItems[0].inCatalog, false);
      assert.equal(body.detectedItems[0].externalDiscovery.lookupMethod, 'barcode');
      assert.equal(body.detectedItems[0].externalDiscovery.selectedMatch.barcode, '0769915195712');

      // Test 8: invalid barcode skipped barcode endpoint & resolved via name search
      assert.equal(body.detectedItems[1].matchType, 'external_match');
      assert.equal(body.detectedItems[1].externalDiscovery.lookupMethod, 'name_search');
      assert.equal(requestedUrls.some((u) => u.includes('1234567890123')), false);

      // Test 9: 404 barcode fell back to name search
      assert.equal(body.detectedItems[2].matchType, 'external_match');
      assert.equal(body.detectedItems[2].externalDiscovery.lookupMethod, 'barcode_then_name_search');
      assert.equal(body.detectedItems[2].externalDiscovery.selectedMatch.barcode, '3401399373640');

      // Test 10: mismatched barcode record rejected -> fell back to name search for Caffeine Solution
      assert.equal(body.detectedItems[3].matchType, 'external_match');
      assert.equal(body.detectedItems[3].externalDiscovery.lookupMethod, 'barcode_then_name_search');
      assert.equal(body.detectedItems[3].externalDiscovery.selectedMatch.productName, 'Caffeine Solution 5% + EGCG');
    });
  });

  it('Tests 12–17: Rejects wrong brand/concentration/variant/unsafe images; handles incomplete & ambiguous OBF records without auto-confirming', async () => {
    // Tests 12 & 13: direct verifier rules
    assert.deepEqual(extractConcentrationTokens('Niacinamide 10% + Zinc 1%'), ['1%', '10%']);
    assert.equal(
      verifyObfCandidateAgainstDetectedItem(
        { name: 'Lipikar Balm', brand: 'La Roche-Posay' },
        { productName: 'Lipikar Balm', brand: 'SomeOtherBrand' },
        { matchedVia: 'name_search' }
      ).verdict,
      'rejected'
    );
    assert.equal(
      verifyObfCandidateAgainstDetectedItem(
        { name: 'Niacinamide 10% + Zinc 1%', brand: 'The Ordinary' },
        { productName: 'Niacinamide 5% + Zinc 1%', brand: 'The Ordinary' },
        { matchedVia: 'name_search' }
      ).verdict,
      'rejected'
    );
    assert.equal(
      verifyObfCandidateAgainstDetectedItem(
        { name: 'Cicaplast Baume', variant: 'B5+', brand: 'La Roche-Posay' },
        { productName: 'Cicaplast Baume B5', brand: 'La Roche-Posay' },
        { matchedVia: 'name_search' }
      ).verdict,
      'rejected'
    );

    // Tests 14 & 15: Only official HTTPS openbeautyfacts.org image URLs allowed
    assert.equal(sanitizeExternalObfImageUrl('http://images.openbeautyfacts.org/x.jpg'), null);
    assert.equal(sanitizeExternalObfImageUrl('https://evil.example.com/photo.jpg'), null);
    assert.equal(sanitizeExternalObfImageUrl('data:image/png;base64,AAAA'), null);
    assert.equal(sanitizeExternalObfImageUrl('/assets/images/local.jpg'), null);
    assert.equal(
      sanitizeExternalObfImageUrl('https://images.openbeautyfacts.org/images/products/1/front.jpg'),
      'https://images.openbeautyfacts.org/images/products/1/front.jpg'
    );
    assert.equal(sanitizeClientExternalObfUrl('https://attacker.com/x.jpg'), null);

    // Search returning:
    // - one mismatched concentration item (5% instead of 10%) -> rejected
    // - two valid ambiguous candidates -> returns external_candidate (NEVER auto-confirmed!)
    // - incomplete item missing image, ingredients, quantity -> null / [] safely handled
    const ctx = createScanObfDiscoveryContext({
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            count: 3,
            products: [
              {
                code: '1111111111111',
                product_name_en: 'Hydra Serum 5%',
                brands: 'GlowLab',
                image_front_url: 'https://evil.example.com/untrusted.jpg',
              },
              {
                code: '2222222222222',
                product_name_en: 'Hydra Serum Rich',
                brands: 'GlowLab',
                image_front_url: 'http://images.openbeautyfacts.org/insecure.jpg',
              },
              {
                code: '3333333333333',
                product_name_en: 'Hydra Serum Light',
                brands: 'GlowLab',
                image_front_url: 'https://images.openbeautyfacts.org/images/products/3/front.jpg',
                quantity: '30 ml',
              },
            ],
          }),
          { status: 200 }
        )) as typeof fetch,
    });

    // Test 17 + 14 + 15 + 16 together
    const ambiguous = await discoverExternalProductWithObf(
      { name: 'Hydra Serum 10%', brand: 'GlowLab' },
      ctx
    );
    assert.equal(ambiguous.matchType, 'external_candidate');
    assert.equal(ambiguous.externalDiscovery.status, 'ambiguous_candidates');
    assert.equal(ambiguous.externalDiscovery.selectedMatch, undefined);
    const cands = ambiguous.externalDiscovery.candidates || [];
    assert.equal(cands.length, 2);
    // Unsafe http:// URL was stripped to null; incompleteFields recorded cleanly
    const richCand = cands.find((c) => c.productName === 'Hydra Serum Rich')!;
    assert.equal(richCand.imageUrl, null);
    assert.ok(richCand.incompleteFields.includes('imageUrl'));
    assert.ok(richCand.incompleteFields.includes('ingredients'));
    assert.ok(richCand.incompleteFields.includes('quantity'));

    // Single partial barcode match with missing concentration/size stays external_candidate (never auto-confirmed)
    const partialCtx = createScanObfDiscoveryContext({
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            code: '0769915190311',
            product: {
              code: '0769915190311',
              product_name_en: 'Niacinamide Serum',
              brands: 'The Ordinary',
            },
          }),
          { status: 200 }
        )) as typeof fetch,
    });
    const partialRes = await discoverExternalProductWithObf(
      {
        name: 'Niacinamide 10% + Zinc 1%',
        brand: 'The Ordinary',
        normalizedBarcode: '0769915190311',
      },
      partialCtx
    );
    assert.equal(partialRes.matchType, 'external_candidate');
    assert.equal(partialRes.externalDiscovery.status, 'ambiguous_candidates');
  });

  it('Tests 18–20: Gracefully isolates OBF timeout/429 rate-limit, deduplicates identical scan lookups, and NEVER mutates ZAWQ catalog', async () => {
    const storeBeforeIds = zawqStore.getProducts().map((p) => p.id);

    // Test 18A: HTTP 429 from OBF -> zero retries, scan still returns HTTP 200 with recognized_not_in_catalog, and skips remaining items in scan
    let obfCallsOn429 = 0;
    const app429 = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: makeMockGemini({
        analysisStatus: 'MATCHES_FOUND',
        detectedItems: [
          { name: 'Foreign Essence One', brand: 'IndieBrandA', category: 'Skincare', confidenceScore: 0.9 },
          { name: 'Foreign Essence Two', brand: 'IndieBrandB', category: 'Skincare', confidenceScore: 0.88 },
        ],
        routineGaps: [],
        diagnosisSummary: 'Detected two non-catalog items.',
        recommendedProductIds: [],
      }),
      obfFetchImpl: (async () => {
        obfCallsOn429 += 1;
        return new Response('Too Many Requests', { status: 429, headers: { 'retry-after': '60' } });
      }) as typeof fetch,
      obfCache: new OpenBeautyFactsCache(),
      obfSearchCache: new OpenBeautyFactsSearchCache(),
    });

    await withServer(app429, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.obf429.jwt' },
        body: makeScanBody('en'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.analysisStatus, 'MATCHES_FOUND');
      assert.equal(body.detectedItems.length, 2);
      assert.equal(body.detectedItems[0].matchType, 'recognized_not_in_catalog');
      assert.equal(body.detectedItems[1].matchType, 'recognized_not_in_catalog');
      assert.equal(body.detectedItems[0].externalDiscovery.status, 'error_fallback');
      // Only 1 upstream request made; second item saw ctx.rateLimited = true and aborted cleanly
      assert.equal(obfCallsOn429, 1);
    });

    // Test 18B: OBF timeout -> scan still returns HTTP 200 cleanly
    const appObfTimeout = createApp({
      verifyIdToken: createVerifier(),
      obfTimeoutMs: 20,
      geminiClient: makeMockGemini({
        analysisStatus: 'MATCHES_FOUND',
        detectedItems: [
          { name: 'Slow Lookup Balm', brand: 'IndieBrandC', category: 'Skincare', confidenceScore: 0.9 },
        ],
        routineGaps: [],
        diagnosisSummary: 'Recognized item.',
        recommendedProductIds: [],
      }),
      obfFetchImpl: ((_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const e = new Error('Aborted');
            e.name = 'AbortError';
            reject(e);
          });
        })) as typeof fetch,
      obfCache: new OpenBeautyFactsCache(),
      obfSearchCache: new OpenBeautyFactsSearchCache(),
    });

    await withServer(appObfTimeout, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.obfto.jwt' },
        body: makeScanBody('en'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.detectedItems[0].matchType, 'recognized_not_in_catalog');
      assert.equal(body.detectedItems[0].externalDiscovery.status, 'error_fallback');
    });

    // Test 19: Deduplicates identical barcode and identical query within the same scan
    let upstreamCount = 0;
    const ctxDedupe = createScanObfDiscoveryContext({
      fetchImpl: (async (url) => {
        upstreamCount += 1;
        if (String(url).includes('/api/v3/product/')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              code: '0769915195712',
              product: {
                code: '0769915195712',
                product_name_en: 'Glycolic Acid 7% Toning Solution',
                brands: 'The Ordinary',
              },
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            count: 1,
            products: [
              {
                code: '3337872413735',
                product_name_en: 'Thermal Spring Water',
                brands: 'Avene',
              },
            ],
          }),
          { status: 200 }
        );
      }) as typeof fetch,
    });

    await discoverExternalProductWithObf(
      { name: 'Glycolic Acid 7% Toning Solution', brand: 'The Ordinary', normalizedBarcode: '0769915195712' },
      ctxDedupe
    );
    await discoverExternalProductWithObf(
      { name: 'Glycolic Acid 7% Toning Solution', brand: 'The Ordinary', normalizedBarcode: '0769915195712' },
      ctxDedupe
    );
    await discoverExternalProductWithObf({ name: 'Thermal Spring Water', brand: 'Avene' }, ctxDedupe);
    await discoverExternalProductWithObf({ name: 'Thermal Spring Water', brand: 'Avene' }, ctxDedupe);
    assert.equal(upstreamCount, 2);

    // Search cache skips duplicate upstream hits as well
    const searchCache = new OpenBeautyFactsSearchCache();
    let cachedHitsCheck = 0;
    const cachedFetch = (async () => {
      cachedHitsCheck += 1;
      return new Response(JSON.stringify({ count: 0, products: [] }), { status: 200 });
    }) as typeof fetch;
    await searchOpenBeautyFactsProductsByName({ name: 'Unique Balm', brand: 'SoloLab' }, {
      fetchImpl: cachedFetch,
      searchCache,
    });
    const secondSearch = await searchOpenBeautyFactsProductsByName(
      { name: 'Unique Balm', brand: 'SoloLab' },
      { fetchImpl: cachedFetch, searchCache }
    );
    assert.equal(cachedHitsCheck, 1);
    assert.equal(secondSearch.ok && secondSearch.cached, true);

    // Test 20: Permanent catalog unchanged
    const storeAfterIds = zawqStore.getProducts().map((p) => p.id);
    assert.deepEqual(storeAfterIds, storeBeforeIds);
  });

  it('Tests 21–25: Mixed shelf, OBF-only shelf, NO_MATCHES unknown shelf, PARTIAL_MATCHES, and AR/EN SSR UI rendering', async () => {
    const trustedIds = new Set(INITIAL_PRODUCTS.map((p) => p.id));
    const catalogProd = INITIAL_PRODUCTS[0];

    // Test 22: OBF-only shelf MUST NOT normalize or render as NO_MATCHES
    const obfOnlyPayload = normalizeShelfScanResult(
      {
        analysisStatus: 'MATCHES_FOUND',
        detectedItems: [
          {
            name: 'Glycolic Acid 7% Toning Solution',
            brand: 'The Ordinary',
            category: 'Skincare',
            size: '240ml',
            confidenceScore: 0.92,
            inCatalog: false,
            matchType: 'external_match',
            externalDiscovery: {
              provider: 'open_beauty_facts',
              lookupMethod: 'barcode',
              status: 'matched',
              attribution: 'Data © Open Beauty Facts contributors (ODbL).',
              licensing: {
                dataLicense: 'ODbL',
                imageLicense: 'CC-BY-SA',
                attributionText: 'Data © Open Beauty Facts contributors (ODbL).',
                externalProductUrl: 'https://world.openbeautyfacts.org/product/0769915195712',
              },
              disclaimer: 'External record.',
              selectedMatch: {
                source: 'open_beauty_facts',
                barcode: '0769915195712',
                gtinValid: true,
                productName: 'Glycolic Acid 7% Toning Solution',
                productNameAr: 'تونر حمض الجليكوليك 7%',
                brand: 'The Ordinary',
                variant: null,
                quantity: '240 ml',
                categories: ['Skincare', 'Toners'],
                ingredients: ['Aqua', 'Glycolic Acid'],
                ingredientsTextRaw: 'Aqua, Glycolic Acid',
                imageUrl: 'https://images.openbeautyfacts.org/images/products/076/991/519/5712/front.jpg',
                imageLicense: 'CC-BY-SA',
                externalProductUrl: 'https://world.openbeautyfacts.org/product/0769915195712',
                incompleteFields: [],
                attribution: 'Data © Open Beauty Facts contributors (ODbL).',
                matchedVia: 'barcode',
              },
            },
          },
        ],
        unidentifiedCount: 0,
        routineGaps: [],
        diagnosisSummary: 'Found 1 external product via Open Beauty Facts.',
        recommendedProductIds: [],
      },
      INITIAL_PRODUCTS
    );

    assert.ok(obfOnlyPayload);
    assert.equal(obfOnlyPayload?.analysisStatus, 'MATCHES_FOUND');
    assert.equal(obfOnlyPayload?.detectedItems[0].inCatalog, false);
    assert.equal(obfOnlyPayload?.detectedItems[0].matchType, 'external_match');

    const obfOnlyEnHtml = renderToStaticMarkup(
      React.createElement(BathroomShelfScanner, {
        products: INITIAL_PRODUCTS,
        language: 'en',
        theme: 'dark',
        isAuthenticated: true,
        initialScanResult: obfOnlyPayload,
      })
    );
    assert.equal(obfOnlyEnHtml.includes('data-testid="shelf-scanner-no-matches"'), false);
    assert.ok(obfOnlyEnHtml.includes('Found in Open Beauty Facts'));
    assert.ok(obfOnlyEnHtml.includes('purchase availability is not guaranteed'));
    assert.ok(obfOnlyEnHtml.includes('referrerPolicy="no-referrer"') || obfOnlyEnHtml.includes('referrerpolicy="no-referrer"'));

    // Arabic OBF-only UI rendering
    const obfOnlyArHtml = renderToStaticMarkup(
      React.createElement(BathroomShelfScanner, {
        products: INITIAL_PRODUCTS,
        language: 'ar',
        theme: 'light',
        isAuthenticated: true,
        initialScanResult: obfOnlyPayload,
      })
    );
    assert.ok(obfOnlyArHtml.includes('موجود في Open Beauty Facts'));
    assert.ok(obfOnlyArHtml.includes('تونر حمض الجليكوليك 7%'));
    assert.ok(obfOnlyArHtml.includes('غير مدرج في كتالوج ذوق الموثق'));

    // Test 21 & 24 & 25: Mixed shelf (Catalog + External Match + External Candidate + Recognized Only + unidentifiedCount=1 -> PARTIAL_MATCHES)
    const mixedPartial = normalizeShelfScanResult(
      {
        analysisStatus: 'PARTIAL_MATCHES',
        detectedItems: [
          {
            name: catalogProd.name,
            brand: catalogProd.brand,
            category: catalogProd.category,
            confidenceScore: 0.95,
            matchedProductId: catalogProd.id,
          },
          {
            name: 'Glycolic Acid 7% Toning Solution',
            brand: 'The Ordinary',
            category: 'Skincare',
            confidenceScore: 0.9,
            externalDiscovery: {
              provider: 'open_beauty_facts',
              lookupMethod: 'name_search',
              status: 'matched',
              attribution: 'Open Beauty Facts (ODbL)',
              licensing: {
                dataLicense: 'ODbL',
                imageLicense: 'CC-BY-SA',
                attributionText: 'Open Beauty Facts (ODbL)',
                externalProductUrl: null,
              },
              disclaimer: 'External',
              selectedMatch: {
                source: 'open_beauty_facts',
                barcode: null,
                gtinValid: false,
                productName: 'Glycolic Acid 7% Toning Solution',
                productNameAr: null,
                brand: 'The Ordinary',
                variant: null,
                quantity: null,
                categories: [],
                ingredients: [],
                ingredientsTextRaw: null,
                imageUrl: 'https://evil.example.com/blocked.jpg',
                imageLicense: null,
                externalProductUrl: null,
                incompleteFields: ['imageUrl', 'ingredients', 'quantity', 'categories'],
                attribution: 'Open Beauty Facts (ODbL)',
                matchedVia: 'name_search',
              },
            },
          },
          {
            name: 'Ambiguous Cleanser',
            brand: 'AquaLab',
            category: 'Skincare',
            confidenceScore: 0.85,
            externalDiscovery: {
              provider: 'open_beauty_facts',
              lookupMethod: 'name_search',
              status: 'ambiguous_candidates',
              attribution: 'Open Beauty Facts (ODbL)',
              licensing: {
                dataLicense: 'ODbL',
                imageLicense: 'CC-BY-SA',
                attributionText: 'Open Beauty Facts (ODbL)',
                externalProductUrl: null,
              },
              disclaimer: 'External',
              candidates: [
                {
                  source: 'open_beauty_facts',
                  barcode: '0769915190670',
                  gtinValid: true,
                  productName: 'Ambiguous Cleanser Gel',
                  productNameAr: null,
                  brand: 'AquaLab',
                  variant: null,
                  quantity: '200 ml',
                  categories: [],
                  ingredients: [],
                  ingredientsTextRaw: null,
                  imageUrl: null,
                  imageLicense: null,
                  externalProductUrl: null,
                  incompleteFields: ['imageUrl', 'ingredients', 'categories'],
                  attribution: 'Open Beauty Facts (ODbL)',
                  matchedVia: 'name_search',
                },
              ],
            },
          },
          {
            name: 'Custom Atelier Mist',
            brand: 'LocalStudio',
            category: 'Skincare',
            confidenceScore: 0.82,
          },
        ],
        unidentifiedCount: 1,
        routineGaps: [],
        diagnosisSummary: 'Mixed catalog and OBF shelf.',
        recommendedProductIds: [],
      },
      INITIAL_PRODUCTS
    );

    assert.ok(mixedPartial);
    assert.equal(mixedPartial?.analysisStatus, 'PARTIAL_MATCHES');
    assert.equal(mixedPartial?.unidentifiedCount, 1);
    assert.equal(mixedPartial?.detectedItems[0].matchType, 'catalog_match');
    assert.equal(mixedPartial?.detectedItems[1].matchType, 'external_match');
    // Untrusted https://evil.example.com image blocked by client normalizer
    assert.equal(
      mixedPartial?.detectedItems[1].externalDiscovery?.selectedMatch?.imageUrl,
      null
    );
    assert.equal(mixedPartial?.detectedItems[2].matchType, 'external_candidate');
    assert.equal(mixedPartial?.detectedItems[3].matchType, 'recognized_not_in_catalog');

    const mixedHtml = renderToStaticMarkup(
      React.createElement(BathroomShelfScanner, {
        products: INITIAL_PRODUCTS,
        language: 'en',
        theme: 'dark',
        isAuthenticated: true,
        initialScanResult: mixedPartial,
      })
    );
    assert.ok(mixedHtml.includes('data-testid="shelf-scanner-partial-notice"'));
    assert.ok(mixedHtml.includes('data-testid="shelf-item-badge-catalog"'));
    assert.ok(mixedHtml.includes('data-testid="shelf-item-badge-external-match"'));
    assert.ok(mixedHtml.includes('data-testid="shelf-item-badge-external-candidate"'));
    assert.ok(mixedHtml.includes('data-testid="shelf-item-badge-recognized-only"'));
    assert.ok(mixedHtml.includes('data-testid="external-image-placeholder"'));
    assert.ok(mixedHtml.includes('data-testid="confirm-external-candidate-btn"'));
    assert.ok(mixedHtml.includes('data-testid="reject-external-candidates-btn"'));
    assert.ok(mixedHtml.includes('Unavailable'));

    // Test 23: Truly empty shelf stays NO_MATCHES
    const emptyShelf = normalizeShelfScanResult(
      { analysisStatus: 'NO_MATCHES', detectedItems: [], unidentifiedCount: 1 },
      trustedIds
    );
    assert.equal(emptyShelf?.analysisStatus, 'NO_MATCHES');
  });

  it('Tests 26–29: Preserves readable non-catalog products (even on NO_MATCHES), adds web-search candidate fallback, isolates search limits, and rejects blurry OCR cleanly', async () => {
    const storeBeforeIds = zawqStore.getProducts().map((p) => p.id);

    // Generic type + distinctive variant promotion (brand-agnostic)
    assert.equal(promoteGenericNameWithVariant('Face Cream', 'Normelan'), 'Normelan Face Cream');
    assert.equal(promoteGenericNameWithVariant('Anthelios Fluid', 'SPF 50+'), 'Anthelios Fluid');

    // URL safety checks for web search links
    assert.equal(sanitizeExternalWebUrl('https://pharmacy.example.eg/p/1'), 'https://pharmacy.example.eg/p/1');
    assert.equal(sanitizeExternalWebUrl('http://pharmacy.example.eg/p/1'), null);
    assert.equal(sanitizeExternalWebUrl('https://localhost/admin'), null);
    assert.equal(sanitizeExternalWebUrl('https://127.0.0.1/secret'), null);
    assert.equal(sanitizeExternalWebUrl('https://192.168.1.5/router'), null);
    assert.equal(sanitizeClientExternalWebUrl('javascript:alert(1)'), null);

    const obfMissFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/v3/product/')) {
        return new Response(JSON.stringify({ status: 'failure' }), { status: 404 });
      }
      return new Response(JSON.stringify({ count: 0, products: [] }), { status: 200 });
    }) as typeof fetch;

    // Test 26A: Model outputs NO_MATCHES alongside readable Normelan OCR -> preserved as MATCHES_FOUND + unverified_visual_detection
    const appOcrNoDb = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: makeMockGemini({
        analysisStatus: 'NO_MATCHES',
        detectedItems: [
          {
            name: 'Face Cream',
            brand: 'Green Pharmaceutical',
            category: 'Skincare',
            variant: 'Normelan',
            size: '30ml',
            barcode: '0745114809810',
            confidenceScore: 0.95,
            matchedProductId: '',
          },
        ],
        unidentifiedCount: 0,
        routineGaps: [],
        diagnosisSummary:
          'تم التعرف على كريم وجه من شركة Green Pharmaceutical، ولا يطابق المنتجات المتاحة في الكتالوج المعتمد.',
        recommendedProductIds: [],
      }),
      obfFetchImpl: obfMissFetch,
      obfCache: new OpenBeautyFactsCache(),
      obfSearchCache: new OpenBeautyFactsSearchCache(),
      webSearchEnabled: true,
      webSearchRunner: async () => ({ results: [] }),
      webSearchCache: new WebProductSearchCache(),
    });

    await withServer(appOcrNoDb, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.ocr26.jwt' },
        body: makeScanBody('ar'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.analysisStatus, 'MATCHES_FOUND');
      assert.equal(body.detectedItems.length, 1);
      assert.equal(body.detectedItems[0].name, 'Normelan Face Cream');
      assert.equal(body.detectedItems[0].brand, 'Green Pharmaceutical');
      assert.equal(body.detectedItems[0].normalizedBarcode, '0745114809810');
      assert.equal(body.detectedItems[0].detectionSource, 'image_ocr');
      assert.equal(body.detectedItems[0].verificationStatus, 'unverified_visual_detection');
      assert.equal(body.detectedItems[0].matchType, 'recognized_not_in_catalog');
      assert.equal(body.detectedItems[0].inCatalog, false);

      const normalizedClient = normalizeShelfScanResult(body, INITIAL_PRODUCTS);
      assert.ok(normalizedClient);
      assert.equal(normalizedClient?.analysisStatus, 'MATCHES_FOUND');
      assert.equal(
        normalizedClient?.detectedItems[0].verificationStatus,
        'unverified_visual_detection'
      );

      const arHtml = renderToStaticMarkup(
        React.createElement(BathroomShelfScanner, {
          products: INITIAL_PRODUCTS,
          language: 'ar',
          theme: 'light',
          isAuthenticated: true,
          initialScanResult: normalizedClient,
        })
      );
      assert.equal(arHtml.includes('data-testid="shelf-scanner-no-matches"'), false);
      assert.ok(arHtml.includes('Normelan Face Cream'));
      assert.ok(arHtml.includes('0745114809810'));
      assert.ok(arHtml.includes('تم الرصد من الصورة · غير مؤكّد بعد'));
    });

    // Test 26B: Genuinely unreadable/blurry bottle -> stays NO_MATCHES with honest Arabic message
    const appBlurryFail = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: makeMockGemini({
        analysisStatus: 'NO_MATCHES',
        detectedItems: [{ name: 'Blurry Cream', brand: 'Unknown', category: 'Skincare', confidenceScore: 0.4 }],
        unidentifiedCount: 1,
        routineGaps: [],
        diagnosisSummary: '',
        recommendedProductIds: [],
      }),
      obfFetchImpl: obfMissFetch,
    });
    await withServer(appBlurryFail, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.blur26.jwt' },
        body: makeScanBody('ar'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.analysisStatus, 'NO_MATCHES');
      assert.equal(body.detectedItems.length, 0);
      assert.equal(body.diagnosisSummary, 'لم نتمكن من التعرّف على منتجات معروفة في الصورة.');
    });

    // Test 27: OBF miss -> web search fallback finds verified candidates (ALWAYS stays external_candidate until user confirms)
    let webQuerySeen = '';
    const webRunnerWithCandidates: WebProductSearchRunner = async ({ query }) => {
      webQuerySeen = query;
      return {
        results: [
          {
            title: 'Normelan Face Cream 30 ml - Green Pharmaceutical',
            productName: 'Normelan Face Cream',
            brand: 'Normelan',
            quantity: '30 ml',
            categories: ['Skincare', 'Brightening'],
            snippet: 'Normelan brightening face cream 30 ml distributed by Green Pharmaceutical Egypt.',
            url: 'https://pharmacy.example.eg/products/normelan-face-cream-30ml',
          },
          // Should be rejected: conflicting size (50ml vs 30ml)
          {
            title: 'Normelan Face Cream 50 ml',
            productName: 'Normelan Face Cream',
            brand: 'Normelan',
            quantity: '50 ml',
            url: 'https://pharmacy.example.eg/products/normelan-50ml',
          },
          // Should be rejected: conflicting brand
          {
            title: 'Hydrating Face Cream 30 ml',
            productName: 'Hydrating Face Cream',
            brand: 'UnrelatedBrand',
            quantity: '30 ml',
            url: 'https://pharmacy.example.eg/products/unrelated',
          },
          // Should be rejected: unsafe non-https URL
          {
            title: 'Unsafe Link',
            productName: 'Normelan Face Cream',
            brand: 'Green Pharmaceutical',
            url: 'http://insecure.example.com/normelan',
          },
        ],
      };
    };

    const appWebFallback = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: makeMockGemini({
        analysisStatus: 'MATCHES_FOUND',
        detectedItems: [
          {
            name: 'Normelan Face Cream',
            brand: 'Green Pharmaceutical',
            category: 'Skincare',
            size: '30ml',
            barcode: '0745114809810',
            confidenceScore: 0.94,
          },
        ],
        routineGaps: [],
        diagnosisSummary: 'Detected Normelan Face Cream.',
        recommendedProductIds: [],
      }),
      obfFetchImpl: obfMissFetch,
      obfCache: new OpenBeautyFactsCache(),
      obfSearchCache: new OpenBeautyFactsSearchCache(),
      webSearchEnabled: true,
      webSearchRunner: webRunnerWithCandidates,
      webSearchCache: new WebProductSearchCache(),
    });

    await withServer(appWebFallback, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.web27.jwt' },
        body: makeScanBody('en'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.ok(webQuerySeen.toLowerCase().includes('normelan'));
      assert.equal(body.analysisStatus, 'MATCHES_FOUND');
      const item = body.detectedItems[0];
      assert.equal(item.matchType, 'external_candidate');
      assert.equal(item.verificationStatus, 'external_candidate_pending');
      assert.equal(item.detectionSource, 'image_ocr');
      assert.equal(item.externalDiscovery.provider, 'web_search');
      assert.equal(item.externalDiscovery.status, 'ambiguous_candidates');
      assert.equal(item.externalDiscovery.selectedMatch, undefined);
      assert.equal(item.externalDiscovery.candidates.length, 1);
      assert.equal(
        item.externalDiscovery.candidates[0].externalProductUrl,
        'https://pharmacy.example.eg/products/normelan-face-cream-30ml'
      );

      // Client defensive guard: even if server returned web_search + status:'matched', client downgrades to pending candidate
      const spoofedWebMatched = normalizeShelfScanResult(
        {
          analysisStatus: 'MATCHES_FOUND',
          detectedItems: [
            {
              name: 'Normelan Face Cream',
              brand: 'Green Pharmaceutical',
              confidenceScore: 0.9,
              externalDiscovery: {
                provider: 'web_search',
                lookupMethod: 'web_search',
                status: 'matched',
                attribution: 'Web',
                licensing: { dataLicense: 'Web', imageLicense: 'None', attributionText: 'Web', externalProductUrl: null },
                disclaimer: 'Web',
                selectedMatch: item.externalDiscovery.candidates[0],
              },
            },
          ],
        },
        INITIAL_PRODUCTS
      );
      assert.equal(spoofedWebMatched?.detectedItems[0].matchType, 'external_candidate');
      assert.equal(
        spoofedWebMatched?.detectedItems[0].verificationStatus,
        'external_candidate_pending'
      );

      const enHtml = renderToStaticMarkup(
        React.createElement(BathroomShelfScanner, {
          products: INITIAL_PRODUCTS,
          language: 'en',
          theme: 'dark',
          isAuthenticated: true,
          initialScanResult: normalizeShelfScanResult(body, INITIAL_PRODUCTS),
        })
      );
      assert.ok(enHtml.includes('Web Search Candidate · Confirm'));
      assert.ok(enHtml.includes('Confirm This Product'));
      assert.ok(enHtml.includes('https://pharmacy.example.eg/products/normelan-face-cream-30ml'));
    });

    // Test 28: Web search 429 quota cooldown is strictly isolated from Gemini Vision calls
    const searchCooldown = { rateLimitedUntil: 0 };
    let searchCalls = 0;
    const isolatedRunner = createGeminiWebSearchRunner({
      geminiClient: {
        models: {
          generateContent: async () => {
            searchCalls += 1;
            const err = new Error('Quota exceeded retry in 60s') as Error & { status?: number };
            err.status = 429;
            throw err;
          },
        },
      } as unknown as GoogleGenAI,
      cooldownState: searchCooldown,
      now: () => 1_000_000,
    });

    const appQuotaIsolated = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: makeMockGemini({
        analysisStatus: 'MATCHES_FOUND',
        detectedItems: [
          {
            name: 'Melano Free Cream',
            brand: 'Macro Group',
            category: 'Skincare',
            size: '30g',
            confidenceScore: 0.91,
          },
        ],
        routineGaps: [],
        diagnosisSummary: 'Detected Melano Free Cream.',
        recommendedProductIds: [],
      }),
      obfFetchImpl: obfMissFetch,
      obfCache: new OpenBeautyFactsCache(),
      obfSearchCache: new OpenBeautyFactsSearchCache(),
      webSearchEnabled: true,
      webSearchRunner: isolatedRunner,
      webSearchCache: new WebProductSearchCache(),
    });

    await withServer(appQuotaIsolated, async (baseUrl) => {
      // Request 1 hits 429 inside web search -> still returns HTTP 200 with OCR item preserved
      const r1 = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.iso1.jwt' },
        body: makeScanBody('en'),
      });
      assert.equal(r1.status, 200);
      const b1 = await r1.json();
      assert.equal(b1.detectedItems[0].name, 'Melano Free Cream');
      assert.equal(b1.detectedItems[0].verificationStatus, 'unverified_visual_detection');
      assert.equal(b1.detectedItems[0].externalDiscovery.status, 'error_fallback');
      assert.equal(searchCalls, 1);

      // Request 2 immediately succeeds for Vision (not blocked by 429 cooldown!), while web search skips redundant call
      const r2 = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.iso2.jwt' },
        body: makeScanBody('en'),
      });
      assert.equal(r2.status, 200);
      const b2 = await r2.json();
      assert.equal(b2.detectedItems[0].name, 'Melano Free Cream');
      assert.equal(searchCalls, 1);
    });

    // Test 29: Store catalog remains completely untouched
    assert.deepEqual(
      zawqStore.getProducts().map((p) => p.id),
      storeBeforeIds
    );
  });
});
