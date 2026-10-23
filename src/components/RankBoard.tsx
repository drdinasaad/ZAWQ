import React, { useState } from 'react';
import { ArrowLeft, ArrowUp, ArrowRight, ArrowDown, RotateCcw, Heart, ThumbsUp, X, Bookmark, Plus, Share2, CheckCircle2 } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, ProductStatus, RankTier } from '../types';

interface RankBoardProps {
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  onUpdateRank: (productId: string, status: ProductStatus) => void;
  onOpenSourcesModal: () => void;
  onOpenProductDetail: (product: Product) => void;
  onNavigateToLibrary: () => void;
  onOpenShareModal: () => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const RankBoard: React.FC<RankBoardProps> = ({
  products,
  userRanks,
  onUpdateRank,
  onOpenSourcesModal,
  onOpenProductDetail,
  onNavigateToLibrary,
  onOpenShareModal,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [mode, setMode] = useState<'manual' | 'swipe'>('manual');
  const [currentSwipeIndex, setCurrentSwipeIndex] = useState(0);
  const [history, setHistory] = useState<{ productId: string; previousStatus: ProductStatus }[]>([]);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [draggedProductId, setDraggedProductId] = useState<string | null>(null);

  // Group products
  const unrankedProducts = products.filter(
    (p) => !userRanks[p.id] || userRanks[p.id] === 'unranked'
  );
  const favoriteProducts = products.filter((p) => userRanks[p.id] === 'favorite');
  const recommendProducts = products.filter((p) => userRanks[p.id] === 'recommend');
  const maybeProducts = products.filter((p) => userRanks[p.id] === 'maybe');
  const skipProducts = products.filter((p) => userRanks[p.id] === 'skip');

  const totalRanked = products.filter(
    (p) => userRanks[p.id] && userRanks[p.id] !== 'unranked' && userRanks[p.id] !== 'wishlist'
  ).length;

  const currentProduct = products[currentSwipeIndex % Math.max(1, products.length)];

  const handleSwipeAction = (tier: RankTier) => {
    if (!currentProduct) return;
    const prev = userRanks[currentProduct.id] || 'unranked';
    setHistory((prevH) => [...prevH, { productId: currentProduct.id, previousStatus: prev }]);
    onUpdateRank(currentProduct.id, tier);
    setCurrentSwipeIndex((prev) => (prev + 1) % products.length);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    onUpdateRank(last.productId, last.previousStatus);
    setHistory((prev) => prev.slice(0, -1));
    setCurrentSwipeIndex((prev) => (prev === 0 ? products.length - 1 : prev - 1));
  };

  const handleSaveToLibrary = () => {
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#D4AF37', '#F3E5AB', '#E2B56E', '#FFFFFF'],
    });
    setIsSuccessModalOpen(true);
  };

  const handleDragStart = (productId: string) => {
    setDraggedProductId(productId);
  };

  const handleDropOnTier = (tier: ProductStatus) => {
    if (draggedProductId) {
      onUpdateRank(draggedProductId, tier);
      setDraggedProductId(null);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 animate-in fade-in duration-300">
      {/* Top Header Controls */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => onNavigateToLibrary()}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              isDark
                ? 'bg-[#1C2541] border-slate-700 text-slate-300 hover:text-[#D4AF37]'
                : 'bg-white border-[#E5E5DF] text-slate-700 hover:text-[#D4AF37] shadow-sm'
            }`}
            aria-label="Back to library"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2
              className={`text-xl font-bold font-serif-brand flex items-center gap-2 ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              <span>{language === 'ar' ? 'لوحة تقييم المنتجات' : 'Manual Rank Board'}</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/40 font-sans font-medium">
                4 Tiers
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              {language === 'ar'
                ? 'اسحبي المنتجات من القائمة الجانبية إلى الخانات مباشرةً بدون تمرير'
                : 'Drag products directly from the right sidebar to tiers with zero scrolling'}
            </p>
          </div>
        </div>

        {/* Mode Switcher Tabs + Share Button */}
        <div className="flex items-center gap-2">
          <button
            onClick={onOpenShareModal}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
              isDark
                ? 'bg-[#1C2541] border-[#D4AF37]/40 text-[#D4AF37] hover:border-[#D4AF37]'
                : 'bg-white border-[#E5E5DF] text-[#0A1128] hover:border-[#D4AF37] shadow-sm'
            }`}
          >
            <Share2 className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{language === 'ar' ? 'مشاركة' : 'Share Card'}</span>
          </button>

          <div
            className={`flex items-center p-1 rounded-xl border ${
              isDark ? 'bg-[#10192d] border-slate-800' : 'bg-[#EAEAE4] border-[#D5D5CE]'
            }`}
          >
            <button
              onClick={() => setMode('manual')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                mode === 'manual'
                  ? isDark
                    ? 'bg-[#1C2541] text-[#D4AF37] shadow-sm'
                    : 'bg-white text-[#0A1128] font-bold shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {language === 'ar' ? 'يدوي' : 'Manual (2-Col)'}
            </button>
            <button
              onClick={() => setMode('swipe')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                mode === 'swipe'
                  ? isDark
                    ? 'bg-[#1C2541] text-[#D4AF37] shadow-sm'
                    : 'bg-white text-[#0A1128] font-bold shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {language === 'ar' ? 'سحب سريع' : 'Quick Swipe'}
            </button>
          </div>
        </div>
      </div>

      {/* Progress Strip */}
      <div className="flex items-center justify-between text-xs text-slate-400 mb-2 font-mono tabular-nums">
        <span>{language === 'ar' ? 'التقدم الإجمالي:' : 'Rank Progress:'}</span>
        <span className="text-[#D4AF37] font-bold">
          {totalRanked} of {products.length} ranked
        </span>
      </div>

      {/* ========================================================
          TASK 1: TWO-COLUMN NO-SCROLL LAYOUT FOR MANUAL RANKING
          Left: The 4 Tiers (vertical).
          Right: Fixed vertical sidebar for 'Unranked Products'.
          Mobile: Sticky bottom bar for unranked products.
         ======================================================== */}
      {mode === 'manual' && (
        <div className="relative pb-24 md:pb-16">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN: THE 4 TIERS (8 cols on desktop) */}
            <div className="md:col-span-8 flex flex-col gap-3">
              {/* Tier 1: Favorite */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropOnTier('favorite')}
                className={`rounded-2xl p-3 border-2 border-dashed transition-colors min-h-[92px] flex flex-col justify-between ${
                  isDark
                    ? 'bg-[#1C2541]/80 border-[#D4AF37]/60 hover:border-[#D4AF37]'
                    : 'bg-white border-[#D4AF37]/50 hover:border-[#D4AF37] shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-rose-500/20 border border-rose-500/50 flex items-center justify-center text-rose-500">
                      <Heart className="w-3.5 h-3.5 fill-rose-500" />
                    </div>
                    <h4
                      className={`font-bold text-xs font-arabic ${
                        isDark ? 'text-[#E6C587]' : 'text-[#8C6D1F]'
                      }`}
                    >
                      {language === 'ar' ? 'مفضل (Favorite)' : 'Favorite'}
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {favoriteProducts.length} items
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 items-center flex-1">
                  {favoriteProducts.map((p) => (
                    <div
                      key={p.id}
                      draggable
                      onDragStart={() => handleDragStart(p.id)}
                      onClick={() => onOpenProductDetail(p)}
                      className={`group relative flex items-center gap-2 px-2.5 py-1 rounded-xl border cursor-grab active:cursor-grabbing hover:scale-105 transition-all ${
                        isDark
                          ? 'bg-[#0A1128] border-[#D4AF37]/40 hover:border-[#D4AF37]'
                          : 'bg-[#F5F5F0] border-[#E5E5DF] hover:border-[#D4AF37] shadow-sm'
                      }`}
                    >
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="w-7 h-7 rounded-lg object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="text-left">
                        <p className="text-[11px] font-bold line-clamp-1 max-w-[120px]">{p.name}</p>
                        <p className="text-[9px] text-slate-400">{p.brand}</p>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateRank(p.id, 'unranked');
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 transition-opacity"
                        title="Move back to Unranked tray"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {favoriteProducts.length === 0 && (
                    <p className="text-xs text-slate-400 italic">
                      {language === 'ar' ? 'اسحبي المنتجات المفضلة هنا' : 'Drop your holy grail favorites here'}
                    </p>
                  )}
                </div>
              </div>

              {/* Tier 2: Recommend */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropOnTier('recommend')}
                className={`rounded-2xl p-3 border-2 border-dashed transition-colors min-h-[92px] flex flex-col justify-between ${
                  isDark
                    ? 'bg-[#1C2541]/80 border-sky-500/50 hover:border-sky-400'
                    : 'bg-white border-sky-500/40 hover:border-sky-400 shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-sky-500/20 border border-sky-500/50 flex items-center justify-center text-sky-400">
                      <ThumbsUp className="w-3.5 h-3.5 fill-sky-400" />
                    </div>
                    <h4
                      className={`font-bold text-xs font-arabic ${
                        isDark ? 'text-sky-300' : 'text-sky-700'
                      }`}
                    >
                      {language === 'ar' ? 'أوصي به (Recommend)' : 'Recommend'}
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {recommendProducts.length} items
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 items-center flex-1">
                  {recommendProducts.map((p) => (
                    <div
                      key={p.id}
                      draggable
                      onDragStart={() => handleDragStart(p.id)}
                      onClick={() => onOpenProductDetail(p)}
                      className={`group relative flex items-center gap-2 px-2.5 py-1 rounded-xl border cursor-grab active:cursor-grabbing hover:scale-105 transition-all ${
                        isDark
                          ? 'bg-[#0A1128] border-sky-500/40 hover:border-sky-400'
                          : 'bg-[#F5F5F0] border-[#E5E5DF] hover:border-sky-400 shadow-sm'
                      }`}
                    >
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="w-7 h-7 rounded-lg object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="text-left">
                        <p className="text-[11px] font-bold line-clamp-1 max-w-[120px]">{p.name}</p>
                        <p className="text-[9px] text-slate-400">{p.brand}</p>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateRank(p.id, 'unranked');
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 transition-opacity"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {recommendProducts.length === 0 && (
                    <p className="text-xs text-slate-400 italic">
                      {language === 'ar' ? 'منتجات ممتازة ترغبين في تزكيتها' : 'Drop great products you recommend'}
                    </p>
                  )}
                </div>
              </div>

              {/* Tier 3: Maybe */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropOnTier('maybe')}
                className={`rounded-2xl p-3 border-2 border-dashed transition-colors min-h-[92px] flex flex-col justify-between ${
                  isDark
                    ? 'bg-[#1C2541]/80 border-slate-600/60 hover:border-slate-500'
                    : 'bg-white border-slate-400/50 hover:border-slate-500 shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-slate-700/50 border border-slate-500/50 flex items-center justify-center text-xs">
                      🤔
                    </div>
                    <h4
                      className={`font-bold text-xs font-arabic ${
                        isDark ? 'text-slate-200' : 'text-slate-700'
                      }`}
                    >
                      {language === 'ar' ? 'ممكن (Maybe)' : 'Maybe'}
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {maybeProducts.length} items
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 items-center flex-1">
                  {maybeProducts.map((p) => (
                    <div
                      key={p.id}
                      draggable
                      onDragStart={() => handleDragStart(p.id)}
                      onClick={() => onOpenProductDetail(p)}
                      className={`group relative flex items-center gap-2 px-2.5 py-1 rounded-xl border cursor-grab active:cursor-grabbing hover:scale-105 transition-all ${
                        isDark
                          ? 'bg-[#0A1128] border-slate-700 hover:border-slate-500'
                          : 'bg-[#F5F5F0] border-[#E5E5DF] hover:border-slate-400 shadow-sm'
                      }`}
                    >
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="w-7 h-7 rounded-lg object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="text-left">
                        <p className="text-[11px] font-bold line-clamp-1 max-w-[120px]">{p.name}</p>
                        <p className="text-[9px] text-slate-400">{p.brand}</p>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateRank(p.id, 'unranked');
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 transition-opacity"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {maybeProducts.length === 0 && (
                    <p className="text-xs text-slate-400 italic">
                      {language === 'ar' ? 'منتجات عادية أو بانتظار الحكم' : 'Neutral products or pending full judgment'}
                    </p>
                  )}
                </div>
              </div>

              {/* Tier 4: Skip */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropOnTier('skip')}
                className={`rounded-2xl p-3 border-2 border-dashed transition-colors min-h-[92px] flex flex-col justify-between ${
                  isDark
                    ? 'bg-[#1C2541]/80 border-rose-800/60 hover:border-rose-600'
                    : 'bg-white border-rose-400/50 hover:border-rose-600 shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-rose-950/70 border border-rose-700/50 flex items-center justify-center text-rose-500">
                      <X className="w-3.5 h-3.5 stroke-[2.5]" />
                    </div>
                    <h4
                      className={`font-bold text-xs font-arabic ${
                        isDark ? 'text-rose-300' : 'text-rose-700'
                      }`}
                    >
                      {language === 'ar' ? 'تخطي (Skip)' : 'Skip'}
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {skipProducts.length} items
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 items-center flex-1">
                  {skipProducts.map((p) => (
                    <div
                      key={p.id}
                      draggable
                      onDragStart={() => handleDragStart(p.id)}
                      onClick={() => onOpenProductDetail(p)}
                      className={`group relative flex items-center gap-2 px-2.5 py-1 rounded-xl border cursor-grab active:cursor-grabbing hover:scale-105 transition-all ${
                        isDark
                          ? 'bg-[#0A1128] border-rose-900/60 hover:border-rose-600'
                          : 'bg-[#F5F5F0] border-[#E5E5DF] hover:border-rose-600 shadow-sm'
                      }`}
                    >
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="w-7 h-7 rounded-lg object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="text-left">
                        <p className="text-[11px] font-bold line-clamp-1 max-w-[120px]">{p.name}</p>
                        <p className="text-[9px] text-slate-400">{p.brand}</p>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateRank(p.id, 'unranked');
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 transition-opacity"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {skipProducts.length === 0 && (
                    <p className="text-xs text-slate-400 italic">
                      {language === 'ar' ? 'منتجات سببت تحسساً أو لا تناسبك' : 'Products to pass on'}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: DESKTOP FIXED/STICKY VERTICAL SIDEBAR FOR UNRANKED PRODUCTS (4 cols) */}
            <div className="hidden md:block md:col-span-4 sticky top-24">
              <div
                className={`p-4 rounded-2xl border shadow-lg max-h-[calc(100vh-140px)] flex flex-col ${
                  isDark
                    ? 'bg-[#1C2541] border-slate-700/80 shadow-black/30'
                    : 'bg-white border-[#E5E5DF] shadow-[0_4px_25px_rgba(10,17,40,0.06)]'
                }`}
              >
                <div className="flex items-center justify-between pb-3 border-b border-slate-700/40 mb-3 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#D4AF37] animate-pulse" />
                    <h3 className="text-xs font-bold uppercase tracking-wider">
                      {language === 'ar' ? 'بانتظار التقييم' : 'Unranked Items'}
                    </h3>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] font-mono font-bold">
                      {unrankedProducts.length}
                    </span>
                  </div>
                  <button
                    onClick={onOpenSourcesModal}
                    className="p-1 rounded-lg text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors"
                    title="Add from Sources"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-[11px] text-slate-400 mb-2 shrink-0">
                  {language === 'ar'
                    ? 'اسحبي مباشرةً إلى أي خانة على اليسار أو اضغطي لتحديد الدرجة'
                    : 'Drag directly across to any tier on the left with zero page scroll.'}
                </p>

                {/* Vertical Scrollable Unranked Thumbnails List */}
                <div className="overflow-y-auto space-y-2 pr-1 flex-1">
                  {unrankedProducts.map((p) => (
                    <div
                      key={p.id}
                      draggable
                      onDragStart={() => handleDragStart(p.id)}
                      onClick={() => onOpenProductDetail(p)}
                      className={`group flex items-center justify-between p-2 rounded-xl border cursor-grab active:cursor-grabbing hover:scale-[1.02] transition-all ${
                        isDark
                          ? 'bg-[#0A1128] hover:bg-[#121c35] border-slate-700 hover:border-[#D4AF37]'
                          : 'bg-[#F5F5F0] hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-xs'
                      }`}
                      title="Drag to a tier on the left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate line-clamp-1">{p.name}</p>
                          <p className="text-[10px] text-slate-400">{p.brand} · {p.samplePriceEgp} EGP</p>
                        </div>
                      </div>

                      {/* One-click fast assignment buttons */}
                      <div className="flex items-center gap-1 shrink-0 opacity-80 group-hover:opacity-100">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateRank(p.id, 'favorite');
                          }}
                          className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/30 text-rose-500"
                          title="Move to Favorite"
                        >
                          <Heart className="w-3.5 h-3.5 fill-rose-500" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateRank(p.id, 'recommend');
                          }}
                          className="p-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/30 text-sky-400"
                          title="Move to Recommend"
                        >
                          <ThumbsUp className="w-3.5 h-3.5 fill-sky-400" />
                        </button>
                      </div>
                    </div>
                  ))}

                  {unrankedProducts.length === 0 && (
                    <div className="py-8 text-center">
                      <CheckCircle2 className="w-8 h-8 text-[#D4AF37] mx-auto mb-2" />
                      <p className="text-xs font-bold text-slate-300">All products ranked!</p>
                      <button
                        onClick={onOpenSourcesModal}
                        className="mt-2 text-xs text-[#D4AF37] hover:underline"
                      >
                        + Add more products from Trends
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* MOBILE: STICKY BOTTOM BAR FOR UNRANKED PRODUCTS */}
          <div
            className={`md:hidden fixed bottom-14 left-0 right-0 z-30 p-2.5 border-t shadow-2xl backdrop-blur-md ${
              isDark ? 'bg-[#0A1128]/95 border-slate-800' : 'bg-white/95 border-[#E5E5DF]'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5 px-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {language === 'ar' ? 'منتجات بانتظار التقييم' : 'Unranked Tray (Drag or Tap to Place)'}
              </span>
              <span className="text-[10px] text-[#D4AF37] font-bold font-mono">
                {unrankedProducts.length} left
              </span>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {unrankedProducts.map((p) => (
                <div
                  key={p.id}
                  draggable
                  onDragStart={() => handleDragStart(p.id)}
                  onClick={() => onOpenProductDetail(p)}
                  className="flex items-center gap-1.5 p-1 rounded-xl bg-[#1C2541] border border-slate-700 shrink-0"
                >
                  <img
                    src={p.imageUrl}
                    alt={p.name}
                    className="w-8 h-8 rounded-lg object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="max-w-[70px]">
                    <p className="text-[10px] font-bold text-white truncate">{p.name}</p>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateRank(p.id, 'favorite');
                    }}
                    className="p-1 text-rose-500"
                  >
                    <Heart className="w-3 h-3 fill-rose-500" />
                  </button>
                </div>
              ))}
              <button
                onClick={onOpenSourcesModal}
                className="w-8 h-8 rounded-xl border border-dashed border-slate-600 flex items-center justify-center text-[#D4AF37] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* FIXED SAVE BUTTON AT THE BOTTOM */}
          <div className="fixed bottom-0 md:bottom-3 left-0 right-0 z-20 flex justify-center pointer-events-none p-3">
            <button
              onClick={handleSaveToLibrary}
              className="pointer-events-auto flex items-center gap-2 px-8 py-3 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-sm shadow-2xl hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic"
            >
              <Bookmark className="w-4 h-4 fill-slate-950" />
              <span>{language === 'ar' ? 'حفظ في مكتبتي' : 'Save to Library'}</span>
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: QUICK SWIPE */}
      {mode === 'swipe' && (
        <div className="relative flex flex-col items-center justify-center py-4">
          <div className="relative w-full max-w-sm sm:max-w-md aspect-[3/4] flex items-center justify-center">
            {/* Compass actions */}
            <div className="absolute -top-7 left-1/2 -translate-x-1/2 z-20">
              <button
                onClick={() => handleSwipeAction('recommend')}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-500 text-xs font-bold transition-all hover:scale-105 active:scale-95 shadow-lg shadow-amber-500/20 cursor-pointer font-arabic"
              >
                <ArrowUp className="w-4 h-4" />
                <span>{language === 'ar' ? 'أوصي به' : 'Recommend'}</span>
              </button>
            </div>

            <div className="absolute -left-6 sm:-left-12 top-1/2 -translate-y-1/2 z-20">
              <button
                onClick={() => handleSwipeAction('skip')}
                className="flex flex-col items-center gap-1 p-3 rounded-full bg-red-950/60 hover:bg-red-900/60 border border-red-500/50 text-red-400 transition-all hover:scale-110 active:scale-95 shadow-lg cursor-pointer"
                title="Skip"
              >
                <X className="w-5 h-5 stroke-[2.5]" />
                <span className="text-[10px] font-bold font-arabic">{language === 'ar' ? 'تخطي' : 'Skip'}</span>
              </button>
            </div>

            <div className="absolute -right-6 sm:-right-12 top-1/2 -translate-y-1/2 z-20">
              <button
                onClick={() => handleSwipeAction('favorite')}
                className="flex flex-col items-center gap-1 p-3 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/60 text-rose-500 transition-all hover:scale-110 active:scale-95 shadow-lg cursor-pointer"
                title="Favorite"
              >
                <Heart className="w-5 h-5 fill-rose-500 text-rose-500" />
                <span className="text-[10px] font-bold font-arabic">{language === 'ar' ? 'مفضل' : 'Favorite'}</span>
              </button>
            </div>

            <div className="absolute -bottom-7 left-1/2 -translate-x-1/2 z-20">
              <button
                onClick={() => handleSwipeAction('maybe')}
                className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full border text-xs font-bold transition-all hover:scale-105 active:scale-95 shadow-lg cursor-pointer font-arabic ${
                  isDark ? 'bg-slate-800 border-slate-600 text-slate-200' : 'bg-white border-[#E5E5DF] text-[#0A1128]'
                }`}
              >
                <ArrowDown className="w-4 h-4" />
                <span>{language === 'ar' ? 'ممكن' : 'Maybe'}</span>
              </button>
            </div>

            {/* Active Card */}
            {currentProduct ? (
              <div
                onClick={() => onOpenProductDetail(currentProduct)}
                className={`relative w-full h-full rounded-3xl border-2 shadow-2xl overflow-hidden flex flex-col justify-between p-5 cursor-pointer group transition-all ${
                  isDark
                    ? 'bg-[#1C2541] border-[#D4AF37]/40 hover:border-[#D4AF37]'
                    : 'bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-[0_10px_30px_rgba(10,17,40,0.08)]'
                }`}
              >
                <div className="relative w-full h-2/3 rounded-2xl bg-gradient-to-b from-slate-900 to-[#0A1128] overflow-hidden flex items-center justify-center border border-slate-800">
                  <img
                    src={currentProduct.imageUrl}
                    alt={currentProduct.name}
                    className="w-full h-full object-cover filter brightness-95 group-hover:scale-105 transition-transform duration-500"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-slate-950/80 border border-[#D4AF37]/40 text-[#D4AF37] text-xs font-bold flex items-center gap-1 shadow-md">
                    <span>★</span>
                    <span className="font-mono tabular-nums">{currentProduct.rating.toFixed(1)}</span>
                    <span className="text-[10px] text-slate-400">({currentProduct.reviewsCount})</span>
                  </div>
                </div>

                <div className="mt-4 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">
                      {currentProduct.brand}
                    </p>
                    <h3
                      className={`text-base sm:text-lg font-bold font-arabic line-clamp-1 ${
                        isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                      }`}
                    >
                      {language === 'ar' && currentProduct.nameAr ? currentProduct.nameAr : currentProduct.name}
                    </h3>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                    <span className="font-mono tabular-nums text-[#D4AF37] font-bold">
                      {currentProduct.priceEgp} EGP · {currentProduct.size}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Tap card for full details
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className={`w-full h-full rounded-3xl border flex flex-col items-center justify-center p-6 text-center ${
                  isDark ? 'bg-[#1C2541] border-slate-800' : 'bg-white border-[#E5E5DF]'
                }`}
              >
                <CheckCircle2 className="w-12 h-12 text-[#D4AF37] mb-3" />
                <h4 className="text-base font-bold mb-1">
                  {language === 'ar' ? 'تم تقييم جميع المنتجات!' : 'All products ranked!'}
                </h4>
                <p className="text-xs text-slate-400 mb-4">
                  {language === 'ar' ? 'يمكنك حفظ اللوحة أو استكشاف المزيد' : 'Save your board to library or add more.'}
                </p>
              </div>
            )}
          </div>

          <div className="mt-12 flex items-center gap-4">
            <button
              onClick={handleUndo}
              disabled={history.length === 0}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-full border text-xs font-semibold transition-all cursor-pointer ${
                history.length > 0
                  ? isDark
                    ? 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                    : 'bg-white border-[#E5E5DF] text-slate-700 hover:text-[#0A1128]'
                  : 'opacity-40 cursor-not-allowed'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'تراجع' : 'Undo'}</span>
            </button>

            <button
              onClick={handleSaveToLibrary}
              className="flex items-center gap-2 px-8 py-3 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-sm shadow-xl shadow-[#D4AF37]/25 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic"
            >
              <Bookmark className="w-4 h-4 fill-slate-950" />
              <span>{language === 'ar' ? 'حفظ في مكتبتي' : 'Save to Library'}</span>
            </button>
          </div>
        </div>
      )}

      {/* SUCCESS MODAL (Saved to Library) */}
      {isSuccessModalOpen && (
        <div
          onClick={() => setIsSuccessModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full max-w-sm rounded-2xl border shadow-2xl p-6 text-center ${
              isDark ? 'bg-[#1C2541] border-[#D4AF37]/40 text-[#F5F5F0]' : 'bg-white border-[#E5E5DF] text-[#0A1128]'
            }`}
          >
            <button
              onClick={() => setIsSuccessModalOpen(false)}
              className="absolute top-4 right-4 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-16 h-16 rounded-full bg-[#D4AF37]/20 border-2 border-[#D4AF37] flex items-center justify-center mx-auto mb-4 text-[#D4AF37]">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <h3 className="text-lg font-bold mb-1 font-arabic">
              {language === 'ar' ? 'تم الحفظ في مكتبتكِ بنجاح!' : 'Successfully Saved to Library!'}
            </h3>
            <p className="text-xs text-slate-400 mb-6">
              {language === 'ar'
                ? 'تم تحديث لوحة ذوق الخاصة بكِ ويمكنك مشاركتها الآن'
                : 'Your personalized skincare rank board has been updated.'}
            </p>

            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => {
                  setIsSuccessModalOpen(false);
                  onOpenShareModal();
                }}
                className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-[#10192d] border-[#D4AF37]/50 text-[#F5F5F0]'
                    : 'bg-[#F5F5F0] border-[#E5E5DF] text-[#0A1128]'
                }`}
              >
                <Share2 className="w-4 h-4 text-[#D4AF37]" />
                <span>{language === 'ar' ? 'مشاركة عبر وسائل التواصل' : 'Share on Social Media'}</span>
              </button>

              <button
                onClick={() => {
                  setIsSuccessModalOpen(false);
                  onNavigateToLibrary();
                }}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs shadow-md hover:brightness-105 transition-all cursor-pointer font-arabic"
              >
                {language === 'ar' ? 'الانتقال إلى مكتبتي' : 'Go to Library'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
