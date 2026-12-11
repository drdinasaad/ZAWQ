import type { Product } from '../types';
import {
  GtinBarcodeType,
  normalizeAndValidateBarcode,
} from '../shared/barcodeUtils';
import type {
  OpenBeautyFactsCatalogConflict,
  OpenBeautyFactsLookupResult,
} from '../shared/openBeautyFactsTypes';
import type {
  OpenBeautyFactsApiResponse,
} from './openBeautyFactsApi';
import { findBarcodeConflicts } from './productIdentity';
import {
  applyApprovedBulkObfFields,
  BulkObfApprovedPatch,
  createDefaultProductPersistenceDeps,
  PersistProductResult,
  ProductPersistenceDeps,
} from './productPersistenceService';

export type BulkCatalogCategoryBucket =
  | 'valid_unchecked'
  | 'already_enriched'
  | 'missing_barcode'
  | 'invalid_barcode'
  | 'barcode_conflict'
  | 'lookup_failed';

export type BulkEnrichableField =
  | 'productName'
  | 'productNameAr'
  | 'brand'
  | 'quantity'
  | 'imageUrl'
  | 'ingredients';

export type BulkFieldComparisonStatus =
  | 'missing_in_zawq'
  | 'differs_from_zawq'
  | 'matches_zawq'
  | 'unavailable_in_obf';

export interface BulkFieldComparison {
  field: BulkEnrichableField;
  label: string;
  zawqValue: string | null;
  obfValue: string | null;
  status: BulkFieldComparisonStatus;
  selectable: boolean;
}

export interface BulkLookupItemRecord {
  productId: string;
  normalizedBarcode: string;
  gtinType: GtinBarcodeType;
  outcome: 'found' | 'incomplete' | 'not_found' | 'error' | 'rate_limit';
  lookupResult: OpenBeautyFactsLookupResult | null;
  errorCode?: string;
  errorMessage?: string;
  retryAfterSeconds?: number;
  checkedAt: string;
}

export interface CategorizedBulkProduct {
  product: Product;
  bucket: BulkCatalogCategoryBucket;
  normalizedBarcode: string | null;
  gtinType: GtinBarcodeType | null;
  invalidReason?: string;
  conflicts: OpenBeautyFactsCatalogConflict[];
  lookupRecord?: BulkLookupItemRecord;
}

export interface CategorizedCatalogSummary {
  items: CategorizedBulkProduct[];
  counts: Record<BulkCatalogCategoryBucket, number>;
  byBucket: Record<BulkCatalogCategoryBucket, CategorizedBulkProduct[]>;
}

export const BULK_FIELD_LABELS: Record<BulkEnrichableField, string> = {
  productName: 'Product Name (EN)',
  productNameAr: 'Product Name (AR)',
  brand: 'Brand',
  quantity: 'Pack Size / Quantity',
  imageUrl: 'External Image (CC-BY-SA)',
  ingredients: 'Ingredients List',
};

export function categorizeCatalogForBulkObf(
  products: readonly Product[],
  lookupRecordsByProductId: ReadonlyMap<string, BulkLookupItemRecord> = new Map()
): CategorizedCatalogSummary {
  const items: CategorizedBulkProduct[] = [];
  const byBucket: Record<BulkCatalogCategoryBucket, CategorizedBulkProduct[]> = {
    valid_unchecked: [],
    already_enriched: [],
    missing_barcode: [],
    invalid_barcode: [],
    barcode_conflict: [],
    lookup_failed: [],
  };

  for (const product of products) {
    const rawBarcode = (product.barcode || product.normalizedBarcode || '').trim();
    const lookupRecord = lookupRecordsByProductId.get(product.id);

    if (!rawBarcode) {
      const entry: CategorizedBulkProduct = {
        product,
        bucket: 'missing_barcode',
        normalizedBarcode: null,
        gtinType: null,
        conflicts: [],
        lookupRecord,
      };
      items.push(entry);
      byBucket.missing_barcode.push(entry);
      continue;
    }

    const validation = normalizeAndValidateBarcode(rawBarcode);
    if (!validation.valid || !validation.normalizedBarcode || !validation.gtinType) {
      const entry: CategorizedBulkProduct = {
        product,
        bucket: 'invalid_barcode',
        normalizedBarcode: null,
        gtinType: null,
        invalidReason: validation.reason || 'Invalid GS1 barcode or check digit.',
        conflicts: [],
        lookupRecord,
      };
      items.push(entry);
      byBucket.invalid_barcode.push(entry);
      continue;
    }

    const catalogConflicts = findBarcodeConflicts(
      products,
      validation.normalizedBarcode,
      product.id
    );
    const mergedConflicts =
      lookupRecord?.lookupResult?.catalogConflicts &&
      lookupRecord.lookupResult.catalogConflicts.length > 0
        ? lookupRecord.lookupResult.catalogConflicts
        : catalogConflicts;

    if (mergedConflicts.length > 0) {
      const entry: CategorizedBulkProduct = {
        product,
        bucket: 'barcode_conflict',
        normalizedBarcode: validation.normalizedBarcode,
        gtinType: validation.gtinType,
        conflicts: mergedConflicts,
        lookupRecord,
      };
      items.push(entry);
      byBucket.barcode_conflict.push(entry);
      continue;
    }

    if (
      lookupRecord &&
      (lookupRecord.outcome === 'error' ||
        lookupRecord.outcome === 'rate_limit' ||
        lookupRecord.outcome === 'not_found')
    ) {
      const entry: CategorizedBulkProduct = {
        product,
        bucket: 'lookup_failed',
        normalizedBarcode: validation.normalizedBarcode,
        gtinType: validation.gtinType,
        conflicts: [],
        lookupRecord,
      };
      items.push(entry);
      byBucket.lookup_failed.push(entry);
      continue;
    }

    if (product.externalMetadataSource?.provider === 'open_beauty_facts') {
      const entry: CategorizedBulkProduct = {
        product,
        bucket: 'already_enriched',
        normalizedBarcode: validation.normalizedBarcode,
        gtinType: validation.gtinType,
        conflicts: [],
        lookupRecord,
      };
      items.push(entry);
      byBucket.already_enriched.push(entry);
      continue;
    }

    const entry: CategorizedBulkProduct = {
      product,
      bucket: 'valid_unchecked',
      normalizedBarcode: validation.normalizedBarcode,
      gtinType: validation.gtinType,
      conflicts: [],
      lookupRecord,
    };
    items.push(entry);
    byBucket.valid_unchecked.push(entry);
  }

  return {
    items,
    byBucket,
    counts: {
      valid_unchecked: byBucket.valid_unchecked.length,
      already_enriched: byBucket.already_enriched.length,
      missing_barcode: byBucket.missing_barcode.length,
      invalid_barcode: byBucket.invalid_barcode.length,
      barcode_conflict: byBucket.barcode_conflict.length,
      lookup_failed: byBucket.lookup_failed.length,
    },
  };
}

function normalizeComparableText(value: string | null | undefined): string {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function normalizeComparableIngredients(list: readonly string[] | undefined): string {
  if (!Array.isArray(list) || list.length === 0) return '';
  return list
    .map((item) => normalizeComparableText(item))
    .filter(Boolean)
    .join('|');
}

export function buildBulkFieldComparisons(
  product: Product,
  lookupResult: OpenBeautyFactsLookupResult
): BulkFieldComparison[] {
  const obf = lookupResult.product;
  if (!obf) return [];

  const specs: Array<{
    field: BulkEnrichableField;
    zawqDisplay: string | null;
    obfDisplay: string | null;
    zawqNorm: string;
    obfNorm: string;
  }> = [
    {
      field: 'productName',
      zawqDisplay: product.name?.trim() || null,
      obfDisplay: obf.productName?.trim() || null,
      zawqNorm: normalizeComparableText(product.name),
      obfNorm: normalizeComparableText(obf.productName),
    },
    {
      field: 'productNameAr',
      zawqDisplay: product.nameAr?.trim() || null,
      obfDisplay: obf.productNameAr?.trim() || null,
      zawqNorm: normalizeComparableText(product.nameAr),
      obfNorm: normalizeComparableText(obf.productNameAr),
    },
    {
      field: 'brand',
      zawqDisplay: product.brand?.trim() || null,
      obfDisplay: obf.brand?.trim() || null,
      zawqNorm: normalizeComparableText(product.brand),
      obfNorm: normalizeComparableText(obf.brand),
    },
    {
      field: 'quantity',
      zawqDisplay: product.size?.trim() || null,
      obfDisplay: obf.quantity?.trim() || null,
      zawqNorm: normalizeComparableText(product.size),
      obfNorm: normalizeComparableText(obf.quantity),
    },
    {
      field: 'imageUrl',
      zawqDisplay: product.imageUrl?.trim() || null,
      obfDisplay: obf.imageUrl?.trim() || null,
      zawqNorm: (product.imageUrl || '').trim(),
      obfNorm: (obf.imageUrl || '').trim(),
    },
    {
      field: 'ingredients',
      zawqDisplay:
        Array.isArray(product.ingredients) && product.ingredients.length > 0
          ? product.ingredients.join(', ')
          : null,
      obfDisplay:
        obf.ingredients.length > 0 ? obf.ingredients.join(', ') : null,
      zawqNorm: normalizeComparableIngredients(product.ingredients),
      obfNorm: normalizeComparableIngredients(obf.ingredients),
    },
  ];

  return specs.map((spec) => {
    let status: BulkFieldComparisonStatus;
    if (!spec.obfDisplay) {
      status = 'unavailable_in_obf';
    } else if (!spec.zawqDisplay) {
      status = 'missing_in_zawq';
    } else if (spec.zawqNorm === spec.obfNorm) {
      status = 'matches_zawq';
    } else {
      status = 'differs_from_zawq';
    }

    return {
      field: spec.field,
      label: BULK_FIELD_LABELS[spec.field],
      zawqValue: spec.zawqDisplay,
      obfValue: spec.obfDisplay,
      status,
      selectable: Boolean(spec.obfDisplay) && status !== 'matches_zawq',
    };
  });
}

export function buildDefaultFieldSelectionForComparison(
  comparisons: readonly BulkFieldComparison[]
): Record<BulkEnrichableField, boolean> {
  const selection: Record<BulkEnrichableField, boolean> = {
    productName: false,
    productNameAr: false,
    brand: false,
    quantity: false,
    imageUrl: false,
    ingredients: false,
  };

  for (const item of comparisons) {
    // Safety rule: only missing fields in ZAWQ are pre-checked; differing non-empty ZAWQ fields remain unchecked!
    if (item.status === 'missing_in_zawq' && item.selectable) {
      selection[item.field] = true;
    }
  }

  return selection;
}

export function buildApprovedBulkObfPatch(
  lookupResult: OpenBeautyFactsLookupResult,
  selectedFields: Record<BulkEnrichableField, boolean>,
  syncedAtIso: string = new Date().toISOString()
): BulkObfApprovedPatch | null {
  const meta = lookupResult.product;
  if (!meta) return null;

  const patch: BulkObfApprovedPatch = {
    externalMetadataSource: {
      provider: 'open_beauty_facts',
      externalId: lookupResult.normalizedBarcode,
      attribution: 'Open Beauty Facts (ODbL)',
      syncedAt: syncedAtIso,
    },
  };

  let count = 0;
  if (selectedFields.productName && meta.productName) {
    patch.productName = meta.productName;
    count += 1;
  }
  if (selectedFields.productNameAr && meta.productNameAr) {
    patch.productNameAr = meta.productNameAr;
    count += 1;
  }
  if (selectedFields.brand && meta.brand) {
    patch.brand = meta.brand;
    count += 1;
  }
  if (selectedFields.quantity && meta.quantity) {
    patch.quantity = meta.quantity;
    count += 1;
  }
  if (selectedFields.imageUrl && meta.imageUrl) {
    patch.imageUrl = meta.imageUrl;
    count += 1;
  }
  if (selectedFields.ingredients && meta.ingredients.length > 0) {
    patch.ingredients = [...meta.ingredients];
    count += 1;
  }

  if (count === 0) return null;
  return patch;
}

export interface BulkQueueOptions {
  products: readonly Product[];
  allCatalogProducts: readonly Product[];
  lookupImpl: (
    barcode: string,
    options?: { excludeProductId?: string; signal?: AbortSignal }
  ) => Promise<OpenBeautyFactsApiResponse>;
  concurrency?: number;
  delayMs?: number;
  signal?: AbortSignal;
  stopOnRateLimit?: boolean;
  onItemComplete?: (record: BulkLookupItemRecord, index: number, total: number) => void;
  now?: () => number;
}

export interface BulkQueueRunResult {
  completed: BulkLookupItemRecord[];
  remainingProductIds: string[];
  aborted: boolean;
  rateLimited: boolean;
  retryAfterSeconds?: number;
}

function waitMsWithAbort(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (ms <= 0) return Promise.resolve(!signal?.aborted);
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function runBulkObfLookupQueue(
  options: BulkQueueOptions
): Promise<BulkQueueRunResult> {
  const safeConcurrency = Math.max(1, Math.min(2, Math.floor(options.concurrency ?? 1)));
  const safeDelayMs = Math.max(0, Math.floor(options.delayMs ?? 300));
  const nowFn = options.now ?? (() => Date.now());
  const stopOnRateLimit = options.stopOnRateLimit ?? true;

  const queue = options.products.filter((product) => {
    const rawBarcode = (product.barcode || product.normalizedBarcode || '').trim();
    const validation = rawBarcode ? normalizeAndValidateBarcode(rawBarcode) : null;
    if (!validation?.valid || !validation.normalizedBarcode) return false;
    const conflicts = findBarcodeConflicts(
      options.allCatalogProducts,
      validation.normalizedBarcode,
      product.id
    );
    return conflicts.length === 0;
  });

  const completed: BulkLookupItemRecord[] = [];
  const startedOrFinished = new Set<string>();
  let cursor = 0;
  let aborted = false;
  let rateLimited = false;
  let retryAfterSeconds: number | undefined;

  async function processNext(): Promise<void> {
    while (true) {
      if (options.signal?.aborted) {
        aborted = true;
        return;
      }
      if (rateLimited && stopOnRateLimit) {
        return;
      }

      const currentIndex = cursor;
      if (currentIndex >= queue.length) {
        return;
      }
      cursor += 1;

      const product = queue[currentIndex];
      const validation = normalizeAndValidateBarcode(
        (product.barcode || product.normalizedBarcode || '').trim()
      );
      if (!validation.valid || !validation.normalizedBarcode || !validation.gtinType) {
        continue;
      }

      startedOrFinished.add(product.id);
      const response = await options.lookupImpl(validation.normalizedBarcode, {
        excludeProductId: product.id,
        signal: options.signal,
      });

      if (response.errorCode === 'REQUEST_ABORTED') {
        aborted = true;
        startedOrFinished.delete(product.id);
        return;
      }

      let record: BulkLookupItemRecord;
      if (response.ok && response.data) {
        const outcome =
          !response.data.found
            ? 'not_found'
            : response.data.status === 'incomplete'
            ? 'incomplete'
            : 'found';
        record = {
          productId: product.id,
          normalizedBarcode: response.data.normalizedBarcode,
          gtinType: response.data.gtinType,
          outcome,
          lookupResult: response.data,
          checkedAt: new Date(nowFn()).toISOString(),
        };
      } else if (response.status === 429 || response.errorCode === 'OBF_RATE_LIMITED') {
        rateLimited = true;
        retryAfterSeconds = response.retryAfterSeconds ?? 30;
        record = {
          productId: product.id,
          normalizedBarcode: validation.normalizedBarcode,
          gtinType: validation.gtinType,
          outcome: 'rate_limit',
          lookupResult: null,
          errorCode: response.errorCode || 'OBF_RATE_LIMITED',
          errorMessage:
            response.messageEn ||
            'Open Beauty Facts rate limit reached. Wait before resuming.',
          retryAfterSeconds,
          checkedAt: new Date(nowFn()).toISOString(),
        };
      } else {
        record = {
          productId: product.id,
          normalizedBarcode: validation.normalizedBarcode,
          gtinType: validation.gtinType,
          outcome: 'error',
          lookupResult: null,
          errorCode: response.errorCode || 'OBF_LOOKUP_FAILED',
          errorMessage:
            response.messageEn ||
            'Open Beauty Facts lookup failed. Existing ZAWQ data was left untouched.',
          checkedAt: new Date(nowFn()).toISOString(),
        };
      }

      completed.push(record);
      options.onItemComplete?.(record, completed.length, queue.length);

      if (options.signal?.aborted) {
        aborted = true;
        return;
      }

      if (rateLimited && stopOnRateLimit) {
        return;
      }

      if (cursor < queue.length && safeDelayMs > 0) {
        const keptGoing = await waitMsWithAbort(safeDelayMs, options.signal);
        if (!keptGoing) {
          aborted = true;
          return;
        }
      }
    }
  }

  const workers = Array.from({ length: Math.min(safeConcurrency, Math.max(1, queue.length)) }, () =>
    processNext()
  );
  await Promise.all(workers);

  const completedIds = new Set(completed.map((item) => item.productId));
  const remainingProductIds = queue
    .filter((p) => !completedIds.has(p.id) || (rateLimited && completed.find((c) => c.productId === p.id)?.outcome === 'rate_limit'))
    .map((p) => p.id);

  return {
    completed,
    remainingProductIds,
    aborted,
    rateLimited,
    retryAfterSeconds,
  };
}

export interface BulkSaveCandidate {
  product: Product;
  lookupResult: OpenBeautyFactsLookupResult;
  selectedFields: Record<BulkEnrichableField, boolean>;
}

export interface BulkSaveItemOutcome {
  productId: string;
  productName: string;
  ok: boolean;
  result: PersistProductResult;
}

export interface BulkSaveBatchSummary {
  savedCount: number;
  failedCount: number;
  skippedCount: number;
  outcomes: BulkSaveItemOutcome[];
}

export async function saveApprovedBulkEnrichments(
  params: {
    candidates: readonly BulkSaveCandidate[];
    allCatalogProducts: readonly Product[];
    confirmedByAdmin: boolean;
  },
  deps: ProductPersistenceDeps = createDefaultProductPersistenceDeps()
): Promise<BulkSaveBatchSummary> {
  if (!params.confirmedByAdmin) {
    return {
      savedCount: 0,
      failedCount: 0,
      skippedCount: params.candidates.length,
      outcomes: [],
    };
  }

  let savedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  const outcomes: BulkSaveItemOutcome[] = [];

  for (const candidate of params.candidates) {
    const conflicts = findBarcodeConflicts(
      params.allCatalogProducts,
      candidate.lookupResult.normalizedBarcode,
      candidate.product.id
    );
    if (
      conflicts.length > 0 ||
      candidate.lookupResult.catalogConflicts.length > 0
    ) {
      skippedCount += 1;
      outcomes.push({
        productId: candidate.product.id,
        productName: candidate.product.name,
        ok: false,
        result: {
          ok: false,
          errorCode: 'BARCODE_CONFLICT',
          retryable: false,
          messageEn: 'Skipped: barcode conflict detected in ZAWQ catalog.',
        },
      });
      continue;
    }

    const patch = buildApprovedBulkObfPatch(
      candidate.lookupResult,
      candidate.selectedFields,
      new Date((deps.now ?? Date.now)()).toISOString()
    );
    if (!patch) {
      skippedCount += 1;
      continue;
    }

    const result = await applyApprovedBulkObfFields(
      {
        existingProduct: candidate.product,
        approvedPatch: patch,
        existingProducts: params.allCatalogProducts,
      },
      deps
    );

    if (result.ok) {
      savedCount += 1;
    } else {
      failedCount += 1;
    }
    outcomes.push({
      productId: candidate.product.id,
      productName: candidate.product.name,
      ok: result.ok,
      result,
    });
  }

  return {
    savedCount,
    failedCount,
    skippedCount,
    outcomes,
  };
}
