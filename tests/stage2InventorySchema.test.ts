import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  compareBatchesFefo,
  isBatchEligibleForAllocation,
  isBatchExpired,
  isSupplierEligibleForAllocation,
} from '../src/shared/inventoryConstants';
import {
  isExactNormalizedBarcodeMatch,
  normalizeAndValidateBarcode,
} from '../src/shared/barcodeUtils';
import {
  validateAdjustStockBody,
  validateCreateReturnInspectionBody,
  validateCreateSupplierBody,
  validateInspectBatchBody,
  validateReceiveStockBody,
  validateReturnInspectionDecisionBody,
  validateSupplierVerificationBody,
  validateUpdateSupplierBody,
} from '../server/validation/inventorySchemas';
import type { InventoryBatch, Supplier } from '../src/types';

function makeSupplier(overrides: Partial<Supplier> = {}): Supplier {
  return {
    id: 'sup_1',
    name: 'Egypt Pharma Supply',
    businessName: 'Egypt Pharma Supply SAE',
    contactPerson: 'Dr. Hany',
    phone: '01012345678',
    email: 'ops@egyptpharma.example',
    address: 'Nasr City, Cairo',
    supplierType: 'authorized_distributor',
    verificationStatus: 'verified',
    documents: [],
    isActive: true,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    createdBy: 'admin_1',
    ...overrides,
  };
}

function makeBatch(overrides: Partial<InventoryBatch> = {}): InventoryBatch {
  return {
    id: 'batch_1',
    productId: 'prod_1',
    supplierId: 'sup_1',
    supplierInvoiceReference: 'INV-2026-001',
    batchNumber: 'LOT-001',
    manufactureDate: '2026-01-01',
    expiryDate: '2028-06-30',
    quantityReceived: 20,
    quantityAvailable: 20,
    quantityReserved: 0,
    quantityDispatched: 0,
    quantityQuarantined: 0,
    purchaseCostEgp: 320,
    status: 'available',
    inspectionStatus: 'approved',
    receivedAt: '2026-11-10T00:00:00.000Z',
    receivedBy: 'admin_1',
    createdAt: '2026-11-10T00:00:00.000Z',
    updatedAt: '2026-11-10T00:00:00.000Z',
    ...overrides,
  };
}

test('Stage 2-1: Supplier & batch eligibility rules enforce active verified suppliers, approved available batches, and non-expired stock', () => {
  const refDate = new Date('2026-11-30T12:00:00.000Z');
  const verifiedSupplier = makeSupplier();
  const validBatch = makeBatch();

  assert.equal(isSupplierEligibleForAllocation(verifiedSupplier), true);
  assert.equal(isBatchEligibleForAllocation(validBatch, verifiedSupplier, refDate), true);

  // Unverified, pending, rejected, or inactive suppliers cannot supply eligible stock
  assert.equal(
    isBatchEligibleForAllocation(
      validBatch,
      makeSupplier({ verificationStatus: 'unverified' }),
      refDate
    ),
    false
  );
  assert.equal(
    isBatchEligibleForAllocation(
      validBatch,
      makeSupplier({ verificationStatus: 'pending_review' }),
      refDate
    ),
    false
  );
  assert.equal(
    isBatchEligibleForAllocation(validBatch, makeSupplier({ isActive: false }), refDate),
    false
  );

  // Pending inspection, quarantined, rejected, zero-available, or expired batches cannot be allocated
  assert.equal(
    isBatchEligibleForAllocation(
      makeBatch({ status: 'pending_inspection', inspectionStatus: 'pending' }),
      verifiedSupplier,
      refDate
    ),
    false
  );
  assert.equal(
    isBatchEligibleForAllocation(
      makeBatch({ status: 'quarantined' }),
      verifiedSupplier,
      refDate
    ),
    false
  );
  assert.equal(
    isBatchEligibleForAllocation(
      makeBatch({ quantityAvailable: 0 }),
      verifiedSupplier,
      refDate
    ),
    false
  );
  assert.equal(isBatchExpired('2026-11-29', refDate), true);
  assert.equal(
    isBatchEligibleForAllocation(
      makeBatch({ expiryDate: '2026-11-29' }),
      verifiedSupplier,
      refDate
    ),
    false
  );
});

test('Stage 2-2: FEFO comparator orders nearest valid expiryDate first and undated batches last', () => {
  const bSoon = makeBatch({ id: 'b_soon', expiryDate: '2027-02-01', receivedAt: '2026-11-15T00:00:00.000Z' });
  const bLater = makeBatch({ id: 'b_later', expiryDate: '2028-05-01', receivedAt: '2026-11-01T00:00:00.000Z' });
  const bNoExp = makeBatch({ id: 'b_no_exp', expiryDate: null, receivedAt: '2026-10-01T00:00:00.000Z' });

  const sorted = [bNoExp, bLater, bSoon].sort(compareBatchesFefo);
  assert.deepEqual(
    sorted.map((b) => b.id),
    ['b_soon', 'b_later', 'b_no_exp']
  );
});

test('Stage 2-3: Barcode normalization supports GTIN-8, UPC-A, EAN-13, GTIN-14 with GS1 check digits and exact-only matching', () => {
  // Known valid EAN-13 (La Roche-Posay style 13 digits with valid GS1 check digit: 4006381333931)
  const ean13 = normalizeAndValidateBarcode('4006-3813-33931');
  assert.equal(ean13.valid, true);
  assert.equal(ean13.gtinType, 'EAN-13');
  assert.equal(ean13.normalizedBarcode, '4006381333931');

  // Valid UPC-A (036000291452)
  const upca = normalizeAndValidateBarcode('036000291452');
  assert.equal(upca.valid, true);
  assert.equal(upca.gtinType, 'UPC-A');

  // Valid GTIN-8 (96385074)
  const gtin8 = normalizeAndValidateBarcode('96385074');
  assert.equal(gtin8.valid, true);
  assert.equal(gtin8.gtinType, 'GTIN-8');

  // Valid GTIN-14 (10012345678902)
  const gtin14 = normalizeAndValidateBarcode('10012345678902');
  assert.equal(gtin14.valid, true);
  assert.equal(gtin14.gtinType, 'GTIN-14');

  // Rejects bad check digit or wrong length
  assert.equal(normalizeAndValidateBarcode('4006381333932').valid, false);
  assert.equal(normalizeAndValidateBarcode('12345').valid, false);
  assert.equal(normalizeAndValidateBarcode('ABC1234567890').valid, false);

  // Exact match only (no fuzzy cross-variant matching)
  assert.equal(isExactNormalizedBarcodeMatch('4006 3813 33931', '4006381333931'), true);
  assert.equal(isExactNormalizedBarcodeMatch('4006381333931', '036000291452'), false);
});

test('Stage 2-4: Supplier & Inventory validation schemas reject spoofed verification/status, negative/zero stock, missing adjustment reason, and bad dates', () => {
  // Supplier creation cannot inject verificationStatus or unknown fields
  const badSupplier = validateCreateSupplierBody({
    name: 'Test Supply',
    contactPerson: 'Ahmed',
    phone: '01012345678',
    address: 'Maadi, Cairo',
    supplierType: 'authorized_distributor',
    verificationStatus: 'verified',
  });
  assert.equal(badSupplier.ok, false);

  const okSupplier = validateCreateSupplierBody({
    name: 'Test Supply',
    contactPerson: 'Ahmed',
    phone: '01012345678',
    email: 'ahmed@supply.eg',
    address: 'Maadi, Cairo',
    supplierType: 'authorized_distributor',
  });
  assert.equal(okSupplier.ok, true);

  // Supplier update rejects verificationStatus override via general edit schema
  const badUpdate = validateUpdateSupplierBody({ verificationStatus: 'verified' });
  assert.equal(badUpdate.ok, false);

  // Verify endpoint validates status enum
  const okVerify = validateSupplierVerificationBody({
    verificationStatus: 'verified',
    verificationNotes: 'Tax card & brand authorization letter checked',
  });
  assert.equal(okVerify.ok, true);

  // Receive stock rejects expiryDate <= manufactureDate and negative cost/qty
  assert.equal(
    validateReceiveStockBody({
      productId: 'prod_1',
      supplierId: 'sup_1',
      supplierInvoiceReference: 'INV-1',
      batchNumber: 'LOT-1',
      manufactureDate: '2026-06-01',
      expiryDate: '2026-05-01',
      quantityReceived: 10,
      purchaseCostEgp: 200,
    }).ok,
    false
  );
  assert.equal(
    validateReceiveStockBody({
      productId: 'prod_1',
      supplierId: 'sup_1',
      supplierInvoiceReference: 'INV-1',
      batchNumber: 'LOT-1',
      quantityReceived: 0,
      purchaseCostEgp: 200,
    }).ok,
    false
  );
  assert.equal(
    validateReceiveStockBody({
      productId: 'prod_1',
      supplierId: 'sup_1',
      supplierInvoiceReference: 'INV-1',
      batchNumber: 'LOT-1',
      quantityReceived: 12,
      purchaseCostEgp: 245.5,
    }).ok,
    true
  );

  // Inspection schema
  assert.equal(
    validateInspectBatchBody({
      inspectionStatus: 'approved',
      inspectionNotes: 'Sealed outer carton verified',
    }).ok,
    true
  );

  // Stock adjustment requires explicit non-zero integer & non-empty reason
  assert.equal(validateAdjustStockBody({ delta: -2, reason: 'ok' }).ok, false);
  assert.equal(validateAdjustStockBody({ delta: 0, reason: 'Zero delta' }).ok, false);
  assert.equal(
    validateAdjustStockBody({ delta: -2, reason: 'Damaged outer box during storage' }).ok,
    true
  );

  // Return inspection validation
  assert.equal(
    validateCreateReturnInspectionBody({
      orderId: 'ord_1',
      productId: 'prod_1',
      batchId: 'batch_1',
      quantity: 1,
      reason: 'Customer rejected COD parcel at doorstep',
    }).ok,
    true
  );
  assert.equal(
    validateReturnInspectionDecisionBody({
      status: 'approved_for_restock',
      inspectionNotes: 'Tamper seal intact',
    }).ok,
    true
  );
});

test('Stage 2-5: Firestore rules, draft rules, firebase-blueprint.json, and firestore.indexes.json are synchronized and enforce Stage 2 access isolation', () => {
  const root = process.cwd();
  const draftRules = fs.readFileSync(path.join(root, 'DRAFT_firestore.rules'), 'utf8');
  const prodRules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  assert.equal(draftRules, prodRules, 'DRAFT_firestore.rules and firestore.rules must match');

  for (const col of [
    'suppliers/{supplierId}',
    'inventory_batches/{batchId}',
    'inventory_movements/{movementId}',
    'inventory_reservations/{reservationId}',
    'return_inspections/{inspectionId}',
  ]) {
    assert.ok(prodRules.includes(`match /${col}`), `Missing rules block for ${col}`);
  }

  const blueprint = JSON.parse(
    fs.readFileSync(path.join(root, 'firebase-blueprint.json'), 'utf8')
  ) as { entities: Record<string, unknown>; firestore: Record<string, unknown> };

  for (const entity of [
    'Supplier',
    'InventoryBatch',
    'InventoryMovement',
    'InventoryReservation',
    'ReturnInspection',
  ]) {
    assert.ok(blueprint.entities[entity], `Missing blueprint entity ${entity}`);
  }

  for (const fsPath of [
    '/suppliers/{supplierId}',
    '/inventory_batches/{batchId}',
    '/inventory_movements/{movementId}',
    '/inventory_reservations/{reservationId}',
    '/return_inspections/{inspectionId}',
  ]) {
    assert.ok(blueprint.firestore[fsPath], `Missing blueprint firestore path ${fsPath}`);
  }

  const indexes = JSON.parse(
    fs.readFileSync(path.join(root, 'firestore.indexes.json'), 'utf8')
  ) as { indexes: Array<{ collectionGroup: string }> };
  assert.ok(indexes.indexes.some((idx) => idx.collectionGroup === 'inventory_batches'));
  assert.ok(indexes.indexes.some((idx) => idx.collectionGroup === 'inventory_movements'));
  assert.ok(indexes.indexes.some((idx) => idx.collectionGroup === 'inventory_reservations'));
  assert.ok(indexes.indexes.some((idx) => idx.collectionGroup === 'return_inspections'));
});
