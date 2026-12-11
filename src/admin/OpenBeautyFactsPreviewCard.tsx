import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  ExternalMetadataSourceRecord,
  normalizeAndValidateBarcode,
} from '../shared/barcodeUtils';
import type { OpenBeautyFactsLookupResult } from '../shared/openBeautyFactsTypes';
import { findBarcodeConflicts } from '../services/productIdentity';
import {
  lookupOpenBeautyFactsByBarcode,
  OpenBeautyFactsApiResponse,
} from '../services/openBeautyFactsApi';
import type { Product } from '../types';

export type SelectableObfField =
  | 'productName'
  | 'productNameAr'
  | 'brand'
  | 'quantity'
  | 'imageUrl'
  | 'ingredients';

export interface AppliedOpenBeautyFactsFields {
  productName?: string;
  productNameAr?: string;
  brand?: string;
  quantity?: string;
  imageUrl?: string;
  ingredients?: string[];
  externalMetadataSource: ExternalMetadataSourceRecord;
}

export interface OpenBeautyFactsDraftSnapshot {
  name: string;
  nameAr: string;
  brand: string;
  size: string;
  imageUrl: string;
  ingredients: string[];
}

interface OpenBeautyFactsPreviewCardProps {
  mode: 'add' | 'edit';
  barcodeValue: string;
  existingProducts: readonly Product[];
  excludeProductId?: string | null;
  currentDraft: OpenBeautyFactsDraftSnapshot;
  lookupImpl?: (
    barcode: string,
    options?: { excludeProductId?: string }
  ) => Promise<OpenBeautyFactsApiResponse>;
  onApplySelectedFields: (applied: AppliedOpenBeautyFactsFields) => void;
}

const FIELD_LABELS: Record<SelectableObfField, string> = {
  productName: 'Product Name (EN)',
  productNameAr: 'Product Name (AR)',
  brand: 'Brand',
  quantity: 'Quantity / Pack Size',
  imageUrl: 'External Image URL (CC-BY-SA)',
  ingredients: 'Ingredients List',
};

const INCOMPLETE_FIELD_LABELS: Record<string, string> = {
  productName: 'Product Name (EN)',
  productNameAr: 'Product Name (AR)',
  brand: 'Brand',
  imageUrl: 'Image URL',
  ingredients: 'Ingredients',
  quantity: 'Quantity / Size',
  categories: 'Categories',
};

export const OpenBeautyFactsPreviewCard: React.FC<OpenBeautyFactsPreviewCardProps> = ({
  mode,
  barcodeValue,
  existingProducts,
  excludeProductId,
  currentDraft,
  lookupImpl = lookupOpenBeautyFactsByBarcode,
  onApplySelectedFields,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState<{
    kind: 'error' | 'rate_limit';
    message: string;
    retryAfterSeconds?: number;
  } | null>(null);
  const [lookupResult, setLookupResult] = useState<OpenBeautyFactsLookupResult | null>(null);
  const [selectedFields, setSelectedFields] = useState<Record<SelectableObfField, boolean>>({
    productName: false,
    productNameAr: false,
    brand: false,
    quantity: false,
    imageUrl: false,
    ingredients: false,
  });
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);

  const trimmedBarcode = barcodeValue.trim();
  const barcodeValidation = useMemo(
    () => (trimmedBarcode ? normalizeAndValidateBarcode(trimmedBarcode) : null),
    [trimmedBarcode]
  );

  const localConflicts = useMemo(
    () =>
      barcodeValidation?.valid
        ? findBarcodeConflicts(existingProducts, trimmedBarcode, excludeProductId)
        : [],
    [barcodeValidation, existingProducts, trimmedBarcode, excludeProductId]
  );

  const activeConflicts =
    lookupResult?.catalogConflicts && lookupResult.catalogConflicts.length > 0
      ? lookupResult.catalogConflicts
      : localConflicts;

  const initFieldSelections = (result: OpenBeautyFactsLookupResult) => {
    const meta = result.product;
    if (!meta) {
      setSelectedFields({
        productName: false,
        productNameAr: false,
        brand: false,
        quantity: false,
        imageUrl: false,
        ingredients: false,
      });
      return;
    }

    const hasDraftName = currentDraft.name.trim().length > 0;
    const hasDraftNameAr = currentDraft.nameAr.trim().length > 0;
    const hasDraftBrand = currentDraft.brand.trim().length > 0;
    const hasDraftSize = currentDraft.size.trim().length > 0;
    const hasDraftImage = currentDraft.imageUrl.trim().length > 0;
    const hasDraftIngredients = currentDraft.ingredients.length > 0;

    setSelectedFields({
      productName: Boolean(meta.productName) && !hasDraftName,
      productNameAr: Boolean(meta.productNameAr) && !hasDraftNameAr,
      brand: Boolean(meta.brand) && (mode === 'add' ? !hasDraftBrand : false),
      quantity: Boolean(meta.quantity) && !hasDraftSize,
      imageUrl: Boolean(meta.imageUrl) && !hasDraftImage,
      ingredients: meta.ingredients.length > 0 && !hasDraftIngredients,
    });
  };

  const handleLookup = async () => {
    setErrorState(null);
    setAppliedBanner(null);

    if (!barcodeValidation?.valid) {
      setErrorState({
        kind: 'error',
        message:
          barcodeValidation?.reason ||
          'Enter a valid GTIN-8, UPC-A (12), EAN-13, or GTIN-14 barcode first.',
      });
      return;
    }

    setLoading(true);
    try {
      const response = await lookupImpl(barcodeValidation.normalizedBarcode || trimmedBarcode, {
        excludeProductId: excludeProductId || undefined,
      });

      if (!response.ok || !response.data) {
        if (response.status === 429 || response.errorCode === 'OBF_RATE_LIMITED') {
          setErrorState({
            kind: 'rate_limit',
            message:
              response.messageEn ||
              'Open Beauty Facts rate limit reached. Wait a moment before retrying.',
            retryAfterSeconds: response.retryAfterSeconds,
          });
        } else {
          setErrorState({
            kind: 'error',
            message:
              response.messageEn ||
              'Open Beauty Facts lookup could not be completed. ZAWQ catalog was not changed.',
          });
        }
        setLookupResult(null);
        return;
      }

      setLookupResult(response.data);
      initFieldSelections(response.data);
    } finally {
      setLoading(false);
    }
  };

  const toggleField = (field: SelectableObfField) => {
    setSelectedFields((prev) => ({ ...prev, [field]: !prev[field] }));
    setAppliedBanner(null);
  };

  const selectedCount = (Object.keys(selectedFields) as SelectableObfField[]).filter(
    (k) => selectedFields[k]
  ).length;

  const handleApplySelected = () => {
    if (!lookupResult?.product) return;
    const meta = lookupResult.product;
    const payload: AppliedOpenBeautyFactsFields = {
      externalMetadataSource: {
        provider: 'open_beauty_facts',
        externalId: lookupResult.normalizedBarcode,
        attribution: 'Open Beauty Facts (ODbL)',
        syncedAt: new Date().toISOString(),
      },
    };

    if (selectedFields.productName && meta.productName) {
      payload.productName = meta.productName;
    }
    if (selectedFields.productNameAr && meta.productNameAr) {
      payload.productNameAr = meta.productNameAr;
    }
    if (selectedFields.brand && meta.brand) {
      payload.brand = meta.brand;
    }
    if (selectedFields.quantity && meta.quantity) {
      payload.quantity = meta.quantity;
    }
    if (selectedFields.imageUrl && meta.imageUrl) {
      payload.imageUrl = meta.imageUrl;
    }
    if (selectedFields.ingredients && meta.ingredients.length > 0) {
      payload.ingredients = [...meta.ingredients];
    }

    onApplySelectedFields(payload);
    setAppliedBanner(
      `Applied ${selectedCount} selected field(s) to draft with Open Beauty Facts attribution. Save to Firestore Catalog to persist.`
    );
  };

  const hasExistingValueFor = (field: SelectableObfField): boolean => {
    switch (field) {
      case 'productName':
        return currentDraft.name.trim().length > 0;
      case 'productNameAr':
        return currentDraft.nameAr.trim().length > 0;
      case 'brand':
        return currentDraft.brand.trim().length > 0;
      case 'quantity':
        return currentDraft.size.trim().length > 0;
      case 'imageUrl':
        return currentDraft.imageUrl.trim().length > 0;
      case 'ingredients':
        return currentDraft.ingredients.length > 0;
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Barcode validation status & Lookup Action */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px]">
          {!trimmedBarcode ? (
            <span className="text-slate-500">
              Enter GTIN-8, UPC-A (12), EAN-13, or GTIN-14 for exact Open Beauty Facts lookup.
            </span>
          ) : barcodeValidation?.valid ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              Valid {barcodeValidation.gtinType}:{' '}
              <span className="font-mono">{barcodeValidation.normalizedBarcode}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {barcodeValidation?.reason || 'Invalid GS1 barcode.'}
            </span>
          )}
        </div>

        <button
          type="button"
          data-testid="obf-lookup-btn"
          disabled={loading || !barcodeValidation?.valid}
          onClick={() => void handleLookup()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-[11px] font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          {loading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Looking up...</span>
            </>
          ) : (
            <>
              <Search className="w-3.5 h-3.5" />
              <span>Lookup on Open Beauty Facts</span>
            </>
          )}
        </button>
      </div>

      {/* Exact Barcode Conflict Warning */}
      {activeConflicts.length > 0 && (
        <div
          data-testid="barcode-conflict-warning"
          className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] space-y-1"
        >
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Barcode Conflict Detected in ZAWQ Catalog</span>
          </div>
          <p>
            Exact normalized barcode{' '}
            <span className="font-mono font-semibold">
              {activeConflicts[0].normalizedBarcode}
            </span>{' '}
            is already assigned to existing product(s):
          </p>
          <ul className="list-disc pl-4 space-y-0.5">
            {activeConflicts.map((c) => (
              <li key={c.id}>
                <span className="font-semibold">
                  {c.brand} — {c.name}
                </span>{' '}
                (<span className="font-mono">{c.id}</span>
                {c.canonicalId !== c.id ? ` → ${c.canonicalId}` : ''})
              </li>
            ))}
          </ul>
          <p className="text-[10px] text-amber-800">
            ZAWQ never merges variants or overwrites existing Product IDs automatically. Verify SKU
            identity before saving.
          </p>
        </div>
      )}

      {/* Error / Rate Limit State */}
      {errorState && (
        <div
          data-testid="obf-lookup-error"
          className={`p-3 rounded-xl border text-[11px] flex items-start gap-2 ${
            errorState.kind === 'rate_limit'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">
              {errorState.kind === 'rate_limit'
                ? 'Open Beauty Facts Rate Limit Reached'
                : 'Open Beauty Facts Lookup Error'}
            </div>
            <p>{errorState.message}</p>
            {errorState.retryAfterSeconds && (
              <p className="text-[10px] mt-0.5 font-mono">
                Suggested retry wait: {errorState.retryAfterSeconds}s
              </p>
            )}
          </div>
        </div>
      )}

      {/* Not Found State (explicitly non-counterfeit) */}
      {lookupResult && !lookupResult.found && (
        <div
          data-testid="obf-not-found"
          className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-[11px] space-y-1"
        >
          <div className="flex items-center gap-1.5 font-bold text-slate-900">
            <Info className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              Not Found in Open Beauty Facts (
              <span className="font-mono">{lookupResult.normalizedBarcode}</span>)
            </span>
          </div>
          <p>{lookupResult.messageEn}</p>
        </div>
      )}

      {/* Found / Incomplete External Preview */}
      {lookupResult && lookupResult.found && lookupResult.product && (
        <div
          data-testid="obf-external-preview"
          className="p-3.5 rounded-2xl border border-sky-200 bg-sky-50/50 space-y-3 text-[11px] text-slate-800"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-sky-200/70 pb-2">
            <div>
              <h4 className="font-bold text-slate-900 text-xs">
                External Preview — Open Beauty Facts (Unverified External Data)
              </h4>
              <p className="text-[10px] text-slate-600">
                Barcode: <span className="font-mono">{lookupResult.normalizedBarcode}</span> (
                {lookupResult.gtinType})
                {lookupResult.cached ? ' · cached' : ''}
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                lookupResult.status === 'incomplete'
                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                  : 'bg-sky-100 text-sky-800 border border-sky-200'
              }`}
            >
              {lookupResult.status === 'incomplete' ? 'Incomplete Record' : 'External Record'}
            </span>
          </div>

          {lookupResult.incompleteFields.length > 0 && (
            <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[10px]">
              <span className="font-bold">Missing or incomplete fields in OBF: </span>
              {lookupResult.incompleteFields
                .map((f) => INCOMPLETE_FIELD_LABELS[f] || f)
                .join(', ')}
            </div>
          )}

          {/* Field Selection Table */}
          <div className="space-y-2">
            {(
              [
                {
                  key: 'productName' as SelectableObfField,
                  value: lookupResult.product.productName,
                },
                {
                  key: 'productNameAr' as SelectableObfField,
                  value: lookupResult.product.productNameAr,
                },
                {
                  key: 'brand' as SelectableObfField,
                  value: lookupResult.product.brand,
                },
                {
                  key: 'quantity' as SelectableObfField,
                  value: lookupResult.product.quantity,
                },
                {
                  key: 'imageUrl' as SelectableObfField,
                  value: lookupResult.product.imageUrl,
                },
                {
                  key: 'ingredients' as SelectableObfField,
                  value:
                    lookupResult.product.ingredients.length > 0
                      ? lookupResult.product.ingredients.join(', ')
                      : null,
                },
              ] as Array<{ key: SelectableObfField; value: string | null }>
            ).map(({ key, value }) => {
              const hasExisting = hasExistingValueFor(key);
              const available = Boolean(value && value.trim());

              return (
                <div
                  key={key}
                  className="p-2 rounded-xl bg-white border border-slate-200 flex items-start gap-2.5"
                >
                  <input
                    type="checkbox"
                    aria-label={`Select ${FIELD_LABELS[key]}`}
                    disabled={!available}
                    checked={available && selectedFields[key]}
                    onChange={() => toggleField(key)}
                    className="mt-0.5 rounded text-[#D4AF37] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-semibold text-slate-800">{FIELD_LABELS[key]}</span>
                      {hasExisting && available && (
                        <span className="text-[10px] text-amber-700 font-medium">
                          Existing ZAWQ draft value preserved (check to replace)
                        </span>
                      )}
                    </div>
                    {available ? (
                      key === 'imageUrl' ? (
                        <div className="flex items-center gap-2">
                          <img
                            src={value!}
                            alt="Open Beauty Facts external preview"
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-50"
                          />
                          <span className="text-[10px] font-mono text-slate-600 break-all">
                            {value}
                          </span>
                        </div>
                      ) : (
                        <p className="text-slate-700 break-words">{value}</p>
                      )
                    ) : (
                      <p className="text-slate-400 italic">Unavailable / Incomplete in OBF</p>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Categories shown for reference only (never auto-overwrites ZAWQ Category) */}
            <div className="p-2 rounded-xl bg-white border border-slate-200 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">OBF Categories (Reference Only)</span>
                <span className="text-[10px] text-slate-500">
                  ZAWQ Category is never auto-overwritten
                </span>
              </div>
              {lookupResult.product.categories.length > 0 ? (
                <p className="text-slate-700">{lookupResult.product.categories.join(' · ')}</p>
              ) : (
                <p className="text-slate-400 italic">Unavailable / Incomplete in OBF</p>
              )}
            </div>
          </div>

          {/* Licensing & Disclaimer */}
          <div className="p-2 rounded-xl bg-slate-100/80 border border-slate-200 text-[10px] text-slate-600 space-y-1">
            <p className="font-semibold text-slate-700">
              Data License: {lookupResult.licensing.dataLicense} · Images:{' '}
              {lookupResult.licensing.imageLicense}
            </p>
            <p>{lookupResult.disclaimer}</p>
            {lookupResult.licensing.externalProductUrl && (
              <a
                href={lookupResult.licensing.externalProductUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sky-700 hover:underline font-semibold"
              >
                <span>View original Open Beauty Facts page</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          {appliedBanner && (
            <div
              data-testid="obf-applied-banner"
              className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] flex items-center gap-1.5 font-medium"
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{appliedBanner}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[10px] text-slate-500">
              Verified pricing, stock, batches, suppliers, and product IDs are never touched.
            </span>
            <button
              type="button"
              data-testid="obf-apply-selected-btn"
              disabled={selectedCount === 0}
              onClick={handleApplySelected}
              className="px-3.5 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold text-[11px] cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              Apply Selected Fields to Draft ({selectedCount})
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
