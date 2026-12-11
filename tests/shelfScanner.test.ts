import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { GoogleGenAI } from '@google/genai';

import { createApp } from '../server';
import {
  attachMediaStreamToVideo,
  checkCameraEnvironmentSupport,
  classifyCameraError,
  isVideoElementReadyForCapture,
  REAR_CAMERA_CONSTRAINTS,
  stopMediaStreamTracks,
} from '../src/services/shelfCamera';
import {
  classifyShelfScanError,
  DEFAULT_GEMINI_VISION_MODEL,
  FALLBACK_GEMINI_VISION_MODEL,
  MIN_SHELF_ITEM_CONFIDENCE_SCORE,
  parseAndSanitizeShelfModelOutput,
  resolveConfiguredGeminiApiKey,
  resolveShelfVisionModel,
  sanitizeDiagnosticSummary,
} from '../server/services/shelfScanAi';
import {
  BathroomShelfScanner,
  matchDetectedItemToTrustedProduct,
  normalizeShelfScanResult,
} from '../src/components/BathroomShelfScanner';
import { INITIAL_PRODUCTS } from '../src/data/products';

const PNG_MAGIC = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

function createVerifier() {
  return async (token: string): Promise<DecodedIdToken> => {
    const uid = token.split('.')[1] || 'shelf-user-1';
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

describe('Bathroom Shelf Scanner — Camera Lifecycle & AI Image Analysis', () => {
  it('C1: preserves rear-camera constraint and attaches MediaStream to mounted video element + handles play errors', async () => {
    assert.deepEqual((REAR_CAMERA_CONSTRAINTS.video as MediaTrackConstraints).facingMode, {
      ideal: 'environment',
    });

    const mockStream = { id: 'stream-1', getTracks: () => [] };
    let playCount = 0;
    const mountedVideo = {
      srcObject: null as unknown,
      play: async () => {
        playCount += 1;
      },
    };

    const okOutcome = await attachMediaStreamToVideo(mountedVideo, mockStream);
    assert.equal(okOutcome.ok, true);
    assert.equal(mountedVideo.srcObject, mockStream);
    assert.equal(playCount, 1);

    // Playback restricted error
    const blockedVideo = {
      srcObject: null as unknown,
      play: async () => {
        const err = new Error('play() failed because the user did not interact');
        err.name = 'NotAllowedError';
        throw err;
      },
    };
    const blockedOutcome = await attachMediaStreamToVideo(blockedVideo, mockStream);
    assert.equal(blockedOutcome.ok, false);
    assert.equal(blockedOutcome.errorCode, 'PLAYBACK_RESTRICTED');
    assert.ok(blockedOutcome.messageEn && blockedOutcome.messageAr);

    // Benign AbortError from immediate unmount/stop is treated as aborted, not an error banner
    const abortVideo = {
      srcObject: null as unknown,
      play: async () => {
        const err = new Error('The play() request was interrupted by a new load request.');
        err.name = 'AbortError';
        throw err;
      },
    };
    const abortOutcome = await attachMediaStreamToVideo(abortVideo, mockStream);
    assert.equal(abortOutcome.ok, false);
    assert.equal(abortOutcome.aborted, true);
  });

  it('C2: classifies camera permission denial, unavailable device, busy camera, and insecure context', () => {
    const insecure = checkCameraEnvironmentSupport(
      { isSecureContext: false },
      { mediaDevices: { getUserMedia: async () => ({}) } }
    );
    assert.equal(insecure.supported, false);
    assert.equal(insecure.errorCode, 'INSECURE_CONTEXT');
    assert.match(insecure.messageEn || '', /HTTPS/i);

    const missingApi = checkCameraEnvironmentSupport(
      { isSecureContext: true },
      { mediaDevices: undefined }
    );
    assert.equal(missingApi.supported, false);
    assert.equal(missingApi.errorCode, 'CAMERA_UNAVAILABLE');

    const okEnv = checkCameraEnvironmentSupport(
      { isSecureContext: true },
      { mediaDevices: { getUserMedia: async () => ({}) } }
    );
    assert.equal(okEnv.supported, true);

    const permDenied = classifyCameraError(
      Object.assign(new Error('Permission dismissed'), { name: 'NotAllowedError' }),
      'acquire'
    );
    assert.equal(permDenied.errorCode, 'PERMISSION_DENIED');
    assert.match(permDenied.messageEn, /permission/i);
    assert.ok(permDenied.messageAr.length > 0);

    const notFound = classifyCameraError(
      Object.assign(new Error('Requested device not found'), { name: 'NotFoundError' }),
      'acquire'
    );
    assert.equal(notFound.errorCode, 'DEVICE_NOT_FOUND');

    const busy = classifyCameraError(
      Object.assign(new Error('Could not start video source'), { name: 'NotReadableError' }),
      'acquire'
    );
    assert.equal(busy.errorCode, 'CAMERA_BUSY');
  });

  it('C3: stops all media stream tracks cleanly and blocks capture before video is ready', () => {
    let stopped = 0;
    const tracks = [
      {
        stop: () => {
          stopped += 1;
        },
      },
      {
        stop: () => {
          throw new Error('Track already ended');
        },
      },
      {
        stop: () => {
          stopped += 1;
        },
      },
    ];
    stopMediaStreamTracks({ getTracks: () => tracks });
    assert.equal(stopped, 2);

    // Readiness checks prevent blank-frame capture
    assert.equal(isVideoElementReadyForCapture(null), false);
    assert.equal(
      isVideoElementReadyForCapture({ readyState: 1, videoWidth: 640, videoHeight: 480 }),
      false
    );
    assert.equal(
      isVideoElementReadyForCapture({ readyState: 4, videoWidth: 0, videoHeight: 480 }),
      false
    );
    assert.equal(
      isVideoElementReadyForCapture({ readyState: 4, videoWidth: 640, videoHeight: 0 }),
      false
    );
    assert.equal(
      isVideoElementReadyForCapture({ readyState: 2, videoWidth: 1280, videoHeight: 720 }),
      true
    );
  });

  it('AI1: validates configured Gemini model and rejects placeholder or missing API key', async () => {
    assert.equal(DEFAULT_GEMINI_VISION_MODEL, 'gemini-4-hydrogen');
    assert.equal(resolveConfiguredGeminiApiKey(''), '');
    assert.equal(resolveConfiguredGeminiApiKey('   '), '');
    assert.equal(resolveConfiguredGeminiApiKey('MY_GEMINI_API_KEY'), '');
    assert.equal(resolveConfiguredGeminiApiKey('AIzaSyRealLookingKey123'), 'AIzaSyRealLookingKey123');

    assert.deepEqual(resolveShelfVisionModel('gemini-4-hydrogen'), {
      ok: true,
      model: 'gemini-4-hydrogen',
    });
    const deprecatedModel = resolveShelfVisionModel('gemini-1.5-flash');
    assert.equal(deprecatedModel.ok, false);

    // Missing API key -> 503 GEMINI_API_KEY_MISSING
    const appNoKey = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: null,
    });

    await withServer(appNoKey, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid.nokey1.jwt',
        },
        body: JSON.stringify({
          imageBase64: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
          mimeType: 'image/png',
          language: 'en',
        }),
      });
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.aiUnavailable, true);
      assert.equal(body.error, 'GEMINI_API_KEY_MISSING');
      assert.ok(body.messageEn && body.messageAr);
    });
  });

  it('AI2: distinguishes invalid/unavailable model, auth error, quota/rate-limit, network, timeout, and malformed output', async () => {
    const validRequestBody = JSON.stringify({
      imageBase64: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
      mimeType: 'image/png',
      language: 'en',
    });

    // 1. Deprecated / invalid local model config -> 502 AI_MODEL_UNAVAILABLE without calling SDK
    let calledOnBadConfig = false;
    const appBadModelConfig = createApp({
      verifyIdToken: createVerifier(),
      geminiVisionModel: 'gemini-1.5-flash',
      geminiClient: {
        models: {
          generateContent: async () => {
            calledOnBadConfig = true;
            return { text: '{}' };
          },
        },
      } as unknown as GoogleGenAI,
    });
    await withServer(appBadModelConfig, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.m1.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.equal(body.error, 'AI_MODEL_UNAVAILABLE');
      assert.equal(calledOnBadConfig, false);
    });

    // 2. Upstream 404 NOT_FOUND model error -> 502 AI_MODEL_UNAVAILABLE
    const appModel404 = createApp({
      verifyIdToken: createVerifier(),
      geminiVisionModel: 'gemini-custom-test-model',
      geminiClient: {
        models: {
          generateContent: async () => {
            const err = new Error('models/gemini-custom-test-model is not found for API version v1beta (NOT_FOUND)');
            (err as any).status = 404;
            throw err;
          },
        },
      } as unknown as GoogleGenAI,
    });
    await withServer(appModel404, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.m2.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 502);
      assert.equal((await res.json()).error, 'AI_MODEL_UNAVAILABLE');
    });

    // 3. Upstream 403 API key / permission failure -> 502 AI_AUTH_ERROR (no secret leakage)
    const appAuthFail = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: {
        models: {
          generateContent: async () => {
            const err = new Error('PERMISSION_DENIED: API key AIzaSySecretLeakTest12345 is invalid');
            (err as any).status = 403;
            throw err;
          },
        },
      } as unknown as GoogleGenAI,
    });
    await withServer(appAuthFail, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.m3.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 502);
      const raw = await res.text();
      assert.equal(raw.includes('AIzaSySecretLeakTest12345'), false);
      assert.equal(JSON.parse(raw).error, 'AI_AUTH_ERROR');
    });

    // 4. Quota / rate-limit 429 -> 429 AI_QUOTA_EXCEEDED + Retry-After + active cooldown on retry
    let quotaCalls = 0;
    const appQuota = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: {
        models: {
          generateContent: async () => {
            quotaCalls += 1;
            const err = new Error('429 RESOURCE_EXHAUSTED: retryDelay: "42s"');
            (err as any).status = 429;
            throw err;
          },
        },
      } as unknown as GoogleGenAI,
    });
    await withServer(appQuota, async (baseUrl) => {
      const res1 = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.m4.jwt' },
        body: validRequestBody,
      });
      assert.equal(res1.status, 429);
      assert.equal(res1.headers.get('retry-after'), '42');
      const body1 = await res1.json();
      assert.equal(body1.error, 'AI_QUOTA_EXCEEDED');
      assert.equal(body1.retryAfterSeconds, 42);

      // Cooldown prevents hammering upstream immediately
      const res2 = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.m4b.jwt' },
        body: validRequestBody,
      });
      assert.equal(res2.status, 429);
      assert.equal((await res2.json()).error, 'AI_QUOTA_EXCEEDED');
      assert.equal(quotaCalls, 1);
    });

    // 5. Network failure -> 503 AI_NETWORK_ERROR
    const appNetErr = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: {
        models: {
          generateContent: async () => {
            const err = new Error('fetch failed') as Error & { cause?: { code?: string } };
            err.cause = { code: 'ECONNREFUSED' };
            throw err;
          },
        },
      } as unknown as GoogleGenAI,
    });
    await withServer(appNetErr, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.m5.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 503);
      assert.equal((await res.json()).error, 'AI_NETWORK_ERROR');
    });

    // 6. Timeout -> 504 AI_TIMEOUT
    const appTimeout = createApp({
      verifyIdToken: createVerifier(),
      scanShelfTimeoutMs: 25,
      geminiClient: {
        models: {
          generateContent: async () =>
            new Promise((resolve) => setTimeout(() => resolve({ text: '{}' }), 250)),
        },
      } as unknown as GoogleGenAI,
    });
    await withServer(appTimeout, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.m6.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 504);
      assert.equal((await res.json()).error, 'AI_TIMEOUT');
    });

    // 7. Malformed / empty model output NEVER silently returns HTTP 200
    const appMalformed = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: {
        models: {
          generateContent: async () => ({ text: '{}' }),
        },
      } as unknown as GoogleGenAI,
    });
    await withServer(appMalformed, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.m7.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.equal(body.aiUnavailable, true);
      assert.equal(body.error, 'AI_INVALID_RESPONSE');
    });
  });

  it('AI3: redacts secrets & image data in diagnostics and parses valid / fenced Gemini Vision responses', async () => {
    const redacted = sanitizeDiagnosticSummary(
      'Failed key=AIzaSySecret1234567890 Bearer eyJhbGciOi.abc.xyz data:image/jpeg;base64,/9j/4AAQSkZJRg=='
    );
    assert.equal(redacted.includes('AIzaSySecret'), false);
    assert.equal(redacted.includes('eyJhbGciOi'), false);
    assert.equal(redacted.includes('/9j/4AAQSkZJRg=='), false);
    assert.match(redacted, /\[API_KEY_REDACTED\]/);
    assert.match(redacted, /\[IMAGE_DATA_REDACTED\]/);

    // Direct classifier sanity
    const safetyErr = classifyShelfScanError(
      parseAndSanitizeShelfModelOutput.bind(null, { promptFeedback: { blockReason: 'SAFETY' } }, new Map())
    );
    assert.equal(safetyErr.errorCode, 'AI_SERVICE_ERROR');

    // Full HTTP success with fenced JSON output and trusted catalog filtering
    let capturedModel = '';
    let capturedThinkingLevel: unknown = undefined;
    const appSuccess = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: {
        models: {
          generateContent: async (req: {
            model: string;
            config?: { thinkingConfig?: { thinkingLevel?: unknown } };
          }) => {
            capturedModel = req.model;
            capturedThinkingLevel = req.config?.thinkingConfig?.thinkingLevel;
            return {
              text: `\`\`\`json
{
  "detectedItems": [
    {
      "name": "${INITIAL_PRODUCTS[0].name}",
      "brand": "${INITIAL_PRODUCTS[0].brand}",
      "category": "${INITIAL_PRODUCTS[0].category}",
      "activeIngredient": "Niacinamide"
    }
  ],
  "routineGaps": [
    { "gap": "Daily Broad-Spectrum Sunscreen", "reason": "Morning UV defense", "urgency": "High" }
  ],
  "diagnosisSummary": "Great barrier-friendly shelf with room for daily SPF.",
  "recommendedProductIds": ["${INITIAL_PRODUCTS[0].id}", "untrusted-hallucinated-id"]
}
\`\`\``,
            };
          },
        },
      } as unknown as GoogleGenAI,
    });

    await withServer(appSuccess, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.ok1.jwt' },
        body: JSON.stringify({
          imageBase64: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
          mimeType: 'image/png',
          language: 'en',
        }),
      });
      assert.equal(res.status, 200);
      assert.equal(capturedModel, 'gemini-4-hydrogen');
      assert.equal(capturedThinkingLevel, 'LOW');
      const body = await res.json();
      assert.equal(body.detectedItems.length, 1);
      assert.equal(body.detectedItems[0].name, INITIAL_PRODUCTS[0].name);
      assert.equal(body.routineGaps.length, 1);
      assert.deepEqual(body.recommendedProductIds, [INITIAL_PRODUCTS[0].id]);
      assert.match(body.diagnosisSummary, /daily SPF/i);
    });
  });

  it('AI4: retries transient 503 high-demand errors, falls back to gemini-3.5-flash-lite, and classifies persistent 503 cleanly', async () => {
    const validRequestBody = JSON.stringify({
      imageBase64: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
      mimeType: 'image/png',
      language: 'en',
    });

    const validJsonText = JSON.stringify({
      detectedItems: [
        {
          name: INITIAL_PRODUCTS[0].name,
          brand: INITIAL_PRODUCTS[0].brand,
          category: INITIAL_PRODUCTS[0].category,
        },
      ],
      routineGaps: [],
      diagnosisSummary: 'Recovered from transient spike.',
      recommendedProductIds: [INITIAL_PRODUCTS[0].id],
    });

    const make503Error = () => {
      const err = new Error(
        JSON.stringify({
          error: {
            code: 503,
            message: 'This model is currently experiencing high demand. Spikes in demand are usually temporary.',
            status: 'UNAVAILABLE',
          },
        })
      );
      (err as any).status = 503;
      return err;
    };

    // 1. Transient 503 on first attempt succeeds on retry of gemini-4-hydrogen
    const seenModelsRetry: string[] = [];
    const appRetryOk = createApp({
      verifyIdToken: createVerifier(),
      scanShelfRetryDelayMs: 0,
      geminiClient: {
        models: {
          generateContent: async (req: { model: string }) => {
            seenModelsRetry.push(req.model);
            if (seenModelsRetry.length === 1) {
              throw make503Error();
            }
            return { text: validJsonText };
          },
        },
      } as unknown as GoogleGenAI,
    });
    await withServer(appRetryOk, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.r1.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 200);
      assert.deepEqual(seenModelsRetry, [
        DEFAULT_GEMINI_VISION_MODEL,
        DEFAULT_GEMINI_VISION_MODEL,
      ]);
    });

    // 2. Persistent 503 on both gemini-4-hydrogen attempts falls back to gemini-3.5-flash-lite
    const seenCallsFallback: Array<{ model: string; hasThinkingConfig: boolean }> = [];
    const appFallbackOk = createApp({
      verifyIdToken: createVerifier(),
      scanShelfRetryDelayMs: 0,
      geminiClient: {
        models: {
          generateContent: async (req: { model: string; config?: { thinkingConfig?: unknown } }) => {
            seenCallsFallback.push({
              model: req.model,
              hasThinkingConfig: Boolean(req.config?.thinkingConfig),
            });
            if (req.model === DEFAULT_GEMINI_VISION_MODEL) {
              throw make503Error();
            }
            return { text: validJsonText };
          },
        },
      } as unknown as GoogleGenAI,
    });
    await withServer(appFallbackOk, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.r2.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 200);
      assert.deepEqual(seenCallsFallback, [
        { model: DEFAULT_GEMINI_VISION_MODEL, hasThinkingConfig: true },
        { model: DEFAULT_GEMINI_VISION_MODEL, hasThinkingConfig: true },
        { model: FALLBACK_GEMINI_VISION_MODEL, hasThinkingConfig: false },
      ]);
    });

    // 3. Persistent 503 across all attempts returns 503 AI_SERVICE_UNAVAILABLE with Retry-After and bilingual guidance
    const appAll503 = createApp({
      verifyIdToken: createVerifier(),
      scanShelfRetryDelayMs: 0,
      geminiClient: {
        models: {
          generateContent: async () => {
            throw make503Error();
          },
        },
      } as unknown as GoogleGenAI,
    });
    await withServer(appAll503, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.r3.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 503);
      assert.equal(res.headers.get('retry-after'), '10');
      const body = await res.json();
      assert.equal(body.aiUnavailable, true);
      assert.equal(body.error, 'AI_SERVICE_UNAVAILABLE');
      assert.equal(body.retryable, true);
      assert.equal(body.retryAfterSeconds, 10);
      assert.match(body.messageEn, /high demand/i);
      assert.ok(body.messageAr.length > 0);
    });

    // 4. Primary 503 is preserved if fallback model returns 404 NOT_FOUND
    const appFallback404 = createApp({
      verifyIdToken: createVerifier(),
      scanShelfRetryDelayMs: 0,
      geminiClient: {
        models: {
          generateContent: async (req: { model: string }) => {
            if (req.model === FALLBACK_GEMINI_VISION_MODEL) {
              const err = new Error('models/gemini-3.5-flash-lite is not found (NOT_FOUND)');
              (err as any).status = 404;
              throw err;
            }
            throw make503Error();
          },
        },
      } as unknown as GoogleGenAI,
    });
    await withServer(appFallback404, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.r4.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.error, 'AI_SERVICE_UNAVAILABLE');
    });
  });

  it('UP1: returns HTTP 200 MATCHES_FOUND with catalog match metadata and rejects hallucinated catalog IDs', async () => {
    const firstProd = INITIAL_PRODUCTS[0];
    const validRequestBody = JSON.stringify({
      imageBase64: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
      mimeType: 'image/png',
      language: 'en',
    });

    const appMatch = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: {
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              analysisStatus: 'MATCHES_FOUND',
              detectedItems: [
                {
                  name: firstProd.name,
                  brand: firstProd.brand,
                  category: firstProd.category,
                  activeIngredient: firstProd.ingredients?.[0] || 'Niacinamide',
                  confidence: 'high',
                  confidenceScore: 0.94,
                  matchedProductId: firstProd.id,
                },
              ],
              unidentifiedCount: 0,
              routineGaps: [],
              diagnosisSummary: 'Catalog product identified cleanly.',
              recommendedProductIds: [firstProd.id, 'bogus-id-999'],
            }),
          }),
        },
      } as unknown as GoogleGenAI,
    });

    await withServer(appMatch, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.up1.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.analysisStatus, 'MATCHES_FOUND');
      assert.equal(body.unidentifiedCount, 0);
      assert.equal(body.detectedItems.length, 1);
      assert.equal(body.products.length, 1);
      assert.equal(body.detectedItems[0].inCatalog, true);
      assert.equal(body.detectedItems[0].matchType, 'catalog_match');
      assert.equal(body.detectedItems[0].matchedProductId, firstProd.id);
      assert.deepEqual(body.recommendedProductIds, [firstProd.id]);
    });
  });

  it('UP2: classifies empty products/detectedItems and low-confidence guesses as HTTP 200 NO_MATCHES (never AI_INVALID_RESPONSE)', async () => {
    const makeReqBody = (language: 'en' | 'ar') =>
      JSON.stringify({
        imageBase64: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
        mimeType: 'image/png',
        language,
      });

    // Case A: empty detectedItems array -> 200 NO_MATCHES
    const appEmptyArray = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: {
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              analysisStatus: 'NO_MATCHES',
              detectedItems: [],
              unidentifiedCount: 1,
              routineGaps: [],
              diagnosisSummary: '',
              recommendedProductIds: [],
            }),
          }),
        },
      } as unknown as GoogleGenAI,
    });

    await withServer(appEmptyArray, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.up2a.jwt' },
        body: makeReqBody('ar'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.analysisStatus, 'NO_MATCHES');
      assert.deepEqual(body.detectedItems, []);
      assert.deepEqual(body.products, []);
      assert.equal(body.unidentifiedCount, 1);
      assert.match(body.diagnosisSummary, /لم نتمكن من التعرّف على منتجات معروفة/);
      assert.equal(body.aiUnavailable, undefined);
      assert.equal(body.error, undefined);
    });

    // Case B: empty `products: []` alias without `detectedItems` -> still 200 NO_MATCHES
    const appEmptyProductsAlias = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: {
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              products: [],
            }),
          }),
        },
      } as unknown as GoogleGenAI,
    });

    await withServer(appEmptyProductsAlias, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.up2b.jwt' },
        body: makeReqBody('en'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.analysisStatus, 'NO_MATCHES');
      assert.deepEqual(body.detectedItems, []);
      assert.deepEqual(body.products, []);
    });

    // Case C: only low-confidence (< 0.6) or placeholder items -> filtered out cleanly into NO_MATCHES
    const appLowConfidence = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: {
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              analysisStatus: 'MATCHES_FOUND',
              detectedItems: [
                {
                  name: 'Blurry Bottle',
                  brand: 'Unknown',
                  category: 'Skincare',
                  confidence: 'low',
                  confidenceScore: MIN_SHELF_ITEM_CONFIDENCE_SCORE - 0.25,
                },
                {
                  name: 'Unknown Product',
                  brand: 'Unknown Brand',
                  category: 'Skincare',
                  confidence: 'high',
                  confidenceScore: 0.9,
                },
              ],
              routineGaps: [],
              diagnosisSummary: '',
              recommendedProductIds: [],
            }),
          }),
        },
      } as unknown as GoogleGenAI,
    });

    await withServer(appLowConfidence, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.up2c.jwt' },
        body: makeReqBody('en'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.analysisStatus, 'NO_MATCHES');
      assert.deepEqual(body.detectedItems, []);
      assert.equal(body.unidentifiedCount, 2);
    });
  });

  it('UP3: preserves visually recognized products NOT in ZAWQ catalog without brand-only false catalog matching', async () => {
    const validRequestBody = JSON.stringify({
      imageBase64: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
      mimeType: 'image/png',
      language: 'en',
    });

    // Even if Gemini passes a wrong matchedProductId of another CeraVe item in catalog,
    // backend name overlap check & frontend matcher must NOT falsely map a distinct product by brand alone.
    const ceraveCatalogItem = INITIAL_PRODUCTS.find((p) => p.brand.toLowerCase().includes('cerave')) || INITIAL_PRODUCTS[0];
    const appNonCatalog = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: {
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              analysisStatus: 'MATCHES_FOUND',
              detectedItems: [
                {
                  name: 'Skin Renewing Vitamin C Eye Cream',
                  brand: ceraveCatalogItem.brand,
                  category: 'Skincare',
                  activeIngredient: 'Vitamin C',
                  confidence: 'high',
                  confidenceScore: 0.88,
                  matchedProductId: ceraveCatalogItem.id,
                },
              ],
              unidentifiedCount: 0,
              routineGaps: [],
              diagnosisSummary: 'Recognized an external product not yet listed in ZAWQ.',
              recommendedProductIds: [],
            }),
          }),
        },
      } as unknown as GoogleGenAI,
    });

    await withServer(appNonCatalog, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.up3.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.analysisStatus, 'MATCHES_FOUND');
      assert.equal(body.detectedItems.length, 1);
      assert.equal(body.detectedItems[0].name, 'Skin Renewing Vitamin C Eye Cream');
      assert.equal(body.detectedItems[0].inCatalog, false);
      assert.equal(body.detectedItems[0].matchType, 'recognized_not_in_catalog');
      assert.equal(body.detectedItems[0].matchedProductId, undefined);

      // Frontend catalog matcher must also refuse brand-only fallback match
      const matched = matchDetectedItemToTrustedProduct(body.detectedItems[0], INITIAL_PRODUCTS);
      assert.equal(matched, undefined);
    });
  });

  it('UP4: handles mixed shelf into PARTIAL_MATCHES without fabricating unknown product names or IDs', async () => {
    const firstProd = INITIAL_PRODUCTS[0];
    const validRequestBody = JSON.stringify({
      imageBase64: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
      mimeType: 'image/png',
      language: 'en',
    });

    const appPartial = createApp({
      verifyIdToken: createVerifier(),
      geminiClient: {
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              analysisStatus: 'PARTIAL_MATCHES',
              detectedItems: [
                {
                  name: firstProd.name,
                  brand: firstProd.brand,
                  category: firstProd.category,
                  confidence: 'high',
                  confidenceScore: 0.91,
                },
                {
                  name: 'Indistinct Green Tube',
                  brand: 'Unreadable',
                  category: 'Skincare',
                  confidence: 'low',
                  confidenceScore: 0.35,
                  recognized: false,
                },
              ],
              unidentifiedCount: 1,
              unidentifiedNotes: ['One frosted bottle in the back row was out of focus.'],
              routineGaps: [],
              diagnosisSummary: 'Identified one clear product; another bottle could not be read reliably.',
              recommendedProductIds: [],
            }),
          }),
        },
      } as unknown as GoogleGenAI,
    });

    await withServer(appPartial, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid.up4.jwt' },
        body: validRequestBody,
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.analysisStatus, 'PARTIAL_MATCHES');
      assert.equal(body.detectedItems.length, 1);
      assert.equal(body.detectedItems[0].matchedProductId, firstProd.id);
      assert.equal(body.unidentifiedCount, 2);
      assert.deepEqual(body.unidentifiedNotes, ['One frosted bottle in the back row was out of focus.']);
    });
  });

  it('UP5: still classifies empty provider text and malformed JSON as 502 AI_INVALID_RESPONSE (TECHNICAL_FAILURE)', async () => {
    const validRequestBody = JSON.stringify({
      imageBase64: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
      mimeType: 'image/png',
      language: 'en',
    });

    for (const [label, providerText] of [
      ['empty_string', '   '],
      ['malformed_json', '{ "detectedItems": [ '],
      ['non_object_json', '["unexpected-array"]'],
    ] as const) {
      const appBroken = createApp({
        verifyIdToken: createVerifier(),
        geminiClient: {
          models: {
            generateContent: async () => ({ text: providerText }),
          },
        } as unknown as GoogleGenAI,
      });

      await withServer(appBroken, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/ai/scan-shelf`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer valid.up5${label.replace(/_/g, '')}.jwt`,
          },
          body: validRequestBody,
        });
        assert.equal(res.status, 502, `Expected 502 for ${label}`);
        const body = await res.json();
        assert.equal(body.aiUnavailable, true);
        assert.equal(body.error, 'AI_INVALID_RESPONSE');
      });
    }
  });

  it('UP6: normalizes NO_MATCHES & PARTIAL_MATCHES on frontend and renders friendly NO_MATCHES AR/EN UI instead of technical error', () => {
    const trustedIds = new Set(INITIAL_PRODUCTS.map((p) => p.id));
    const normalizedEmpty = normalizeShelfScanResult({ analysisStatus: 'NO_MATCHES', products: [] }, trustedIds);
    assert.ok(normalizedEmpty);
    assert.equal(normalizedEmpty?.analysisStatus, 'NO_MATCHES');
    assert.deepEqual(normalizedEmpty?.detectedItems, []);

    assert.equal(normalizeShelfScanResult(null, trustedIds), null);
    assert.equal(normalizeShelfScanResult({ aiUnavailable: true, error: 'AI_INVALID_RESPONSE' }, trustedIds), null);

    // Arabic NO_MATCHES UI
    const arHtml = renderToStaticMarkup(
      React.createElement(BathroomShelfScanner, {
        products: INITIAL_PRODUCTS,
        language: 'ar',
        theme: 'dark',
        isAuthenticated: true,
        initialCapturedImage: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
        initialScanResult: normalizedEmpty,
      })
    );
    assert.ok(arHtml.includes('لم نتمكن من التعرّف على منتجات معروفة في الصورة.'));
    assert.ok(
      arHtml.includes('قد يكون المنتج جديدًا أو غير موجود في مكتبتنا بعد. يمكنكِ إضافته يدويًا أو تجربة صورة أوضح.')
    );
    assert.ok(arHtml.includes('data-testid="shelf-scanner-manual-add-btn"'));
    assert.ok(arHtml.includes('data-testid="shelf-scanner-retry-btn"'));
    assert.ok(arHtml.includes('data-testid="shelf-scanner-return-btn"'));
    assert.equal(arHtml.includes('استجابة غير صالحة أو فارغة من الخادم'), false);
    assert.equal(arHtml.includes('data-testid="shelf-scanner-scan-error"'), false);

    // PARTIAL_MATCHES UI renders partial banner + non-catalog visual badge
    const partialResult = normalizeShelfScanResult(
      {
        analysisStatus: 'PARTIAL_MATCHES',
        detectedItems: [
          {
            name: 'Indie Barrier Mist',
            brand: 'Local Brand',
            category: 'Skincare',
            inCatalog: false,
            matchType: 'recognized_not_in_catalog',
          },
        ],
        unidentifiedCount: 2,
        routineGaps: [],
        diagnosisSummary: 'Recognized 1 item; 2 items unreadable.',
        recommendedProductIds: [],
      },
      trustedIds
    );
    const partialHtml = renderToStaticMarkup(
      React.createElement(BathroomShelfScanner, {
        products: INITIAL_PRODUCTS,
        language: 'en',
        theme: 'light',
        isAuthenticated: true,
        initialCapturedImage: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
        initialScanResult: partialResult,
      })
    );
    assert.ok(partialHtml.includes('data-testid="shelf-scanner-partial-notice"'));
    assert.ok(partialHtml.includes('2 other visible item(s) could not be reliably recognized'));
    assert.ok(partialHtml.includes('Recognized · Not in Catalog'));
    assert.ok(partialHtml.includes('Indie Barrier Mist'));
  });
});
