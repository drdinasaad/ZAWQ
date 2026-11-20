import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  PHASE_17B_VALIDATION_ONLY,
  LIVE_UPLOAD_ENABLED,
  EXPLICIT_LIVE_UPLOAD_FLAG,
  PRODUCTION_PROJECT_ID,
  PRODUCTION_DATABASE_ID,
  DEFAULT_CATALOG_PATH,
  DEFAULT_APPLET_CONFIG_PATH,
  ALLOWED_FIRESTORE_PRODUCT_FIELDS,
  FORBIDDEN_PRODUCT_OUTPUT_FIELDS,
  slugify,
  deriveProductId,
  validateRawCatalogRecord,
  validateFirestoreProductPayload,
  mapRawProductToFirestorePayload,
  validateCatalogRecords,
  buildNonDestructiveProductPatch,
  prepareUploadBatches,
  verifyTargetConfig,
  parseCliArgs,
  executeCatalogUploadWithDeps,
  runCli,
  loadCanonicalCatalogFromDisk,
  loadVerifiedAppletConfig,
} from '../scripts/upload-products-admin.js';
import {
  convertRawJsonToAppProducts,
  mapRawJsonToCanonicalFirestorePayload,
  uploadProductsToFirestoreClient,
} from '../src/services/firebaseUploader.ts';

function loadCanonicalJson(): Record<string, unknown>[] {
  return loadCanonicalCatalogFromDisk(DEFAULT_CATALOG_PATH) as Record<string, unknown>[];
}

function loadAppletConfig(): Record<string, unknown> {
  return loadVerifiedAppletConfig(DEFAULT_APPLET_CONFIG_PATH) as Record<string, unknown>;
}

describe('Phase 1.7B — Catalog Upload Script Remediation & Data Integrity', () => {
  it('Test 1: All 109 canonical product records pass strict schema validation without errors', () => {
    const rawRecords = loadCanonicalJson();
    assert.equal(rawRecords.length, 109);

    const validation = validateCatalogRecords(rawRecords, {
      updatedAt: '2026-11-18T12:00:00.000Z',
    });

    assert.equal(validation.valid, true, `Unexpected validation failures: ${JSON.stringify(validation.failures)}`);
    assert.equal(validation.totalCount, 109);
    assert.equal(validation.validCount, 109);
    assert.equal(validation.invalidCount, 0);
    assert.deepEqual(validation.duplicateIds, []);

    for (const mapped of validation.records) {
      const check = validateFirestoreProductPayload(mapped.docId, mapped.data);
      assert.equal(check.valid, true, `Mapped payload invalid for ${mapped.docId}: ${check.errors.join('; ')}`);
      for (const key of Object.keys(mapped.data)) {
        assert.equal(ALLOWED_FIRESTORE_PRODUCT_FIELDS.has(key), true, `Unexpected field ${key}`);
        assert.equal(FORBIDDEN_PRODUCT_OUTPUT_FIELDS.has(key), false, `Forbidden field ${key}`);
      }
    }
  });

  it('Test 2: Unexpected fields are rejected rather than silently injected', () => {
    const baseRecord = { ...loadCanonicalJson()[0] };
    const cases = [
      { ...baseRecord, affiliateAmazon: 'https://amazon.eg/dp/fake' },
      { ...baseRecord, affiliateNoon: 'https://noon.com/fake' },
      { ...baseRecord, affiliateDrDaoud: 'https://dr-daoud.com/fake' },
      { ...baseRecord, createdAt: '2026-11-18T00:00:00.000Z' },
      { ...baseRecord, unexpectedInjectedField: 'poison' },
      { ...baseRecord, rating: 4.9 },
    ];

    for (const badRecord of cases) {
      const check = validateRawCatalogRecord(badRecord, 0);
      assert.equal(check.valid, false);
      assert.ok(
        check.errors.some((e: string) => e.includes('Unexpected field(s)')),
        `Expected unexpected-field error, got: ${check.errors.join(' | ')}`
      );
      assert.throws(() => mapRawProductToFirestorePayload(badRecord, 0));
    }
  });

  it('Test 3: Fabricated and placeholder affiliate URLs (and placeholder image URLs) are never emitted to Firestore', () => {
    const rawRecords = loadCanonicalJson();
    const validation = validateCatalogRecords(rawRecords, {
      updatedAt: '2026-11-18T12:00:00.000Z',
    });

    assert.equal(validation.valid, true);
    let placeholderImagesOmitted = 0;
    for (const { data } of validation.records) {
      assert.equal('affiliateAmazon' in data, false);
      assert.equal('affiliateNoon' in data, false);
      assert.equal('affiliateDrDaoud' in data, false);
      assert.equal('affiliate_amazon' in data, false);
      assert.equal('affiliate_noon' in data, false);
      assert.equal('createdAt' in data, false);
      assert.equal('amazonUrl' in data, false);
      if ('imageUrl' in data && typeof data.imageUrl === 'string') {
        assert.equal(data.imageUrl.includes('placehold.co'), false);
      } else {
        placeholderImagesOmitted++;
      }
    }
    assert.equal(placeholderImagesOmitted, 4);

    // Verify record missing affiliate fields does not receive synthetic merchant URLs
    const minimal = {
      brand_name: 'The Ordinary',
      product_name: 'Zinc Drops',
      category: 'Skincare',
    };
    const mapped = mapRawProductToFirestorePayload(minimal, 0, {
      updatedAt: '2026-11-18T12:00:00.000Z',
    });
    assert.equal('amazonUrl' in mapped.data, false);
    assert.equal('affiliateAmazon' in mapped.data, false);
    assert.equal('affiliateNoon' in mapped.data, false);
    assert.equal('affiliateDrDaoud' in mapped.data, false);

    // Also verify browser converter never propagates placeholder affiliate URLs
    const appProducts = convertRawJsonToAppProducts(rawRecords as any);
    for (const prod of appProducts) {
      assert.equal(prod.amazonUrl, undefined);
      assert.equal(prod.nameAr, undefined);
      assert.equal(prod.sampleSize, null);
    }
    const clientCanonical = mapRawJsonToCanonicalFirestorePayload(rawRecords[0] as any, 0, '2026-11-18T12:00:00.000Z');
    assert.equal('amazonUrl' in clientCanonical, false);
  });

  it('Test 4: Missing prices, ratings, review counts, and stock remain missing rather than invented', () => {
    const incompleteRecord = {
      brand_name: 'CeraVe',
      product_name: 'Unpriced Test Cleanser',
      category: 'Skincare',
    };

    const mapped = mapRawProductToFirestorePayload(incompleteRecord, 0, {
      updatedAt: '2026-11-18T12:00:00.000Z',
    });

    assert.equal('priceEgp' in mapped.data, false);
    assert.equal('samplePriceEgp' in mapped.data, false);
    assert.equal('rating' in mapped.data, false);
    assert.equal('reviewsCount' in mapped.data, false);
    assert.equal('storesCount' in mapped.data, false);
    assert.equal('inStock' in mapped.data, false);
    assert.equal('availabilityStatus' in mapped.data, false);
    assert.equal('description' in mapped.data, false);
    assert.equal('nameAr' in mapped.data, false);
    assert.equal('sampleSize' in mapped.data, false);
    assert.equal('size' in mapped.data, false);
    assert.equal('imageUrl' in mapped.data, false);
    assert.equal('isVegan' in mapped.data, false);
    assert.equal('isCrueltyFree' in mapped.data, false);

    // Invalid price types/values must be rejected, not silently defaulted to 950
    const badPrice = validateRawCatalogRecord(
      { ...incompleteRecord, full_price_egp: 0 },
      0
    );
    assert.equal(badPrice.valid, false);
  });

  it('Test 5: Product IDs remain unchanged across all 109 canonical products and explicit valid IDs', () => {
    const rawRecords = loadCanonicalJson();
    const expectedIds = rawRecords.map(
      (item) => `${slugify(item.brand_name)}-${slugify(item.product_name)}`
    );

    const validation = validateCatalogRecords(rawRecords, {
      updatedAt: '2026-11-18T12:00:00.000Z',
    });
    assert.equal(validation.valid, true);
    const actualIds = validation.records.map((r: { docId: string }) => r.docId);
    assert.deepEqual(actualIds, expectedIds);

    for (let i = 0; i < validation.records.length; i++) {
      assert.equal(validation.records[i].data.id, expectedIds[i]);
    }

    // Explicit valid ID is preserved verbatim
    const explicitIdRecord = {
      id: 'lrp-effaclar',
      brand_name: 'La Roche-Posay',
      product_name: 'Effaclar Serum Ultra Concentrated',
      category: 'Skincare',
    };
    assert.equal(deriveProductId(explicitIdRecord), 'lrp-effaclar');
    const explicitMapped = mapRawProductToFirestorePayload(explicitIdRecord, 0);
    assert.equal(explicitMapped.docId, 'lrp-effaclar');
    assert.equal(explicitMapped.data.id, 'lrp-effaclar');
  });

  it('Test 6: Existing curated product fields are not erased by incomplete input', () => {
    const existingCuratedDoc = {
      id: 'la-roche-posay-hyalu-b5-serum',
      name: 'Hyalu B5 Serum',
      nameAr: 'سيروم هيالو بي 5',
      brand: 'La Roche-Posay',
      category: 'Skincare',
      size: '30ml',
      sampleSize: '2ml',
      priceEgp: 1750,
      samplePriceEgp: 75,
      rating: 4.8,
      reviewsCount: 312,
      storesCount: 4,
      inStock: true,
      availabilityStatus: 'in_stock',
      description: 'Verified dermatologist-tested hyaluronic acid serum.',
      benefits: [{ title: 'Plumping', subtitle: 'Deep hydration', icon: 'droplet' }],
      ingredients: ['Aqua', 'Sodium Hyaluronate', 'Panthenol'],
      amazonUrl: 'https://www.amazon.eg/dp/B07VERIFIED',
      skinTypes: ['Dry', 'Sensitive'],
    };

    const incompleteInput = {
      brand_name: 'La Roche-Posay',
      product_name: 'Hyalu B5 Serum',
      category: 'Skincare',
      // Deliberately omits prices, size, image, ratings, reviews, description, etc.
    };

    const mapped = mapRawProductToFirestorePayload(incompleteInput, 0, {
      updatedAt: '2026-11-18T12:00:00.000Z',
    });

    const mergePlan = buildNonDestructiveProductPatch(mapped.data, existingCuratedDoc);

    // Patch must only contain verified input fields + updatedAt
    assert.deepEqual(Object.keys(mergePlan.patch).sort(), [
      'brand',
      'category',
      'id',
      'name',
      'updatedAt',
    ]);

    const preview = mergePlan.mergedPreview as Record<string, unknown>;

    // Existing fields must remain untouched in mergedPreview
    assert.equal(preview.priceEgp, 1750);
    assert.equal(preview.samplePriceEgp, 75);
    assert.equal(preview.rating, 4.8);
    assert.equal(preview.reviewsCount, 312);
    assert.equal(preview.storesCount, 4);
    assert.equal(preview.inStock, true);
    assert.equal(preview.availabilityStatus, 'in_stock');
    assert.equal(preview.nameAr, 'سيروم هيالو بي 5');
    assert.equal(preview.description, existingCuratedDoc.description);
    assert.deepEqual(preview.ingredients, existingCuratedDoc.ingredients);
    assert.equal(preview.amazonUrl, 'https://www.amazon.eg/dp/B07VERIFIED');
  });

  it('Test 7: Invalid product records block the entire upload batch (zero records enter batch)', async () => {
    const rawRecords = loadCanonicalJson();
    const pollutedRecords = [
      ...rawRecords.slice(0, 5),
      {
        brand_name: 'Bad Brand',
        product_name: 'Poison Product',
        category: 'InvalidCategory',
        full_price_egp: -10,
        rogueField: 'hack',
      },
    ];

    const validation = validateCatalogRecords(pollutedRecords);
    assert.equal(validation.valid, false);
    assert.equal(validation.invalidCount, 1);

    const batchPlan = prepareUploadBatches(validation);
    assert.equal(batchPlan.ready, false);
    assert.deepEqual(batchPlan.batches, []);

    let writeCalls = 0;
    const spyDb = {
      batch: () => {
        writeCalls++;
        return { set: () => writeCalls++, commit: async () => writeCalls++ };
      },
    };

    const runResult = await executeCatalogUploadWithDeps({
      mode: 'dry-run',
      records: pollutedRecords,
      appletConfig: loadAppletConfig(),
      firestoreDb: spyDb,
      logger: { log: () => {} },
    });

    assert.equal(runResult.ok, false);
    assert.equal(runResult.status, 'failed_validation');
    assert.equal(runResult.writesAttempted, 0);
    assert.equal(writeCalls, 0);
  });

  it('Test 8: Dry-run is the default mode and performs zero Firestore writes', async () => {
    const defaultParsed = parseCliArgs([]);
    assert.equal(defaultParsed.mode, 'dry-run');

    const explicitDryParsed = parseCliArgs(['--dry-run']);
    assert.equal(explicitDryParsed.mode, 'dry-run');

    // Passing a credential file path without --execute-production-upload MUST remain dry-run
    const positionalPathParsed = parseCliArgs(['./serviceAccountKey.json']);
    assert.equal(positionalPathParsed.mode, 'dry-run');

    let writeCalls = 0;
    const spyDb = {
      collection: () => {
        writeCalls++;
        return {};
      },
      batch: () => {
        writeCalls++;
        return {
          set: () => {
            writeCalls++;
          },
          commit: async () => {
            writeCalls++;
          },
        };
      },
    };

    const result = await executeCatalogUploadWithDeps({
      mode: 'dry-run',
      records: loadCanonicalJson(),
      appletConfig: loadAppletConfig(),
      firestoreDb: spyDb,
      updatedAt: '2026-11-18T12:00:00.000Z',
      logger: { log: () => {} },
    });

    assert.equal(result.ok, true);
    assert.equal(result.status, 'dry_run_ok');
    assert.equal(result.writesAttempted, 0);
    assert.equal(writeCalls, 0);
    assert.equal(result.summary?.validRecords, 109);
    assert.equal(result.summary?.rejectedRecords, 0);
  });

  it('Test 9: Production project/database targets and invalid/(default) targets are rejected in this phase', async () => {
    // 1. Live attempt against production project/database target is rejected
    let writeCalls = 0;
    const spyDb = {
      batch: () => {
        writeCalls++;
        return { set: () => writeCalls++, commit: async () => writeCalls++ };
      },
    };

    const prodResult = await executeCatalogUploadWithDeps({
      mode: 'live',
      hasExplicitProductionFlag: true,
      records: loadCanonicalJson(),
      appletConfig: {
        projectId: PRODUCTION_PROJECT_ID,
        firestoreDatabaseId: PRODUCTION_DATABASE_ID,
      },
      firestoreDb: spyDb,
      logger: { log: () => {} },
    });

    assert.equal(prodResult.ok, false);
    assert.equal(prodResult.status, 'rejected_production_target_phase17b');
    assert.equal(prodResult.writesAttempted, 0);
    assert.equal(writeCalls, 0);

    // 2. Fail-closed on (default) or mismatched overrides or missing config
    const defaultDbCheck = verifyTargetConfig({
      appletConfig: {
        projectId: PRODUCTION_PROJECT_ID,
        firestoreDatabaseId: '(default)',
      },
    });
    assert.equal(defaultDbCheck.verified, false);

    const mismatchCheck = verifyTargetConfig({
      appletConfig: loadAppletConfig(),
      overrideDatabaseId: 'wrong-database-id',
    });
    assert.equal(mismatchCheck.verified, false);

    const missingConfigResult = await executeCatalogUploadWithDeps({
      mode: 'dry-run',
      records: loadCanonicalJson(),
      appletConfig: null as any,
      logger: { log: () => {} },
    });
    assert.equal(missingConfigResult.ok, false);
    assert.equal(missingConfigResult.status, 'failed_target_verification');
    assert.equal(missingConfigResult.writesAttempted, 0);
  });

  it('Test 10: The script and client uploader cannot perform a live upload during Phase 1.7B', async () => {
    assert.equal(PHASE_17B_VALIDATION_ONLY, true);
    assert.equal(LIVE_UPLOAD_ENABLED, false);

    let writeCalls = 0;
    const spyDb = {
      batch: () => {
        writeCalls++;
        return { set: () => writeCalls++, commit: async () => writeCalls++ };
      },
    };

    // Even with explicit flag AND non-production staging target, Phase 1.7B lock stops live writes
    const liveBlocked = await executeCatalogUploadWithDeps({
      mode: 'live',
      hasExplicitProductionFlag: true,
      records: loadCanonicalJson(),
      appletConfig: {
        projectId: 'staging-project-test',
        firestoreDatabaseId: 'staging-db-test',
      },
      firestoreDb: spyDb,
      logger: { log: () => {} },
    });

    assert.equal(liveBlocked.ok, false);
    assert.equal(liveBlocked.status, 'blocked_validation_only');
    assert.equal(liveBlocked.writesAttempted, 0);
    assert.equal(writeCalls, 0);

    // Ambiguous --live flag rejected by CLI parser
    const ambiguous = parseCliArgs(['--live']);
    assert.equal(ambiguous.mode, 'invalid');

    // CLI invocation with --execute-production-upload fails closed with exitCode 1
    const originalError = console.error;
    const originalLog = console.log;
    console.error = () => {};
    console.log = () => {};
    try {
      const cliLive = await runCli([EXPLICIT_LIVE_UPLOAD_FLAG], {});
      assert.equal(cliLive.exitCode, 1);
      assert.equal(cliLive.result?.ok, false);
      assert.equal(cliLive.result?.writesAttempted, 0);

      const cliDry = await runCli([], {});
      assert.equal(cliDry.exitCode, 0);
      assert.equal(cliDry.result?.ok, true);
      assert.equal(cliDry.result?.writesAttempted, 0);
    } finally {
      console.error = originalError;
      console.log = originalLog;
    }

    // Client uploader also validates and refuses live Firestore writes in Phase 1.7B
    await assert.rejects(
      () => uploadProductsToFirestoreClient(spyDb),
      /validation-only mode for Phase 1\.7B/
    );
    assert.equal(writeCalls, 0);

    // Verify no hardcoded credential keys inside scripts/upload-products-admin.js
    const scriptSource = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/upload-products-admin.js'),
      'utf8'
    );
    assert.equal(scriptSource.includes('BEGIN PRIVATE KEY'), false);
    assert.equal(scriptSource.includes('private_key_id'), false);
  });
});
