import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DecodedIdToken } from 'firebase-admin/auth';

import { createApp } from '../server';
import { InMemoryRateLimitStore } from '../server/middleware/rateLimit';
import { mapDocToProductSafe } from '../server/firebaseAdmin';
import {
  DEFAULT_OBF_USER_AGENT,
  lookupOpenBeautyFactsProduct,
  OPEN_BEAUTY_FACTS_FIELDS,
  OpenBeautyFactsCache,
  parseExternalIngredients,
} from '../server/services/openBeautyFactsService';
import { sanitizeAppProduct } from '../src/services/catalogSanitizer';
import { mapDocToProduct } from '../src/services/firebase';
import { lookupOpenBeautyFactsByBarcodeWithDeps } from '../src/services/openBeautyFactsApi';
import { findBarcodeConflicts } from '../src/services/productIdentity';
import { zawqStore } from '../src/services/store';
import { normalizeAndValidateBarcode } from '../src/shared/barcodeUtils';
import { AddProductModal } from '../src/admin/AddProductModal';
import { EditProductModal } from '../src/admin/EditProductModal';
import { OpenBeautyFactsPreviewCard } from '../src/admin/OpenBeautyFactsPreviewCard';
import { ProductDetailModal } from '../src/components/ProductDetailModal';
import type { Product } from '../src/types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-obf-test-1',
    name: 'Verified Barrier Serum',
    nameAr: 'سيروم حاجز البشرة الموثق',
    brand: 'The Ordinary',
    category: 'Skincare',
    skinTypes: ['All'],
    size: '30ml',
    sampleSize: '2ml',
    priceEgp: 720,
    samplePriceEgp: 65,
    priceVerified: true,
    priceType: 'verified_merchant',
    priceSource: 'ZAWQ Distributor Invoice #2026-10',
    lastVerifiedAt: '2026-12-01T00:00:00.000Z',
    rating: 4.8,
    reviewsCount: 42,
    imageUrl: '/assets/images/product_ordinary_niacinamide_1792766348241.jpg',
    isVegan: true,
    isCrueltyFree: true,
    inStock: true,
    availabilityStatus: 'in_stock',
    storesCount: 1,
    description: 'Verified ZAWQ description.',
    benefits: [],
    ingredients: ['Niacinamide', 'Zinc PCA'],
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
    if (kind === 'anon-token') {
      return makeDecodedToken('anon-uid-1', {
        email: '',
        emailVerified: false,
        signInProvider: 'anonymous',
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

async function withServer(
  options: Parameters<typeof createApp>[0],
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = createApp({
    isProduction: false,
    geminiClient: null,
    rateLimitStore: options?.rateLimitStore ?? new InMemoryRateLimitStore(),
    verifyIdToken: options?.verifyIdToken ?? createMockVerifier(),
    isAdminUser:
      options?.isAdminUser ??
      (async (auth) =>
        Boolean(
          auth.emailVerified &&
            auth.email.trim().toLowerCase() === 'dinasaad808@gmail.com'
        )),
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
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

describe('Open Beauty Facts integration (offline mocked fetch)', () => {
  it('validates GTIN-8/UPC-A/EAN-13/GTIN-14 formats, rejects invalid check digits, and detects exact barcode conflicts across aliases', async () => {
    assert.equal(normalizeAndValidateBarcode('96385074').gtinType, 'GTIN-8');
    assert.equal(normalizeAndValidateBarcode('036000291452').gtinType, 'UPC-A');
    assert.equal(normalizeAndValidateBarcode('4006-3813-33931').normalizedBarcode, '4006381333931');
    assert.equal(normalizeAndValidateBarcode('10012345678902').gtinType, 'GTIN-14');
    assert.equal(normalizeAndValidateBarcode('4006381333932').valid, false);

    const invalidResult = await lookupOpenBeautyFactsProduct('4006381333932', {
      fetchImpl: (async () => {
        throw new Error('fetch should not be called for invalid barcodes');
      }) as typeof fetch,
    });
    assert.equal(invalidResult.ok, false);
    assert.equal(invalidResult.status, 400);
    if (!invalidResult.ok) {
      assert.equal(invalidResult.body.error, 'INVALID_BARCODE');
    }

    const catalog: Product[] = [
      makeProduct({
        id: 'the-ordinary-niacinamide-10-zinc-1',
        name: 'Niacinamide 10% + Zinc 1%',
        brand: 'The Ordinary',
        barcode: '0769915190311',
        normalizedBarcode: '0769915190311',
        gtinType: 'EAN-13',
      }),
      makeProduct({
        id: 'ordinary-niacinamide',
        name: 'Legacy Niacinamide',
        brand: 'The Ordinary',
        barcode: '0769915190311',
      }),
    ];

    // Conflict detected for unrelated product
    const conflictsForNew = findBarcodeConflicts(catalog, '0769-9151-90311');
    assert.equal(conflictsForNew.length, 1);
    assert.equal(conflictsForNew[0].canonicalId, 'the-ordinary-niacinamide-10-zinc-1');

    // Editing either canonical ID or legacy alias excludes equivalent IDs cleanly
    const conflictsEditingAlias = findBarcodeConflicts(
      catalog,
      '0769915190311',
      'ordinary-niacinamide'
    );
    assert.equal(conflictsEditingAlias.length, 0);
  });

  it('sends configurable User-Agent, minimal v3 fields query, parses ingredients cleanly, and maps licensing metadata', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};

    const result = await lookupOpenBeautyFactsProduct('3337-8755-97388', {
      userAgent: 'ZAWQ-TestSuite/2.0 (qa@zawq.app)',
      now: () => Date.UTC(2026, 11, 10, 12, 0, 0),
      trustedCatalog: [
        makeProduct({
          id: 'existing-sku-1',
          name: 'Existing Lipikar Balm',
          brand: 'La Roche-Posay',
          barcode: '3337875597388',
        }),
      ],
      fetchImpl: (async (input, init) => {
        capturedUrl = String(input);
        const h = new Headers(init?.headers);
        capturedHeaders = {
          userAgent: h.get('user-agent') || '',
          accept: h.get('accept') || '',
        };

        return new Response(
          JSON.stringify({
            code: '3337875597388',
            status: 'success',
            product: {
              code: '3337875597388',
              product_name: 'Lipikar Baume AP+M',
              product_name_en: 'Lipikar Baume AP+M Triple-Action Balm',
              product_name_ar: 'بلسم ليبيكار AP+M المرطب',
              brands: '<b>La Roche-Posay</b>',
              image_front_url:
                'https://images.openbeautyfacts.org/images/products/333/787/559/7388/front_en.12.400.jpg',
              ingredients_text_en:
                'Aqua (Water, Eau), Butyrospermum Parkii Butter (Shea Butter), Niacinamide, Glycerin.',
              quantity: '400 ml',
              categories: 'Body care, Moisturizers',
              url: 'https://world.openbeautyfacts.org/product/3337875597388',
              lc: 'en',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }) as typeof fetch,
    });

    assert.equal(capturedHeaders.userAgent, 'ZAWQ-TestSuite/2.0 (qa@zawq.app)');
    assert.equal(capturedHeaders.accept, 'application/json');
    assert.ok(
      capturedUrl.startsWith(
        `https://world.openbeautyfacts.org/api/v3/product/3337875597388.json?fields=${OPEN_BEAUTY_FACTS_FIELDS}`
      )
    );

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.body.found, true);
      assert.equal(result.body.status, 'found');
      assert.equal(result.body.normalizedBarcode, '3337875597388');
      assert.equal(result.body.gtinType, 'EAN-13');
      assert.equal(result.body.incompleteFields.length, 0);
      assert.equal(result.body.catalogConflicts.length, 1);
      assert.equal(result.body.catalogConflicts[0].id, 'existing-sku-1');
      assert.equal(result.body.product?.productName, 'Lipikar Baume AP+M Triple-Action Balm');
      assert.equal(result.body.product?.productNameAr, 'بلسم ليبيكار AP+M المرطب');
      assert.equal(result.body.product?.brand, 'La Roche-Posay');
      assert.equal(result.body.product?.quantity, '400 ml');
      assert.deepEqual(result.body.product?.categories, ['Body care', 'Moisturizers']);
      assert.deepEqual(result.body.product?.ingredients, [
        'Aqua (Water, Eau)',
        'Butyrospermum Parkii Butter (Shea Butter)',
        'Niacinamide',
        'Glycerin',
      ]);
      assert.ok(result.body.licensing.dataLicense.includes('ODbL'));
      assert.ok(result.body.licensing.imageLicense.includes('CC-BY-SA'));
      assert.equal(result.body.externalMetadataSource.provider, 'open_beauty_facts');
    }

    // Also verify default descriptive User-Agent fallback when unset
    assert.ok(DEFAULT_OBF_USER_AGENT.includes('ZAWQ'));
    // Verify parenthetical comma splitting helper directly
    assert.deepEqual(
      parseExternalIngredients('Aqua (Water, Eau); Parfum (Fragrance); Niacinamide.'),
      ['Aqua (Water, Eau)', 'Parfum (Fragrance)', 'Niacinamide']
    );
  });

  it('handles missing products (404 and v3 failure) cleanly without implying counterfeit', async () => {
    const cache = new OpenBeautyFactsCache();
    const res404 = await lookupOpenBeautyFactsProduct('4006381333931', {
      cache,
      fetchImpl: (async () => new Response('Not Found', { status: 404 })) as typeof fetch,
    });

    assert.equal(res404.ok, true);
    if (res404.ok) {
      assert.equal(res404.body.found, false);
      assert.equal(res404.body.status, 'not_found');
      assert.equal(res404.body.product, null);
      assert.match(res404.body.messageEn, /NOT indicate a counterfeit/i);
    }

    const resFailureStatus = await lookupOpenBeautyFactsProduct('036000291452', {
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({ status: 'failure', result: 'product_not_found' }),
          { status: 200 }
        )) as typeof fetch,
    });

    assert.equal(resFailureStatus.ok, true);
    if (resFailureStatus.ok) {
      assert.equal(resFailureStatus.body.found, false);
      assert.equal(resFailureStatus.body.status, 'not_found');
    }

    // Mismatched code returned by upstream is rejected (exact match only)
    const resMismatch = await lookupOpenBeautyFactsProduct('036000291452', {
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            product: {
              code: '4006381333931',
              product_name: 'Wrong Variant',
              brands: 'Other Brand',
            },
          }),
          { status: 200 }
        )) as typeof fetch,
    });
    assert.equal(resMismatch.ok, true);
    if (resMismatch.ok) {
      assert.equal(resMismatch.body.found, false);
      assert.equal(resMismatch.body.status, 'not_found');
    }
  });

  it('handles incomplete records, missing image/ingredients, and rejects unsafe/non-HTTPS image URLs', async () => {
    const unsafeUrls = [
      'http://images.openbeautyfacts.org/unsafe.jpg',
      'javascript:alert(1)',
      'data:image/png;base64,AAA',
      'https://localhost/secret.png',
      'https://example.com/placeholder.jpg',
      '/assets/images/product_ordinary_niacinamide_1792766348241.jpg',
    ];

    for (const badUrl of unsafeUrls) {
      const res = await lookupOpenBeautyFactsProduct('4006381333931', {
        fetchImpl: (async () =>
          new Response(
            JSON.stringify({
              status: 'success',
              product: {
                code: '4006381333931',
                product_name: 'Partial Cleanser',
                brands: 'Simple Brand',
                image_front_url: badUrl,
                ingredients_text: '',
              },
            }),
            { status: 200 }
          )) as typeof fetch,
      });

      assert.equal(res.ok, true);
      if (res.ok) {
        assert.equal(res.body.found, true);
        assert.equal(res.body.status, 'incomplete');
        assert.equal(res.body.product?.imageUrl, null, `Rejected unsafe url: ${badUrl}`);
        assert.deepEqual(res.body.product?.ingredients, []);
        assert.ok(res.body.incompleteFields.includes('imageUrl'));
        assert.ok(res.body.incompleteFields.includes('ingredients'));
        assert.ok(res.body.incompleteFields.includes('quantity'));
        assert.ok(res.body.incompleteFields.includes('categories'));
        assert.ok(res.body.incompleteFields.includes('productNameAr'));
      }
    }
  });

  it('handles timeout, HTTP 429 rate-limit, HTTP 500, and malformed JSON gracefully without caching errors', async () => {
    const cache = new OpenBeautyFactsCache();

    // Timeout
    const timeoutRes = await lookupOpenBeautyFactsProduct('4006381333931', {
      cache,
      timeoutMs: 15,
      fetchImpl: ((_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('The operation was aborted');
            err.name = 'AbortError';
            reject(err);
          });
        })) as typeof fetch,
    });
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.status, 504);
    if (!timeoutRes.ok) {
      assert.equal(timeoutRes.body.error, 'OBF_TIMEOUT');
    }

    // HTTP 429
    const rateLimitRes = await lookupOpenBeautyFactsProduct('4006381333931', {
      cache,
      fetchImpl: (async () =>
        new Response('Too Many Requests', {
          status: 429,
          headers: { 'retry-after': '45' },
        })) as typeof fetch,
    });
    assert.equal(rateLimitRes.ok, false);
    assert.equal(rateLimitRes.status, 429);
    if (!rateLimitRes.ok) {
      assert.equal(rateLimitRes.body.error, 'OBF_RATE_LIMITED');
      assert.equal(rateLimitRes.body.retryAfterSeconds, 45);
    }

    // HTTP 500
    const err500Res = await lookupOpenBeautyFactsProduct('4006381333931', {
      cache,
      fetchImpl: (async () => new Response('Server Error', { status: 500 })) as typeof fetch,
    });
    assert.equal(err500Res.ok, false);
    assert.equal(err500Res.status, 502);
    if (!err500Res.ok) {
      assert.equal(err500Res.body.error, 'OBF_UPSTREAM_ERROR');
    }

    // Malformed JSON
    const malformedRes = await lookupOpenBeautyFactsProduct('4006381333931', {
      cache,
      fetchImpl: (async () => new Response('{not-json', { status: 200 })) as typeof fetch,
    });
    assert.equal(malformedRes.ok, false);
    assert.equal(malformedRes.status, 502);
    if (!malformedRes.ok) {
      assert.equal(malformedRes.body.error, 'OBF_MALFORMED_RESPONSE');
    }

    // Errors were NOT cached, so a subsequent valid lookup succeeds cleanly
    const recovered = await lookupOpenBeautyFactsProduct('4006381333931', {
      cache,
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            product: { code: '4006381333931', product_name: 'Recovered Cleanser' },
          }),
          { status: 200 }
        )) as typeof fetch,
    });
    assert.equal(recovered.ok, true);
    if (recovered.ok) {
      assert.equal(recovered.body.cached, false);
      assert.equal(recovered.body.product?.productName, 'Recovered Cleanser');
    }
  });

  it('enforces auth, admin authorization, rate limiting, and TTL caching on /api/admin/catalog/open-beauty-facts/:barcode', async () => {
    let upstreamCalls = 0;

    await withServer(
      {
        trustedCatalog: [
          makeProduct({
            id: 'cat-1',
            name: 'Existing Toner',
            barcode: '4006381333931',
          }),
        ],
        fetchImpl: (async () => {
          upstreamCalls += 1;
          return new Response(
            JSON.stringify({
              status: 'success',
              product: {
                code: '4006381333931',
                product_name: 'External Toner Name',
                brands: 'External Brand',
              },
            }),
            { status: 200 }
          );
        }) as typeof fetch,
      },
      async (baseUrl) => {
        // 1. Unauthenticated -> 401
        const unauth = await fetch(`${baseUrl}/api/admin/catalog/open-beauty-facts/4006381333931`);
        assert.equal(unauth.status, 401);

        // 2. Anonymous -> 401
        const anon = await fetch(`${baseUrl}/api/admin/catalog/open-beauty-facts/4006381333931`, {
          headers: { Authorization: 'Bearer hdr.anon-token.sig' },
        });
        assert.equal(anon.status, 401);

        // 3. Regular user -> 403 ADMIN_REQUIRED
        const nonAdmin = await fetch(`${baseUrl}/api/admin/catalog/open-beauty-facts/4006381333931`, {
          headers: { Authorization: 'Bearer hdr.user-customer-1.sig' },
        });
        assert.equal(nonAdmin.status, 403);

        // 4. Unverified email spoof -> 403 ADMIN_REQUIRED
        const unverifiedAdmin = await fetch(
          `${baseUrl}/api/admin/catalog/open-beauty-facts/4006381333931`,
          { headers: { Authorization: 'Bearer hdr.admin-unverified-token.sig' } }
        );
        assert.equal(unverifiedAdmin.status, 403);

        // 5. Verified primary admin -> 200 (cache miss, upstream called once)
        const adminFirst = await fetch(
          `${baseUrl}/api/admin/catalog/open-beauty-facts/4006381333931`,
          { headers: { Authorization: 'Bearer hdr.admin-token.sig' } }
        );
        assert.equal(adminFirst.status, 200);
        const firstBody = (await adminFirst.json()) as {
          found: boolean;
          cached: boolean;
          catalogConflicts: Array<{ id: string }>;
        };
        assert.equal(firstBody.found, true);
        assert.equal(firstBody.cached, false);
        assert.equal(firstBody.catalogConflicts[0]?.id, 'cat-1');
        assert.equal(upstreamCalls, 1);

        // 6. Second call hits cache without calling upstream
        const adminSecond = await fetch(
          `${baseUrl}/api/admin/catalog/open-beauty-facts/4006381333931?excludeProductId=cat-1`,
          { headers: { Authorization: 'Bearer hdr.admin-token.sig' } }
        );
        assert.equal(adminSecond.status, 200);
        const secondBody = (await adminSecond.json()) as {
          cached: boolean;
          catalogConflicts: Array<{ id: string }>;
        };
        assert.equal(secondBody.cached, true);
        assert.equal(secondBody.catalogConflicts.length, 0);
        assert.equal(upstreamCalls, 1);
      }
    );

    // Rate limiting check: exceed UID limit (30 per 15 min)
    await withServer(
      {
        fetchImpl: (async () =>
          new Response(JSON.stringify({ status: 'failure' }), { status: 200 })) as typeof fetch,
      },
      async (baseUrl) => {
        let hit429 = false;
        for (let i = 0; i < 32; i += 1) {
          const res = await fetch(
            `${baseUrl}/api/admin/catalog/open-beauty-facts/4006381333931`,
            { headers: { Authorization: 'Bearer hdr.admin-token.sig' } }
          );
          if (res.status === 429) {
            hit429 = true;
            break;
          }
        }
        assert.equal(hit429, true);
      }
    );
  });

  it('client API helper retries 401 once and forwards 403/429 cleanly', async () => {
    let calls = 0;
    const retried = await lookupOpenBeautyFactsByBarcodeWithDeps('4006381333931', {
      getCurrentUser: () => ({
        uid: 'admin-1',
        getIdToken: async (forceRefresh) => (forceRefresh ? 'fresh-token' : 'stale-token'),
      }),
      fetchImpl: (async (_url, init) => {
        calls += 1;
        const auth = new Headers(init?.headers).get('authorization');
        if (auth === 'Bearer stale-token') {
          return new Response(JSON.stringify({ error: 'AUTH_EXPIRED' }), { status: 401 });
        }
        return new Response(
          JSON.stringify({
            found: true,
            status: 'found',
            normalizedBarcode: '4006381333931',
            gtinType: 'EAN-13',
            cached: false,
            product: null,
            incompleteFields: [],
            catalogConflicts: [],
            externalMetadataSource: { provider: 'open_beauty_facts', externalId: '4006381333931' },
            licensing: {
              dataLicense: 'ODbL',
              imageLicense: 'CC-BY-SA',
              attributionText: 'Open Beauty Facts',
              externalProductUrl: null,
            },
            disclaimer: 'External',
            messageEn: 'OK',
            messageAr: 'OK',
          }),
          { status: 200 }
        );
      }) as typeof fetch,
    });
    assert.equal(calls, 2);
    assert.equal(retried.ok, true);

    const rateLimited = await lookupOpenBeautyFactsByBarcodeWithDeps('4006381333931', {
      getCurrentUser: () => ({
        uid: 'admin-1',
        getIdToken: async () => 'token-1',
      }),
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            error: 'OBF_RATE_LIMITED',
            messageEn: 'Rate limited',
            retryAfterSeconds: 30,
          }),
          { status: 429 }
        )) as typeof fetch,
    });
    assert.equal(rateLimited.ok, false);
    assert.equal(rateLimited.status, 429);
    assert.equal(rateLimited.retryAfterSeconds, 30);
  });

  it('preserves barcode, gtinType, normalizedBarcode, and externalMetadataSource across mappers & zawqStore without overwriting verified catalog fields', () => {
    installMockLocalStorage();

    const docData = {
      id: 'mapped-prod-1',
      name: 'Verified ZAWQ Serum',
      brand: 'ZAWQ Lab',
      category: 'Skincare',
      priceEgp: 890,
      priceVerified: true,
      priceSource: 'Official Egypt Distributor',
      lastVerifiedAt: '2026-12-01T00:00:00.000Z',
      inStock: true,
      barcode: '4006-3813-33931',
      externalMetadataSource: {
        provider: 'open_beauty_facts',
        externalId: '4006381333931',
        attribution: 'Open Beauty Facts (ODbL)',
        syncedAt: '2026-12-10T00:00:00.000Z',
        unexpectedExtraField: 'should-be-stripped',
      },
    };

    const clientMapped = mapDocToProduct('mapped-prod-1', docData);
    assert.equal(clientMapped.gtinType, 'EAN-13');
    assert.equal(clientMapped.normalizedBarcode, '4006381333931');
    assert.equal(clientMapped.externalMetadataSource?.provider, 'open_beauty_facts');
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        clientMapped.externalMetadataSource || {},
        'unexpectedExtraField'
      ),
      false
    );
    assert.equal(clientMapped.priceVerified, true);
    assert.equal(clientMapped.priceEgp, 890);

    const serverMapped = mapDocToProductSafe('mapped-prod-1', docData);
    assert.equal(serverMapped.gtinType, 'EAN-13');
    assert.equal(serverMapped.normalizedBarcode, '4006381333931');
    assert.equal(serverMapped.externalMetadataSource?.attribution, 'Open Beauty Facts (ODbL)');
    assert.equal(serverMapped.priceVerified, true);

    const sanitized = sanitizeAppProduct(
      makeProduct({
        barcode: '036000291452',
      })
    );
    assert.equal(sanitized.gtinType, 'UPC-A');
    assert.equal(sanitized.normalizedBarcode, '036000291452');

    const added = zawqStore.addProduct({
      id: 'store-obf-test',
      name: 'Store Verified Serum',
      brand: 'CeraVe',
      category: 'Skincare',
      priceEgp: 950,
      priceVerified: true,
      priceSource: 'Official Pharmacy Invoice',
      lastVerifiedAt: '2026-12-02T00:00:00.000Z',
      barcode: '4006-3813-33931',
      externalMetadataSource: {
        provider: 'open_beauty_facts',
        externalId: '4006381333931',
        attribution: 'Open Beauty Facts (ODbL)',
      },
    });
    try {
      assert.equal(added.gtinType, 'EAN-13');
      assert.equal(added.normalizedBarcode, '4006381333931');
      assert.equal(added.externalMetadataSource?.provider, 'open_beauty_facts');
      assert.equal(added.priceVerified, true);
      assert.equal(added.priceEgp, 950);

      // Clearing barcode also clears derived normalizedBarcode and gtinType while preserving verified price & ID
      const cleared = zawqStore.updateProduct(added.id, { barcode: undefined });
      assert.ok(cleared);
      assert.equal(cleared.id, added.id);
      assert.equal(cleared.normalizedBarcode, null);
      assert.equal(cleared.gtinType, null);
      assert.equal(cleared.priceVerified, true);
      assert.equal(cleared.priceEgp, 950);
    } finally {
      zawqStore.deleteProduct(added.id);
    }
  });

  it('renders admin lookup UI, conflict warning, and conditional ProductDetailModal OBF attribution only when imported from OBF', () => {
    const existing = makeProduct({
      id: 'existing-prod-99',
      name: 'Existing Hydrating Serum',
      brand: 'The Ordinary',
      barcode: '4006381333931',
      normalizedBarcode: '4006381333931',
      gtinType: 'EAN-13',
    });

    const previewHtml = renderToStaticMarkup(
      React.createElement(OpenBeautyFactsPreviewCard, {
        mode: 'add',
        barcodeValue: '4006381333931',
        existingProducts: [existing],
        currentDraft: {
          name: '',
          nameAr: '',
          brand: 'The Ordinary',
          size: '30ml',
          imageUrl: '',
          ingredients: [],
        },
        onApplySelectedFields: () => undefined,
      })
    );
    assert.ok(previewHtml.includes('Lookup on Open Beauty Facts'));
    assert.ok(previewHtml.includes('Valid EAN-13'));
    assert.ok(previewHtml.includes('Barcode Conflict Detected in ZAWQ Catalog'));
    assert.ok(previewHtml.includes('existing-prod-99'));

    const addModalHtml = renderToStaticMarkup(
      React.createElement(AddProductModal, {
        isOpen: true,
        existingProducts: [existing],
        onClose: () => undefined,
        onProductAdded: () => undefined,
      })
    );
    assert.ok(addModalHtml.includes('Barcode / GTIN Reference (Optional)'));
    assert.ok(addModalHtml.includes('Lookup on Open Beauty Facts'));

    const editModalHtml = renderToStaticMarkup(
      React.createElement(EditProductModal, {
        product: existing,
        existingProducts: [existing],
        onClose: () => undefined,
        onProductUpdated: () => undefined,
      })
    );
    assert.ok(editModalHtml.includes('Lookup on Open Beauty Facts'));
    assert.ok(editModalHtml.includes('4006381333931'));
    // Editing the same product does NOT trigger self-conflict warning
    assert.equal(editModalHtml.includes('Barcode Conflict Detected in ZAWQ Catalog'), false);

    // Product WITHOUT OBF source must NOT show attribution
    const nonObfDetailHtml = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product: makeProduct(),
        status: 'unranked',
        isOpen: true,
        onClose: () => undefined,
        onToggleWishlist: () => undefined,
        language: 'en',
        theme: 'light',
      })
    );
    assert.equal(nonObfDetailHtml.includes('Open Beauty Facts'), false);
    assert.equal(nonObfDetailHtml.includes('obf-overview-attribution'), false);

    // Product WITH OBF source shows subtle ODbL + CC-BY-SA attribution
    const obfProduct = makeProduct({
      imageUrl: 'https://images.openbeautyfacts.org/images/products/400/638/133/3931/front.jpg',
      normalizedBarcode: '4006381333931',
      gtinType: 'EAN-13',
      externalMetadataSource: {
        provider: 'open_beauty_facts',
        externalId: '4006381333931',
        attribution: 'Open Beauty Facts (ODbL)',
        syncedAt: '2026-12-10T00:00:00.000Z',
      },
    });
    const obfDetailHtml = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        product: obfProduct,
        status: 'unranked',
        isOpen: true,
        onClose: () => undefined,
        onToggleWishlist: () => undefined,
        language: 'en',
        theme: 'light',
      })
    );
    assert.ok(obfDetailHtml.includes('Open Beauty Facts (ODbL)'));
    assert.ok(obfDetailHtml.includes('GTIN 4006381333931'));
    assert.ok(obfDetailHtml.includes('(image: CC-BY-SA)'));
  });
});
