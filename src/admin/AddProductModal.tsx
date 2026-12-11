import React, { useMemo, useState } from 'react';
import { X, Package, AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { zawqStore } from '../services/store';
import { Product } from '../types';
import { classifyMerchantUrl, sanitizeImageUrl, sanitizeMerchantUrl } from '../services/catalogSanitizer';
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
  CreateProductInput,
  persistNewProduct,
  PersistProductResult,
} from '../services/productPersistenceService';

const PRESET_ADD_BRANDS = [
  'The Ordinary',
  'La Roche-Posay',
  'Beauty of Joseon',
  'COSRX',
  'Skin1004',
  'SOON',
  'SkinCeuticals',
  'Le Labo',
  'CeraVe',
  'Lattafa',
];

interface AddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProductAdded: (newProd: Product, persistResult?: PersistProductResult) => void;
  existingProducts?: readonly Product[];
  lookupObfImpl?: (
    barcode: string,
    options?: { excludeProductId?: string }
  ) => Promise<OpenBeautyFactsApiResponse>;
  persistNewProductImpl?: (input: CreateProductInput) => Promise<PersistProductResult>;
}

export const AddProductModal: React.FC<AddProductModalProps> = ({
  isOpen,
  onClose,
  onProductAdded,
  existingProducts,
  lookupObfImpl,
  persistNewProductImpl,
}) => {
  const [productName, setProductName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [brand, setBrand] = useState('The Ordinary');
  const [category, setCategory] = useState<'Skincare' | 'Fragrance' | 'Makeup' | 'Haircare'>('Skincare');
  const [size, setSize] = useState('30ml');
  const [barcode, setBarcode] = useState('');
  const [ingredients, setIngredients] = useState<string[]>([]);
  const [externalMetadataSource, setExternalMetadataSource] =
    useState<ExternalMetadataSourceRecord | null>(null);
  const [fullPrice, setFullPrice] = useState('850');
  const [sample2ml, setSample2ml] = useState(true);
  const [sample2mlPrice, setSample2mlPrice] = useState('60');
  const [amazonUrl, setAmazonUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('/assets/images/product_ordinary_niacinamide_1792766348241.jpg');
  const [codEligibleInStock, setCodEligibleInStock] = useState(false);
  const [priceSource, setPriceSource] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [retryableError, setRetryableError] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const catalogProducts = useMemo(
    () => existingProducts ?? zawqStore.getProducts(),
    [existingProducts]
  );

  if (!isOpen) return null;

  const previewImageUrl = sanitizeImageUrl(imageUrl);

  const handleApplyExternalFields = (applied: AppliedOpenBeautyFactsFields) => {
    if (applied.productName) {
      setProductName(applied.productName);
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

    if (!productName.trim()) {
      setFormError('Product name is required.');
      return;
    }

    const trimmedBarcode = barcode.trim();
    if (trimmedBarcode) {
      const barcodeValidation = normalizeAndValidateBarcode(trimmedBarcode);
      if (!barcodeValidation.valid) {
        setFormError(barcodeValidation.reason || 'Please enter a valid GS1 barcode.');
        return;
      }
    }

    const trimmedAmazonUrl = amazonUrl.trim();
    if (trimmedAmazonUrl) {
      const classification = classifyMerchantUrl(trimmedAmazonUrl);
      if (classification !== 'merchant_product' && classification !== 'verified_affiliate') {
        const reasonMap: Record<string, string> = {
          placeholder: 'Placeholder URLs cannot be saved as merchant links.',
          dummy: 'Dummy or test merchant URLs (e.g. dp/B08XYZ, example.com) cannot be saved.',
          search_url: 'Generic store search URLs (/s?k=, /search) cannot be saved as product links.',
          invalid: 'Please enter a valid HTTPS merchant product URL.',
        };
        setFormError(reasonMap[classification] || 'Invalid merchant URL.');
        return;
      }
    }

    const trimmedImageUrl = imageUrl.trim();
    const cleanImageUrl = sanitizeImageUrl(trimmedImageUrl);
    if (trimmedImageUrl && !cleanImageUrl) {
      setFormError('Please enter a valid HTTPS image URL or local /assets/ image path.');
      return;
    }

    const parsedFullPrice = parseFloat(fullPrice);
    const parsedSamplePrice = sample2ml ? parseFloat(sample2mlPrice) : NaN;
    if (codEligibleInStock) {
      if (!Number.isFinite(parsedFullPrice) || parsedFullPrice <= 0) {
        setFormError('A valid full-size price in EGP is required for COD-eligible products.');
        return;
      }
      if (!priceSource.trim()) {
        setFormError('Merchant price source is required to verify full-size COD pricing.');
        return;
      }
    }

    const inputPayload: CreateProductInput = {
      name: productName.trim(),
      nameAr: nameAr.trim() || productName.trim(),
      brand,
      category,
      priceEgp: Number.isFinite(parsedFullPrice) && parsedFullPrice > 0 ? parsedFullPrice : null,
      samplePriceEgp:
        sample2ml && Number.isFinite(parsedSamplePrice) && parsedSamplePrice > 0
          ? parsedSamplePrice
          : null,
      sampleSize: sample2ml ? '2ml' : null,
      size: size.trim() || '30ml',
      imageUrl: cleanImageUrl,
      ingredients,
      barcode: trimmedBarcode || undefined,
      ...(externalMetadataSource ? { externalMetadataSource } : {}),
      inStock: codEligibleInStock ? true : null,
      availabilityStatus: codEligibleInStock ? 'in_stock' : 'unavailable',
      priceVerified: codEligibleInStock,
      priceSource: codEligibleInStock ? priceSource.trim() : null,
      description: '',
      amazonUrl: sanitizeMerchantUrl(trimmedAmazonUrl),
    };

    setIsSaving(true);
    try {
      const saveFn = persistNewProductImpl ?? ((payload: CreateProductInput) => persistNewProduct(payload));
      const result = await saveFn(inputPayload);

      if (!result.ok || !result.product) {
        setFormError(
          result.messageEn ||
            'Failed to persist product to Firestore. Local catalog was not permanently updated.'
        );
        setRetryableError(Boolean(result.retryable));
        return;
      }

      onProductAdded(result.product, result);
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
      onClick={() => {
        if (!isSaving) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-testid="add-product-modal"
        className="relative w-full max-w-xl bg-white rounded-3xl border border-slate-200 shadow-2xl p-4 sm:p-7 text-slate-800 max-h-[92vh] overflow-y-auto animate-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
          <h3 className="text-lg font-bold text-slate-900 font-serif-brand">
            Add Product
          </h3>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {formError && (
            <div
              data-testid="add-product-error"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="font-medium">{formError}</span>
              </div>
              {retryableError && (
                <button
                  type="button"
                  data-testid="add-product-retry-btn"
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

          {/* Row 1: Name and Brand */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Product Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. Hyaluronic Acid 2% + B5"
                className="w-full py-2.5 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Brand <span className="text-rose-500">*</span>
              </label>
              <select
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full py-2.5 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37] bg-white cursor-pointer"
              >
                {PRESET_ADD_BRANDS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
                {!PRESET_ADD_BRANDS.includes(brand) && (
                  <option value={brand}>{brand}</option>
                )}
              </select>
            </div>
          </div>

          {/* Barcode / GTIN Lookup Section */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Barcode / GTIN Reference (Optional)
                </label>
                <input
                  type="text"
                  data-testid="add-product-barcode-input"
                  value={barcode}
                  onChange={(e) => {
                    setBarcode(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="EAN-13 / UPC-A / GTIN-8 / GTIN-14"
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white font-mono focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Pack Size
                </label>
                <input
                  type="text"
                  value={size}
                  onChange={(e) => setSize(e.target.value)}
                  placeholder="30ml"
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <OpenBeautyFactsPreviewCard
              mode="add"
              barcodeValue={barcode}
              existingProducts={catalogProducts}
              currentDraft={{
                name: productName,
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

          {/* Optional Arabic Name & Draft Ingredients Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Product Name (AR) (Optional)
              </label>
              <input
                type="text"
                dir="rtl"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder="الاسم بالعربية (اختياري)"
                className="w-full py-2 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Draft Ingredients ({ingredients.length})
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
                placeholder="Comma-separated ingredients (optional)"
                className="w-full py-2 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          {/* Row 2: Full Size Price & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Full Size Price (EGP)
              </label>
              <input
                type="number"
                value={fullPrice}
                onChange={(e) => setFullPrice(e.target.value)}
                placeholder="850"
                className="w-full py-2.5 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as 'Skincare' | 'Fragrance' | 'Makeup' | 'Haircare')}
                className="w-full py-2.5 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37] bg-white cursor-pointer"
              >
                <option value="Skincare">Skincare</option>
                <option value="Fragrance">Fragrance</option>
                <option value="Makeup">Makeup</option>
                <option value="Haircare">Haircare</option>
              </select>
            </div>
          </div>

          {/* Row 3: Image Selection */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Product Image</label>
            <div className="flex items-center gap-3">
              <div className="w-14 h-16 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center">
                {previewImageUrl ? (
                  <img src={previewImageUrl} alt="preview" className="w-full h-full object-cover" />
                ) : (
                  <Package className="w-5 h-5 text-slate-400" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => {
                    setImageUrl(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="/assets/images/... or https://"
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37] text-[11px]"
                />
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setImageUrl('/assets/images/product_effaclar_blue_serum_1792766347482.jpg')}
                    className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    Blue Serum
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageUrl('/assets/images/product_ordinary_niacinamide_1792766348241.jpg')}
                    className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    Niacinamide
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageUrl('/assets/images/product_glow_serum_dropper_1792766349258.jpg')}
                    className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    Glow Dropper
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Section: Sample Sizes & Prices */}
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-slate-800">Sample Price (2ml Catalog Reference)</span>
              <span className="font-semibold text-slate-400 text-[10px]">Stock tracking: Phase 1.8</span>
            </div>

            <div className="space-y-2">
              {/* 2ml (Supported) */}
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
                <label className="flex items-center gap-2 cursor-pointer w-20">
                  <input
                    type="checkbox"
                    checked={sample2ml}
                    onChange={(e) => setSample2ml(e.target.checked)}
                    className="rounded text-[#D4AF37]"
                  />
                  <span className="font-semibold">2ml</span>
                </label>
                <div className="flex items-center gap-1.5 flex-1">
                  <span className="text-slate-400">EGP</span>
                  <input
                    type="number"
                    disabled={!sample2ml}
                    value={sample2mlPrice}
                    onChange={(e) => setSample2mlPrice(e.target.value)}
                    className="w-24 py-1.5 px-2.5 rounded-lg border border-slate-200 disabled:bg-slate-50 disabled:text-slate-400"
                  />
                </div>
                <input
                  type="text"
                  disabled
                  value="Unverified"
                  aria-label="Stock tracking unavailable until Phase 1.8"
                  className="w-24 py-1.5 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-400 text-right cursor-not-allowed"
                />
              </div>

              {/* 5ml & 10ml disabled cleanly — single samplePriceEgp model only */}
              <div className="flex items-center justify-between gap-3 opacity-60">
                <label className="flex items-center gap-2 w-20 cursor-not-allowed">
                  <input type="checkbox" disabled checked={false} className="rounded" />
                  <span className="font-semibold text-slate-500">5ml</span>
                </label>
                <span className="text-[10px] text-slate-500 flex-1">
                  Multi-tier sample pricing unavailable (single sample price field)
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 opacity-60">
                <label className="flex items-center gap-2 w-20 cursor-not-allowed">
                  <input type="checkbox" disabled checked={false} className="rounded" />
                  <span className="font-semibold text-slate-500">10ml</span>
                </label>
                <span className="text-[10px] text-slate-500 flex-1">
                  Multi-tier sample pricing unavailable (Phase 1.8)
                </span>
              </div>
            </div>
          </div>

          {/* Section: Optional Full-Size COD Merchant Verification */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={codEligibleInStock}
                onChange={(e) => setCodEligibleInStock(e.target.checked)}
                className="rounded text-[#D4AF37]"
              />
              <span>Mark Full-Size Price Verified &amp; In Stock for COD Checkout</span>
            </label>
            {codEligibleInStock && (
              <div>
                <label className="text-[10px] text-slate-500 block mb-1">
                  Merchant Price Verification Source (required for COD):
                </label>
                <input
                  type="text"
                  value={priceSource}
                  onChange={(e) => setPriceSource(e.target.value)}
                  placeholder="e.g. Verified Zawq Warehouse Stock"
                  className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 text-[11px]"
                />
              </div>
            )}
          </div>

          {/* Section: Verified Merchant Links */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 block">Merchant Product Link</span>
              <span className="text-[10px] text-slate-400">Multi-merchant offers coming in Phase 1.8</span>
            </div>

            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">
                Amazon Product URL (Optional — direct product page only, no /s?k= search URLs):
              </label>
              <input
                type="url"
                value={amazonUrl}
                onChange={(e) => {
                  setAmazonUrl(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="https://www.amazon.eg/dp/..."
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 text-[11px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 opacity-60">
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Noon URL (Unsupported until Phase 1.8):</label>
                <input
                  type="text"
                  disabled
                  value=""
                  placeholder="Unsupported in current catalog schema"
                  className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-[10px] text-slate-400 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Dr. Daoud URL (Unsupported until Phase 1.8):</label>
                <input
                  type="text"
                  disabled
                  value=""
                  placeholder="Unsupported in current catalog schema"
                  className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-[10px] text-slate-400 cursor-not-allowed"
                />
              </div>
            </div>
          </div>

          {/* Buttons */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-[10px] text-slate-500">
              Saves directly to the Firestore &apos;products&apos; catalog and syncs to the storefront (requires verified admin sign-in; does not create physical inventory).
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="save-add-product-btn"
                disabled={isSaving}
                className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white font-bold shadow-md cursor-pointer disabled:cursor-not-allowed transition-all inline-flex items-center gap-1.5"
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
