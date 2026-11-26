import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DecodedIdToken } from 'firebase-admin/auth';

import { createFirebaseAuthMiddleware } from '../server/middleware/auth';
import { getFirebaseAdminProjectId } from '../server/firebaseAdmin';
import { postAuthenticatedJsonWithDeps } from '../src/services/apiClient';
import { buildDeterministicCompareSummary } from '../src/services/compareLocal';
import { buildDeterministicBeforeYouBuy } from '../src/services/beforeYouBuyLocal';
import { INITIAL_PRODUCTS } from '../src/data/products';
import { CompareModal } from '../src/components/CompareModal';
import { ProductDetailModal } from '../src/components/ProductDetailModal';
import { BeautyEducationModal } from '../src/components/BeautyEducationModal';

const PROTECTED_AI_POST_ROUTES = [
  '/api/ai/routine',
  '/api/ai/scan-shelf',
  '/api/ai/before-you-buy',
  '/api/ai/compare',
  '/api/ai/educate',
  '/api/ai/skin-assistant',
  '/api/ai/advisor',
];

function createUnsignedJwtWithInvalidKid(projectId: string): string {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const b64u = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const header = b64u({ alg: 'RS256', typ: 'JWT', kid: 'z02a-test-unknown-kid' });
  const payload = b64u({
    iss: `https://securetoken.google.com/${projectId}`,
    aud: projectId,
    sub: 'forged-uid',
    user_id: 'forged-uid',
    iat: now,
    exp: now + 3600,
    auth_time: now,
    firebase: { sign_in_provider: 'password', identities: {} },
  });
  const signature = crypto
    .sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey)
    .toString('base64url');
  return `${header}.${payload}.${signature}`;
}

async function withHttpServer(
  expressApp: express.Express,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = await new Promise<ReturnType<express.Express['listen']>>((resolve) => {
    const s = expressApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

describe('Z-02A — Firebase Authentication & Auth Middleware', () => {
  it('verifies Firebase Admin loads projectId from firebase-applet-config.json cleanly', () => {
    const cfg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8')
    );
    assert.equal(getFirebaseAdminProjectId(), cfg.projectId);
    assert.notEqual(cfg.projectId, 'remixed-project-id');
  });

  it('protects ALL 7 AI POST routes in server.ts against missing, malformed, and invalid Firebase tokens while keeping GET /api/ai/status reachable', async () => {
    process.env.NODE_ENV = 'test';
    const { app } = await import('../server');
    const forgedJwt = createUnsignedJwtWithInvalidKid(getFirebaseAdminProjectId());

    await withHttpServer(app, async (baseUrl) => {
      const statusRes = await fetch(`${baseUrl}/api/ai/status`);
      assert.equal(statusRes.status, 200);

      for (const route of PROTECTED_AI_POST_ROUTES) {
        const missingRes = await fetch(`${baseUrl}${route}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language: 'en', prompt: 'hello' }),
        });
        assert.equal(missingRes.status, 401, `${route} must return 401 without Authorization header`);
        const missingBody = await missingRes.json();
        assert.equal(missingBody.error, 'AUTH_REQUIRED');
        assert.equal(missingBody.authRequired, true);

        const malformedRes = await fetch(`${baseUrl}${route}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer malformed-not-a-jwt',
          },
          body: JSON.stringify({ language: 'en' }),
        });
        assert.equal(malformedRes.status, 401, `${route} must return 401 for malformed token`);

        const invalidSigRes = await fetch(`${baseUrl}${route}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${forgedJwt}`,
          },
          body: JSON.stringify({ language: 'en' }),
        });
        assert.equal(invalidSigRes.status, 401, `${route} must reject forged RS256 token via Firebase Admin`);
        const invalidBody = await invalidSigRes.json();
        assert.equal(invalidBody.error, 'AUTH_TOKEN_INVALID');
      }
    });
  });

  it('rejects missing, malformed, expired, invalid, and anonymous tokens, and derives req.auth.uid exclusively from verified token (ignoring req.body uid/role/email)', async () => {
    const testApp = express();
    testApp.use(express.json());

    const fakeVerifier = async (token: string): Promise<DecodedIdToken> => {
      if (token === 'valid.unverified-email.jwt') {
        return {
          uid: 'firebase-uid-123',
          email: 'member@example.com',
          email_verified: false,
          aud: 'alert-cascade-78f9p',
          auth_time: 1700000000,
          exp: 1900000000,
          iat: 1700000000,
          iss: 'https://securetoken.google.com/alert-cascade-78f9p',
          sub: 'firebase-uid-123',
          firebase: { identities: {}, sign_in_provider: 'password' },
        };
      }
      if (token === 'valid.anonymous.jwt') {
        return {
          uid: 'anon-uid-999',
          aud: 'alert-cascade-78f9p',
          auth_time: 1700000000,
          exp: 1900000000,
          iat: 1700000000,
          iss: 'https://securetoken.google.com/alert-cascade-78f9p',
          sub: 'anon-uid-999',
          firebase: { identities: {}, sign_in_provider: 'anonymous' },
        };
      }
      if (token === 'expired.user.jwt') {
        const err = new Error('Firebase ID token has expired.') as Error & { code?: string };
        err.code = 'auth/id-token-expired';
        throw err;
      }
      const err = new Error('Invalid Firebase ID token.') as Error & { code?: string };
      err.code = 'auth/argument-error';
      throw err;
    };

    const authMiddleware = createFirebaseAuthMiddleware({ verifyIdToken: fakeVerifier });

    testApp.post('/api/ai/test-protected', authMiddleware, (req, res) => {
      res.json({
        uid: req.auth?.uid,
        email: req.auth?.email,
        emailVerified: req.auth?.emailVerified,
        signInProvider: req.auth?.signInProvider,
      });
    });

    await withHttpServer(testApp, async (baseUrl) => {
      // 1. Missing header
      const rMissing = await fetch(`${baseUrl}/api/ai/test-protected`, { method: 'POST' });
      assert.equal(rMissing.status, 401);
      assert.equal((await rMissing.json()).error, 'AUTH_REQUIRED');

      // 2. Malformed scheme / empty Bearer / non-JWT
      for (const badAuth of ['Basic abc', 'Bearer ', 'Bearer onlytwo.parts', 'Token a.b.c']) {
        const rBad = await fetch(`${baseUrl}/api/ai/test-protected`, {
          method: 'POST',
          headers: { Authorization: badAuth },
        });
        assert.equal(rBad.status, 401, `Expected 401 for Authorization: ${badAuth}`);
      }

      // 3. Expired token
      const rExpired = await fetch(`${baseUrl}/api/ai/test-protected`, {
        method: 'POST',
        headers: { Authorization: 'Bearer expired.user.jwt' },
      });
      assert.equal(rExpired.status, 401);
      assert.equal((await rExpired.json()).error, 'AUTH_TOKEN_EXPIRED');

      // 4. Invalid signature / unrecognized token
      const rInvalid = await fetch(`${baseUrl}/api/ai/test-protected`, {
        method: 'POST',
        headers: { Authorization: 'Bearer bogus.invalid.jwt' },
      });
      assert.equal(rInvalid.status, 401);
      assert.equal((await rInvalid.json()).error, 'AUTH_TOKEN_INVALID');

      // 5. Anonymous Firebase token rejected
      const rAnon = await fetch(`${baseUrl}/api/ai/test-protected`, {
        method: 'POST',
        headers: { Authorization: 'Bearer valid.anonymous.jwt' },
      });
      assert.equal(rAnon.status, 401);
      assert.equal((await rAnon.json()).error, 'AUTH_NON_ANONYMOUS_REQUIRED');

      // 6. Valid non-anonymous token (emailVerified false allowed in Z-02A) + spoofed body claims ignored
      const rValid = await fetch(`${baseUrl}/api/ai/test-protected`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid.unverified-email.jwt',
        },
        body: JSON.stringify({
          uid: 'spoofed-victim-uid',
          email: 'dinasaad808@gmail.com',
          role: 'admin',
          emailVerified: true,
        }),
      });
      assert.equal(rValid.status, 200);
      const validBody = await rValid.json();
      assert.equal(validBody.uid, 'firebase-uid-123');
      assert.equal(validBody.email, 'member@example.com');
      assert.equal(validBody.emailVerified, false);
      assert.equal(validBody.signInProvider, 'password');
    });
  });

  it('apiClient sends Bearer token, retries once on 401 with refreshed token, rejects guests/anonymous without network calls, and never exposes tokens', async () => {
    let authPromptCount = 0;
    let fetchCalls = 0;

    // Guest (null user)
    const guestRes = await postAuthenticatedJsonWithDeps(
      '/api/ai/advisor',
      { prompt: 'hi', language: 'ar' },
      {
        getCurrentUser: () => null,
        onAuthRequired: () => {
          authPromptCount += 1;
        },
        fetchImpl: async () => {
          fetchCalls += 1;
          throw new Error('Should not call fetch for guest');
        },
      }
    );
    assert.equal(guestRes.ok, false);
    assert.equal(guestRes.status, 401);
    assert.equal(guestRes.authRequired, true);
    assert.equal(fetchCalls, 0);
    assert.equal(authPromptCount, 1);

    // Anonymous Firebase user rejected before network call
    const anonRes = await postAuthenticatedJsonWithDeps(
      '/api/ai/scan-shelf',
      { imageBase64: 'abc', language: 'en' },
      {
        getCurrentUser: () => ({
          uid: 'anon-1',
          isAnonymous: true,
          getIdToken: async () => 'secret-anon-token',
        }),
        fetchImpl: async () => {
          fetchCalls += 1;
          throw new Error('Should not call fetch for anonymous user');
        },
      }
    );
    assert.equal(anonRes.status, 401);
    assert.equal(anonRes.authRequired, true);
    assert.equal(fetchCalls, 0);

    // Single refresh retry on 401 -> succeeds on retry
    const seenAuthHeaders: string[] = [];
    const seenPayloads: unknown[] = [];
    let tokenCalls = 0;
    const retrySuccess = await postAuthenticatedJsonWithDeps<{ reply: string }>(
      '/api/ai/advisor',
      { language: 'ar', messages: [{ role: 'user', text: 'سيروم للترطيب' }] },
      {
        getCurrentUser: () => ({
          uid: 'u-1',
          isAnonymous: false,
          getIdToken: async (forceRefresh) => {
            tokenCalls += 1;
            return forceRefresh ? 'fresh-jwt-token-secret' : 'stale-jwt-token-secret';
          },
        }),
        fetchImpl: async (_url, init) => {
          const headers = (init?.headers || {}) as Record<string, string>;
          seenAuthHeaders.push(headers.Authorization || '');
          seenPayloads.push(JSON.parse(String(init?.body || '{}')));
          if (headers.Authorization === 'Bearer stale-jwt-token-secret') {
            return new Response(JSON.stringify({ error: 'AUTH_TOKEN_EXPIRED' }), { status: 401 });
          }
          return new Response(JSON.stringify({ reply: 'تم التحليل بنجاح' }), { status: 200 });
        },
      }
    );
    assert.equal(retrySuccess.ok, true);
    assert.equal(retrySuccess.status, 200);
    assert.equal(retrySuccess.data?.reply, 'تم التحليل بنجاح');
    assert.equal(tokenCalls, 2);
    assert.deepEqual(seenAuthHeaders, [
      'Bearer stale-jwt-token-secret',
      'Bearer fresh-jwt-token-secret',
    ]);
    assert.deepEqual(seenPayloads[0], {
      language: 'ar',
      messages: [{ role: 'user', text: 'سيروم للترطيب' }],
    });

    // Never retries indefinitely when refresh still returns 401, and never leaks token in result
    let boundedFetchCount = 0;
    const boundedFail = await postAuthenticatedJsonWithDeps(
      '/api/ai/compare',
      { productIds: ['lrp-effaclar', 'ordinary-niacinamide'], language: 'en' },
      {
        getCurrentUser: () => ({
          uid: 'u-2',
          isAnonymous: false,
          getIdToken: async (forceRefresh) =>
            forceRefresh ? 'sensitive-token-value-xyz' : 'sensitive-token-value-old',
        }),
        fetchImpl: async () => {
          boundedFetchCount += 1;
          return new Response(
            JSON.stringify({ error: 'AUTH_TOKEN_INVALID', messageEn: 'Please sign in again.' }),
            { status: 401 }
          );
        },
      }
    );
    assert.equal(boundedFetchCount, 2);
    assert.equal(boundedFail.status, 401);
    assert.equal(boundedFail.authRequired, true);
    const serialized = JSON.stringify(boundedFail);
    assert.ok(!serialized.includes('sensitive-token-value'));
  });

  it('preserves guest catalog browsing, deterministic Compare and Before You Buy data, and renders clear sign-in guidance without errors', () => {
    assert.ok(INITIAL_PRODUCTS.length >= 2);
    const p1 = INITIAL_PRODUCTS[0];
    const p2 = INITIAL_PRODUCTS[1];

    const compareData = buildDeterministicCompareSummary([p1, p2], 'en');
    assert.equal(compareData.aiEnriched, false);
    assert.ok(compareData.summary.includes(p1.name));
    assert.equal(compareData.highlights.length, 2);

    const buyEval = buildDeterministicBeforeYouBuy({
      product: p1,
      catalog: INITIAL_PRODUCTS,
      language: 'en',
    });
    assert.equal(buyEval.aiEnriched, false);
    assert.ok(['worth_considering', 'consider_carefully', 'probably_not_best_match'].includes(buyEval.verdict));
    assert.ok(buyEval.summary.length > 0);

    const compareHtml = renderToStaticMarkup(
      React.createElement(CompareModal, {
        isOpen: true,
        onClose: () => {},
        selectedProducts: [p1, p2],
        allProducts: INITIAL_PRODUCTS,
        onSelectProductAt: () => {},
        onAddProduct: () => {},
        onRemoveProductAt: () => {},
        onToggleWishlist: () => {},
        userRanks: {},
        isAuthenticated: false,
        onOpenAuth: () => {},
        language: 'en',
        theme: 'light',
      })
    );
    assert.ok(compareHtml.includes(p1.name));
    assert.ok(compareHtml.includes(p2.name));
    assert.ok(!compareHtml.includes('401'));

    const detailHtml = renderToStaticMarkup(
      React.createElement(ProductDetailModal, {
        isOpen: true,
        product: p1,
        status: 'unranked',
        onClose: () => {},
        onToggleWishlist: () => {},
        allProducts: INITIAL_PRODUCTS,
        isAuthenticated: false,
        onOpenAuth: () => {},
        language: 'en',
        theme: 'light',
      })
    );
    assert.ok(detailHtml.includes(p1.name));
    assert.ok(detailHtml.includes('Before You Buy'));

    const eduHtml = renderToStaticMarkup(
      React.createElement(BeautyEducationModal, {
        isOpen: true,
        onClose: () => {},
        allProducts: INITIAL_PRODUCTS,
        onSelectProduct: () => {},
        isAuthenticated: false,
        onOpenAuth: () => {},
        language: 'en',
        theme: 'light',
      })
    );
    assert.ok(eduHtml.includes('Zawq Beauty Science Guide'));
  });
});
