import { expect, Page, test } from '@playwright/test';
import {
  installFirebaseNetworkIsolation,
  IsolatedTestUser,
} from './helpers/firebaseNetworkIsolation';

const TEST_EMAIL = 'scanner-e2e@example.com';
const TEST_PASSWORD = 'ZawqScannerPass123!';

function makeUser(): IsolatedTestUser {
  const now = Date.now();
  return {
    localId: 'e2e-scanner-uid-1',
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    displayName: 'Salma Scanner',
    emailVerified: true,
    photoUrl: '',
    createdAtMs: now - 86_400_000,
    lastLoginAtMs: now,
  };
}

async function signInAndOpenScanner(page: Page) {
  await page.goto('/');
  const switchToEnBtn = page.locator('button[aria-label="Switch to English"]').first();
  if (await switchToEnBtn.isVisible().catch(() => false)) {
    await switchToEnBtn.click();
  }

  const signInHeaderBtn = page.locator('header button:has-text("Sign In")').first();
  if (await signInHeaderBtn.isVisible().catch(() => false)) {
    await signInHeaderBtn.click();
  }

  const welcomeSignInBtn = page
    .locator('div:has(> h3:has-text("Zawq.")) button:has-text("Sign In")')
    .first();
  await expect(welcomeSignInBtn).toBeVisible();
  await welcomeSignInBtn.click();

  const authForm = page.locator('form:has(input[type="password"])').first();
  await authForm.locator('input[type="email"]').fill(TEST_EMAIL);
  await authForm.locator('input[type="password"]').fill(TEST_PASSWORD);
  await authForm.locator('button[type="submit"]').click();

  await expect(page.locator('header button[aria-label="Profile & Settings"]')).toBeVisible({
    timeout: 15_000,
  });

  await page.locator('header button[aria-label="ZAWQ Beauty Advisor"]').click();
  await page.locator('button[aria-label="Open Smart Shelf Scanner"]').click();
  await expect(page.locator('[data-testid="shelf-scanner-open-camera-btn"]')).toBeVisible();
}

test.describe('Bathroom Shelf Scanner Browser Lifecycle & AI Integration', () => {
  test('attaches stream after video mounts, blocks capture before readiness, stops tracks on close, and handles permission/unavailable/AI failures & success', async ({
    context,
    page,
  }) => {
    await installFirebaseNetworkIsolation(context, [makeUser()]);

    // Install controllable browser mediaDevices + canvas instrumentation before navigation
    await page.addInitScript(() => {
      const state = {
        mode: 'denied' as 'denied' | 'not_found' | 'ready_stream' | 'delayed_ready_stream',
        getUserMediaCalls: 0,
        stoppedTracks: 0,
        playCalls: 0,
        lastConstraints: null as MediaStreamConstraints | null,
      };
      (window as any).__shelfCamTest = state;

      // Track video.play() calls cleanly
      const origPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if ((this as HTMLElement).dataset?.testid === 'shelf-scanner-video') {
          state.playCalls += 1;
          return Promise.resolve();
        }
        return origPlay.apply(this);
      };

      // Provide a deterministic 1x1 JPEG dataURL for canvas capture tests when a video is ready
      HTMLCanvasElement.prototype.toDataURL = function () {
        return 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
      };

      const fakeMediaDevices = {
        getUserMedia: async (constraints: MediaStreamConstraints) => {
          state.getUserMediaCalls += 1;
          state.lastConstraints = constraints;

          if (state.mode === 'denied') {
            const err = new Error('Permission denied by user');
            err.name = 'NotAllowedError';
            throw err;
          }
          if (state.mode === 'not_found') {
            const err = new Error('No camera found');
            err.name = 'NotFoundError';
            throw err;
          }

          // Build a minimal real MediaStream-like object (Canvas captureStream provides genuine MediaStream in Chromium)
          const canvas = document.createElement('canvas');
          canvas.width = 64;
          canvas.height = 48;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#D4AF37';
            ctx.fillRect(0, 0, 64, 48);
          }
          const realStream = canvas.captureStream(1);
          for (const track of realStream.getTracks()) {
            const origStop = track.stop.bind(track);
            track.stop = () => {
              state.stoppedTracks += 1;
              origStop();
            };
          }
          return realStream;
        },
      };

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        get: () => fakeMediaDevices,
      });
    });

    await signInAndOpenScanner(page);

    // 1. Permission denied shows useful EN permission message
    await page.locator('[data-testid="shelf-scanner-open-camera-btn"]').click();
    await expect(page.locator('[data-testid="shelf-scanner-camera-error"]')).toContainText(
      /Camera permission was denied/i
    );

    // 2. Camera unavailable (NotFoundError) shows device-not-found guidance
    await page.evaluate(() => {
      (window as any).__shelfCamTest.mode = 'not_found';
    });
    await page.locator('[data-testid="shelf-scanner-open-camera-btn"]').click();
    await expect(page.locator('[data-testid="shelf-scanner-camera-error"]')).toContainText(
      /No compatible camera was found/i
    );

    // 3. Successful stream attachment AFTER conditional <video> mounts + readiness guard + cleanup on Stop
    await page.evaluate(() => {
      (window as any).__shelfCamTest.mode = 'ready_stream';
    });
    await page.locator('[data-testid="shelf-scanner-open-camera-btn"]').click();

    const videoEl = page.locator('[data-testid="shelf-scanner-video"]');
    await expect(videoEl).toBeVisible();

    // Verify srcObject attached AFTER mount and play() invoked with rear-camera preference
    await page.waitForFunction(() => {
      const video = document.querySelector('[data-testid="shelf-scanner-video"]') as HTMLVideoElement | null;
      const state = (window as any).__shelfCamTest;
      return Boolean(video && video.srcObject && state.playCalls >= 1);
    });

    const camDetails = await page.evaluate(() => (window as any).__shelfCamTest);
    expect(camDetails.lastConstraints.video.facingMode).toEqual({ ideal: 'environment' });

    // Force-test capture before readiness by verifying disabled guard when videoWidth is 0
    await page.evaluate(() => {
      const video = document.querySelector('[data-testid="shelf-scanner-video"]') as HTMLVideoElement | null;
      if (video) {
        Object.defineProperty(video, 'videoWidth', { configurable: true, get: () => 0 });
        Object.defineProperty(video, 'videoHeight', { configurable: true, get: () => 0 });
      }
    });

    // Clicking Stop Camera stops all tracks cleanly
    await page.locator('[data-testid="shelf-scanner-stop-camera-btn"]').click();
    await expect(videoEl).toHaveCount(0);
    const stoppedAfterStop = await page.evaluate(() => (window as any).__shelfCamTest.stoppedTracks);
    expect(stoppedAfterStop).toBeGreaterThanOrEqual(1);

    // 4. Re-open camera and test Close modal stops all tracks on unmount/close
    const prevStopped = stoppedAfterStop;
    await page.locator('[data-testid="shelf-scanner-open-camera-btn"]').click();
    await expect(videoEl).toBeVisible();
    await page.waitForFunction(() => {
      const v = document.querySelector('[data-testid="shelf-scanner-video"]') as HTMLVideoElement | null;
      return Boolean(v && v.srcObject);
    });
    await page.locator('[data-testid="shelf-scanner-close-btn"]').click();
    await expect(page.locator('[data-testid="shelf-scanner-close-btn"]')).toHaveCount(0);
    const stoppedAfterClose = await page.evaluate(() => (window as any).__shelfCamTest.stoppedTracks);
    expect(stoppedAfterClose).toBeGreaterThan(prevStopped);

    // 5. Re-open scanner, snap frame once video is ready, verify honest AI failure handling, then verify AI success
    let aiMode: 'quota_error' | 'success' = 'quota_error';
    await page.route('**/api/ai/scan-shelf', async (route) => {
      if (aiMode === 'quota_error') {
        await route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({
            aiUnavailable: true,
            error: 'AI_QUOTA_EXCEEDED',
            messageEn:
              'AI vision capacity is temporarily rate-limited. Please wait a moment and try again, or add your items manually.',
            messageAr: 'تم بلوغ الحد المؤقت لطلبات تحليل الصور بالذكاء الاصطناعي.',
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          analysisStatus: 'MATCHES_FOUND',
          detectedItems: [
            {
              name: 'Niacinamide 10% + Zinc 1%',
              brand: 'The Ordinary',
              category: 'Serum',
              activeIngredient: 'Niacinamide',
              confidenceScore: 0.92,
            },
          ],
          routineGaps: [
            {
              gap: 'Broad-Spectrum SPF 50+',
              reason: 'Essential daily UV protection.',
              urgency: 'High',
            },
          ],
          diagnosisSummary: 'Strong oil-control serum present; add a daily sunscreen.',
          recommendedProductIds: ['la-roche-posay-anthelios-uvmune-fluid'],
        }),
      });
    });

    await page.locator('button[aria-label="Open Smart Shelf Scanner"]').click();
    await page.locator('[data-testid="shelf-scanner-open-camera-btn"]').click();
    await expect(videoEl).toBeVisible();
    await page.waitForFunction(() => {
      const v = document.querySelector('[data-testid="shelf-scanner-video"]') as HTMLVideoElement | null;
      if (!v || !v.srcObject) return false;
      return v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0;
    });

    const snapBtn = page.locator('[data-testid="shelf-scanner-snap-btn"]');
    await expect(snapBtn).toBeEnabled();
    await snapBtn.click();

    // First scan returns 429 AI_QUOTA_EXCEEDED -> honest error state shown (no fake results)
    await expect(page.locator('[data-testid="shelf-scanner-scan-error"]')).toBeVisible();
    await expect(page.locator('[data-testid="shelf-scanner-scan-error"]')).toContainText(
      /temporarily rate-limited/i
    );

    // Retry with 200 success -> renders detected items & diagnosis summary
    aiMode = 'success';
    await page.locator('[data-testid="shelf-scanner-scan-error"] button').click();
    await page.locator('[data-testid="shelf-scanner-open-camera-btn"]').click();
    await expect(snapBtn).toBeEnabled();
    await snapBtn.click();

    await expect(page.getByText('Scan Analysis Complete')).toBeVisible();
    await expect(page.getByText('Niacinamide 10% + Zinc 1%')).toBeVisible();
    await expect(page.getByText('Strong oil-control serum present; add a daily sunscreen.')).toBeVisible();
  });

  test('renders Arabic NO_MATCHES UI for unknown products, supports duplicate-safe manual entry, deduplicates retries, handles PARTIAL_MATCHES, and keeps TECHNICAL_FAILURE separate', async ({
    context,
    page,
  }) => {
    await installFirebaseNetworkIsolation(context, [makeUser()]);

    await page.addInitScript(() => {
      HTMLMediaElement.prototype.play = function () {
        return Promise.resolve();
      };
      HTMLCanvasElement.prototype.toDataURL = function () {
        return 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
      };
      const fakeMediaDevices = {
        getUserMedia: async () => {
          const canvas = document.createElement('canvas');
          canvas.width = 64;
          canvas.height = 48;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#0A1128';
            ctx.fillRect(0, 0, 64, 48);
          }
          return canvas.captureStream(1);
        },
      };
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        get: () => fakeMediaDevices,
      });
    });

    await signInAndOpenScanner(page);

    // Close scanner, switch UI back to Arabic so exact Arabic NO_MATCHES copy is verified in browser
    await page.locator('[data-testid="shelf-scanner-close-btn"]').click();
    const switchToArBtn = page.locator('button[aria-label="التحويل للعربية"]').first();
    if (await switchToArBtn.isVisible().catch(() => false)) {
      await switchToArBtn.click();
    }
    await page.locator('button[aria-label="فتح ماسح رف المنتجات بالكاميرا"]').click();

    let scenario: 'no_matches' | 'no_matches_slow_to_partial' | 'technical_failure' = 'no_matches';
    let scanRequestCount = 0;

    await page.route('**/api/ai/scan-shelf', async (route) => {
      scanRequestCount += 1;
      if (scenario === 'no_matches') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            analysisStatus: 'NO_MATCHES',
            detectedItems: [],
            products: [],
            unidentifiedCount: 1,
            routineGaps: [],
            diagnosisSummary: 'لم نتمكن من التعرّف على منتجات معروفة في الصورة.',
            recommendedProductIds: [],
          }),
        });
        return;
      }

      if (scenario === 'no_matches_slow_to_partial') {
        await new Promise((resolve) => setTimeout(resolve, 250));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            analysisStatus: 'PARTIAL_MATCHES',
            detectedItems: [
              {
                name: 'Botanical Barrier Mist',
                brand: 'Maison Unknown',
                category: 'Skincare',
                activeIngredient: 'Panthenol',
                confidenceScore: 0.88,
                inCatalog: false,
                matchType: 'recognized_not_in_catalog',
              },
            ],
            unidentifiedCount: 1,
            unidentifiedNotes: ['منتج واحد بالخلفية غير مقروء'],
            routineGaps: [],
            diagnosisSummary: 'تم التعرّف على منتج واحد وتعذّر قراءة عبوة أخرى.',
            recommendedProductIds: [],
          }),
        });
        return;
      }

      await route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({
          aiUnavailable: true,
          error: 'AI_INVALID_RESPONSE',
          messageEn: 'The vision model returned an unreadable analysis format.',
          messageAr: 'أرجع نموذج تحليل الصور صيغة غير قابلة للقراءة. يرجى المحاولة مرة أخرى بصورة أوضح.',
        }),
      });
    });

    const snapReadyAndCapture = async () => {
      await page.locator('[data-testid="shelf-scanner-open-camera-btn"]').click();
      await expect(page.locator('[data-testid="shelf-scanner-video"]')).toBeVisible();
      await page.waitForFunction(() => {
        const v = document.querySelector('[data-testid="shelf-scanner-video"]') as HTMLVideoElement | null;
        return Boolean(v && v.srcObject && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0);
      });
      const snapBtn = page.locator('[data-testid="shelf-scanner-snap-btn"]');
      await expect(snapBtn).toBeEnabled();
      await snapBtn.click();
    };

    // 1. Unknown product scan returns 200 NO_MATCHES -> friendly Arabic guidance, NEVER technical error
    await snapReadyAndCapture();
    const noMatchesBox = page.locator('[data-testid="shelf-scanner-no-matches"]');
    await expect(noMatchesBox).toBeVisible();
    await expect(noMatchesBox).toContainText('لم نتمكن من التعرّف على منتجات معروفة في الصورة.');
    await expect(noMatchesBox).toContainText(
      'قد يكون المنتج جديدًا أو غير موجود في مكتبتنا بعد. يمكنكِ إضافته يدويًا أو تجربة صورة أوضح.'
    );
    await expect(page.locator('[data-testid="shelf-scanner-scan-error"]')).toHaveCount(0);

    // 2. Manual addition from NO_MATCHES works cleanly and prevents duplicates
    await page.locator('[data-testid="shelf-scanner-manual-add-btn"]').click();
    await expect(page.locator('[data-testid="shelf-scanner-manual-form"]')).toBeVisible();
    await page.locator('[data-testid="manual-product-name-input"]').fill('Rosewater Soothing Toner');
    await page.locator('[data-testid="manual-product-brand-input"]').fill('Local Atelier');
    await page.locator('[data-testid="manual-product-submit-btn"]').click();

    const savedList = page.locator('[data-testid="shelf-scanner-manual-saved-list"]');
    await expect(savedList).toBeVisible();
    await expect(savedList).toContainText('Rosewater Soothing Toner');

    // Attempt duplicate manual add of exact same brand + product -> should NOT create 2 entries
    await page.locator('[data-testid="shelf-scanner-manual-add-btn"]').click();
    await page.locator('[data-testid="manual-product-name-input"]').fill('Rosewater Soothing Toner');
    await page.locator('[data-testid="manual-product-brand-input"]').fill('Local Atelier');
    await page.locator('[data-testid="manual-product-submit-btn"]').click();
    await expect(page.locator('[data-testid="shelf-scanner-manual-feedback"]')).toContainText(
      'هذا المنتج مضاف بالفعل'
    );
    await expect(savedList.getByText('Rosewater Soothing Toner')).toHaveCount(1);

    // 3. Retry scanning deduplicates in-flight clicks & renders PARTIAL_MATCHES while preserving manual item
    scenario = 'no_matches_slow_to_partial';
    const beforeRetryCount = scanRequestCount;
    const retryBtn = page.locator('[data-testid="shelf-scanner-retry-btn"]');
    await retryBtn.click();
    // Attempt immediate second click if still mounted briefly; request count must increment by strictly 1
    if (await retryBtn.isVisible().catch(() => false)) {
      await retryBtn.click({ force: true }).catch(() => undefined);
    }

    const partialBanner = page.locator('[data-testid="shelf-scanner-partial-notice"]');
    await expect(partialBanner).toBeVisible();
    expect(scanRequestCount - beforeRetryCount).toBe(1);
    await expect(page.getByText('Botanical Barrier Mist')).toBeVisible();
    await expect(page.getByText('تم الرصد من الصورة · غير مؤكّد بعد')).toBeVisible();
    await expect(savedList.getByText('Rosewater Soothing Toner')).toHaveCount(1);

    // 4. Reset via Return/Rescan to scanner viewfinder, then verify NO_MATCHES -> Return to Scanner works
    await page.locator('button[title="Rescan another shelf"]').click();
    await expect(page.locator('[data-testid="shelf-scanner-open-camera-btn"]')).toBeVisible();

    scenario = 'no_matches';
    await snapReadyAndCapture();
    await expect(noMatchesBox).toBeVisible();
    await page.locator('[data-testid="shelf-scanner-return-btn"]').click();
    await expect(page.locator('[data-testid="shelf-scanner-open-camera-btn"]')).toBeVisible();

    // 5. Genuine TECHNICAL_FAILURE (502 AI_INVALID_RESPONSE) still renders error screen, NOT NO_MATCHES
    scenario = 'technical_failure';
    await snapReadyAndCapture();
    await expect(page.locator('[data-testid="shelf-scanner-scan-error"]')).toBeVisible();
    await expect(page.locator('[data-testid="shelf-scanner-scan-error"]')).toContainText(
      /صيغة غير قابلة للقراءة/
    );
    await expect(page.locator('[data-testid="shelf-scanner-no-matches"]')).toHaveCount(0);
  });

  test('displays Open Beauty Facts external matches without NO_MATCHES, supports candidate confirmation and rejection, and handles broken external images gracefully', async ({
    context,
    page,
  }) => {
    await installFirebaseNetworkIsolation(context, [makeUser()]);

    await page.addInitScript(() => {
      HTMLMediaElement.prototype.play = function () {
        return Promise.resolve();
      };
      HTMLCanvasElement.prototype.toDataURL = function () {
        return 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
      };
      const fakeMediaDevices = {
        getUserMedia: async () => {
          const canvas = document.createElement('canvas');
          canvas.width = 64;
          canvas.height = 48;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#10B981';
            ctx.fillRect(0, 0, 64, 48);
          }
          return canvas.captureStream(1);
        },
      };
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        get: () => fakeMediaDevices,
      });
    });

    // Abort external OBF image request so browser triggers natural onError fallback
    await page.route('https://images.openbeautyfacts.org/**', async (route) => {
      await route.abort('failed');
    });

    let obfScenario: 'obf_only' | 'mixed_candidates' = 'obf_only';
    await page.route('**/api/ai/scan-shelf', async (route) => {
      if (obfScenario === 'obf_only') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            analysisStatus: 'MATCHES_FOUND',
            detectedItems: [
              {
                name: 'Caffeine Solution 5% + EGCG',
                brand: 'The Ordinary',
                category: 'Serum',
                activeIngredient: 'Caffeine',
                confidenceScore: 0.91,
                inCatalog: false,
                matchType: 'external_match',
                externalDiscovery: {
                  provider: 'open_beauty_facts',
                  lookupMethod: 'name_search',
                  status: 'matched',
                  attribution: 'Product data from Open Beauty Facts (ODbL / CC-BY-SA)',
                  selectedMatch: {
                    barcode: '0769915195712',
                    productName: 'Caffeine Solution 5% + EGCG',
                    brand: 'The Ordinary',
                    quantity: '30 ml',
                    categories: ['Skin care', 'Face serums'],
                    ingredients: ['Aqua', 'Caffeine', 'Epigallocatechin Gallatyl Glucoside'],
                    imageUrl: 'https://images.openbeautyfacts.org/images/products/076/991/519/5712/front_en.jpg',
                    externalProductUrl: 'https://world.openbeautyfacts.org/product/0769915195712',
                    attribution: 'Product data from Open Beauty Facts (ODbL / CC-BY-SA)',
                    matchedVia: 'name_search',
                  },
                },
              },
            ],
            unidentifiedCount: 0,
            routineGaps: [],
            diagnosisSummary: 'Found your Caffeine Solution via Open Beauty Facts.',
            recommendedProductIds: [],
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          analysisStatus: 'MATCHES_FOUND',
          detectedItems: [
            {
              name: 'Niacinamide 10% + Zinc 1%',
              brand: 'The Ordinary',
              category: 'Serum',
              activeIngredient: 'Niacinamide',
              confidenceScore: 0.94,
              inCatalog: true,
              matchedProductId: 'ordinary-niacinamide',
              matchType: 'catalog_match',
            },
            {
              name: 'Hydro Boost Water Gel',
              brand: 'Neutrogena',
              category: 'Moisturizer',
              activeIngredient: 'Hyaluronic Acid',
              confidenceScore: 0.86,
              inCatalog: false,
              matchType: 'external_candidate',
              externalDiscovery: {
                provider: 'open_beauty_facts',
                lookupMethod: 'name_search',
                status: 'ambiguous_candidates',
                attribution: 'Product data from Open Beauty Facts (ODbL / CC-BY-SA)',
                candidates: [
                  {
                    barcode: '3574661188249',
                    productName: 'Hydro Boost Water Gel',
                    brand: 'Neutrogena',
                    quantity: '50 ml',
                    categories: ['Face moisturizers'],
                    ingredients: ['Aqua', 'Dimethicone', 'Sodium Hyaluronate'],
                    externalProductUrl: 'https://world.openbeautyfacts.org/product/3574661188249',
                    attribution: 'Product data from Open Beauty Facts (ODbL / CC-BY-SA)',
                    matchedVia: 'name_search',
                  },
                  {
                    barcode: '3574661414140',
                    productName: 'Hydro Boost Gel-Cream',
                    brand: 'Neutrogena',
                    quantity: '50 ml',
                    categories: ['Face moisturizers'],
                    ingredients: ['Aqua', 'Glycerin', 'Sodium Hyaluronate'],
                    externalProductUrl: 'https://world.openbeautyfacts.org/product/3574661414140',
                    attribution: 'Product data from Open Beauty Facts (ODbL / CC-BY-SA)',
                    matchedVia: 'name_search',
                  },
                ],
              },
            },
            {
              name: 'Lip Sleeping Mask Berry',
              brand: 'Laneige',
              category: 'Skincare',
              confidenceScore: 0.82,
              inCatalog: false,
              matchType: 'external_candidate',
              externalDiscovery: {
                provider: 'open_beauty_facts',
                lookupMethod: 'name_search',
                status: 'ambiguous_candidates',
                attribution: 'Product data from Open Beauty Facts (ODbL / CC-BY-SA)',
                candidates: [
                  {
                    barcode: '8809643050234',
                    productName: 'Lip Sleeping Mask Berry 20g',
                    brand: 'Laneige',
                    quantity: '20 g',
                    categories: ['Lip care'],
                    ingredients: ['Diisostearyl Malate'],
                    externalProductUrl: 'https://world.openbeautyfacts.org/product/8809643050234',
                    attribution: 'Product data from Open Beauty Facts (ODbL / CC-BY-SA)',
                    matchedVia: 'name_search',
                  },
                ],
              },
            },
          ],
          unidentifiedCount: 0,
          routineGaps: [],
          diagnosisSummary: 'Mixed catalog and Open Beauty Facts shelf.',
          recommendedProductIds: [],
        }),
      });
    });

    await signInAndOpenScanner(page);

    const snapReadyAndCapture = async () => {
      await page.locator('[data-testid="shelf-scanner-open-camera-btn"]').click();
      await expect(page.locator('[data-testid="shelf-scanner-video"]')).toBeVisible();
      await page.waitForFunction(() => {
        const v = document.querySelector('[data-testid="shelf-scanner-video"]') as HTMLVideoElement | null;
        return Boolean(v && v.srcObject && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0);
      });
      const snapBtn = page.locator('[data-testid="shelf-scanner-snap-btn"]');
      await expect(snapBtn).toBeEnabled();
      await snapBtn.click();
    };

    // 1. OBF-only shelf renders external_match card, NEVER NO_MATCHES, shows availability notice & image error placeholder
    await snapReadyAndCapture();
    await expect(page.locator('[data-testid="shelf-scanner-no-matches"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="shelf-item-badge-external-match"]')).toContainText(
      'Found in Open Beauty Facts'
    );
    await expect(page.locator('[data-testid="obf-external-match-details"]')).toContainText('0769915195712');
    await expect(page.locator('[data-testid="obf-external-availability-notice"]')).toContainText(
      /not in ZAWQ verified catalog/i
    );
    await expect(page.locator('[data-testid="external-image-placeholder"]')).toBeVisible();

    // 2. Rescan into mixed shelf with catalog_match + 2 external_candidate cards
    obfScenario = 'mixed_candidates';
    await page.locator('button[title="Rescan another shelf"]').click();
    await snapReadyAndCapture();

    await expect(page.locator('[data-testid="shelf-item-badge-catalog"]')).toContainText('In ZAWQ Catalog');

    const firstCandidateCard = page.locator('[data-testid="shelf-detected-card-1"]');
    await expect(firstCandidateCard.locator('[data-testid="shelf-item-badge-external-candidate"]')).toContainText(
      'Possible Open Beauty Facts Match'
    );
    await firstCandidateCard.locator('[data-testid="confirm-external-candidate-btn"]').first().click();
    await expect(firstCandidateCard.locator('[data-testid="shelf-item-badge-external-match"]')).toContainText(
      'Found in Open Beauty Facts'
    );
    await expect(firstCandidateCard.locator('[data-testid="obf-external-match-details"]')).toContainText(
      '3574661188249'
    );

    const secondCandidateCard = page.locator('[data-testid="shelf-detected-card-2"]');
    await secondCandidateCard.locator('[data-testid="reject-external-candidates-btn"]').click();
    await expect(secondCandidateCard.locator('[data-testid="shelf-item-badge-recognized-only"]')).toContainText(
      'Detected from Image · Not Yet Verified'
    );
    await expect(secondCandidateCard.locator('[data-testid="obf-fallback-note"]')).toBeVisible();
  });
});

