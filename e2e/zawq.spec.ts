import { expect, Page, test } from '@playwright/test';
import {
  installFirebaseNetworkIsolation,
  IsolatedTestUser,
} from './helpers/firebaseNetworkIsolation';

const TEST_EMAIL = 'e2e-member@example.com';
const TEST_PASSWORD = 'ZawqE2ePass123!';

function makeSeedUser(): IsolatedTestUser {
  const now = Date.now();
  return {
    localId: 'e2e-member-uid-1',
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    displayName: 'Nadia E2E',
    emailVerified: true,
    photoUrl: '',
    createdAtMs: now - 86_400_000,
    lastLoginAtMs: now,
  };
}

async function signInViaAuthModal(page: Page, email = TEST_EMAIL, password = TEST_PASSWORD) {
  const welcomeSignInBtn = page
    .locator('div:has(> h3:has-text("Zawq.")) button:has-text("Sign In")')
    .first();
  const authModalAlreadyOpen = await welcomeSignInBtn.isVisible().catch(() => false);
  if (!authModalAlreadyOpen) {
    const signInHeaderBtn = page.locator('header button:has-text("Sign In")').first();
    if (await signInHeaderBtn.isVisible().catch(() => false)) {
      await signInHeaderBtn.click();
    }
  }

  await expect(welcomeSignInBtn).toBeVisible();
  await welcomeSignInBtn.click();

  const authForm = page.locator('form:has(input[type="password"])').first();
  await authForm.locator('input[type="email"]').fill(email);
  await authForm.locator('input[type="password"]').fill(password);
  await authForm.locator('button[type="submit"]').click();

  await expect(page.locator('header button[aria-label="Profile & Settings"]')).toBeVisible({
    timeout: 15_000,
  });
}

async function switchToEnglishIfArabic(page: Page) {
  const switchToEnBtn = page.locator('button[aria-label="Switch to English"]').first();
  if (await switchToEnBtn.isVisible().catch(() => false)) {
    await switchToEnBtn.click();
    await expect(page.locator('button[aria-label="التحويل للعربية"]').first()).toBeVisible();
  }
}

async function switchToArabicIfEnglish(page: Page) {
  const switchToArBtn = page.locator('button[aria-label="التحويل للعربية"]').first();
  if (await switchToArBtn.isVisible().catch(() => false)) {
    await switchToArBtn.click();
    await expect(page.locator('button[aria-label="Switch to English"]').first()).toBeVisible();
  }
}

test.describe('ZAWQ Core Browser E2E Suite (Isolated Demo Environment)', () => {
  test('1. Authentication flow, guest header restriction, protected modal gate, reload & sign out', async ({
    context,
    page,
  }) => {
    const isolation = await installFirebaseNetworkIsolation(context, [makeSeedUser()]);

    await page.goto('/');
    await switchToEnglishIfArabic(page);

    // Header logged-out regression check: Sign In is visible and Profile icon is hidden
    await expect(page.locator('header button:has-text("Sign In")')).toBeVisible();
    await expect(page.locator('header button[aria-label="Profile & Settings"]')).toHaveCount(0);

    // Trigger protected action in Community as guest -> opens AuthModal
    await page.locator('header nav button:has-text("Community")').click();
    await page.locator('button:has-text("Share Experience")').first().click();

    const composerSignInBtn = page.locator('form button:has-text("Sign In")').first();
    await expect(composerSignInBtn).toBeVisible();
    await composerSignInBtn.click();

    // Sign in via AuthModal
    await signInViaAuthModal(page);

    // Reload and verify Firebase Auth IndexedDB/localPersistence restores signed-in user via isolated mock
    await page.reload();
    await expect(page.locator('header button[aria-label="Profile & Settings"]')).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('header button:has-text("Sign In")')).toHaveCount(0);

    // Open Profile -> Settings and sign out cleanly
    await page.locator('header button[aria-label="Profile & Settings"]').click();
    await page.locator('button[title="Settings"]').click();
    await page.locator('button:has-text("Sign Out")').click();

    await expect(page.locator('header button:has-text("Sign In")')).toBeVisible();
    await expect(page.locator('header button[aria-label="Profile & Settings"]')).toHaveCount(0);

    expect(
      isolation.interceptedExternalUrls.every((u) => !u.includes('alert-cascade-78f9p') || u.includes('googleapis.com'))
    ).toBe(true);
  });

  test('2. Product catalog browsing, ProductDetailModal ranking, and Library persistence across reload', async ({
    context,
    page,
  }) => {
    await installFirebaseNetworkIsolation(context, [makeSeedUser()]);

    await page.goto('/');
    await switchToEnglishIfArabic(page);
    await signInViaAuthModal(page);

    // Open first product from Home Discovery
    const firstProductCard = page.locator('#top-picks-container .grid > div').first();
    await expect(firstProductCard).toBeVisible();
    await firstProductCard.locator('h3').click();

    // Wait for ProductDetailModal & rank as Favorite
    const favoriteBtn = page.locator('button:has-text("Favorite")').first();
    await expect(favoriteBtn).toBeVisible();
    await favoriteBtn.click();

    // Close modal
    await page.locator('button[aria-label="Close modal"]').click();

    // Reload page and confirm Library persists the ranked product
    await page.reload();
    await switchToEnglishIfArabic(page);
    await expect(page.locator('header button[aria-label="Profile & Settings"]')).toBeVisible({
      timeout: 15_000,
    });

    await page.locator('header nav button:has-text("My Library")').click();
    await expect(page.locator('#library-container')).toBeVisible();
    await expect(page.locator('#library-container').getByText('1 items')).toBeVisible();
  });

  test('3. Community navigation, member profile open, follow toggle & auth gate', async ({
    context,
    page,
  }) => {
    await installFirebaseNetworkIsolation(context, [makeSeedUser()]);

    await page.goto('/');
    await switchToEnglishIfArabic(page);

    await page.locator('header nav button:has-text("Community")').click();
    await expect(page.getByRole('heading', { name: 'Zawq Social' })).toBeVisible();

    // Open a member profile from the Friends & Active Reviewers rail
    const memberBtn = page.locator('aside button').nth(1);
    await expect(memberBtn).toBeVisible();
    await memberBtn.click();

    const followBtn = page.locator('button:has-text("Follow")').first();
    await expect(followBtn).toBeVisible();
    await followBtn.click();
    await expect(page.locator('button:has-text("Following ✓")').first()).toBeVisible();

    await page.locator('button:has-text("Back to Social")').click();
    await expect(page.getByRole('heading', { name: 'Zawq Social' })).toBeVisible();
  });

  test('4. Profile edit flow (Display Name, Handle, Bio) & persistence across reload', async ({
    context,
    page,
  }) => {
    await installFirebaseNetworkIsolation(context, [makeSeedUser()]);

    await page.goto('/');
    await switchToEnglishIfArabic(page);
    await signInViaAuthModal(page);

    await page.locator('header button[aria-label="Profile & Settings"]').click();
    await page.locator('button[title="Settings"]').click();

    const displayNameInput = page
      .locator('div:has(> label:has-text("Display Name")) input')
      .first();
    const handleInput = page
      .locator('div:has(> label:has-text("Library Handle")) input')
      .first();
    const bioInput = page
      .locator('div:has(> label:has-text("Bio")) input')
      .first();

    await displayNameInput.fill('Layla E2E Verified');
    await handleInput.fill('layla_e2e_shelf');
    await bioInput.fill('Fragrance & barrier repair tester');

    await page.locator('button:has-text("Save Profile")').click();
    await expect(
      page.getByText(/Profile saved|Saved in session \(pending Firestore rules deploy\)/i)
    ).toBeVisible();

    // Reload and verify updated Display Name persists cleanly via Firebase Auth updateProfile mock
    await page.reload();
    await switchToEnglishIfArabic(page);
    await page.locator('header button[aria-label="Profile & Settings"]').click();
    await expect(page.getByRole('heading', { name: 'Layla E2E Verified' })).toBeVisible({
      timeout: 15_000,
    });
  });

  test('5. Account deletion server fail-closed auth & UI confirmation / pending recovery flow', async ({
    context,
    page,
    request,
  }) => {
    // Verify real Express server rejects unauthenticated and invalid-token requests
    const unauthRes = await request.post('/api/account/delete', { data: {} });
    expect(unauthRes.status()).toBe(401);

    const badTokenRes = await request.post('/api/account/delete', {
      headers: { Authorization: 'Bearer malformed.token.value' },
      data: {},
    });
    expect(badTokenRes.status()).toBe(401);

    await installFirebaseNetworkIsolation(context, [makeSeedUser()]);

    // Intercept ONLY POST /api/account/delete for the signed-in browser test so no real IAM/Firebase call occurs
    let capturedAuthHeader = '';
    let capturedBodyText = '';
    await page.route('**/api/account/delete', async (route) => {
      capturedAuthHeader = route.request().headers()['authorization'] || '';
      capturedBodyText = route.request().postData() || '{}';
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          error: 'ADMIN_IAM_UNAVAILABLE',
          iamLimitation: true,
          firestoreCleanupCompleted: true,
          authDeleted: false,
          tombstoneStatus: 'auth_pending',
          messageEn:
            'Your Firestore data has been cleared, but automatic sign-in account deletion could not complete right now.',
        }),
      });
    });

    await page.goto('/');
    await switchToEnglishIfArabic(page);
    await signInViaAuthModal(page);

    await page.locator('header button[aria-label="Profile & Settings"]').click();
    await page.locator('button[title="Settings"]').click();

    await page.locator('button:has-text("Delete Account")').click();

    const confirmDeleteBtn = page.locator('button:has-text("Confirm Permanent Deletion")');
    await expect(confirmDeleteBtn).toBeDisabled();

    await page.locator('input[placeholder="DELETE"]').fill('DELETE');
    await expect(confirmDeleteBtn).toBeDisabled();

    const deletePasswordInput = page
      .locator('div:has(> label:has-text("Current Password")) input[type="password"]')
      .first();
    await deletePasswordInput.fill(TEST_PASSWORD);
    await expect(confirmDeleteBtn).toBeEnabled();

    await confirmDeleteBtn.click();

    // Verify Bearer token + empty JSON body (no uid/targetUid sent from client)
    await expect.poll(() => capturedAuthHeader.startsWith('Bearer ')).toBe(true);
    expect(capturedBodyText).toBe('{}');

    // Verify recovery state renders cleanly in Profile Settings
    await expect(page.locator('button:has-text("Complete Pending Deletion")')).toBeVisible({
      timeout: 15_000,
    });
  });

  test('6. Mobile & Responsive overflow regression across 320, 360, 375, 390, 430px in AR (RTL) & EN (LTR)', async ({
    context,
    page,
  }) => {
    await installFirebaseNetworkIsolation(context, [makeSeedUser()]);

    const widths = [320, 360, 375, 390, 430];

    for (const lang of ['ar', 'en'] as const) {
      for (const width of widths) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/');

        if (lang === 'en') {
          await switchToEnglishIfArabic(page);
          await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
        } else {
          await switchToArabicIfEnglish(page);
          await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        }

        // Logged-out Header invariant on all mobile widths
        await expect(
          page.locator(
            lang === 'ar' ? 'header button:has-text("دخول")' : 'header button:has-text("Sign In")'
          )
        ).toBeVisible();
        await expect(
          page.locator(
            'header button[aria-label="Profile & Settings"], header button[aria-label="الملف الشخصي والإعدادات"]'
          )
        ).toHaveCount(0);

        const assertNoHorizontalOverflow = async (label: string) => {
          const metrics = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            bodyScrollWidth: document.body.scrollWidth,
          }));
          expect(
            metrics.scrollWidth,
            `${label} (${lang} @ ${width}px) scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
          ).toBeLessThanOrEqual(metrics.innerWidth);
          expect(
            metrics.bodyScrollWidth,
            `${label} (${lang} @ ${width}px) bodyScrollWidth=${metrics.bodyScrollWidth} > innerWidth=${metrics.innerWidth}`
          ).toBeLessThanOrEqual(metrics.innerWidth);
        };

        await assertNoHorizontalOverflow('Home');

        // Navigate key mobile bottom nav tabs at representative widths (320, 375, 430)
        if (width === 320 || width === 375 || width === 430) {
          const navAria = lang === 'ar' ? 'التنقل السفلي' : 'Mobile Navigation';
          const mobileNav = page.locator(`nav[aria-label="${navAria}"]`);
          await expect(mobileNav).toBeVisible();

          // Rank Board
          await mobileNav
            .locator(`button[title="${lang === 'ar' ? 'لوحة التقييم' : 'Rank Board'}"]`)
            .click();
          await assertNoHorizontalOverflow('Rank Board');

          // Library
          await mobileNav
            .locator(`button[title="${lang === 'ar' ? 'مكتبتي' : 'My Library'}"]`)
            .click();
          await assertNoHorizontalOverflow('Library');

          // Community + Member Profile
          await mobileNav
            .locator(`button[title="${lang === 'ar' ? 'المجتمع' : 'Community'}"]`)
            .click();
          await assertNoHorizontalOverflow('Community');

          // Check carousel/strip overflow stays internal inside Friends strip on Community
          const stripMetrics = await page.evaluate(() => {
            const aside = document.querySelector('aside div.overflow-x-auto');
            if (!aside) return null;
            return {
              clientWidth: aside.clientWidth,
              scrollWidth: aside.scrollWidth,
              viewportWidth: window.innerWidth,
            };
          });
          if (stripMetrics) {
            expect(stripMetrics.clientWidth).toBeLessThanOrEqual(stripMetrics.viewportWidth);
          }
        }
      }
    }
  });

  test('7. Full-size COD customer flow (eligibility guard, bag persistence across failure, confirmation) & Admin live orders lifecycle', async ({
    context,
    page,
  }) => {
    const adminUser: IsolatedTestUser = {
      localId: 'e2e-primary-admin-uid',
      email: 'dinasaad808@gmail.com',
      password: TEST_PASSWORD,
      displayName: 'Dina Admin',
      emailVerified: true,
      photoUrl: '',
      createdAtMs: Date.now() - 86_400_000,
      lastLoginAtMs: Date.now(),
    };
    await installFirebaseNetworkIsolation(context, [makeSeedUser(), adminUser]);

    // Seed local catalog copy for this E2E context where ONLY product #1 is merchant-verified & in-stock,
    // leaving product #2 estimated/unverified to verify the eligibility gate in ProductDetailModal.
    await page.addInitScript(() => {
      const products = [
        {
          id: 'cod-e2e-verified-1',
          name: 'Verified Barrier Cream',
          nameAr: 'كريم حاجز البشرة الموثق',
          brand: 'La Roche-Posay',
          category: 'Skincare',
          skinTypes: ['Sensitive', 'All'],
          size: '40ml Full Size',
          sampleSize: null,
          priceEgp: 720,
          samplePriceEgp: null,
          priceType: 'verified_merchant',
          priceVerified: true,
          priceSource: 'e2e_merchant_sheet',
          lastVerifiedAt: '2026-11-29T00:00:00.000Z',
          rating: 4.9,
          reviewsCount: 48,
          imageUrl: '',
          isVegan: false,
          isCrueltyFree: false,
          inStock: true,
          availabilityStatus: 'in_stock',
          storesCount: 2,
          description: 'Verified full-size cream available for Cash on Delivery.',
          benefits: [],
          ingredients: ['Panthenol', 'Madecassoside'],
        },
        {
          id: 'cod-e2e-unverified-2',
          name: 'Estimated Catalog Serum',
          nameAr: 'سيروم كتالوج تقديري',
          brand: 'The Ordinary',
          category: 'Skincare',
          skinTypes: ['Oily', 'All'],
          size: '30ml',
          sampleSize: null,
          priceEgp: 450,
          samplePriceEgp: null,
          priceType: 'estimated',
          priceVerified: false,
          priceSource: null,
          lastVerifiedAt: null,
          rating: null,
          reviewsCount: null,
          imageUrl: '',
          isVegan: true,
          isCrueltyFree: true,
          inStock: null,
          availabilityStatus: 'unavailable',
          storesCount: null,
          description: 'Estimated catalog reference without verified checkout price.',
          benefits: [],
          ingredients: ['Niacinamide'],
        },
        {
          id: 'cod-e2e-legacy-zero-batch-3',
          name: 'Legacy Flag Zero Batch Cream',
          nameAr: 'كريم قديم بدون دفعات مخزنية',
          brand: 'CeraVe',
          category: 'Skincare',
          skinTypes: ['Dry', 'All'],
          size: '50ml',
          sampleSize: null,
          priceEgp: 580,
          samplePriceEgp: null,
          priceType: 'verified_merchant',
          priceVerified: true,
          priceSource: 'e2e_merchant_sheet',
          lastVerifiedAt: '2026-11-29T00:00:00.000Z',
          rating: 4.7,
          reviewsCount: 15,
          imageUrl: '',
          isVegan: false,
          isCrueltyFree: false,
          inStock: true,
          availabilityStatus: 'in_stock',
          storesCount: 1,
          description: 'Verified price but zero physical warehouse batches.',
          benefits: [],
          ingredients: ['Ceramides'],
        },
      ];
      localStorage.setItem('zawq_catalog_products', JSON.stringify(products));
    });

    interface E2eCodOrder {
      id: string;
      orderNumber: string;
      customerUid: string | null;
      customerType: 'guest' | 'authenticated';
      paymentMethod: 'cash_on_delivery';
      status: string;
      items: Array<Record<string, unknown>>;
      subtotalEgp: number;
      shippingFeeEgp: number;
      totalEgp: number;
      customer: Record<string, unknown>;
      trackingNumber: string | null;
      statusHistory: Array<Record<string, unknown>>;
      notificationStatus: 'not_configured' | 'sent' | 'failed';
      createdAt: string;
      updatedAt: string;
    }

    const liveOrdersStore: E2eCodOrder[] = [];
    let submitAttempts = 0;

    await page.route('**/api/inventory/availability', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          availability: [
            {
              productId: 'cod-e2e-verified-1',
              availableUnits: 3,
              hasVerifiedStock: true,
              nearestExpiryDate: '2028-06-01',
            },
          ],
        }),
      });
    });

    await page.route('**/api/orders/shipping-config', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          shippingConfig: {
            shippingFeeEgp: 65,
            codEnabled: true,
            source: 'default_courier',
            freeShippingThresholdEgp: null,
          },
        }),
      });
    });

    await page.route('**/api/orders', async (route) => {
      if (route.request().method() !== 'POST') {
        return route.continue();
      }
      submitAttempts += 1;
      if (submitAttempts === 1) {
        // First submit simulates transient 503 failure -> cart & inputs must be preserved
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: 'ORDER_STORAGE_UNAVAILABLE',
            iamLimitation: true,
            messageEn: 'Temporary server storage failure — retry safely.',
            messageAr: 'تعذر حفظ الطلب مؤقتاً — يمكنكِ إعادة المحاولة بأمان.',
          }),
        });
      }

      const rawBody = JSON.parse(route.request().postData() || '{}') as {
        customer?: Record<string, string>;
      };
      const nowIso = '2026-11-29T12:00:00.000Z';
      const created: E2eCodOrder = {
        id: 'e2e-order-1',
        orderNumber: 'ZWQ-20261129-E2E001',
        customerUid: null,
        customerType: 'guest',
        paymentMethod: 'cash_on_delivery',
        status: 'pending_confirmation',
        items: [
          {
            productId: 'cod-e2e-verified-1',
            productName: 'Verified Barrier Cream',
            productNameAr: 'كريم حاجز البشرة الموثق',
            brand: 'La Roche-Posay',
            size: '40ml Full Size',
            imageUrl: '',
            quantity: 1,
            unitPriceEgp: 720,
            lineTotalEgp: 720,
            priceSource: 'e2e_merchant_sheet',
          },
        ],
        subtotalEgp: 720,
        shippingFeeEgp: 65,
        totalEgp: 785,
        customer: {
          fullName: rawBody.customer?.fullName || 'Nadia Guest',
          phone: '01012345678',
          phoneE164: '+201012345678',
          governorateId: rawBody.customer?.governorate || 'cairo',
          governorateEn: 'Cairo',
          governorateAr: 'القاهرة',
          city: rawBody.customer?.city || 'Maadi',
          addressLine: rawBody.customer?.addressLine || '14 Street 9, Apt 4',
        },
        trackingNumber: null,
        statusHistory: [
          { status: 'pending_confirmation', timestamp: nowIso, actorUid: null },
        ],
        notificationStatus: 'not_configured',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      liveOrdersStore.push(created);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ order: created, deduplicated: false }),
      });
    });

    await page.route('**/api/admin/orders', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ orders: liveOrdersStore }),
      });
    });

    await page.route('**/api/admin/orders/*/status', async (route) => {
      const payload = JSON.parse(route.request().postData() || '{}') as {
        status?: string;
        trackingNumber?: string;
        note?: string;
      };
      if (liveOrdersStore[0]) {
        liveOrdersStore[0].status = payload.status || 'confirmed';
        if (payload.trackingNumber) liveOrdersStore[0].trackingNumber = payload.trackingNumber;
        liveOrdersStore[0].statusHistory.push({
          status: liveOrdersStore[0].status,
          timestamp: '2026-11-29T12:15:00.000Z',
          note: payload.note || 'Updated in E2E',
          actorUid: adminUser.localId,
        });
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ order: liveOrdersStore[0] }),
      });
    });

    await page.goto('/');
    await switchToEnglishIfArabic(page);

    // 1. Verify unverified product #2 CANNOT be added to full-size COD bag
    const productCards = page.locator('#top-picks-container .grid > div');
    await expect(productCards.nth(1)).toBeVisible();
    await productCards.nth(1).locator('h3').click();
    await expect(page.getByText('Not purchasable yet')).toBeVisible();
    await expect(page.locator('[data-testid="add-fullsize-cod-btn"]')).toHaveCount(0);
    await page.locator('button[aria-label="Close modal"]').click();

    // 1b. Verify product #3 (legacy inStock: true + verified price, 0 physical warehouse batches) is blocked
    await expect(productCards.nth(2)).toBeVisible();
    await productCards.nth(2).locator('h3').click();
    await expect(
      page.getByText('No verified warehouse batch stock is currently available for COD.')
    ).toBeVisible();
    await expect(page.locator('[data-testid="add-fullsize-cod-btn"]')).toHaveCount(0);
    await page.locator('button[aria-label="Close modal"]').click();

    // 2. Open verified product #1 (with 3 verified warehouse batch units) and add Full Size to COD Bag as Guest
    await productCards.first().locator('h3').click();
    await expect(page.locator('[data-testid="product-verified-batch-units"]')).toContainText(
      'Verified warehouse stock: 3 unit(s)'
    );
    const addCodBtn = page.locator('[data-testid="add-fullsize-cod-btn"]');
    await expect(addCodBtn).toBeVisible();
    await addCodBtn.click();

    await page.locator('button[aria-label="Close modal"]').click();

    // 3. CartFloatingBar appears -> open CartCheckoutDrawer
    const floatingBagBtn = page.locator('[data-testid="cod-cart-floating-button"]');
    await expect(floatingBagBtn).toBeVisible();
    await floatingBagBtn.click();

    await expect(page.locator('[data-testid="cod-shipping-fee"]')).toHaveText('65 EGP');
    await expect(page.locator('[data-testid="cod-final-total"]')).toHaveText('785 EGP');

    // Fill guest delivery details
    await page.locator('input[placeholder="e.g. Sara Ahmed"]').fill('Nadia Guest');
    await page.locator('input[placeholder="010xxxxxxxx"]').fill('01012345678');
    await page.locator('input[placeholder="e.g. Maadi / Sheikh Zayed"]').fill('Maadi');
    await page
      .locator('input[placeholder="Street name, building no., floor, apartment, landmark"]')
      .fill('14 Street 9, Apt 4');

    const submitOrderBtn = page.locator('[data-testid="submit-cod-order-btn"]');
    await expect(submitOrderBtn).toBeEnabled();

    // First click returns simulated 503 -> error shown, bag NOT cleared!
    await submitOrderBtn.click();
    await expect(page.getByText('Temporary server storage failure — retry safely.')).toBeVisible();
    await expect(page.locator('[data-testid="cod-final-total"]')).toHaveText('785 EGP');

    // Second click succeeds cleanly -> Order Confirmation & number shown; floating bag cleared
    await submitOrderBtn.click();
    await expect(page.locator('[data-testid="cod-order-confirmation"]')).toBeVisible();
    await expect(page.locator('[data-testid="cod-order-confirmation"]')).toContainText(
      'ZWQ-20261129-E2E001'
    );
    await expect(page.locator('[data-testid="cod-order-confirmation"]')).toContainText('785 EGP');

    // Return to storefront and confirm bag floating bar is cleared
    await page.locator('button:has-text("Continue Browsing Zawq")').click();
    await expect(page.locator('[data-testid="cod-cart-floating-button"]')).toHaveCount(0);

    // 4. Open Admin Console -> authenticate as primary admin -> verify live COD order & transition status
    await page.goto('/admin');
    await page.locator('input[type="email"]').fill(adminUser.email);
    await page.locator('input[type="password"]').fill(TEST_PASSWORD);
    await page.locator('form button[type="submit"]').click();

    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible({ timeout: 15_000 });
    await page.locator('nav button:has-text("Orders")').first().click();

    await expect(page.locator('[data-testid="admin-live-orders-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="admin-order-row-ZWQ-20261129-E2E001"]')).toBeVisible();
    await expect(page.getByText('#2101001')).toHaveCount(0);

    await page.locator('[data-testid="admin-order-detail-panel"]').waitFor({ state: 'visible' });
    await page.locator('[data-testid="admin-order-status-select"]').selectOption('confirmed');
    await page.locator('[data-testid="admin-save-order-status-btn"]').click();

    await expect(page.locator('[data-testid="admin-order-detail-panel"]')).toContainText('Confirmed');
  });

  test('8. Mobile horizontal overflow check (320, 360, 375, 390, 430px) on COD CartDrawer (AR/EN) & Admin Orders', async ({
    context,
    page,
  }) => {
    const adminUser: IsolatedTestUser = {
      localId: 'e2e-admin-overflow-uid',
      email: 'dinasaad808@gmail.com',
      password: TEST_PASSWORD,
      displayName: 'Dina Admin',
      emailVerified: true,
      photoUrl: '',
      createdAtMs: Date.now() - 86_400_000,
      lastLoginAtMs: Date.now(),
    };
    await installFirebaseNetworkIsolation(context, [adminUser]);

    await page.addInitScript(() => {
      const prod = {
        id: 'cod-overflow-prod',
        name: 'Verified Overflow Check Cream With Long Descriptive Name',
        nameAr: 'كريم اختبار التوافق على الشاشات الصغيرة دون تمرير أفقي',
        brand: 'La Roche-Posay',
        category: 'Skincare',
        skinTypes: ['Sensitive', 'All'],
        size: '40ml',
        sampleSize: null,
        priceEgp: 720,
        samplePriceEgp: null,
        priceType: 'verified_merchant',
        priceVerified: true,
        priceSource: 'e2e_merchant_sheet',
        lastVerifiedAt: '2026-11-29T00:00:00.000Z',
        rating: 4.8,
        reviewsCount: 20,
        imageUrl: '',
        isVegan: false,
        isCrueltyFree: false,
        inStock: true,
        availabilityStatus: 'in_stock',
        storesCount: 1,
        description: 'Overflow check.',
        benefits: [],
        ingredients: ['Panthenol'],
      };
      localStorage.setItem('zawq_catalog_products', JSON.stringify([prod]));
      localStorage.setItem(
        'zawq_guest__zawq_cod_cart_v1',
        JSON.stringify([{ productId: 'cod-overflow-prod', quantity: 2, addedAt: '2026-11-29T00:00:00.000Z' }])
      );
    });

    await page.route('**/api/inventory/availability', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          availability: [
            {
              productId: 'cod-overflow-prod',
              availableUnits: 5,
              hasVerifiedStock: true,
              nearestExpiryDate: '2028-06-01',
            },
          ],
        }),
      });
    });

    await page.route('**/api/orders/shipping-config', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          shippingConfig: {
            shippingFeeEgp: 65,
            codEnabled: true,
            source: 'default_courier',
            freeShippingThresholdEgp: null,
          },
        }),
      });
    });

    await page.route('**/api/admin/orders', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          orders: [
            {
              id: 'ord-ov-1',
              orderNumber: 'ZWQ-20261129-MOBILE1',
              customerUid: null,
              customerType: 'guest',
              paymentMethod: 'cash_on_delivery',
              status: 'pending_confirmation',
              items: [
                {
                  productId: 'cod-overflow-prod',
                  productName: 'Verified Overflow Check Cream',
                  brand: 'La Roche-Posay',
                  size: '40ml',
                  imageUrl: '',
                  quantity: 2,
                  unitPriceEgp: 720,
                  lineTotalEgp: 1440,
                  priceSource: 'e2e_merchant_sheet',
                },
              ],
              subtotalEgp: 1440,
              shippingFeeEgp: 65,
              totalEgp: 1505,
              customer: {
                fullName: 'Salma Mobile Check',
                phone: '01012345678',
                phoneE164: '+201012345678',
                governorateId: 'cairo',
                governorateEn: 'Cairo',
                governorateAr: 'القاهرة',
                city: 'Maadi',
                addressLine: '14 Street 9, Apt 4',
              },
              trackingNumber: null,
              statusHistory: [
                { status: 'pending_confirmation', timestamp: '2026-11-29T10:00:00.000Z', actorUid: null },
              ],
              notificationStatus: 'not_configured',
              createdAt: '2026-11-29T10:00:00.000Z',
              updatedAt: '2026-11-29T10:00:00.000Z',
            },
          ],
        }),
      });
    });

    const widths = [320, 360, 375, 390, 430];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');

      // AR RTL Cart Drawer
      await switchToArabicIfEnglish(page);
      await page.locator('[data-testid="cod-cart-floating-button"]').click();
      await expect(page.locator('[data-testid="cod-order-summary"]')).toBeVisible();
      const arMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(arMetrics.scrollWidth, `AR CartDrawer @ ${width}px`).toBeLessThanOrEqual(arMetrics.innerWidth);

      // EN LTR Cart Drawer
      await page.locator('button[aria-label="إغلاق"]').click();
      await switchToEnglishIfArabic(page);
      await page.locator('[data-testid="cod-cart-floating-button"]').click();
      await expect(page.locator('[data-testid="cod-order-summary"]')).toBeVisible();
      const enMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(enMetrics.scrollWidth, `EN CartDrawer @ ${width}px`).toBeLessThanOrEqual(enMetrics.innerWidth);
    }

    // Admin Orders overflow check across narrow and standard mobile widths
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/admin');
    await page.locator('input[type="email"]').fill(adminUser.email);
    await page.locator('input[type="password"]').fill(TEST_PASSWORD);
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible({ timeout: 15_000 });
    await page.locator('nav[aria-label="Admin Navigation"] button:has-text("Orders")').click();
    await expect(page.locator('[data-testid="admin-live-orders-panel"]')).toBeVisible();

    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      const adminMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(adminMetrics.scrollWidth, `Admin Orders @ ${width}px`).toBeLessThanOrEqual(
        adminMetrics.innerWidth
      );
    }
  });
});
