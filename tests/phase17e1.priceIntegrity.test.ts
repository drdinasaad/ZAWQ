import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { OrderSampleModal } from '../src/components/OrderSampleModal';
import { AdminDashboard } from '../src/admin/AdminDashboard';
import { generateAdvisorReply } from '../src/services/beautyAdvisorEngine';
import {
  DEFAULT_TASTE_DNA,
  computeTasteMatch,
  loadTasteDNA,
  saveTasteDNA,
} from '../src/services/tasteDnaService';
import { buildDeterministicBeforeYouBuy } from '../src/services/beforeYouBuyLocal';
import { migrateGuestDataToAccount } from '../src/services/guestMigrationService';
import {
  formatBudgetDisplay,
  normalizeBudgetMaxEgp,
  validateBudgetMaxEgp,
} from '../src/shared/budgetValidation';
import { createMemoryStorage, resolveUserScope, writeScopedJson, USER_SCOPED_KEYS } from '../src/services/userStorage';
import { INITIAL_PRODUCTS } from '../src/data/products';
import { Product } from '../src/types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'test-prod-1',
    name: 'Test Barrier Serum',
    nameAr: 'سيروم تجريبي لترميم البشرة',
    brand: 'TestBrand',
    category: 'Skincare',
    skinTypes: ['Sensitive', 'All'],
    size: '30ml',
    sampleSize: null,
    priceEgp: 650,
    samplePriceEgp: 55,
    priceType: 'estimated',
    priceVerified: false,
    priceSource: null,
    lastVerifiedAt: null,
    rating: null,
    reviewsCount: null,
    imageUrl: '/src/assets/images/placeholder-test.jpg',
    isVegan: true,
    isCrueltyFree: true,
    inStock: null,
    availabilityStatus: 'unavailable',
    storesCount: null,
    description: 'Test product description.',
    benefits: [],
    ingredients: ['Niacinamide', 'Panthenol'],
    ...overrides,
  };
}

test('Phase 1.7E.1 Test 1: BathroomShelfScanner labels catalog prices as estimated in EN and AR', () => {
  const scannerSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/BathroomShelfScanner.tsx'),
    'utf8'
  );
  assert.ok(
    scannerSource.includes("prod.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'"),
    'BathroomShelfScanner must append (est.) / (تقديري) for unverified catalog prices'
  );
});

test('Phase 1.7E.1 Test 2: beautyAdvisorEngine labels Arabic disambiguation, lookup, and comparison prices as estimated', () => {
  const cand1 = makeProduct({
    id: 'lrp-hyalu-b5-test',
    brand: 'La Roche-Posay',
    name: 'Hyalu B5 Serum',
    nameAr: 'سيروم هيالو B5',
    priceEgp: 720,
  });
  const cand2 = makeProduct({
    id: 'lrp-effaclar-serum-test',
    brand: 'La Roche-Posay',
    name: 'Effaclar Ultra Concentrated Serum',
    nameAr: 'سيروم إيفاكلار المركز',
    priceEgp: 840,
  });

  // 1. Arabic disambiguation list with 2+ candidates prints prices with (تقديري)
  const disambigAr = generateAdvisorReply({
    messages: [{ role: 'user', text: 'سيروم لاروش بوزيه' }],
    language: 'ar',
    catalog: [cand1, cand2],
  });
  assert.equal(disambigAr.topic, 'product_disambiguation');
  assert.ok(disambigAr.reply.includes('720 EGP (تقديري)'));
  assert.ok(disambigAr.reply.includes('840 EGP (تقديري)'));

  // 2. Single product price lookup in EN & AR labels estimated price explicitly
  const lookupEn = generateAdvisorReply({
    messages: [{ role: 'user', text: 'What is the price of La Roche-Posay Hyalu B5 Serum?' }],
    language: 'en',
    catalog: [cand1],
  });
  assert.ok(lookupEn.reply.includes('720 EGP (est.)'));

  const lookupAr = generateAdvisorReply({
    messages: [{ role: 'user', text: 'بكام لاروش بوزيه سيروم هيالو B5' }],
    language: 'ar',
    catalog: [cand1],
    tasteDna: { ...DEFAULT_TASTE_DNA, budgetMaxEgp: 800 },
  });
  assert.ok(lookupAr.reply.includes('720 EGP (تقديري)'));

  // 3. Arabic comparison formats prices with (تقديري) rather than English (est.)
  const compareAr = generateAdvisorReply({
    messages: [{ role: 'user', text: 'قارن بين Hyalu B5 Serum و Effaclar Ultra Concentrated Serum' }],
    language: 'ar',
    catalog: [cand1, cand2],
  });
  assert.ok(compareAr.reply.includes('(تقديري)'));
  assert.equal(compareAr.reply.includes('(est.)'), false);
});

test('Phase 1.7E.1 Test 3: AdminDashboard labels Sample and Full Price headers and cells as estimated', () => {
  const adminSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/admin/AdminDashboard.tsx'),
    'utf8'
  );
  assert.ok(adminSource.includes('Est. Sample (EGP)'));
  assert.ok(adminSource.includes('Est. Full Price'));
  assert.ok(adminSource.includes("`${p.samplePriceEgp} EGP${p.priceVerified ? '' : ' (est.)'}`"));
  assert.ok(adminSource.includes("`${p.priceEgp} EGP${p.priceVerified ? '' : ' (est.)'}`"));
  assert.equal(adminSource.includes('>Sample (EGP)<'), false);
  assert.equal(adminSource.includes('>Full Price<'), false);

  const adminHtml = renderToStaticMarkup(
    React.createElement(AdminDashboard, {
      onLogout: () => {},
      onExitToStore: () => {},
    })
  );
  assert.ok(adminHtml.includes('Products in Catalog'));
});

test('Phase 1.7E.1 Test 4: OrderSampleModal labels Samples Subtotal and reservation CTA as estimated in EN and AR', () => {
  const prod = makeProduct({
    id: 'sample-order-test',
    priceEgp: 900,
    samplePriceEgp: 75,
  });
  const guestUser = {
    name: 'Guest',
    email: '',
    points: 0,
    isGuest: true,
    joinedDate: '',
    redeemedVouchers: [],
  };

  // Sample subtotal = 75 EGP + deliveryFee = 35 EGP => 110 EGP estimated COD total
  const enHtml = renderToStaticMarkup(
    React.createElement(OrderSampleModal, {
      isOpen: true,
      onClose: () => {},
      productsToSample: [prod],
      userProfile: guestUser,
      language: 'en',
      theme: 'light',
    })
  );
  assert.ok(enHtml.includes('Estimated Samples Subtotal:'));
  assert.ok(enHtml.includes('75 EGP (est.)'));
  assert.ok(enHtml.includes('Estimated Total (Pay on Delivery):'));
  assert.ok(enHtml.includes('Submit Sample Reservation (Est. 110 EGP COD)'));

  const arHtml = renderToStaticMarkup(
    React.createElement(OrderSampleModal, {
      isOpen: true,
      onClose: () => {},
      productsToSample: [prod],
      userProfile: guestUser,
      language: 'ar',
      theme: 'light',
    })
  );
  assert.ok(arHtml.includes('المجموع الفرعي المقدر للعينات:'));
  assert.ok(arHtml.includes('75 EGP (تقديري)'));
  assert.ok(arHtml.includes('110 ج.م تقديرياً عند الاستلام'));
});

test('Phase 1.7E.1 Test 5: tasteDnaService budget check treats estimated catalog prices as preliminary rather than confirmed fits', () => {
  const estimatedWithin = makeProduct({
    id: 'est-within',
    priceEgp: 480,
    priceType: 'estimated',
    priceVerified: false,
    priceSource: null,
  });
  const estimatedAbove = makeProduct({
    id: 'est-above',
    priceEgp: 1200,
    priceType: 'estimated',
    priceVerified: false,
    priceSource: null,
  });

  const profile = { ...DEFAULT_TASTE_DNA, budgetMaxEgp: 600 };

  const resWithin = computeTasteMatch(estimatedWithin, profile, {});
  assert.equal(resWithin.passesBudget, true);
  assert.ok(
    resWithin.reasonsEn.some((r) => r.includes('Estimated catalog price') && r.includes('preliminary')),
    `Expected preliminary EN budget reason, got: ${JSON.stringify(resWithin.reasonsEn)}`
  );
  assert.equal(
    resWithin.reasonsEn.some((r) => r.includes('Full size fits within')),
    false
  );
  assert.ok(
    resWithin.reasonsAr.some((r) => r.includes('السعر التقديري') && r.includes('مبدئياً')),
    `Expected preliminary AR budget reason, got: ${JSON.stringify(resWithin.reasonsAr)}`
  );

  const resAbove = computeTasteMatch(estimatedAbove, profile, {});
  assert.equal(resAbove.passesBudget, false);
  assert.ok(
    resAbove.cautionsEn.some((c) => c.includes('Estimated catalog price') && c.includes('may exceed') && c.includes('preliminary')),
    `Expected preliminary EN budget caution, got: ${JSON.stringify(resAbove.cautionsEn)}`
  );
  assert.ok(
    resAbove.cautionsAr.some((c) => c.includes('السعر التقديري') && c.includes('قد يتجاوز مبدئياً')),
    `Expected preliminary AR budget caution, got: ${JSON.stringify(resAbove.cautionsAr)}`
  );

  // Even if a future product carries priceVerified: true with a verified non-placeholder source,
  // current INITIAL_PRODUCTS must ALL stay in the estimated/preliminary branch
  for (const initProd of INITIAL_PRODUCTS) {
    const m = computeTasteMatch(initProd, profile, {});
    assert.equal(
      m.reasonsEn.some((r) => r.startsWith('Verified price')),
      false
    );
    assert.equal(
      m.cautionsEn.some((c) => c.startsWith('Verified price')),
      false
    );
  }
});

test('Phase 1.7E.1 Test 6: budgetMaxEgp === 0 is preserved strictly across Taste DNA storage, matching, and Before You Buy', () => {
  const storage = createMemoryStorage();
  const scope = resolveUserScope('uid-zero-budget');
  const saved = saveTasteDNA({ ...DEFAULT_TASTE_DNA, budgetMaxEgp: 0 }, scope, storage);
  assert.equal(saved.budgetMaxEgp, 0);

  const loaded = loadTasteDNA(scope, storage);
  assert.equal(loaded.budgetMaxEgp, 0);

  const freeSample = makeProduct({ id: 'free-item', priceEgp: 0 });
  const paidItem = makeProduct({ id: 'paid-item', priceEgp: 50 });

  const freeMatch = computeTasteMatch(freeSample, loaded, {});
  assert.equal(freeMatch.passesBudget, true);
  assert.ok(freeMatch.reasonsEn.some((r) => r.includes('0 EGP')));

  const paidMatch = computeTasteMatch(paidItem, loaded, {});
  assert.equal(paidMatch.passesBudget, false);
  assert.ok(paidMatch.cautionsEn.some((c) => c.includes('0 EGP')));

  const evalRes = buildDeterministicBeforeYouBuy({
    product: paidItem,
    catalog: [paidItem],
    language: 'en',
    tasteDna: loaded,
  });
  assert.ok(evalRes.limitations.some((l) => l.includes('0 EGP budget')));
});

test('Phase 1.7E.1 Test 7: invalid budgetMaxEgp values are explicitly rejected rather than coerced to null across budgetValidation, TasteDNA, BeforeYouBuy, and guestMigrationService', async () => {
  // Valid boundaries
  assert.deepEqual(validateBudgetMaxEgp(null), { ok: true, value: null });
  assert.deepEqual(validateBudgetMaxEgp(undefined), { ok: true, value: null });
  assert.deepEqual(validateBudgetMaxEgp(0), { ok: true, value: 0 });
  assert.deepEqual(validateBudgetMaxEgp(400), { ok: true, value: 400 });
  assert.deepEqual(validateBudgetMaxEgp(100000), { ok: true, value: 100000 });
  assert.equal(normalizeBudgetMaxEgp(null), null);
  assert.equal(normalizeBudgetMaxEgp(0), 0);
  assert.equal(formatBudgetDisplay(null, 'en'), 'Flexible / No cap');
  assert.equal(formatBudgetDisplay(0, 'en'), 'Up to 0 EGP');

  // Invalid inputs must fail explicitly and NEVER coerce to null / "Flexible / No cap"
  const invalidValues: unknown[] = [-1, -0.01, 100001, Number.NaN, Infinity, '500', {}];
  for (const bad of invalidValues) {
    const res = validateBudgetMaxEgp(bad);
    assert.equal(res.ok, false, `Expected validateBudgetMaxEgp(${String(bad)}) to fail`);
    assert.equal('value' in res, false, 'Failure result must not carry a coerced null value');
    assert.throws(() => normalizeBudgetMaxEgp(bad), RangeError);
    assert.equal(formatBudgetDisplay(bad as number | null | undefined, 'en'), 'Invalid budget');
    assert.equal(formatBudgetDisplay(bad as number | null | undefined, 'ar'), 'ميزانية غير صالحة');
    assert.throws(
      () => saveTasteDNA({ ...DEFAULT_TASTE_DNA, budgetMaxEgp: bad as unknown as number | null }, 'guest', createMemoryStorage()),
      RangeError
    );
    assert.throws(
      () =>
        buildDeterministicBeforeYouBuy({
          product: makeProduct(),
          catalog: [makeProduct()],
          language: 'en',
          tasteDna: { ...DEFAULT_TASTE_DNA, budgetMaxEgp: bad as unknown as number | null },
        }),
      RangeError
    );
  }

  // Corrupted persisted TasteDNA in localStorage warns and recovers safely to default (does not crash or trust bad budget)
  const memStorage = createMemoryStorage();
  const scope = resolveUserScope('uid-corrupt-budget');
  writeScopedJson(scope, USER_SCOPED_KEYS.TASTE_DNA, { ...DEFAULT_TASTE_DNA, budgetMaxEgp: -50 }, memStorage);
  const origWarn = console.warn;
  const warned: unknown[] = [];
  console.warn = (...args: unknown[]) => {
    warned.push(args.join(' '));
  };
  try {
    const recovered = loadTasteDNA(scope, memStorage);
    assert.equal(recovered.budgetMaxEgp, DEFAULT_TASTE_DNA.budgetMaxEgp);
    assert.ok(warned.length >= 1, 'Expected console.warn on corrupted persisted budgetMaxEgp');
  } finally {
    console.warn = origWarn;
  }

  // guestMigrationService ignores invalid-only guest budget (does not coerce or migrate) and explicitly rejects custom guest DNA with invalid budget
  const migStorageOnlyBad = createMemoryStorage();
  writeScopedJson('guest', USER_SCOPED_KEYS.TASTE_DNA, { ...DEFAULT_TASTE_DNA, budgetMaxEgp: 200000 }, migStorageOnlyBad);
  const onlyBadRes = await migrateGuestDataToAccount({
    uid: 'uid-mig-only-bad',
    mode: 'merge',
    storage: migStorageOnlyBad,
  });
  assert.equal(onlyBadRes.migratedTasteDna, false);

  const migStorage = createMemoryStorage();
  writeScopedJson(
    'guest',
    USER_SCOPED_KEYS.TASTE_DNA,
    { ...DEFAULT_TASTE_DNA, skinType: 'Dry', budgetMaxEgp: 200000 },
    migStorage
  );
  const migResult = await migrateGuestDataToAccount({
    uid: 'uid-mig-invalid-budget',
    mode: 'merge',
    storage: migStorage,
  });
  assert.equal(migResult.ok, false);
  assert.ok(migResult.error && migResult.error.length > 0);
});
