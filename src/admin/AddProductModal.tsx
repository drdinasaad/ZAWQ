import React, { useState } from 'react';
import { X, Upload, Check, DollarSign, Link as LinkIcon, Sparkles } from 'lucide-react';
import { zawqStore } from '../services/store';
import { Product } from '../types';

interface AddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProductAdded: (newProd: Product) => void;
}

export const AddProductModal: React.FC<AddProductModalProps> = ({
  isOpen,
  onClose,
  onProductAdded,
}) => {
  const [productName, setProductName] = useState('');
  const [brand, setBrand] = useState('The Ordinary');
  const [category, setCategory] = useState<'Skincare' | 'Fragrance' | 'Makeup' | 'Haircare'>('Skincare');
  const [fullPrice, setFullPrice] = useState('850');
  const [sample2ml, setSample2ml] = useState(true);
  const [sample2mlPrice, setSample2mlPrice] = useState('60');
  const [sample5ml, setSample5ml] = useState(true);
  const [sample5mlPrice, setSample5mlPrice] = useState('85');
  const [sample10ml, setSample10ml] = useState(false);
  const [sample10mlPrice, setSample10mlPrice] = useState('130');
  const [maxStock, setMaxStock] = useState('150');
  const [amazonUrl, setAmazonUrl] = useState('https://www.amazon.eg/dp/B08XYZ');
  const [noonUrl, setNoonUrl] = useState('https://www.noon.com/egypt-en/serum');
  const [drDaoudUrl, setDrDaoudUrl] = useState('https://www.drdaoud.com/product');
  const [imageUrl, setImageUrl] = useState('/src/assets/images/product_ordinary_niacinamide_1792766348241.jpg');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productName.trim()) return;

    const parsedFullPrice = parseFloat(fullPrice);
    const parsedSamplePrice = parseFloat(sample2mlPrice);
    const newProd = zawqStore.addProduct({
      name: productName.trim(),
      nameAr: productName.trim(),
      brand,
      category,
      priceEgp: Number.isFinite(parsedFullPrice) && parsedFullPrice > 0 ? parsedFullPrice : null,
      samplePriceEgp: Number.isFinite(parsedSamplePrice) && parsedSamplePrice > 0 ? parsedSamplePrice : null,
      sampleSize: sample2ml ? '2ml' : '5ml',
      size: '30ml',
      imageUrl,
      inStock: null,
      availabilityStatus: 'unavailable',
      description: `Original ${brand} formula.`,
      amazonUrl: amazonUrl.trim() || undefined,
    });

    onProductAdded(newProd);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 sm:p-7 text-slate-800 max-h-[92vh] overflow-y-auto animate-in zoom-in-95 duration-200"
      >
        {/* Header matching Zawq_Product_Dashboard_Modal0_ad2c51ce.png */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
          <h3 className="text-lg font-bold text-slate-900 font-serif-brand">
            Add Product
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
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
                <option value="The Ordinary">The Ordinary</option>
                <option value="La Roche-Posay">La Roche-Posay</option>
                <option value="Beauty of Joseon">Beauty of Joseon</option>
                <option value="COSRX">COSRX</option>
                <option value="Skin1004">Skin1004</option>
                <option value="SOON">SOON</option>
                <option value="SkinCeuticals">SkinCeuticals</option>
                <option value="Le Labo">Le Labo</option>
                <option value="CeraVe">CeraVe</option>
                <option value="Lattafa">Lattafa</option>
              </select>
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
                onChange={(e) => setCategory(e.target.value as any)}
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
              <div className="w-14 h-16 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                <img src={imageUrl} alt="preview" className="w-full h-full object-cover" />
              </div>
              <div className="flex-1 space-y-1">
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="/src/assets/images/... or https://"
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37] text-[11px]"
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setImageUrl('/src/assets/images/product_effaclar_blue_serum_1792766347482.jpg')}
                    className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    Blue Serum
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageUrl('/src/assets/images/product_ordinary_niacinamide_1792766348241.jpg')}
                    className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    Niacinamide
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageUrl('/src/assets/images/product_glow_serum_dropper_1792766349258.jpg')}
                    className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    Glow Dropper
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Section: Sample Sizes & Prices matching screenshot */}
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-slate-800">Sample Sizes & Prices</span>
              <span className="font-semibold text-slate-500 text-[11px]">Max Stock Available</span>
            </div>

            <div className="space-y-2">
              {/* 2ml */}
              <div className="flex items-center justify-between gap-3">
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
                    value={sample2mlPrice}
                    onChange={(e) => setSample2mlPrice(e.target.value)}
                    className="w-24 py-1.5 px-2.5 rounded-lg border border-slate-200"
                  />
                </div>
                <input
                  type="number"
                  value={maxStock}
                  onChange={(e) => setMaxStock(e.target.value)}
                  className="w-24 py-1.5 px-2.5 rounded-lg border border-slate-200 text-right"
                />
              </div>

              {/* 5ml */}
              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 cursor-pointer w-20">
                  <input
                    type="checkbox"
                    checked={sample5ml}
                    onChange={(e) => setSample5ml(e.target.checked)}
                    className="rounded text-[#D4AF37]"
                  />
                  <span className="font-semibold">5ml</span>
                </label>
                <div className="flex items-center gap-1.5 flex-1">
                  <span className="text-slate-400">EGP</span>
                  <input
                    type="number"
                    value={sample5mlPrice}
                    onChange={(e) => setSample5mlPrice(e.target.value)}
                    className="w-24 py-1.5 px-2.5 rounded-lg border border-slate-200"
                  />
                </div>
                <input
                  type="number"
                  defaultValue="80"
                  className="w-24 py-1.5 px-2.5 rounded-lg border border-slate-200 text-right"
                />
              </div>

              {/* 10ml */}
              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 cursor-pointer w-20">
                  <input
                    type="checkbox"
                    checked={sample10ml}
                    onChange={(e) => setSample10ml(e.target.checked)}
                    className="rounded text-[#D4AF37]"
                  />
                  <span className="font-semibold">10ml</span>
                </label>
                <div className="flex items-center gap-1.5 flex-1">
                  <span className="text-slate-400">EGP</span>
                  <input
                    type="number"
                    value={sample10mlPrice}
                    onChange={(e) => setSample10mlPrice(e.target.value)}
                    className="w-24 py-1.5 px-2.5 rounded-lg border border-slate-200"
                  />
                </div>
                <input
                  type="number"
                  defaultValue="40"
                  className="w-24 py-1.5 px-2.5 rounded-lg border border-slate-200 text-right"
                />
              </div>
            </div>
          </div>

          {/* Section: Affiliate Links matching screenshot */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <span className="font-semibold text-slate-800 block">Affiliate Links</span>

            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Amazon-URL:</label>
              <input
                type="text"
                value={amazonUrl}
                onChange={(e) => setAmazonUrl(e.target.value)}
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 text-[11px]"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Noon-URL:</label>
              <input
                type="text"
                value={noonUrl}
                onChange={(e) => setNoonUrl(e.target.value)}
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 text-[11px]"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Dr-Daoud URL:</label>
              <input
                type="text"
                value={drDaoudUrl}
                onChange={(e) => setDrDaoudUrl(e.target.value)}
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 text-[11px]"
              />
            </div>
          </div>

          {/* Buttons matching screenshot */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold shadow-md cursor-pointer transition-all"
            >
              Save Product
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
