import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Package,
  AlertCircle,
  ShieldCheck,
  AlertTriangle,
  Boxes,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { Category, Product } from '../types';
import { zawqStore } from '../services/store';
import {
  classifyMerchantUrl,
  sanitizeImageUrl,
  sanitizeMerchantUrl,
} from '../services/catalogSanitizer';
import { getEquivalentProductIds, resolveCanonicalProductId } from '../services/productIdentity';
import {
  ExternalMetadataSourceRecord,
  normalizeAndValidateBarcode,
} from '../shared/barcodeUtils';
import type { OpenBeautyFactsApiResponse } from '../services/openBeautyFactsApi';
import {
  AppliedOpenBeautyFactsFields,
  OpenBeautyFactsPreviewCard,
} from './OpenBeautyFactsPreviewCard';
import {
  persistProductUpdate,
  PersistProductResult,
  UpdateProductInput,
} from '../services/productPersistenceService';

interface EditProductModalProps {
  product: Product | null;
  verifiedBatchUnits?: number | null;
  onClose: () => void;
  onProductUpdated: (updated: Product, persistResult?: PersistProductResult) => void;
  onManageBatches?: (productId: string) => void;
  existingProducts?: readonly Product[];
  lookupObfImpl?: (
    barcode: string,
    options?: { excludeProductId?: string }
  ) => Promise<OpenBeautyFactsApiResponse>;
  persistProductUpdateImpl?: (params: {
    productId: string;
    baseProduct: Product;
    updates: UpdateProductInput;
    existingProducts?: readonly Product[];
  }) => Promise<PersistProductResult>;
}

export const EditProductModal: React.FC<EditProductModalProps> = ({
  product,
  verifiedBatchUnits = null,
  onClose,
  onProductUpdated,
  onManageBatches,
  existingProducts,
  lookupObfImpl,
  persistProductUpdateImpl,
}) => {
  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState<Category>('Skincare');
  const [size, setSize] = useState('');
  const [sampleSize, setSampleSize] = useState('');
  const [priceEgp, setPriceEgp] = useState('');
  const [samplePriceEgp, setSamplePriceEgp] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [amazonUrl, setAmazonUrl] = useState(product?.amazonUrl || '');
  const [barcode, setBarcode] = useState(product?.barcode || '');
  const [ingredients, setIngredients] = useState<string[]>(
    Array.isArray(product?.ingredients) ? [...product.ingredients] : []
  );
  const [externalMetadataSource, setExternalMetadataSource] =
    useState<ExternalMetadataSourceRecord | null>(product?.externalMetadataSource ?? null);
  const [priceVerified, setPriceVerified] = useState(false);
  const [priceSource, setPriceSource] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [retryableError, setRetryableError] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const catalogProducts = useMemo(
    () => existingProducts ?? zawqStore.getProducts(),
    [existingProducts]
  );

  useEffect(() => {
    if (!product) return;
    setName(product.name || '');
    setNameAr(product.nameAr || '');
    setBrand(product.brand || '');
    setCategory(product.category || 'Skincare');
    setSize(product.size || '');
    setSampleSize(product.sampleSize || '');
    setPriceEgp(typeof product.priceEgp === 'number' ? String(product.priceEgp) : '');
    setSamplePriceEgp(
      typeof product.samplePriceEgp === 'number' ? String(product.samplePriceEgp) : ''
    );
    setImageUrl(product.imageUrl || '');
    setDescription(product.description || '');
    setDescriptionAr(product.descriptionAr || '');
    setAmazonUrl(product.amazonUrl || '');
    setBarcode(product.barcode || '');
    setIngredients(Array.isArray(product.ingredients) ? [...product.ingredients] : []);
    setExternalMetadataSource(product.externalMetadataSource ?? null);
    setPriceVerified(product.priceVerified === true);
    setPriceSource(product.priceSource || '');
    setFormError(null);
    setRetryableError(false);
    setIsSaving(false);
  }, [product]);

  if (!product) return null;

  const canonicalId = resolveCanonicalProductId(product.id);
  const aliases = getEquivalentProductIds(product.id).filter((id) => id !== product.id);
  const previewImage = sanitizeImageUrl(imageUrl);

  const handleApplyExternalFields = (applied: AppliedOpenBeautyFactsFields) => {
    if (applied.productName) {
      setName(applied.productName);
    }
    if (applied.productNameAr) {
      setNameAr(applied.productNameAr);
    }
    if (applied.brand) {
      setBrand(applied.brand);
    }
    if (applied.quantity) {
      setSize(applied.quantity);
    }
    if (applied.imageUrl) {
      setImageUrl(applied.imageUrl);
    }
    if (applied.ingredients && applied.ingredients.length > 0) {
      setIngredients(applied.ingredients);
    }
    setExternalMetadataSource(applied.externalMetadataSource);
    if (formError) {
      setFormError(null);
      setRetryableError(false);
    }
  };

  const executeSave = async () => {
    if (isSaving) return;
    setFormError(null);
    setRetryableError(false);

    if (!name.trim()) {
      setFormError('Product name is required.');
      return;
    }
    if (!brand.trim()) {
      setFormError('Brand name is required.');
      return;
    }

    const trimmedUrl = amazonUrl.trim();
    if (trimmedUrl) {
      const classification = classifyMerchantUrl(trimmedUrl);
      if (classification !== 'merchant_product' && classification !== 'verified_affiliate') {
        const reasonMap: Record<string, string> = {
          placeholder: 'Placeholder URLs cannot be saved as merchant links.',
          dummy: 'Dummy or test merchant URLs cannot be saved.',
          search_url: 'Generic store search URLs (/s?k=, /search) cannot be saved.',
          invalid: 'Please enter a valid HTTPS merchant product URL.',
        };
        setFormError(reasonMap[classification] || 'Invalid merchant URL.');
        return;
      }
    }

    const trimmedImg = imageUrl.trim();
    const cleanImg = sanitizeImageUrl(trimmedImg);
    if (trimmedImg && !cleanImg) {
      setFormError('Please enter a valid HTTPS image URL or local /assets/ image path.');
      return;
    }

    const parsedFullPrice = priceEgp.trim() ? parseFloat(priceEgp) : NaN;
    const parsedSamplePrice = samplePriceEgp.trim() ? parseFloat(samplePriceEgp) : NaN;

    if (priceEgp.trim() && (!Number.isFinite(parsedFullPrice) || parsedFullPrice <= 0)) {
      setFormError('Full size price must be a positive EGP amount.');
      return;
    }
    if (
      samplePriceEgp.trim() &&
      (!Number.isFinite(parsedSamplePrice) || parsedSamplePrice <= 0)
    ) {
      setFormError('Sample price must be a positive EGP amount.');
      return;
    }

    if (priceVerified) {
      if (!Number.isFinite(parsedFullPrice) || parsedFullPrice <= 0) {
        setFormError('A valid positive selling price (EGP) is required to mark price as verified.');
        return;
      }
      if (!priceSource.trim() || priceSource.toLowerCase().includes('placeholder')) {
        setFormError(
          'A real merchant or internal pricing source is required (placeholder values are rejected).'
        );
        return;
      }
    }

    const trimmedBarcode = barcode.trim();
    const barcodeChanged = trimmedBarcode !== (product.barcode || '').trim();
    if (trimmedBarcode && barcodeChanged) {
      const barcodeValidation = normalizeAndValidateBarcode(trimmedBarcode);
      if (!barcodeValidation.valid) {
        setFormError(barcodeValidation.reason || 'Please enter a valid GS1 barcode.');
        return;
      }
    }

    const updates: UpdateProductInput = {
      name: name.trim(),
      nameAr: nameAr.trim() || name.trim(),
      brand: brand.trim(),
      category,
      size: size.trim(),
      sampleSize: sampleSize.trim() ? sampleSize.trim() : null,
      priceEgp:
        Number.isFinite(parsedFullPrice) && parsedFullPrice > 0 ? parsedFullPrice : null,
      samplePriceEgp:
        Number.isFinite(parsedSamplePrice) && parsedSamplePrice > 0
          ? parsedSamplePrice
          : null,
      imageUrl: cleanImg,
      description: description.trim(),
      descriptionAr: descriptionAr.trim() || undefined,
      amazonUrl: sanitizeMerchantUrl(trimmedUrl),
      barcode: trimmedBarcode || undefined,
      ingredients,
      ...(externalMetadataSource !== null ? { externalMetadataSource } : {}),
      priceVerified,
      priceType: priceVerified ? 'verified_merchant' : 'estimated',
      priceSource: priceVerified ? priceSource.trim() : null,
      lastVerifiedAt: priceVerified
        ? product.priceVerified && product.lastVerifiedAt
          ? product.lastVerifiedAt
          : new Date().toISOString()
        : null,
    };

    setIsSaving(true);
    try {
      const updateFn =
        persistProductUpdateImpl ??
        ((p: {
          productId: string;
          baseProduct: Product;
          updates: UpdateProductInput;
          existingProducts?: readonly Product[];
        }) => persistProductUpdate(p));

      const result = await updateFn({
        productId: product.id,
        baseProduct: product,
        updates,
        existingProducts: catalogProducts,
      });

      if (!result.ok || !result.product) {
        setFormError(
          result.messageEn ||
            'Failed to persist product updates to Firestore. Existing catalog record was not overwritten.'
        );
        setRetryableError(Boolean(result.retryable));
        return;
      }

      onProductUpdated(result.product, result);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSave();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-testid="edit-product-modal"
        className="relative w-full max-w-2xl bg-white rounded-3xl border border-slate-200 shadow-2xl p-4 sm:p-7 text-slate-800 max-h-[92vh] overflow-y-auto animate-in zoom-in-95 duration-200 space-y-4"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-lg font-bold text-slate-900 font-serif-brand">
              Edit Catalog Product
            </h3>
            <p className="text-[11px] font-mono text-slate-500">
              ID: {product.id}
              {canonicalId !== product.id ? ` → canonical: ${canonicalId}` : ''}
              {aliases.length > 0 ? ` · aliases: ${aliases.join(', ')}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live COD & Inventory Status Notice (Catalog separate from physical stock) */}
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Boxes className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span>
              <strong>Verified Physical Stock:</strong>{' '}
              {verifiedBatchUnits === null
                ? 'Backend inventory count unavailable in this view'
                : `${verifiedBatchUnits} sellable unit(s) across approved batches`}
            </span>
          </div>
          {onManageBatches && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onManageBatches(product.id);
              }}
              className="px-3 py-1 rounded-lg bg-slate-900 text-white font-bold text-[11px] cursor-pointer"
            >
              Manage Stock Batches
            </button>
          )}
        </div>

        {formError && (
          <div
            data-testid="edit-product-error"
            className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="font-medium">{formError}</span>
            </div>
            {retryableError && (
              <button
                type="button"
                data-testid="edit-product-retry-btn"
                disabled={isSaving}
                onClick={() => void executeSave()}
                className="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry Save</span>
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Product Name (EN) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full py-2 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Product Name (AR)
              </label>
              <input
                type="text"
                dir="rtl"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                className="w-full py-2 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Brand <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full py-2 px-3 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
                className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer"
              >
                <option value="Skincare">Skincare</option>
                <option value="Makeup">Makeup</option>
                <option value="Haircare">Haircare</option>
                <option value="Fragrance">Fragrance</option>
                <option value="Bodycare">Bodycare</option>
                <option value="Tools">Tools</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Full Size Variant
              </label>
              <input
                type="text"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="e.g. 30ml"
                className="w-full py-2 px-3 rounded-xl border border-slate-200"
              />
            </div>
          </div>

          {/* Customer-Facing Selling Price & Verification Rules */}
          <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                {priceVerified ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                )}
                <span>Customer-Facing Selling Price &amp; Verification</span>
              </div>
              {product.lastVerifiedAt && (
                <span className="text-[10px] font-mono text-slate-500">
                  Last Verified: {product.lastVerifiedAt.slice(0, 10)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Full Size Price (EGP)
                </label>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={priceEgp}
                  onChange={(e) => setPriceEgp(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Sample Size
                </label>
                <input
                  type="text"
                  value={sampleSize}
                  onChange={(e) => setSampleSize(e.target.value)}
                  placeholder="2ml"
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Sample Ref Price (EGP)
                </label>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={samplePriceEgp}
                  onChange={(e) => setSamplePriceEgp(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white font-mono"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={priceVerified}
                onChange={(e) => setPriceVerified(e.target.checked)}
                className="rounded text-[#D4AF37]"
              />
              <span>Verified Customer Selling Price (Required for COD Checkout)</span>
            </label>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Price Verification Source {priceVerified && <span className="text-rose-500">*</span>}
              </label>
              <input
                type="text"
                value={priceSource}
                onChange={(e) => setPriceSource(e.target.value)}
                disabled={!priceVerified}
                placeholder="e.g. ZAWQ Verified Retail EGP / Official Brand MSRP"
                className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>
          </div>

          {/* Image & Barcode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Image URL</label>
              <div className="flex items-center gap-2.5">
                <div className="w-12 h-14 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center">
                  {previewImage ? (
                    <img src={previewImage} alt={name} className="w-full h-full object-cover" />
                  ) : (
                    <Package className="w-4 h-4 text-slate-400" />
                  )}
                </div>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="/assets/images/... or https://"
                  className="flex-1 py-2 px-3 rounded-xl border border-slate-200 text-[11px]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Barcode / GTIN Reference (Optional)
              </label>
              <input
                type="text"
                data-testid="edit-product-barcode-input"
                value={barcode}
                onChange={(e) => {
                  setBarcode(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="EAN-13 / UPC-A / GTIN-8 / GTIN-14"
                className="w-full py-2 px-3 rounded-xl border border-slate-200 font-mono"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <OpenBeautyFactsPreviewCard
              mode="edit"
              barcodeValue={barcode}
              existingProducts={catalogProducts}
              excludeProductId={product.id}
              currentDraft={{
                name,
                nameAr,
                brand,
                size,
                imageUrl,
                ingredients,
              }}
              lookupImpl={lookupObfImpl}
              onApplySelectedFields={handleApplyExternalFields}
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Ingredients ({ingredients.length})
            </label>
            <input
              type="text"
              value={ingredients.join(', ')}
              onChange={(e) => {
                const list = e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .slice(0, 60);
                setIngredients(list);
              }}
              placeholder="Comma-separated ingredients"
              className="w-full py-2 px-3 rounded-xl border border-slate-200"
            />
          </div>

          {/* External Affiliate Link (Kept separate from ZAWQ physical inventory) */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              External Merchant Product Link (Affiliate / External Only)
            </label>
            <input
              type="url"
              value={amazonUrl}
              onChange={(e) => setAmazonUrl(e.target.value)}
              placeholder="https://www.amazon.eg/dp/..."
              className="w-full py-2 px-3 rounded-xl border border-slate-200"
            />
          </div>

          {/* Descriptions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Description (EN)</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full py-2 px-3 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Description (AR)</label>
              <textarea
                rows={2}
                dir="rtl"
                value={descriptionAr}
                onChange={(e) => setDescriptionAr(e.target.value)}
                className="w-full py-2 px-3 rounded-xl border border-slate-200"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-[10px] text-slate-500">
              Updates the Firestore &apos;products&apos; catalog and syncs across the storefront (preserves canonical product ID, aliases, and physical batch quantities).
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="save-edit-product-btn"
                disabled={isSaving}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white font-bold cursor-pointer disabled:cursor-not-allowed inline-flex items-center gap-1.5"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSaving ? 'Saving to Firestore...' : 'Save to Firestore Catalog'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
