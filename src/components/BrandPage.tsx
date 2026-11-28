import React, { useState } from 'react';
import { ArrowLeft, Sparkles, Sprout, Star, ArrowRight } from 'lucide-react';
import { Product, ProductStatus } from '../types';
import { ProductCard } from './ProductCard';
import { deduplicateCatalogProducts, findRankByIdOrAlias } from '../services/productIdentity';

interface BrandPageProps {
  brandName: string;
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  onBack: () => void;
  onOpenQuickAction: (product: Product, e: React.MouseEvent) => void;
  onCardClick: (product: Product) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const BrandPage: React.FC<BrandPageProps> = ({
  brandName,
  products,
  userRanks,
  onBack,
  onOpenQuickAction,
  onCardClick,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [activeTab, setActiveTab] = useState<'products' | 'reviews' | 'libraries'>('products');

  const brandProducts = deduplicateCatalogProducts(
    products.filter((p) => p.brand.toLowerCase() === brandName.toLowerCase())
  );

  return (
    <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 py-4 animate-in fade-in duration-300">
      {/* Top Bar with Brand Back Button */}
      <button
        onClick={onBack}
        className="flex items-center gap-2 text-sm font-semibold mb-4 text-slate-400 hover:text-[#D4AF37] transition-colors cursor-pointer"
      >
        <ArrowLeft className={`w-4 h-4 ${language === 'ar' ? 'rotate-180' : ''}`} />
        <span>{brandName}</span>
      </button>

      {/* Brand Hero Card Matching brand_page_d9c8fbcd.png */}
      <div
        className={`rounded-3xl border overflow-hidden shadow-2xl mb-6 ${
          isDark ? 'bg-[#1C2541] border-slate-700/80' : 'bg-white border-[#E5E5DF] shadow-[0_4px_25px_rgba(10,17,40,0.06)]'
        }`}
      >
        {/* Banner with Cover Image */}
        <div className="relative h-48 sm:h-56 w-full overflow-hidden bg-slate-900">
          <img
            src="/assets/images/hero_skincare_bottles_stone_1792766346523.jpg"
            alt={brandName}
            className="w-full h-full object-cover filter brightness-[0.7]"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A1128] via-transparent to-transparent opacity-80" />
          <div className="absolute top-8 end-8 text-end hidden sm:block">
            <h1 className="font-serif-brand text-2xl font-bold tracking-tight text-white">
              {brandName}
            </h1>
          </div>
        </div>

        {/* Brand Details Container */}
        <div className="px-4 sm:px-6 py-5 relative">
          {/* Circular Brand Avatar */}
          <div className="-mt-14 mb-3 flex flex-wrap items-center justify-between gap-2">
            <div
              className={`w-20 h-20 rounded-full border-4 shadow-xl flex items-center justify-center p-2 font-bold text-center text-xs ${
                isDark
                  ? 'bg-[#10192d] border-[#1C2541] text-[#F5F5F0]'
                  : 'bg-white border-white text-[#0A1128] shadow-md'
              }`}
            >
              <span className="font-serif-brand font-bold text-sm tracking-tighter">
                {brandName}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs px-3 py-1 rounded-full bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30 font-semibold font-arabic">
                {language === 'ar' ? 'كتالوج العلامة التجارية' : 'Brand Catalog'}
              </span>
            </div>
          </div>

          <h2
            className={`text-xl font-bold font-serif-brand mb-1 ${
              isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
            }`}
          >
            {brandName}
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl leading-relaxed mb-4">
            Clinical formulations with integrity. Effective, affordable, and honest skincare for everyone.
          </p>

          {/* Badges */}
          <div className="flex items-center gap-4 text-xs text-slate-400">
            <span className="flex items-center gap-1.5 hover:text-emerald-500 transition-colors">
              <Sprout className="w-4 h-4 text-emerald-500" />
              <span>Vegan</span>
            </span>
            <span className="flex items-center gap-1.5 hover:text-[#D4AF37] transition-colors">
              <Sparkles className="w-4 h-4 text-[#D4AF37]" />
              <span>Cruelty-free</span>
            </span>
          </div>

          {/* Navigation Tabs Matching Design */}
          <div className={`flex items-center gap-5 sm:gap-8 overflow-x-auto no-scrollbar max-w-full border-b mt-6 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
            {[
              { id: 'products', label: 'Products', labelAr: 'المنتجات' },
              { id: 'reviews', label: 'Reviews', labelAr: 'التقييمات' },
              { id: 'libraries', label: 'Ready Libraries', labelAr: 'المكتبات الجاهزة' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`pb-3 text-xs sm:text-sm font-semibold relative whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                    : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-[#0A1128]'
                }`}
              >
                {language === 'ar' ? tab.labelAr : tab.label}
                {activeTab === tab.id && (
                  <span className="absolute bottom-0 start-0 end-0 h-0.5 bg-[#D4AF37] rounded-full" />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tab 1: Products */}
      {activeTab === 'products' && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h3
              className={`text-lg font-bold font-serif-brand ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              {language === 'ar' ? 'جميع منتجات الماركة' : 'All Products'}
            </h3>
            <span className="text-xs text-[#D4AF37] font-semibold flex items-center gap-1 shrink-0">
              <span>{brandProducts.length} items</span>
              <ArrowRight className={`w-3.5 h-3.5 ${language === 'ar' ? 'rotate-180' : ''}`} />
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
            {brandProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                status={findRankByIdOrAlias(userRanks, p.id) || 'unranked'}
                onOpenQuickAction={onOpenQuickAction}
                onCardClick={onCardClick}
                language={language}
                theme={theme}
              />
            ))}
          </div>
        </div>
      )}

      {/* Tab 2: Reviews */}
      {activeTab === 'reviews' && (
        <div className="space-y-3">
          <div
            className={`p-4 rounded-2xl border ${
              isDark ? 'bg-[#1C2541] border-slate-800' : 'bg-white border-[#E5E5DF]'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold">Salma K. (New Cairo)</span>
              <div className="flex text-amber-500 text-xs">★★★★★</div>
            </div>
            <p className={`text-xs ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
              "The Ordinary serums are a game changer for Egyptian skin. Checking the ingredients and honest reviews here gave me full confidence before committing to the full size bottle."
            </p>
          </div>
        </div>
      )}

      {/* Tab 3: Ready Libraries */}
      {activeTab === 'libraries' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div
            className={`p-4 rounded-2xl border ${
              isDark ? 'bg-[#1C2541] border-slate-800' : 'bg-white border-[#E5E5DF]'
            }`}
          >
            <h4 className="text-sm font-bold text-[#D4AF37] mb-1">
              Beginner's De-Clogging Routine
            </h4>
            <p className="text-xs text-slate-400 mb-3">
              Curated for combination skin: Niacinamide 10% + Hyaluronic Acid 2%.
            </p>
            <button
              onClick={() => onBack()}
              className="text-xs font-bold text-[#D4AF37] hover:underline"
            >
              Load into your Rank Board →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
