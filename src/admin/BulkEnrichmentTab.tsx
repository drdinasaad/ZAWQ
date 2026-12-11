import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Database,
  History,
  Info,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
} from 'lucide-react';
import type { Product } from '../types';
import type { CatalogAuditEntry } from '../shared/catalogAuditTypes';
import {
  BulkCatalogCategoryBucket,
  BulkEnrichableField,
  BulkLookupItemRecord,
  BulkSaveCandidate,
  BulkSaveItemOutcome,
  buildBulkFieldComparisons,
  buildDefaultFieldSelectionForComparison,
  categorizeCatalogForBulkObf,
  runBulkObfLookupQueue,
  saveApprovedBulkEnrichments,
} from '../services/bulkObfEnrichmentService';
import {
  lookupOpenBeautyFactsByBarcode,
  OpenBeautyFactsApiResponse,
} from '../services/openBeautyFactsApi';
import {
  createDefaultProductPersistenceDeps,
  fetchCatalogAuditEntries,
  ProductPersistenceDeps,
} from '../services/productPersistenceService';

interface BulkEnrichmentTabProps {
  products: readonly Product[];
  onShowToast: (msg: string) => void;
  onProductsSaved?: () => void;
  lookupObfImpl?: (
    barcode: string,
    options?: { excludeProductId?: string; signal?: AbortSignal }
  ) => Promise<OpenBeautyFactsApiResponse>;
  persistenceDeps?: ProductPersistenceDeps;
  initialLookupRecords?: readonly BulkLookupItemRecord[];
  initialAuditEntries?: readonly CatalogAuditEntry[];
}

const BUCKET_META: Array<{
  id: BulkCatalogCategoryBucket;
  label: string;
  description: string;
  badgeClass: string;
}> = [
  {
    id: 'valid_unchecked',
    label: 'Valid Barcode (Unchecked)',
    description: 'Valid GS1 barcode with no conflicts and no prior OBF enrichment.',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    id: 'already_enriched',
    label: 'Existing OBF Metadata',
    description: 'Already linked to Open Beauty Facts (can still be re-checked manually).',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    id: 'missing_barcode',
    label: 'Missing Barcode',
    description: 'No GTIN/barcode stored in ZAWQ yet (does not imply counterfeit).',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  {
    id: 'invalid_barcode',
    label: 'Invalid Barcode',
    description: 'Fails GS1 digit or check-digit validation; excluded from OBF lookup.',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  {
    id: 'barcode_conflict',
    label: 'Barcode Conflict',
    description: 'Exact normalized barcode matches multiple ZAWQ products; auto-apply blocked.',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  {
    id: 'lookup_failed',
    label: 'Lookup Unavailable / Not Found',
    description: 'Lookup errored, hit rate limit, or had no OBF record; retryable safely.',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
];

export const BulkEnrichmentTab: React.FC<BulkEnrichmentTabProps> = ({
  products,
  onShowToast,
  onProductsSaved,
  lookupObfImpl = lookupOpenBeautyFactsByBarcode,
  persistenceDeps,
  initialLookupRecords = [],
  initialAuditEntries = [],
}) => {
  const [activeBucket, setActiveBucket] =
    useState<BulkCatalogCategoryBucket>('valid_unchecked');
  const [lookupRecords, setLookupRecords] = useState<Map<string, BulkLookupItemRecord>>(() => {
    const map = new Map<string, BulkLookupItemRecord>();
    for (const r of initialLookupRecords) {
      map.set(r.productId, r);
    }
    return map;
  });

  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(() => {
    const preselected = new Set<string>();
    for (const r of initialLookupRecords) {
      if (r.lookupResult?.found && r.lookupResult.product) {
        preselected.add(r.productId);
      }
    }
    return preselected;
  });

  const [fieldSelections, setFieldSelections] = useState<
    Record<string, Record<BulkEnrichableField, boolean>>
  >(() => {
    const initial: Record<string, Record<BulkEnrichableField, boolean>> = {};
    for (const r of initialLookupRecords) {
      if (r.lookupResult?.found && r.lookupResult.product) {
        const prod = products.find((p) => p.id === r.productId);
        if (prod) {
          initial[r.productId] = buildDefaultFieldSelectionForComparison(
            buildBulkFieldComparisons(prod, r.lookupResult)
          );
        }
      }
    }
    return initial;
  });

  const [isRunningLookup, setIsRunningLookup] = useState(false);
  const [lookupProgress, setLookupProgress] = useState<{
    done: number;
    total: number;
    remainingIds: string[];
    rateLimited?: boolean;
    retryAfterSeconds?: number;
    aborted?: boolean;
  } | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [concurrency, setConcurrency] = useState<1 | 2>(1);
  const [delayMs, setDelayMs] = useState<number>(350);

  const [confirmSaveChecked, setConfirmSaveChecked] = useState(false);
  const [isSavingBatch, setIsSavingBatch] = useState(false);
  const [saveOutcomes, setSaveOutcomes] = useState<BulkSaveItemOutcome[]>([]);
  const [auditEntries, setAuditEntries] = useState<CatalogAuditEntry[]>([...initialAuditEntries]);
  const [auditLoading, setAuditLoading] = useState(false);

  const summary = useMemo(
    () => categorizeCatalogForBulkObf(products, lookupRecords),
    [products, lookupRecords]
  );

  const loadAuditLog = React.useCallback(async () => {
    setAuditLoading(true);
    try {
      const res = await fetchCatalogAuditEntries(undefined, 25);
      if (res.ok) {
        setAuditEntries(res.entries);
      }
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && initialAuditEntries.length === 0) {
      void loadAuditLog();
    }
  }, [initialAuditEntries.length, loadAuditLog]);

  const startLookupBatch = async (targetProducts: readonly Product[]) => {
    if (isRunningLookup || targetProducts.length === 0) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsRunningLookup(true);
    setLookupProgress({
      done: 0,
      total: targetProducts.length,
      remainingIds: targetProducts.map((p) => p.id),
    });

    try {
      const queueRes = await runBulkObfLookupQueue({
        products: targetProducts,
        allCatalogProducts: products,
        lookupImpl: lookupObfImpl,
        concurrency,
        delayMs,
        signal: controller.signal,
        onItemComplete: (record, done, total) => {
          setLookupRecords((prev) => {
            const next = new Map(prev);
            next.set(record.productId, record);
            return next;
          });

          if (record.lookupResult?.found && record.lookupResult.product) {
            const prod = products.find((p) => p.id === record.productId);
            if (prod) {
              const comparisons = buildBulkFieldComparisons(prod, record.lookupResult);
              const defaults = buildDefaultFieldSelectionForComparison(comparisons);
              setFieldSelections((prev) => ({
                ...prev,
                [record.productId]: prev[record.productId] ?? defaults,
              }));
              if (Object.values(defaults).some(Boolean)) {
                setSelectedProductIds((prev) => new Set(prev).add(record.productId));
              }
            }
          }

          setLookupProgress((prev) => ({
            done,
            total,
            remainingIds: prev?.remainingIds ?? [],
          }));
        },
      });

      setLookupProgress({
        done: queueRes.completed.length,
        total: targetProducts.length,
        remainingIds: queueRes.remainingProductIds,
        aborted: queueRes.aborted,
        rateLimited: queueRes.rateLimited,
        retryAfterSeconds: queueRes.retryAfterSeconds,
      });

      if (queueRes.rateLimited) {
        onShowToast(
          `Paused due to Open Beauty Facts rate limit (${queueRes.retryAfterSeconds ?? 30}s wait recommended).`
        );
      } else if (queueRes.aborted) {
        onShowToast(
          `Bulk OBF lookup cancelled. ${queueRes.completed.length} checked item(s) preserved.`
        );
      } else {
        onShowToast(
          `Completed OBF inspection for ${queueRes.completed.length} product(s). Review differences before saving.`
        );
      }
    } finally {
      abortControllerRef.current = null;
      setIsRunningLookup(false);
    }
  };

  const handleCancelLookup = () => {
    abortControllerRef.current?.abort();
  };

  const reviewableItems = useMemo(() => {
    const out: Array<{
      product: Product;
      record: BulkLookupItemRecord;
      hasConflict: boolean;
    }> = [];
    for (const prod of products) {
      const record = lookupRecords.get(prod.id);
      if (!record?.lookupResult?.found || !record.lookupResult.product) continue;
      const itemBucket = summary.items.find((i) => i.product.id === prod.id);
      out.push({
        product: prod,
        record,
        hasConflict: itemBucket?.bucket === 'barcode_conflict',
      });
    }
    return out;
  }, [products, lookupRecords, summary.items]);

  const selectedCandidates = useMemo<BulkSaveCandidate[]>(() => {
    const list: BulkSaveCandidate[] = [];
    for (const item of reviewableItems) {
      if (item.hasConflict) continue;
      if (!selectedProductIds.has(item.product.id)) continue;
      if (!item.record.lookupResult) continue;
      const fields = fieldSelections[item.product.id];
      if (!fields || !Object.values(fields).some(Boolean)) continue;
      list.push({
        product: item.product,
        lookupResult: item.record.lookupResult,
        selectedFields: fields,
      });
    }
    return list;
  }, [reviewableItems, selectedProductIds, fieldSelections]);

  const toggleProductSelected = (productId: string) => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
    setConfirmSaveChecked(false);
  };

  const toggleFieldSelected = (productId: string, field: BulkEnrichableField) => {
    setFieldSelections((prev) => {
      const current = prev[productId] ?? {
        productName: false,
        productNameAr: false,
        brand: false,
        quantity: false,
        imageUrl: false,
        ingredients: false,
      };
      return {
        ...prev,
        [productId]: {
          ...current,
          [field]: !current[field],
        },
      };
    });
    setConfirmSaveChecked(false);
  };

  const handleConfirmAndSaveBatch = async (retryCandidates?: BulkSaveCandidate[]) => {
    const targets = retryCandidates ?? selectedCandidates;
    if (isSavingBatch || targets.length === 0) return;
    if (!retryCandidates && !confirmSaveChecked) return;

    setIsSavingBatch(true);
    try {
      const deps = persistenceDeps ?? createDefaultProductPersistenceDeps();
      const batchRes = await saveApprovedBulkEnrichments(
        {
          candidates: targets,
          allCatalogProducts: products,
          confirmedByAdmin: true,
        },
        deps
      );

      setSaveOutcomes(batchRes.outcomes);

      const newAuditEntries = batchRes.outcomes
        .filter((o) => o.ok && o.result.auditEntry)
        .map((o) => o.result.auditEntry!);

      if (newAuditEntries.length > 0) {
        setAuditEntries((prev) => [...newAuditEntries, ...prev].slice(0, 50));
      }

      if (batchRes.savedCount > 0) {
        onProductsSaved?.();
        setSelectedProductIds((prev) => {
          const next = new Set(prev);
          for (const o of batchRes.outcomes) {
            if (o.ok) next.delete(o.productId);
          }
          return next;
        });
        setConfirmSaveChecked(false);
      }

      if (batchRes.failedCount > 0) {
        onShowToast(
          `Saved ${batchRes.savedCount} product(s) to Firestore; ${batchRes.failedCount} failed and remain selected for retry.`
        );
      } else {
        onShowToast(
          `Persisted ${batchRes.savedCount} approved Open Beauty Facts enrichment(s) to Firestore.`
        );
      }
    } finally {
      setIsSavingBatch(false);
    }
  };

  const activeItems = summary.byBucket[activeBucket];
  const retryableLookupProducts = useMemo(
    () =>
      summary.byBucket.lookup_failed
        .filter((i) => i.lookupRecord?.outcome !== 'not_found')
        .map((i) => i.product),
    [summary.byBucket.lookup_failed]
  );
  const failedSaveOutcomes = saveOutcomes.filter((o) => !o.ok);

  return (
    <div data-testid="bulk-obf-enrichment-panel" className="p-4 sm:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-serif-brand text-slate-900">
            Bulk Open Beauty Facts Enrichment
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Inspect catalog barcodes safely, preview external Open Beauty Facts diffs, and approve
            selected field updates before writing to Firestore.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5">
            <span className="text-slate-500 font-medium">Concurrency</span>
            <select
              value={concurrency}
              onChange={(e) => setConcurrency(Number(e.target.value) === 2 ? 2 : 1)}
              disabled={isRunningLookup}
              className="font-bold text-slate-800 bg-transparent focus:outline-none"
            >
              <option value={1}>1 (Sequential)</option>
              <option value={2}>2 (Bounded)</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5">
            <span className="text-slate-500 font-medium">Delay</span>
            <select
              value={delayMs}
              onChange={(e) => setDelayMs(Number(e.target.value))}
              disabled={isRunningLookup}
              className="font-bold text-slate-800 bg-transparent focus:outline-none"
            >
              <option value={250}>250ms</option>
              <option value={350}>350ms</option>
              <option value={750}>750ms</option>
              <option value={1500}>1500ms</option>
            </select>
          </label>

          {!isRunningLookup ? (
            <button
              type="button"
              data-testid="bulk-obf-start-btn"
              disabled={summary.counts.valid_unchecked === 0}
              onClick={() =>
                void startLookupBatch(
                  summary.byBucket.valid_unchecked.map((item) => item.product)
                )
              }
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Lookup Unchecked Valid ({summary.counts.valid_unchecked})</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="bulk-obf-cancel-btn"
              onClick={handleCancelLookup}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Cancel Lookup</span>
            </button>
          )}

          {!isRunningLookup &&
            lookupProgress &&
            (lookupProgress.aborted || lookupProgress.rateLimited) &&
            lookupProgress.remainingIds.length > 0 && (
              <button
                type="button"
                data-testid="bulk-obf-resume-btn"
                onClick={() => {
                  const idSet = new Set(lookupProgress.remainingIds);
                  void startLookupBatch(products.filter((p) => idSet.has(p.id)));
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Resume Remaining ({lookupProgress.remainingIds.length})</span>
              </button>
            )}

          {!isRunningLookup && retryableLookupProducts.length > 0 && (
            <button
              type="button"
              data-testid="bulk-obf-retry-failed-btn"
              onClick={() => void startLookupBatch(retryableLookupProducts)}
              className="px-3.5 py-2 rounded-xl border border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-900 font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Failed ({retryableLookupProducts.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Safeguard Banner */}
      <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-950 text-xs flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <div className="font-bold">Strict Non-Overwrite &amp; Provenance Safeguards</div>
          <p className="text-sky-900/80">
            Exact normalized GTIN matching only. Existing verified prices, ZAWQ Product IDs, aliases,
            categories, suppliers, batches, and stock counts are never modified. Lookup never saves
            automatically — explicit admin confirmation is required before writing to Firestore.
          </p>
        </div>
      </div>

      {/* Progress / Rate Limit Banner */}
      {lookupProgress && (
        <div
          data-testid="bulk-obf-progress-banner"
          className={`p-3.5 rounded-2xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
            lookupProgress.rateLimited
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-white border-slate-200 text-slate-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {isRunningLookup ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#D4AF37]" />
            ) : lookupProgress.rateLimited ? (
              <ShieldAlert className="w-4 h-4 text-amber-600" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            )}
            <span className="font-semibold">
              {isRunningLookup
                ? `Inspecting barcodes: ${lookupProgress.done}/${lookupProgress.total}`
                : lookupProgress.rateLimited
                ? `Rate limit reached after ${lookupProgress.done}/${lookupProgress.total} item(s). Suggested wait: ${lookupProgress.retryAfterSeconds ?? 30}s.`
                : lookupProgress.aborted
                ? `Cancelled after ${lookupProgress.done}/${lookupProgress.total} item(s). Partial results kept.`
                : `Finished inspecting ${lookupProgress.done}/${lookupProgress.total} item(s).`}
            </span>
          </div>
        </div>
      )}

      {/* 6 Catalog Categorization Buckets */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
        {BUCKET_META.map((bucket) => {
          const count = summary.counts[bucket.id];
          const isActive = activeBucket === bucket.id;
          return (
            <button
              key={bucket.id}
              type="button"
              data-testid={`bulk-bucket-${bucket.id}`}
              onClick={() => setActiveBucket(bucket.id)}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                isActive
                  ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-lg font-bold font-mono">{count}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-md border font-semibold ${
                    isActive ? 'bg-white/15 text-white border-white/25' : bucket.badgeClass
                  }`}
                >
                  {bucket.id === 'barcode_conflict' ? 'Blocked' : 'View'}
                </span>
              </div>
              <div className="text-[11px] font-bold mt-1">{bucket.label}</div>
              <div
                className={`text-[10px] mt-0.5 leading-snug ${
                  isActive ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {bucket.description}
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Bucket Product Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-900">
            {BUCKET_META.find((b) => b.id === activeBucket)?.label} ({activeItems.length})
          </span>
          <span className="text-slate-500 text-[11px]">
            Showing up to 25 items in this category
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-4">Brand</th>
                <th className="py-2.5 px-4">Barcode / GTIN</th>
                <th className="py-2.5 px-4">Status / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeItems.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 px-4 text-center text-slate-400">
                    No products currently in this category.
                  </td>
                </tr>
              ) : (
                activeItems.slice(0, 25).map((item) => (
                  <tr key={item.product.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4">
                      <div className="font-bold text-slate-900">{item.product.name}</div>
                      <div className="text-[10px] font-mono text-slate-400">{item.product.id}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{item.product.brand}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px]">
                      {item.normalizedBarcode ? (
                        <span>
                          {item.normalizedBarcode}{' '}
                          <span className="text-slate-400">({item.gtinType})</span>
                        </span>
                      ) : item.product.barcode ? (
                        <span className="text-rose-700">{item.product.barcode}</span>
                      ) : (
                        <span className="text-slate-400 italic">None</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-[11px]">
                      {item.bucket === 'invalid_barcode' && (
                        <span className="text-rose-700">{item.invalidReason}</span>
                      )}
                      {item.bucket === 'barcode_conflict' && (
                        <span className="text-amber-800 font-semibold">
                          Conflicts with:{' '}
                          {item.conflicts.map((c) => `${c.brand} — ${c.name} (${c.id})`).join(', ')}
                        </span>
                      )}
                      {item.bucket === 'missing_barcode' && (
                        <span className="text-slate-500">
                          Barcode missing — add GTIN manually to enable OBF lookup.
                        </span>
                      )}
                      {item.bucket === 'already_enriched' && (
                        <span className="text-emerald-700">
                          {item.product.externalMetadataSource?.attribution ||
                            'Open Beauty Facts (ODbL)'}
                        </span>
                      )}
                      {item.bucket === 'lookup_failed' && (
                        <span className="text-orange-800">
                          {item.lookupRecord?.outcome === 'not_found'
                            ? 'Not found in Open Beauty Facts (not treated as counterfeit).'
                            : item.lookupRecord?.errorMessage || 'Lookup error.'}
                        </span>
                      )}
                      {item.bucket === 'valid_unchecked' && (
                        <span className="text-sky-700">
                          {item.lookupRecord?.outcome === 'found' ||
                          item.lookupRecord?.outcome === 'incomplete'
                            ? `Checked (${item.lookupRecord.outcome}) — review below`
                            : 'Ready for exact OBF lookup'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Review & Field-Level Diff Selection Table */}
      <div
        data-testid="bulk-obf-review-section"
        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Review OBF Lookup Results ({reviewableItems.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              Missing ZAWQ fields are selectable; differing non-empty ZAWQ fields remain unchecked
              until you explicitly choose them.
            </p>
          </div>
          <div className="text-xs font-semibold text-slate-700">
            Selected for approval: <span className="font-mono">{selectedCandidates.length}</span>{' '}
            product(s)
          </div>
        </div>

        {reviewableItems.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            Run a bulk Open Beauty Facts lookup above to inspect external field diffs here.
          </div>
        ) : (
          <div className="space-y-4">
            {reviewableItems.map(({ product, record, hasConflict }) => {
              const lookupResult = record.lookupResult!;
              const comparisons = buildBulkFieldComparisons(product, lookupResult);
              const fieldsState = fieldSelections[product.id] ?? {
                productName: false,
                productNameAr: false,
                brand: false,
                quantity: false,
                imageUrl: false,
                ingredients: false,
              };
              const isProductChecked = !hasConflict && selectedProductIds.has(product.id);

              return (
                <div
                  key={product.id}
                  data-testid={`bulk-review-card-${product.id}`}
                  className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={hasConflict}
                        checked={isProductChecked}
                        onChange={() => toggleProductSelected(product.id)}
                        className="rounded text-[#D4AF37]"
                      />
                      <span className="font-bold text-slate-900">{product.name}</span>
                      <span className="font-mono text-[10px] text-slate-500">({product.id})</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-slate-500">
                        GTIN {lookupResult.normalizedBarcode} ({lookupResult.gtinType})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          hasConflict
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : lookupResult.status === 'incomplete'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-sky-50 text-sky-800 border border-sky-200'
                        }`}
                      >
                        {hasConflict
                          ? 'Conflict — Blocked'
                          : lookupResult.status === 'incomplete'
                          ? 'Incomplete OBF Record'
                          : 'External OBF Record'}
                      </span>
                    </div>
                  </div>

                  {hasConflict && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        Exact barcode conflict detected in catalog — automatic enrichment is disabled
                        for this item.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {comparisons.map((comp) => (
                      <div
                        key={comp.field}
                        className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-start gap-2"
                      >
                        <input
                          type="checkbox"
                          aria-label={`${product.id} ${comp.label}`}
                          disabled={hasConflict || !comp.selectable}
                          checked={!hasConflict && comp.selectable && Boolean(fieldsState[comp.field])}
                          onChange={() => toggleFieldSelected(product.id, comp.field)}
                          className="mt-0.5 rounded text-[#D4AF37] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-slate-800">{comp.label}</span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                                comp.status === 'missing_in_zawq'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : comp.status === 'differs_from_zawq'
                                  ? 'bg-amber-50 text-amber-800'
                                  : comp.status === 'matches_zawq'
                                  ? 'bg-slate-100 text-slate-600'
                                  : 'bg-slate-50 text-slate-400'
                              }`}
                            >
                              {comp.status === 'missing_in_zawq'
                                ? 'Missing in ZAWQ'
                                : comp.status === 'differs_from_zawq'
                                ? 'Differs from ZAWQ'
                                : comp.status === 'matches_zawq'
                                ? 'Matches ZAWQ'
                                : 'Unavailable in OBF'}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 break-words">
                            <strong>ZAWQ:</strong> {comp.zawqValue || '—'}
                          </div>
                          <div className="text-[10px] text-slate-700 break-words">
                            <strong>OBF:</strong> {comp.obfValue || 'Unavailable'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {lookupResult.product?.categories && lookupResult.product.categories.length > 0 && (
                    <div className="text-[10px] text-slate-500">
                      <strong>OBF Categories (reference only):</strong>{' '}
                      {lookupResult.product.categories.join(' · ')} —{' '}
                      <span>ZAWQ Category ({product.category}) is preserved unchanged.</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Explicit Admin Confirmation & Save Action */}
        {reviewableItems.length > 0 && (
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                data-testid="bulk-obf-confirm-checkbox"
                checked={confirmSaveChecked}
                onChange={(e) => setConfirmSaveChecked(e.target.checked)}
                className="mt-0.5 rounded text-[#D4AF37]"
              />
              <span>
                <strong>Admin Approval:</strong> I confirm that only the selected external Open
                Beauty Facts fields should be persisted to Firestore under ODbL attribution (with
                verified prices, Product IDs, stock batches, and suppliers unchanged).
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                Attribution saved automatically: Open Beauty Facts (ODbL)
              </span>
              <button
                type="button"
                data-testid="bulk-obf-save-btn"
                disabled={
                  isSavingBatch || !confirmSaveChecked || selectedCandidates.length === 0
                }
                onClick={() => void handleConfirmAndSaveBatch()}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                {isSavingBatch ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving to Firestore...</span>
                  </>
                ) : (
                  <>
                    <Database className="w-3.5 h-3.5" />
                    <span>
                      Save Approved Changes to Firestore ({selectedCandidates.length})
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Save Outcomes / Partial Failure Retry */}
        {saveOutcomes.length > 0 && (
          <div
            data-testid="bulk-obf-save-outcomes"
            className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50 space-y-2 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900">
                Last Batch Persistence Result (Saved:{' '}
                {saveOutcomes.filter((o) => o.ok).length}, Failed:{' '}
                {failedSaveOutcomes.length})
              </span>
              {failedSaveOutcomes.length > 0 && (
                <button
                  type="button"
                  data-testid="bulk-obf-retry-save-btn"
                  disabled={isSavingBatch}
                  onClick={() => {
                    const failedIds = new Set(failedSaveOutcomes.map((f) => f.productId));
                    const retryTargets = selectedCandidates.filter((c) =>
                      failedIds.has(c.product.id)
                    );
                    void handleConfirmAndSaveBatch(retryTargets);
                  }}
                  className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Failed Saves ({failedSaveOutcomes.length})</span>
                </button>
              )}
            </div>
            <ul className="space-y-1">
              {saveOutcomes.map((outcome) => (
                <li
                  key={outcome.productId}
                  className={`flex items-center gap-2 text-[11px] ${
                    outcome.ok ? 'text-emerald-800' : 'text-rose-700'
                  }`}
                >
                  {outcome.ok ? (
                    <Check className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="font-semibold">{outcome.productName}</span>
                  <span>
                    {outcome.ok
                      ? `— Saved (${outcome.result.changedFields?.join(', ') || 'updated'})`
                      : `— Failed: ${outcome.result.messageEn || 'Persistence error'}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Catalog Persistence Audit Log */}
      <div
        data-testid="catalog-audit-log-panel"
        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#D4AF37]" />
            <h2 className="text-sm font-bold text-slate-900">
              Catalog Persistence Audit Trail ({auditEntries.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void loadAuditLog()}
            disabled={auditLoading}
            className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${auditLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {auditEntries.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-400 flex items-center justify-center gap-1.5">
            <Info className="w-3.5 h-3.5" />
            <span>No catalog persistence audit entries recorded in this session yet.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="py-2 px-3">Timestamp</th>
                  <th className="py-2 px-3">Approved By</th>
                  <th className="py-2 px-3">Action</th>
                  <th className="py-2 px-3">Product</th>
                  <th className="py-2 px-3">Changed Fields</th>
                  <th className="py-2 px-3">Attribution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditEntries.slice(0, 20).map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2 px-3 font-mono text-slate-500">
                      {entry.timestamp.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-800">{entry.approvedBy}</td>
                    <td className="py-2 px-3 font-mono">{entry.action}</td>
                    <td className="py-2 px-3">
                      <span className="font-semibold text-slate-900">{entry.productName}</span>{' '}
                      <span className="font-mono text-slate-400">({entry.productId})</span>
                    </td>
                    <td className="py-2 px-3 text-slate-700">{entry.changedFields.join(', ')}</td>
                    <td className="py-2 px-3 text-slate-600">
                      {entry.externalSource?.attribution || 'ZAWQ Admin'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
