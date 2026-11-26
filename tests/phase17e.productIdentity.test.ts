import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  ALL_ALIAS_TO_CANONICAL_PRODUCT_ID,
  CANONICAL_TO_LEGACY_PRODUCT_IDS,
  LEGACY_TO_CANONICAL_PRODUCT_ID,
  SHORTHAND_TO_LEGACY_PRODUCT_ID,
  areEquivalentProductIds,
  deduplicateCatalogProducts,
  deduplicateProductIdsCanonical,
  findProductByIdOrAlias,
  findRankByIdOrAlias,
  getEquivalentProductIds,
  isLegacyProductIdAlias,
  isProductIdInListOrAlias,
  normalizeCustomShelves,
  normalizeLastViewedProductId,
  normalizeLibraryMetadataMapWithReport,
  normalizeSharedLibraryProfile,
  normalizeUserRanksWithReport,
  resolveAliasChain,
  resolveCanonicalProductId,
  resolveProductsUniqueByIds,
} from '../src/services/productIdentity';
import { INITIAL_PRODUCTS } from '../src/data/products';
import { Product, ProductStatus, SharedLibraryProfile, VerifiedMerchantOffer } from '../src/types';
import {
  classifyCatalogProductPrice,
  mapRawCatalogRecordToAppProduct,
  sanitizeAppProduct,
} from '../src/services/catalogSanitizer';
import { mapDocToProduct } from '../src/services/firebase';
import {
  addExperienceLog,
  getOwnedProductIds,
  getProductMeta,
  loadAllLibraryMeta,
  setPersonalNote,
  toggleAlreadyOwned,
} from '../src/services/libraryMetadataService';
import {
  LEGACY_MIGRATION_LEDGER_KEY,
  LEGACY_RECOVERABLE_KEY,
  convertLegacySkinPlanToSession,
  migrateLegacyDataWithReview,
} from '../src/services/legacyMigrationService';
import {
  LEGACY_SKIN_ASSISTANT_HISTORY_KEY,
  USER_SCOPED_KEYS,
  createMemoryStorage,
  getScopedKey,
  readScopedJson,
  resolveUserScope,
  writeScopedJson,
} from '../src/services/userStorage';
import { getProductExpertTip } from '../src/data/expertTips';
import { computeBeautyTwinScore, FeedPost } from '../src/services/feedService';
import { resolveSharedLibraryProducts } from '../src/services/sharedLibraryService';
import {
  DEFAULT_TASTE_DNA,
  computeTasteMatch,
  dismissDailyPick,
  getDailyDiscoveryPicks,
  loadDismissedDailyIds,
  synthesizeDNAInsights,
} from '../src/services/tasteDnaService';
import { generateAdvisorReply } from '../src/services/beautyAdvisorEngine';
import { ProductDetailModal } from '../src/components/ProductDetailModal';
import { ProductCard } from '../src/components/ProductCard';
import { ProfileView } from '../src/components/ProfileView';
import { OrderSampleModal } from '../src/components/OrderSampleModal';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'test-product',
    name: 'Test Serum',
    brand: 'Test Brand',
    category: 'Skincare',
    skinTypes: ['All'],
    size: '30ml',
    sampleSize: null,
    priceEgp: 850,
    samplePriceEgp: 65,
    priceSource: null,
    priceType: 'estimated',
    priceVerified: false,
    lastVerifiedAt: null,
    rating: null,
    reviewsCount: null,
    imageUrl: '',
    galleryUrls: [],
    isVegan: false,
    isCrueltyFree: false,
    inStock: null,
    availabilityStatus: 'unavailable',
    storesCount: null,
    description: 'Barrier-supporting formula.',
    benefits: [],
    ingredients: ['Niacinamide'],
    ...overrides,
  };
}

test('Test 1: All 6 semantic pairs & 2 shorthands resolve forward, multi-hop, reverse, and leave unknown IDs untouched', () => {
  const expectedPairs: Array<[string, string]> = [
    ['lrp-effaclar', 'la-roche-posay-effaclar-ultra-concentrated-serum'],
    ['ordinary-niacinamide', 'the-ordinary-niacinamide-10-zinc-1'],
    ['ordinary-hyaluronic', 'the-ordinary-hyaluronic-acid-2-b5'],
    ['boj-glow-serum', 'beauty-of-joseon-glow-serum-propolis-niacinamide'],
    ['cosrx-snail-96', 'cosrx-advanced-snail-96-mucin-power-essence'],
    ['lrp-cicaplast-baume', 'la-roche-posay-cicaplast-baume-b5'],
  ];

  assert.equal(Object.keys(LEGACY_TO_CANONICAL_PRODUCT_ID).length, 6);
  assert.equal(Object.keys(SHORTHAND_TO_LEGACY_PRODUCT_ID).length, 2);
  assert.equal(Object.keys(ALL_ALIAS_TO_CANONICAL_PRODUCT_ID).length, 8);

  for (const [legacyId, canonicalId] of expectedPairs) {
    assert.equal(resolveCanonicalProductId(legacyId), canonicalId);
    assert.equal(resolveAliasChain(legacyId), canonicalId);
    assert.equal(resolveCanonicalProductId(canonicalId), canonicalId);
    assert.equal(isLegacyProductIdAlias(legacyId), true);
    assert.equal(isLegacyProductIdAlias(canonicalId), false);
    assert.equal(areEquivalentProductIds(legacyId, canonicalId), true);
    assert.ok(CANONICAL_TO_LEGACY_PRODUCT_IDS[canonicalId]?.includes(legacyId));
  }

  // Multi-hop community shorthands -> legacy -> canonical
  assert.equal(resolveAliasChain('ord-niacinamide'), 'the-ordinary-niacinamide-10-zinc-1');
  assert.equal(resolveAliasChain('lrp-cicaplast'), 'la-roche-posay-cicaplast-baume-b5');
  assert.equal(areEquivalentProductIds('ord-niacinamide', 'ordinary-niacinamide'), true);
  assert.equal(areEquivalentProductIds('ord-niacinamide', 'the-ordinary-niacinamide-10-zinc-1'), true);
  assert.equal(areEquivalentProductIds('lrp-cicaplast', 'la-roche-posay-cicaplast-baume-b5'), true);

  // Unknown & non-duplicate IDs stay untouched
  assert.equal(resolveCanonicalProductId('skinceuticals-ce-ferulic'), 'skinceuticals-ce-ferulic');
  assert.equal(resolveCanonicalProductId('unknown-123'), 'unknown-123');
  assert.equal(isLegacyProductIdAlias('skinceuticals-ce-ferulic'), false);
  assert.equal(areEquivalentProductIds('skinceuticals-ce-ferulic', 'unknown-123'), false);

  const eqNiacinamide = getEquivalentProductIds('ord-niacinamide');
  assert.ok(eqNiacinamide.includes('the-ordinary-niacinamide-10-zinc-1'));
  assert.ok(eqNiacinamide.includes('ordinary-niacinamide'));
  assert.ok(eqNiacinamide.includes('ord-niacinamide'));

  // Preserves all 10 INITIAL_PRODUCTS and 109 canonical catalog IDs unchanged
  assert.equal(INITIAL_PRODUCTS.length, 10);
  const rawJsonPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/products_images_real_updated_final_c05f38d7.json'
  );
  const rawRecords = JSON.parse(fs.readFileSync(rawJsonPath, 'utf8'));
  const mapped109 = rawRecords.map((r: Record<string, unknown>, i: number) =>
    mapRawCatalogRecordToAppProduct(r, i)
  );
  assert.equal(mapped109.length, 109);
  for (const [, canonicalId] of expectedPairs) {
    assert.ok(
      mapped109.some((p: Product) => p.id === canonicalId),
      `Canonical JSON missing ${canonicalId}`
    );
  }
});

test('Test 2: Deduplication prefers canonical catalog representatives and avoids duplicate entries', () => {
  const legacyItem = makeProduct({ id: 'ordinary-niacinamide', name: 'Niacinamide Legacy' });
  const canonicalItem = makeProduct({ id: 'the-ordinary-niacinamide-10-zinc-1', name: 'Niacinamide Canonical' });
  const unrelatedItem = makeProduct({ id: 'skinceuticals-ce-ferulic', name: 'CE Ferulic' });

  const deduped = deduplicateCatalogProducts([legacyItem, unrelatedItem, canonicalItem]);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].id, 'the-ordinary-niacinamide-10-zinc-1');
  assert.equal(deduped[1].id, 'skinceuticals-ce-ferulic');

  assert.deepEqual(
    deduplicateProductIdsCanonical([
      'ord-niacinamide',
      'ordinary-niacinamide',
      'the-ordinary-niacinamide-10-zinc-1',
      'lrp-cicaplast',
    ]),
    ['the-ordinary-niacinamide-10-zinc-1', 'la-roche-posay-cicaplast-baume-b5']
  );

  const resolvedUnique = resolveProductsUniqueByIds(
    [legacyItem, canonicalItem, unrelatedItem],
    ['ord-niacinamide', 'the-ordinary-niacinamide-10-zinc-1', 'skinceuticals-ce-ferulic']
  );
  assert.deepEqual(
    resolvedUnique.map((p) => p.id),
    ['the-ordinary-niacinamide-10-zinc-1', 'skinceuticals-ce-ferulic']
  );

  // Helper lookups across aliases
  assert.equal(findProductByIdOrAlias([canonicalItem], 'ord-niacinamide')?.id, 'the-ordinary-niacinamide-10-zinc-1');
  assert.equal(isProductIdInListOrAlias(['ord-niacinamide'], 'the-ordinary-niacinamide-10-zinc-1'), true);
  assert.equal(
    findRankByIdOrAlias({ 'ordinary-niacinamide': 'favorite' }, 'the-ordinary-niacinamide-10-zinc-1'),
    'favorite'
  );
});

test('Test 3: Idempotent normalization and conflict-preserving policy on ranks & libraryMeta', () => {
  // Non-conflicting ranks collapse to canonical cleanly and remain idempotent
  const cleanFirst = normalizeUserRanksWithReport(
    {
      'ord-niacinamide': 'favorite',
      'ordinary-niacinamide': 'favorite',
      'lrp-cicaplast': 'unranked',
      'la-roche-posay-cicaplast-baume-b5': 'recommend',
    },
    '2026-11-19T00:00:00.000Z'
  );
  assert.equal(cleanFirst.conflicts.length, 0);
  assert.deepEqual(cleanFirst.ranks, {
    'the-ordinary-niacinamide-10-zinc-1': 'favorite',
    'la-roche-posay-cicaplast-baume-b5': 'recommend',
  });
  const cleanSecond = normalizeUserRanksWithReport(cleanFirst.ranks, '2026-11-19T00:00:00.000Z');
  assert.deepEqual(cleanSecond, cleanFirst);

  // Conflicting non-'unranked' ranks preserve BOTH entries recoverably and emit conflict report
  const rankConflict = normalizeUserRanksWithReport(
    {
      'lrp-effaclar': 'skip',
      'la-roche-posay-effaclar-ultra-concentrated-serum': 'favorite',
    },
    '2026-11-19T00:00:00.000Z'
  );
  assert.equal(rankConflict.conflicts.length, 1);
  assert.equal(rankConflict.conflicts[0].domain, 'ranks');
  assert.equal(rankConflict.conflicts[0].policy, 'preserved_both_for_review');
  assert.equal(rankConflict.ranks['la-roche-posay-effaclar-ultra-concentrated-serum'], 'favorite');
  assert.equal(rankConflict.ranks['lrp-effaclar'], 'skip');
  const rankConflictRepeat = normalizeUserRanksWithReport(rankConflict.ranks, '2026-11-19T00:00:00.000Z');
  assert.deepEqual(rankConflictRepeat, rankConflict);

  // Library Meta merges logs by ID, ORs ownership, and preserves differing personal notes recoverably
  const metaConflict = normalizeLibraryMetadataMapWithReport(
    {
      'cosrx-snail-96': {
        personalNote: 'Great hydration under moisturizer.',
        experienceLogs: [{ id: 'log-1', text: 'Week 1 calm', date: '2026-09-01' }],
        alreadyOwned: true,
        updatedAt: '2026-09-01T10:00:00.000Z',
      },
      'cosrx-advanced-snail-96-mucin-power-essence': {
        personalNote: 'Slightly sticky in August heat.',
        experienceLogs: [
          { id: 'log-1', text: 'Week 1 calm', date: '2026-09-01' },
          { id: 'log-2', text: 'Week 3 glow', date: '2026-09-20' },
        ],
        alreadyOwned: false,
        updatedAt: '2026-09-20T10:00:00.000Z',
      },
    },
    '2026-11-19T00:00:00.000Z'
  );
  assert.equal(metaConflict.conflicts.length, 1);
  assert.equal(metaConflict.conflicts[0].domain, 'library_meta');
  const mergedSnail = metaConflict.metaMap['cosrx-advanced-snail-96-mucin-power-essence'];
  assert.ok(mergedSnail);
  assert.equal(mergedSnail.personalNote, 'Slightly sticky in August heat.');
  assert.equal(mergedSnail.alreadyOwned, true);
  assert.equal(mergedSnail.experienceLogs.length, 2);
  assert.equal(mergedSnail.conflictingNotes?.length, 2);
  assert.ok(mergedSnail.conflictingNotes?.some((c) => c.note === 'Great hydration under moisturizer.'));
  assert.ok(mergedSnail.conflictingNotes?.some((c) => c.note === 'Slightly sticky in August heat.'));

  const metaConflictRepeat = normalizeLibraryMetadataMapWithReport(
    metaConflict.metaMap,
    '2026-11-19T00:00:00.000Z'
  );
  assert.deepEqual(metaConflictRepeat, metaConflict);

  // Shelves, lastViewed, sharedProfile normalizations are canonical & idempotent
  const normalizedShelves = normalizeCustomShelves([
    { id: 's1', productIds: ['ord-niacinamide', 'the-ordinary-niacinamide-10-zinc-1', 'lrp-effaclar'] },
  ]);
  assert.deepEqual(normalizedShelves[0].productIds, [
    'the-ordinary-niacinamide-10-zinc-1',
    'la-roche-posay-effaclar-ultra-concentrated-serum',
  ]);
  assert.equal(normalizeLastViewedProductId('boj-glow-serum'), 'beauty-of-joseon-glow-serum-propolis-niacinamide');

  const shared: SharedLibraryProfile = normalizeSharedLibraryProfile({
    username: 'dina',
    displayName: 'Dina',
    isPublic: true,
    shareWishlist: true,
    shareShelves: true,
    ranks: { 'boj-glow-serum': 'recommend' },
    shelves: [
      {
        id: 'sh1',
        name: 'Routine',
        description: '',
        coverImage: '',
        productIds: ['boj-glow-serum', 'beauty-of-joseon-glow-serum-propolis-niacinamide'],
        createdAt: '2026-05',
      },
    ],
    updatedAt: '2026-05-01',
  });
  assert.deepEqual(shared.ranks, { 'beauty-of-joseon-glow-serum-propolis-niacinamide': 'recommend' });
  assert.deepEqual(shared.shelves?.[0].productIds, ['beauty-of-joseon-glow-serum-propolis-niacinamide']);

  // conflictingNotes.recordedAt preserves known timestamps cleanly and sets null when unknown
  const knownRecorded = mergedSnail.conflictingNotes?.map((c) => c.recordedAt).sort();
  assert.deepEqual(knownRecorded, ['2026-09-01T10:00:00.000Z', '2026-09-20T10:00:00.000Z']);

  const unknownTimestampConflict = normalizeLibraryMetadataMapWithReport(
    {
      'cosrx-snail-96': {
        personalNote: 'Note A without timestamp',
        experienceLogs: [],
        alreadyOwned: false,
        updatedAt: '',
      },
      'cosrx-advanced-snail-96-mucin-power-essence': {
        personalNote: 'Note B without timestamp',
        experienceLogs: [],
        alreadyOwned: false,
        updatedAt: '',
      },
    },
    '2026-11-19T00:00:00.000Z'
  );
  const unknownMerged = unknownTimestampConflict.metaMap['cosrx-advanced-snail-96-mucin-power-essence'];
  assert.equal(unknownMerged.conflictingNotes?.length, 2);
  for (const entry of unknownMerged.conflictingNotes || []) {
    assert.equal(entry.recordedAt, null, 'Missing timestamps must stay null rather than fabricating nowIso or ""');
  }

  // Malformed/null shelf entries never throw in normalizers
  const resilientShelves = normalizeCustomShelves([
    null as unknown as { id: string; productIds: string[] },
    { id: 'ok', productIds: ['ord-niacinamide', 123 as unknown as string] },
  ]);
  assert.equal(resilientShelves.length, 1);
  assert.equal(resilientShelves[0].id, 'ok');
  assert.deepEqual(resilientShelves[0].productIds, ['the-ordinary-niacinamide-10-zinc-1']);

  const resilientShared = normalizeSharedLibraryProfile({
    username: 'dina',
    displayName: 'Dina',
    isPublic: true,
    shareWishlist: true,
    shareShelves: true,
    ranks: { 'boj-glow-serum': 'recommend' },
    shelves: [null as unknown as NonNullable<SharedLibraryProfile['shelves']>[number]],
    updatedAt: '2026-05-01',
  });
  assert.deepEqual(resilientShared.shelves, []);
});

test('Test 4: libraryMetadataService reads & writes identically via legacy or canonical IDs in UID scope', () => {
  const storage = createMemoryStorage();
  const scopeA = resolveUserScope('uid-alpha');

  setPersonalNote('ordinary-hyaluronic', 'Best on damp skin.', scopeA, storage);
  addExperienceLog('the-ordinary-hyaluronic-acid-2-b5', 'Zero tightness today.', scopeA, storage);
  toggleAlreadyOwned('ordinary-hyaluronic', true, scopeA, storage);

  const loadedMap = loadAllLibraryMeta(scopeA, storage);
  const byLegacy = getProductMeta('ordinary-hyaluronic', loadedMap, scopeA, storage);
  const byCanonical = getProductMeta('the-ordinary-hyaluronic-acid-2-b5', loadedMap, scopeA, storage);

  assert.equal(byLegacy.personalNote, 'Best on damp skin.');
  assert.equal(byCanonical.personalNote, 'Best on damp skin.');
  assert.equal(byCanonical.experienceLogs.length, 1);
  assert.equal(byLegacy.alreadyOwned, true);
  assert.deepEqual(getOwnedProductIds(loadedMap, scopeA, storage), ['the-ordinary-hyaluronic-acid-2-b5']);
});

test('Test 5: Legacy migration canonicalizes non-conflicting records, preserves conflicts recoverably, and enforces UID isolation', () => {
  const storage = createMemoryStorage({
    [USER_SCOPED_KEYS.USER_RANKS]: JSON.stringify({
      'ordinary-niacinamide': 'favorite',
      'lrp-effaclar': 'skip',
    }),
    [USER_SCOPED_KEYS.LIBRARY_META]: JSON.stringify({
      'cosrx-snail-96': {
        personalNote: 'Old snail note',
        experienceLogs: [{ id: 'leg-log-1', text: 'Soothing', date: '2026-04-01' }],
        alreadyOwned: true,
        updatedAt: '2026-04-01T00:00:00.000Z',
      },
    }),
    [USER_SCOPED_KEYS.LAST_VIEWED_PRODUCT]: JSON.stringify('boj-glow-serum'),
    [LEGACY_SKIN_ASSISTANT_HISTORY_KEY]: JSON.stringify([
      {
        id: 'plan-1',
        createdAt: '2026-04-05T00:00:00.000Z',
        concern: 'Oil control',
        summary: 'Gentle routine',
        recommendedProducts: [{ id: 'ord-niacinamide', name: 'Niacinamide' }],
      },
    ]),
  });

  // Pre-seed User A with conflicting rank on Effaclar & conflicting personal note on COSRX Snail
  const scopeA = resolveUserScope('user-a');
  writeScopedJson<Record<string, ProductStatus>>(
    scopeA,
    USER_SCOPED_KEYS.USER_RANKS,
    { 'la-roche-posay-effaclar-ultra-concentrated-serum': 'favorite' },
    storage
  );
  writeScopedJson(
    scopeA,
    USER_SCOPED_KEYS.LIBRARY_META,
    {
      'cosrx-advanced-snail-96-mucin-power-essence': {
        personalNote: 'Current UID note',
        experienceLogs: [{ id: 'cur-log-1', text: 'Hydrating', date: '2026-05-01' }],
        alreadyOwned: false,
        updatedAt: '2026-05-01T00:00:00.000Z',
      },
    },
    storage
  );

  // Convert check on legacy skin plan canonicalizes productId
  const converted = convertLegacySkinPlanToSession(
    {
      id: 'plan-1',
      concern: 'Oil',
      recommendedProducts: [{ id: 'ord-niacinamide' }],
    },
    '2026-11-19T00:00:00.000Z'
  );
  assert.equal(
    converted?.session.messages.find((m) => m.role === 'assistant')?.recommendations?.[0].productId,
    'the-ordinary-niacinamide-10-zinc-1'
  );

  const report = migrateLegacyDataWithReview({
    uid: 'user-a',
    confirmOwnership: true,
    storage,
    nowIso: '2026-11-19T12:00:00.000Z',
  });

  assert.equal(report.status, 'migrated');
  assert.ok(report.requiresReviewCount >= 2);
  assert.ok((report.conflicts?.length || 0) >= 2);

  // Verify User A ranks: Niacinamide canonicalized, Effaclar conflict preserved BOTH values
  const migratedRanks = readScopedJson<Record<string, ProductStatus>>(
    scopeA,
    USER_SCOPED_KEYS.USER_RANKS,
    {},
    storage
  );
  assert.equal(migratedRanks['the-ordinary-niacinamide-10-zinc-1'], 'favorite');
  assert.equal(migratedRanks['la-roche-posay-effaclar-ultra-concentrated-serum'], 'favorite');
  assert.equal(migratedRanks['lrp-effaclar'], 'skip');

  // Verify User A library meta preserved BOTH notes + logs + owned
  const migratedMeta = loadAllLibraryMeta(scopeA, storage);
  const snailMeta = migratedMeta['cosrx-advanced-snail-96-mucin-power-essence'];
  assert.equal(snailMeta.alreadyOwned, true);
  assert.equal(snailMeta.experienceLogs.length, 2);
  assert.equal(snailMeta.conflictingNotes?.length, 2);
  assert.ok(snailMeta.conflictingNotes?.some((n) => n.note === 'Old snail note'));
  assert.ok(snailMeta.conflictingNotes?.some((n) => n.note === 'Current UID note'));

  // Verify last viewed canonicalized
  assert.equal(
    readScopedJson<string | null>(scopeA, USER_SCOPED_KEYS.LAST_VIEWED_PRODUCT, null, storage),
    'beauty-of-joseon-glow-serum-propolis-niacinamide'
  );

  // Verify original unscoped keys and recoverable archive remain untouched
  assert.ok(storage.getItem(USER_SCOPED_KEYS.USER_RANKS));
  assert.ok(storage.getItem(LEGACY_RECOVERABLE_KEY));
  assert.ok(storage.getItem(LEGACY_MIGRATION_LEDGER_KEY));

  // Verify User B cannot claim the already-claimed legacy archive
  const userBReport = migrateLegacyDataWithReview({
    uid: 'user-b',
    confirmOwnership: true,
    storage,
    nowIso: '2026-11-19T12:05:00.000Z',
  });
  assert.equal(userBReport.status, 'claimed_by_other');
  assert.equal(storage.getItem(getScopedKey('uid:user-b', USER_SCOPED_KEYS.USER_RANKS)), null);
});

test('Test 6: Consumer services resolve aliases consistently and avoid duplicate recommendations', () => {
  const canonicalCicaplast = makeProduct({
    id: 'la-roche-posay-cicaplast-baume-b5',
    name: 'Cicaplast Baume B5+',
    brand: 'La Roche-Posay',
    ingredients: ['Panthenol', 'Madecassoside'],
  });
  const legacyCicaplast = makeProduct({
    id: 'lrp-cicaplast-baume',
    name: 'Cicaplast Baume B5+',
    brand: 'La Roche-Posay',
    ingredients: ['Panthenol'],
  });
  const canonicalNiacinamide = makeProduct({
    id: 'the-ordinary-niacinamide-10-zinc-1',
    name: 'Niacinamide 10% + Zinc 1%',
    brand: 'The Ordinary',
    ingredients: ['Niacinamide', 'Zinc PCA'],
  });

  // 1. Expert Tips works identically on canonical and legacy IDs
  const tipLegacy = getProductExpertTip(legacyCicaplast);
  const tipCanonical = getProductExpertTip(canonicalCicaplast);
  assert.equal(tipCanonical.keyActive, tipLegacy.keyActive);

  // 2. Beauty Twin matches post under 'lrp-cicaplast' against canonical rank key
  const samplePost: FeedPost = {
    id: 'post-alias',
    userName: 'Tester',
    userAvatar: '',
    userCity: 'Cairo',
    userTag: 'Barrier',
    isVerified: true,
    timestamp: 'now',
    productId: 'lrp-cicaplast',
    productName: 'Cicaplast Baume B5+',
    productBrand: 'La Roche-Posay',
    productImage: '',
    samplePriceEgp: 50,
    tier: 'favorite',
    reviewTextEn: 'Love it',
    reviewTextAr: 'ممتاز',
    likesCount: 5,
    comments: [],
    reviewerSkinType: 'Sensitive',
  };
  const twin = computeBeautyTwinScore(
    samplePost,
    { ...DEFAULT_TASTE_DNA, skinType: 'Sensitive' },
    [canonicalCicaplast],
    { 'la-roche-posay-cicaplast-baume-b5': 'favorite' }
  );
  assert.ok(twin && twin.score >= 70);

  // 3. Shared Library resolution maps legacy IDs to canonical products
  const resolvedShared = resolveSharedLibraryProducts(
    {
      username: 'dina',
      displayName: 'Dina',
      isPublic: true,
      shareWishlist: true,
      shareShelves: true,
      ranks: { 'lrp-cicaplast': 'favorite' },
      shelves: [
        {
          id: 's1',
          name: 'Barrier',
          description: '',
          coverImage: '',
          productIds: ['lrp-cicaplast', 'la-roche-posay-cicaplast-baume-b5'],
          createdAt: 'May',
        },
      ],
      updatedAt: 'now',
    },
    [canonicalCicaplast]
  );
  assert.equal(resolvedShared.rankedByProduct.length, 1);
  assert.equal(resolvedShared.rankedByProduct[0].product.id, 'la-roche-posay-cicaplast-baume-b5');
  assert.equal(resolvedShared.resolvedShelves[0].products.length, 1);

  // 4. Taste DNA deduplicates catalog & resolves alias ranks and daily dismissals
  const dnaSummary = synthesizeDNAInsights(
    [legacyCicaplast, canonicalCicaplast],
    { 'lrp-cicaplast-baume': 'favorite' },
    { ...DEFAULT_TASTE_DNA, onboardingCompleted: true }
  );
  assert.ok(dnaSummary.summaryEn.includes('1 saved/ranked products'));
  const matchRes = computeTasteMatch(
    canonicalCicaplast,
    { ...DEFAULT_TASTE_DNA, skinType: 'Sensitive' },
    { 'lrp-cicaplast-baume': 'skip' }
  );
  assert.ok(matchRes.score <= 25);

  const storage = createMemoryStorage();
  const scope = resolveUserScope('user-dna');
  dismissDailyPick('ord-niacinamide', scope, storage);
  const dismissed = loadDismissedDailyIds(scope, storage);
  assert.deepEqual(dismissed, ['the-ordinary-niacinamide-10-zinc-1']);
  const picks = getDailyDiscoveryPicks(
    [canonicalNiacinamide, canonicalCicaplast],
    { ...DEFAULT_TASTE_DNA, onboardingCompleted: true },
    {},
    dismissed
  );
  assert.equal(picks.some((p) => p.product.id === 'the-ordinary-niacinamide-10-zinc-1'), false);

  // 5. Beauty Advisor deduplicates duplicate pairs and avoids recommending both
  const advisorRes = generateAdvisorReply({
    messages: [{ role: 'user', text: 'I need a calming barrier cream like cicaplast' }],
    language: 'en',
    catalog: [legacyCicaplast, canonicalCicaplast],
    ownedProductIds: ['lrp-cicaplast'],
  });
  const uniqueRecCanonical = new Set(
    advisorRes.recommendedProducts.map((r) => resolveCanonicalProductId(r.productId))
  );
  assert.equal(uniqueRecCanonical.size, advisorRes.recommendedProducts.length);
});

test('Test 7: Section 8 classifies all current catalog prices as estimated and models VerifiedMerchantOffer cleanly', () => {
  // All INITIAL_PRODUCTS classified as estimated, unverified, null source
  for (const initProd of INITIAL_PRODUCTS) {
    assert.equal(initProd.priceType, 'estimated', `${initProd.id} must be priceType: estimated`);
    assert.equal(initProd.priceVerified, false, `${initProd.id} must be priceVerified: false`);
    assert.equal(initProd.priceSource, null, `${initProd.id} must have priceSource: null`);
    assert.equal(initProd.lastVerifiedAt, null, `${initProd.id} must have lastVerifiedAt: null`);
  }

  // Raw JSON mapping produces estimated unverified prices
  const rawMapped = mapRawCatalogRecordToAppProduct(
    {
      brand_name: 'COSRX',
      product_name: 'Advanced Snail 96 Mucin Power Essence',
      category: 'Skincare',
      full_price_egp: 950,
      sample_price_egp: 60,
    },
    0
  );
  assert.equal(rawMapped.priceType, 'estimated');
  assert.equal(rawMapped.priceVerified, false);
  assert.equal(rawMapped.priceSource, null);
  assert.equal(rawMapped.lastVerifiedAt, null);

  // Unverified or placeholder sources cannot masquerade as verified_merchant
  assert.deepEqual(
    classifyCatalogProductPrice({ priceVerified: true, priceSource: 'placeholder-store', lastVerifiedAt: '2026-11-19' }),
    { priceType: 'estimated', priceVerified: false, priceSource: null, lastVerifiedAt: null }
  );
  assert.deepEqual(
    classifyCatalogProductPrice({ priceVerified: true, priceSource: 'Verified Merchant Feed', lastVerifiedAt: '2026-11-19' }),
    {
      priceType: 'verified_merchant',
      priceVerified: true,
      priceSource: 'Verified Merchant Feed',
      lastVerifiedAt: '2026-11-19',
    }
  );

  // sanitizeAppProduct and mapDocToProduct enforce Section 8 classification
  const sanitized = sanitizeAppProduct(makeProduct({ priceVerified: false, priceSource: 'Catalog Estimate' }));
  assert.equal(sanitized.priceType, 'estimated');
  assert.equal(sanitized.priceVerified, false);
  assert.equal(sanitized.priceSource, null);

  const firestoreMapped = mapDocToProduct('doc-price-test', {
    name: 'Test Cream',
    brand: 'Test Brand',
    category: 'Skincare',
    priceEgp: 700,
    priceSource: 'Old unverified label',
  });
  assert.equal(firestoreMapped.priceType, 'estimated');
  assert.equal(firestoreMapped.priceVerified, false);
  assert.equal(firestoreMapped.priceSource, null);

  // Future VerifiedMerchantOffer model compiles & satisfies schema
  const futureOffer: VerifiedMerchantOffer = {
    productId: 'the-ordinary-niacinamide-10-zinc-1',
    merchant: 'Amazon Egypt',
    productUrl: 'https://www.amazon.eg/dp/B07TEST001',
    currency: 'EGP',
    price: 720,
    source: 'merchant-api-v1',
    verifiedAt: '2026-11-19T12:00:00.000Z',
    inStock: true,
    affiliateVerified: true,
  };
  assert.equal(futureOffer.currency, 'EGP');

  // Rendered components label unverified prices as estimated, never verified
  const prod = makeProduct({
    id: 'la-roche-posay-cicaplast-baume-b5',
    name: 'Cicaplast Baume B5+',
    priceEgp: 750,
    samplePriceEgp: 50,
  });

  const detailHtml = renderToStaticMarkup(
    React.createElement(ProductDetailModal, {
      product: prod,
      status: 'unranked',
      isOpen: true,
      onClose: () => {},
      onToggleWishlist: () => {},
      language: 'en',
      theme: 'light',
    })
  );
  assert.ok(detailHtml.includes('Estimated catalog price'));
  assert.ok(detailHtml.includes('Indicative sample price'));
  assert.equal(detailHtml.includes('Verified catalog price'), false);

  const cardHtml = renderToStaticMarkup(
    React.createElement(ProductCard, {
      product: prod,
      status: 'unranked',
      onCardClick: () => {},
      onOpenQuickAction: () => {},
      language: 'en',
      theme: 'light',
    })
  );
  assert.ok(cardHtml.includes('Estimated catalog price'));
  assert.ok(cardHtml.includes('(est.)'));

  const sampleHtml = renderToStaticMarkup(
    React.createElement(OrderSampleModal, {
      isOpen: true,
      onClose: () => {},
      productsToSample: [prod],
      userProfile: {
        name: 'Guest',
        email: '',
        points: 0,
        isGuest: true,
        joinedDate: '',
        redeemedVouchers: [],
      },
      language: 'en',
      theme: 'light',
    })
  );
  assert.ok(sampleHtml.includes('(est.)'));

  const profileSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ProfileView.tsx'), 'utf8');
  assert.ok(profileSource.includes('deduplicateCatalogProducts'));
  assert.ok(profileSource.includes("prod.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'"));
});
