import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowRight,
  ArrowDown,
  RotateCcw,
  Heart,
  ThumbsUp,
  X,
  Bookmark,
  Plus,
  Share2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  GripVertical,
  Loader2,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, ProductStatus, RankTier } from '../types';
import { fetchProductsFromFirestore } from '../services/firebase';
import { zawqStore } from '../services/store';

interface RankBoardProps {
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  onUpdateRank: (productId: string, status: ProductStatus) => void;
  onRefreshProducts?: () => Promise<Product[]>;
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
  onRefreshProducts,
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
  const [isReRankModalOpen, setIsReRankModalOpen] = useState(false);
  const [draggedProductId, setDraggedProductId] = useState<string | null>(null);
  const [activeDropZone, setActiveDropZone] = useState<ProductStatus | null>(null);

  // 15-Product Batch System (The Logic)
  const BATCH_SIZE = 15;
  const [currentBatchIds, setCurrentBatchIds] = useState<string[]>([]);
  const [sessionRankedIds, setSessionRankedIds] = useState<string[]>([]);
  const [isSessionIsolated, setIsSessionIsolated] = useState(false);
  const [isBatchCompleteModalOpen, setIsBatchCompleteModalOpen] = useState(false);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [allProductsRankedEmptyState, setAllProductsRankedEmptyState] = useState(false);

  // Helper: check if product is already in the 'Tried' list with a tier assigned, or in wishlist
  const isProductInLibrary = (productId: string) => {
    const status = userRanks[productId];
    return (
      status === 'favorite' ||
      status === 'recommend' ||
      status === 'maybe' ||
      status === 'skip' ||
      status === 'wishlist'
    );
  };

  // All eligible unranked products across the entire database
  const allEligibleUnranked = products.filter(
    (p) => !isProductInLibrary(p.id) && (!userRanks[p.id] || userRanks[p.id] === 'unranked')
  );

  // Initialize or replenish current batch with ONLY 15 products at a time
  useEffect(() => {
    if (currentBatchIds.length === 0 && allEligibleUnranked.length > 0) {
      const initialBatch = allEligibleUnranked.slice(0, BATCH_SIZE).map((p) => p.id);
      setCurrentBatchIds(initialBatch);
    }
  }, [products, userRanks]);

  // Unranked products currently in the active batch (ONLY 15 at a time)
  const unrankedInCurrentBatch = products.filter(
    (p) => currentBatchIds.includes(p.id) && (!userRanks[p.id] || userRanks[p.id] === 'unranked')
  );

  // Products in current batch that have been ranked into a tier
  const rankedInCurrentBatch = products.filter(
    (p) =>
      currentBatchIds.includes(p.id) &&
      (userRanks[p.id] === 'favorite' ||
        userRanks[p.id] === 'recommend' ||
        userRanks[p.id] === 'maybe' ||
        userRanks[p.id] === 'skip')
  );

  // Remaining products kept in the 'Queue' (Do not load until user finishes the current batch)
  const remainingQueue = products.filter(
    (p) =>
      !currentBatchIds.includes(p.id) &&
      !isProductInLibrary(p.id) &&
      (!userRanks[p.id] || userRanks[p.id] === 'unranked')
  );

  const batchTotal = Math.min(
    BATCH_SIZE,
    currentBatchIds.length || Math.min(BATCH_SIZE, allEligibleUnranked.length)
  );
  const rankedCountInBatch = rankedInCurrentBatch.length;
  const progressPercent = batchTotal > 0 ? (rankedCountInBatch / batchTotal) * 100 : 0;

  // Real-time batch completion trigger: once user ranks all 15 products (unranked area is empty), show Success Modal
  useEffect(() => {
    if (
      currentBatchIds.length > 0 &&
      unrankedInCurrentBatch.length === 0 &&
      rankedCountInBatch >= currentBatchIds.length &&
      !isBatchCompleteModalOpen
    ) {
      confetti({
        particleCount: 75,
        spread: 75,
        origin: { y: 0.6 },
        colors: ['#D4AF37', '#F3E5AB', '#FFFFFF', '#4ADE80'],
      });
      setIsBatchCompleteModalOpen(true);
    }
  }, [unrankedInCurrentBatch.length, rankedCountInBatch, currentBatchIds.length]);

  // Active Tiers: when isSessionIsolated is active, only show products in the current session/batch
  const favoriteProducts = products.filter(
    (p) =>
      userRanks[p.id] === 'favorite' &&
      (!isSessionIsolated || sessionRankedIds.includes(p.id) || currentBatchIds.includes(p.id))
  );
  const recommendProducts = products.filter(
    (p) =>
      userRanks[p.id] === 'recommend' &&
      (!isSessionIsolated || sessionRankedIds.includes(p.id) || currentBatchIds.includes(p.id))
  );
  const maybeProducts = products.filter(
    (p) =>
      userRanks[p.id] === 'maybe' &&
      (!isSessionIsolated || sessionRankedIds.includes(p.id) || currentBatchIds.includes(p.id))
  );
  const skipProducts = products.filter(
    (p) =>
      userRanks[p.id] === 'skip' &&
      (!isSessionIsolated || sessionRankedIds.includes(p.id) || currentBatchIds.includes(p.id))
  );

  // All tried/ranked products in the user's library
  const rankedLibraryProducts = products.filter((p) => {
    const s = userRanks[p.id];
    return s === 'favorite' || s === 'recommend' || s === 'maybe' || s === 'skip';
  });

  const totalRanked = rankedLibraryProducts.length;

  const swipeableProducts = unrankedInCurrentBatch;
  const currentProduct =
    swipeableProducts.length > 0
      ? swipeableProducts[currentSwipeIndex % swipeableProducts.length]
      : null;

  const handleUpdateRankWithSession = (productId: string, tier: ProductStatus) => {
    onUpdateRank(productId, tier);
    if (tier === 'unranked') {
      setSessionRankedIds((prev) => prev.filter((id) => id !== productId));
    } else {
      setSessionRankedIds((prev) => (prev.includes(productId) ? prev : [...prev, productId]));
    }
  };

  const handleSwipeAction = (tier: RankTier) => {
    if (!currentProduct) return;
    const prev = userRanks[currentProduct.id] || 'unranked';
    setHistory((prevH) => [...prevH, { productId: currentProduct.id, previousStatus: prev }]);
    handleUpdateRankWithSession(currentProduct.id, tier);

    if (swipeableProducts.length <= 1) {
      setCurrentSwipeIndex(0);
    } else {
      setCurrentSwipeIndex((prev) => prev % (swipeableProducts.length - 1));
    }
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    onUpdateRank(last.productId, last.previousStatus);
    setHistory((prev) => prev.slice(0, -1));
    setSessionRankedIds((prev) => prev.filter((id) => id !== last.productId));
    setIsBatchCompleteModalOpen(false);
    setCurrentSwipeIndex((prev) => Math.max(0, prev - 1));
  };

  const handleSaveToLibrary = () => {
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#D4AF37', '#F3E5AB', '#E2B56E', '#FFFFFF'],
    });
    try {
      localStorage.setItem('zawq_user_ranks', JSON.stringify(userRanks));
    } catch (e) {
      console.warn('Could not save user ranks', e);
    }
    setIsSuccessModalOpen(true);
  };

  // 'Start New Batch': Loads next 15 products from Queue, resets Progress Bar to 0/15, and closes Modal
  const handleStartNewBatch = () => {
    const queueProducts = products.filter(
      (p) =>
        !currentBatchIds.includes(p.id) &&
        !isProductInLibrary(p.id) &&
        (!userRanks[p.id] || userRanks[p.id] === 'unranked')
    );

    if (queueProducts.length === 0) {
      setAllProductsRankedEmptyState(true);
      setIsBatchCompleteModalOpen(false);
      return;
    }

    const nextBatch = queueProducts.slice(0, BATCH_SIZE).map((p) => p.id);
    setCurrentBatchIds(nextBatch);
    setSessionRankedIds([]);
    setIsSessionIsolated(true);
    setIsBatchCompleteModalOpen(false);
    setCurrentSwipeIndex(0);

    confetti({
      particleCount: 45,
      spread: 60,
      origin: { y: 0.5 },
      colors: ['#D4AF37', '#4ADE80', '#F3E5AB'],
    });
  };

  // 'Rank More Products' flow from Post-Save Modal (fetches fresh from Firestore if needed)
  const handleRankMoreProducts = async () => {
    setIsFetchingMore(true);
    setAllProductsRankedEmptyState(false);
    try {
      let freshProducts: Product[] = [];
      if (onRefreshProducts) {
        freshProducts = await onRefreshProducts();
      } else {
        freshProducts = await fetchProductsFromFirestore();
        if (freshProducts && freshProducts.length > 0) {
          zawqStore.syncProducts(freshProducts);
        }
      }

      const activeProductList = freshProducts && freshProducts.length > 0 ? freshProducts : products;
      const remainingUnranked = activeProductList.filter(
        (p) => !isProductInLibrary(p.id) && (!userRanks[p.id] || userRanks[p.id] === 'unranked')
      );

      if (remainingUnranked.length === 0) {
        setAllProductsRankedEmptyState(true);
        setIsFetchingMore(false);
        return;
      }

      const nextBatch = remainingUnranked.slice(0, BATCH_SIZE).map((p) => p.id);
      setCurrentBatchIds(nextBatch);
      setSessionRankedIds([]);
      setIsSessionIsolated(true);
      setIsSuccessModalOpen(false);
      setIsBatchCompleteModalOpen(false);
      setCurrentSwipeIndex(0);

      confetti({
        particleCount: 45,
        spread: 60,
        origin: { y: 0.5 },
        colors: ['#D4AF37', '#4ADE80', '#F3E5AB'],
      });
    } catch (err) {
      console.warn('Error fetching fresh products:', err);
      handleStartNewBatch();
    } finally {
      setIsFetchingMore(false);
    }
  };

  const handleReRankFromLibrary = (productId: string) => {
    onUpdateRank(productId, 'unranked');
    setIsReRankModalOpen(false);
  };

  // HTML5 Native Drag & Drop Handlers
  const handleDragStart = (e: React.DragEvent, productId: string) => {
    setDraggedProductId(productId);
    e.dataTransfer.setData('text/plain', productId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, tier: ProductStatus) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (activeDropZone !== tier) {
      setActiveDropZone(tier);
    }
  };

  const handleDragLeave = (e: React.DragEvent, tier: ProductStatus) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    if (activeDropZone === tier) {
      setActiveDropZone(null);
    }
  };

  const handleDropOnTier = (e: React.DragEvent, tier: ProductStatus) => {
    e.preventDefault();
    const productId = e.dataTransfer.getData('text/plain') || draggedProductId;
    if (productId) {
      handleUpdateRankWithSession(productId, tier);
      if (tier === 'favorite') {
        confetti({
          particleCount: 35,
          spread: 50,
          origin: { y: 0.5 },
          colors: ['#D4AF37', '#FF6B6B', '#F3E5AB'],
        });
      }
    }
    setDraggedProductId(null);
    setActiveDropZone(null);
  };

  return (
    <div id="rank-board-container" className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 animate-in fade-in duration-300">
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

      {/* 2. REAL-TIME 15-PRODUCT BATCH PROGRESS BAR (TOP OF SCREEN) */}
      <div className="w-full mb-4 p-3.5 sm:p-4 rounded-2xl bg-[#080E21]/90 border border-slate-800/80 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D4AF37] animate-pulse" />
            <span className="text-xs sm:text-sm font-bold tracking-wide text-white font-mono">
              {language === 'ar' ? 'تم التقييم:' : 'Ranked:'}{' '}
              <span className="text-[#D4AF37] text-sm sm:text-base font-extrabold tabular-nums">
                {rankedCountInBatch} / {batchTotal}
              </span>
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30 font-medium font-mono">
              {Math.round(progressPercent)}%
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
            <span className="flex items-center gap-1.5 font-arabic">
              <span className="text-slate-500 font-sans">
                {language === 'ar' ? 'في قائمة الانتظار:' : 'Queue:'}
              </span>
              <span className="font-bold text-slate-200 tabular-nums">
                {remainingQueue.length} {language === 'ar' ? 'منتج' : 'products'}
              </span>
            </span>
            <span className="text-[10px] text-slate-500 hidden sm:inline font-arabic">
              {language === 'ar' ? '(تُحمّل بعد إنهاء الدفعة الحالية)' : '(loads after current batch)'}
            </span>
          </div>
        </div>

        {/* Real-time Progress Bar Track */}
        <div className="w-full h-2.5 sm:h-3 rounded-full bg-slate-900/90 border border-slate-700/60 overflow-hidden p-0.5">
          <div
            className="h-full bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#C79448] rounded-full transition-all duration-300 shadow-[0_0_12px_rgba(212,175,55,0.4)]"
            style={{ width: `${Math.min(100, Math.max(progressPercent > 0 ? 3 : 0, progressPercent))}%` }}
          />
        </div>
      </div>

      {/* ========================================================
          TWO-COLUMN MANUAL RANK BOARD (15 PRODUCTS PER BATCH)
          Left: The 4 Tiers (id="rank-board-capture" for clean image capture)
          Right: Fixed vertical sidebar for ONLY 15 unranked products (Queue waiting)
          Mobile: Sticky bottom bar for unranked products.
         ======================================================== */}
      {mode === 'manual' && (
        <div className="relative pb-24 md:pb-16">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN: THE 4 TIERS (id="rank-board-capture" captures ONLY the 4 tiers + products) */}
            <div
              id="rank-board-capture"
              className="md:col-span-8 flex flex-col gap-3 p-3 sm:p-5 rounded-3xl bg-[#080E21]/80 border border-slate-800/80"
            >
              {/* Tier 1: Favorite */}
              <div
                onDragOver={(e) => handleDragOver(e, 'favorite')}
                onDragLeave={(e) => handleDragLeave(e, 'favorite')}
                onDrop={(e) => handleDropOnTier(e, 'favorite')}
                className={`rounded-2xl p-3 border-2 border-dashed transition-all duration-200 min-h-[96px] flex flex-col justify-between relative ${
                  activeDropZone === 'favorite'
                    ? 'ring-2 ring-[#D4AF37] ring-offset-2 scale-[1.01] bg-[#D4AF37]/20 border-[#D4AF37]'
                    : isDark
                    ? 'bg-[#1C2541]/80 border-[#D4AF37]/60 hover:border-[#D4AF37]'
                    : 'bg-white border-[#D4AF37]/50 hover:border-[#D4AF37] shadow-sm'
                }`}
              >
                {activeDropZone === 'favorite' && (
                  <div className="absolute inset-0 bg-[#D4AF37]/10 backdrop-blur-[1px] rounded-2xl flex items-center justify-center pointer-events-none z-10 animate-pulse">
                    <span className="px-3 py-1 rounded-full bg-[#D4AF37] text-slate-950 font-bold text-xs shadow-md font-arabic">
                      {language === 'ar' ? 'أفلتي هنا للتعيين في المفضل ❤️' : 'Drop to rank as Favorite ❤️'}
                    </span>
                  </div>
                )}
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
                  {favoriteProducts.map((p) => {
                    const isBeingDragged = draggedProductId === p.id;
                    return (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, p.id)}
                        onDragEnd={() => {
                          setDraggedProductId(null);
                          setActiveDropZone(null);
                        }}
                        onClick={() => onOpenProductDetail(p)}
                        className={`group relative flex items-center gap-2 px-2.5 py-1.5 rounded-xl border cursor-grab active:cursor-grabbing hover:scale-105 transition-all ${
                          isBeingDragged ? 'opacity-40 border-dashed border-[#D4AF37]' : ''
                        } ${
                          isDark
                            ? 'bg-[#0A1128] border-[#D4AF37]/40 hover:border-[#D4AF37]'
                            : 'bg-[#F5F5F0] border-[#E5E5DF] hover:border-[#D4AF37] shadow-sm'
                        }`}
                        title="Drag to another tier or back to unranked"
                      >
                        <GripVertical className="w-3 h-3 text-slate-500 group-hover:text-[#D4AF37] shrink-0" />
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-7 h-7 rounded-lg object-cover"
                          referrerPolicy="no-referrer"
                        />
                        <div className="text-left">
                          <p className="text-[11px] font-bold line-clamp-1 max-w-[110px]">{p.name}</p>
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
                    );
                  })}
                  {favoriteProducts.length === 0 && (
                    <p className="text-xs text-slate-400 italic">
                      {language === 'ar' ? 'اسحبي المنتجات المفضلة هنا' : 'Drag and drop your holy grail favorites here'}
                    </p>
                  )}
                </div>
              </div>

              {/* Tier 2: Recommend */}
              <div
                onDragOver={(e) => handleDragOver(e, 'recommend')}
                onDragLeave={(e) => handleDragLeave(e, 'recommend')}
                onDrop={(e) => handleDropOnTier(e, 'recommend')}
                className={`rounded-2xl p-3 border-2 border-dashed transition-all duration-200 min-h-[96px] flex flex-col justify-between relative ${
                  activeDropZone === 'recommend'
                    ? 'ring-2 ring-sky-400 ring-offset-2 scale-[1.01] bg-sky-500/20 border-sky-400'
                    : isDark
                    ? 'bg-[#1C2541]/80 border-sky-500/50 hover:border-sky-400'
                    : 'bg-white border-sky-500/40 hover:border-sky-400 shadow-sm'
                }`}
              >
                {activeDropZone === 'recommend' && (
                  <div className="absolute inset-0 bg-sky-500/10 backdrop-blur-[1px] rounded-2xl flex items-center justify-center pointer-events-none z-10 animate-pulse">
                    <span className="px-3 py-1 rounded-full bg-sky-500 text-white font-bold text-xs shadow-md font-arabic">
                      {language === 'ar' ? 'أفلتي هنا للتعيين في أوصي به 👍' : 'Drop to rank as Recommend 👍'}
                    </span>
                  </div>
                )}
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
                  {recommendProducts.map((p) => {
                    const isBeingDragged = draggedProductId === p.id;
                    return (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, p.id)}
                        onDragEnd={() => {
                          setDraggedProductId(null);
                          setActiveDropZone(null);
                        }}
                        onClick={() => onOpenProductDetail(p)}
                        className={`group relative flex items-center gap-2 px-2.5 py-1.5 rounded-xl border cursor-grab active:cursor-grabbing hover:scale-105 transition-all ${
                          isBeingDragged ? 'opacity-40 border-dashed border-sky-400' : ''
                        } ${
                          isDark
                            ? 'bg-[#0A1128] border-sky-500/40 hover:border-sky-400'
                            : 'bg-[#F5F5F0] border-[#E5E5DF] hover:border-sky-400 shadow-sm'
                        }`}
                        title="Drag to another tier or back to unranked"
                      >
                        <GripVertical className="w-3 h-3 text-slate-500 group-hover:text-sky-400 shrink-0" />
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-7 h-7 rounded-lg object-cover"
                          referrerPolicy="no-referrer"
                        />
                        <div className="text-left">
                          <p className="text-[11px] font-bold line-clamp-1 max-w-[110px]">{p.name}</p>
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
                    );
                  })}
                  {recommendProducts.length === 0 && (
                    <p className="text-xs text-slate-400 italic">
                      {language === 'ar' ? 'منتجات ممتازة ترغبين في تزكيتها' : 'Drag and drop great products you recommend'}
                    </p>
                  )}
                </div>
              </div>

              {/* Tier 3: Maybe */}
              <div
                onDragOver={(e) => handleDragOver(e, 'maybe')}
                onDragLeave={(e) => handleDragLeave(e, 'maybe')}
                onDrop={(e) => handleDropOnTier(e, 'maybe')}
                className={`rounded-2xl p-3 border-2 border-dashed transition-all duration-200 min-h-[96px] flex flex-col justify-between relative ${
                  activeDropZone === 'maybe'
                    ? 'ring-2 ring-slate-400 ring-offset-2 scale-[1.01] bg-slate-500/20 border-slate-300'
                    : isDark
                    ? 'bg-[#1C2541]/80 border-slate-600/60 hover:border-slate-500'
                    : 'bg-white border-slate-400/50 hover:border-slate-500 shadow-sm'
                }`}
              >
                {activeDropZone === 'maybe' && (
                  <div className="absolute inset-0 bg-slate-500/10 backdrop-blur-[1px] rounded-2xl flex items-center justify-center pointer-events-none z-10 animate-pulse">
                    <span className="px-3 py-1 rounded-full bg-slate-600 text-white font-bold text-xs shadow-md font-arabic">
                      {language === 'ar' ? 'أفلتي هنا للتعيين في ممكن 🤔' : 'Drop to rank as Maybe 🤔'}
                    </span>
                  </div>
                )}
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
                  {maybeProducts.map((p) => {
                    const isBeingDragged = draggedProductId === p.id;
                    return (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, p.id)}
                        onDragEnd={() => {
                          setDraggedProductId(null);
                          setActiveDropZone(null);
                        }}
                        onClick={() => onOpenProductDetail(p)}
                        className={`group relative flex items-center gap-2 px-2.5 py-1.5 rounded-xl border cursor-grab active:cursor-grabbing hover:scale-105 transition-all ${
                          isBeingDragged ? 'opacity-40 border-dashed border-slate-400' : ''
                        } ${
                          isDark
                            ? 'bg-[#0A1128] border-slate-700 hover:border-slate-500'
                            : 'bg-[#F5F5F0] border-[#E5E5DF] hover:border-slate-400 shadow-sm'
                        }`}
                        title="Drag to another tier or back to unranked"
                      >
                        <GripVertical className="w-3 h-3 text-slate-500 group-hover:text-slate-300 shrink-0" />
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-7 h-7 rounded-lg object-cover"
                          referrerPolicy="no-referrer"
                        />
                        <div className="text-left">
                          <p className="text-[11px] font-bold line-clamp-1 max-w-[110px]">{p.name}</p>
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
                    );
                  })}
                  {maybeProducts.length === 0 && (
                    <p className="text-xs text-slate-400 italic">
                      {language === 'ar' ? 'منتجات عادية أو بانتظار الحكم' : 'Drag neutral products or pending judgment here'}
                    </p>
                  )}
                </div>
              </div>

              {/* Tier 4: Skip */}
              <div
                onDragOver={(e) => handleDragOver(e, 'skip')}
                onDragLeave={(e) => handleDragLeave(e, 'skip')}
                onDrop={(e) => handleDropOnTier(e, 'skip')}
                className={`rounded-2xl p-3 border-2 border-dashed transition-all duration-200 min-h-[96px] flex flex-col justify-between relative ${
                  activeDropZone === 'skip'
                    ? 'ring-2 ring-rose-500 ring-offset-2 scale-[1.01] bg-rose-500/20 border-rose-500'
                    : isDark
                    ? 'bg-[#1C2541]/80 border-rose-800/60 hover:border-rose-600'
                    : 'bg-white border-rose-400/50 hover:border-rose-600 shadow-sm'
                }`}
              >
                {activeDropZone === 'skip' && (
                  <div className="absolute inset-0 bg-rose-500/10 backdrop-blur-[1px] rounded-2xl flex items-center justify-center pointer-events-none z-10 animate-pulse">
                    <span className="px-3 py-1 rounded-full bg-rose-600 text-white font-bold text-xs shadow-md font-arabic">
                      {language === 'ar' ? 'أفلتي هنا للتعيين في تخطي ❌' : 'Drop to rank as Skip ❌'}
                    </span>
                  </div>
                )}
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
                  {skipProducts.map((p) => {
                    const isBeingDragged = draggedProductId === p.id;
                    return (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, p.id)}
                        onDragEnd={() => {
                          setDraggedProductId(null);
                          setActiveDropZone(null);
                        }}
                        onClick={() => onOpenProductDetail(p)}
                        className={`group relative flex items-center gap-2 px-2.5 py-1.5 rounded-xl border cursor-grab active:cursor-grabbing hover:scale-105 transition-all ${
                          isBeingDragged ? 'opacity-40 border-dashed border-rose-500' : ''
                        } ${
                          isDark
                            ? 'bg-[#0A1128] border-rose-900/60 hover:border-rose-600'
                            : 'bg-[#F5F5F0] border-[#E5E5DF] hover:border-rose-600 shadow-sm'
                        }`}
                        title="Drag to another tier or back to unranked"
                      >
                        <GripVertical className="w-3 h-3 text-slate-500 group-hover:text-rose-400 shrink-0" />
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-7 h-7 rounded-lg object-cover"
                          referrerPolicy="no-referrer"
                        />
                        <div className="text-left">
                          <p className="text-[11px] font-bold line-clamp-1 max-w-[110px]">{p.name}</p>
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
                    );
                  })}
                  {skipProducts.length === 0 && (
                    <p className="text-xs text-slate-400 italic">
                      {language === 'ar' ? 'منتجات سببت تحسساً أو لا تناسبك' : 'Drag products to pass on here'}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: DESKTOP FIXED/STICKY VERTICAL SIDEBAR FOR UNRANKED PRODUCTS (4 cols) */}
            <div className="hidden md:block md:col-span-4 sticky top-24">
              <div
                onDragOver={(e) => handleDragOver(e, 'unranked')}
                onDragLeave={(e) => handleDragLeave(e, 'unranked')}
                onDrop={(e) => handleDropOnTier(e, 'unranked')}
                className={`p-4 rounded-2xl border shadow-lg max-h-[calc(100vh-140px)] flex flex-col transition-all duration-200 relative ${
                  activeDropZone === 'unranked'
                    ? 'ring-2 ring-[#D4AF37] ring-offset-2 bg-[#D4AF37]/10 border-dashed border-[#D4AF37]'
                    : isDark
                    ? 'bg-[#1C2541] border-slate-700/80 shadow-black/30'
                    : 'bg-white border-[#E5E5DF] shadow-[0_4px_25px_rgba(10,17,40,0.06)]'
                }`}
              >
                {activeDropZone === 'unranked' && (
                  <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-[1px] rounded-2xl flex items-center justify-center pointer-events-none z-10 animate-pulse">
                    <span className="px-3 py-1 rounded-full bg-slate-200 text-slate-950 font-bold text-xs shadow-md font-arabic">
                      {language === 'ar' ? 'أفلتي هنا لإلغاء التقييم والرجوع للقائمة' : 'Drop to reset to Unranked'}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between pb-3 border-b border-slate-700/40 mb-3 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#D4AF37] animate-pulse" />
                    <h3 className="text-xs font-bold uppercase tracking-wider font-arabic">
                      {language === 'ar' ? 'بانتظار التقييم (١٥ بالدفعة)' : 'Unranked (15 in Batch)'}
                    </h3>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] font-mono font-bold">
                      {unrankedInCurrentBatch.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {rankedLibraryProducts.length > 0 && (
                      <button
                        onClick={() => setIsReRankModalOpen(true)}
                        className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-[#D4AF37]/15 hover:bg-[#D4AF37] hover:text-slate-950 text-[#D4AF37] border border-[#D4AF37]/40 transition-all cursor-pointer font-arabic"
                        title={language === 'ar' ? 'إعادة تقييم منتج من مكتبتي' : 'Add from Library'}
                      >
                        {language === 'ar' ? 'من مكتبتي' : 'Add from Library'}
                      </button>
                    )}
                    <button
                      onClick={onOpenSourcesModal}
                      className="p-1 rounded-lg text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors cursor-pointer"
                      title="Add from Sources"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-slate-400 mb-2 shrink-0">
                  {language === 'ar'
                    ? 'اسحبي مباشرةً إلى أي خانة على اليسار بحرية (١٥ منتجاً بالدفعة، والباقي في قائمة الانتظار)'
                    : 'Drag & drop to any tier on the left. 15 products per batch, remaining in queue.'}
                </p>

                {/* Vertical Scrollable Unranked Thumbnails List (Max 15) */}
                <div className="overflow-y-auto space-y-2 pr-1 flex-1">
                  {unrankedInCurrentBatch.map((p) => {
                    const isBeingDragged = draggedProductId === p.id;
                    return (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, p.id)}
                        onDragEnd={() => {
                          setDraggedProductId(null);
                          setActiveDropZone(null);
                        }}
                        onClick={() => onOpenProductDetail(p)}
                        className={`group flex items-center justify-between p-2 rounded-xl border cursor-grab active:cursor-grabbing hover:scale-[1.02] transition-all ${
                          isBeingDragged ? 'opacity-40 border-dashed border-[#D4AF37]' : ''
                        } ${
                          isDark
                            ? 'bg-[#0A1128] hover:bg-[#121c35] border-slate-700 hover:border-[#D4AF37]'
                            : 'bg-[#F5F5F0] hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-xs'
                        }`}
                        title="Drag to a tier on the left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <GripVertical className="w-3.5 h-3.5 text-slate-500 group-hover:text-[#D4AF37] shrink-0" />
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
                              handleUpdateRankWithSession(p.id, 'favorite');
                            }}
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/30 text-rose-500"
                            title="Move to Favorite"
                          >
                            <Heart className="w-3.5 h-3.5 fill-rose-500" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUpdateRankWithSession(p.id, 'recommend');
                            }}
                            className="p-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/30 text-sky-400"
                            title="Move to Recommend"
                          >
                            <ThumbsUp className="w-3.5 h-3.5 fill-sky-400" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* Queue Status / Batch Transition */}
                  {unrankedInCurrentBatch.length === 0 && (
                    <div className="py-8 px-3 text-center">
                      <CheckCircle2 className="w-8 h-8 text-[#D4AF37] mx-auto mb-2" />
                      <p className="text-xs font-bold text-slate-200 mb-1 font-arabic">
                        {language === 'ar' ? 'أنهيتِ تقييم الـ 15 منتجاً الحالية!' : 'Current 15-product batch completed!'}
                      </p>
                      {remainingQueue.length > 0 ? (
                        <button
                          onClick={handleStartNewBatch}
                          className="w-full mt-3 py-2 px-3 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 hover:bg-[#D4AF37]/30 text-[#D4AF37] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer font-arabic shadow-sm"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>
                            {language === 'ar'
                              ? `بدء الدفعة التالية (${Math.min(BATCH_SIZE, remainingQueue.length)} من ${remainingQueue.length} بالانتظار)`
                              : `Start Next Batch (${Math.min(BATCH_SIZE, remainingQueue.length)} of ${remainingQueue.length} queued)`}
                          </span>
                        </button>
                      ) : (
                        <p className="text-[11px] text-slate-400 mt-1 font-arabic">
                          {language === 'ar'
                            ? 'لقد قمتِ بتقييم جميع المنتجات المتاحة! تفقد اللوحة لاحقاً لمتابعة أحدث الصيحات.'
                            : 'You have ranked all available products! Check back later for new trends.'}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Queue Indicator Banner */}
                  {remainingQueue.length > 0 && unrankedInCurrentBatch.length > 0 && (
                    <div className="mt-2.5 p-2 rounded-xl bg-slate-800/40 border border-slate-700/50 text-[10px] text-slate-400 text-center font-mono">
                      <span>
                        {language === 'ar' ? 'في قائمة الانتظار:' : 'Waiting in Queue:'}{' '}
                        <span className="text-[#D4AF37] font-bold">{remainingQueue.length}</span>{' '}
                        {language === 'ar' ? 'منتج للدفعة القادمة' : 'products for next batch'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* MOBILE: STICKY BOTTOM BAR FOR UNRANKED PRODUCTS (Capped at 15 per session) */}
          <div
            onDragOver={(e) => handleDragOver(e, 'unranked')}
            onDragLeave={(e) => handleDragLeave(e, 'unranked')}
            onDrop={(e) => handleDropOnTier(e, 'unranked')}
            className={`md:hidden fixed bottom-14 left-0 right-0 z-30 p-2.5 border-t shadow-2xl backdrop-blur-md transition-colors ${
              activeDropZone === 'unranked'
                ? 'bg-[#D4AF37]/20 border-[#D4AF37]'
                : isDark
                ? 'bg-[#0A1128]/95 border-slate-800'
                : 'bg-white/95 border-[#E5E5DF]'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5 px-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1 font-arabic">
                <GripVertical className="w-3 h-3 text-[#D4AF37]" />
                {language === 'ar' ? 'اسحبي لترتيب الخانات' : 'Drag cards to tiers'}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-[#D4AF37] font-bold font-mono">
                  {unrankedInCurrentBatch.length} left
                </span>
                {remainingQueue.length > 0 && (
                  <span className="text-[10px] px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 font-mono">
                    +{remainingQueue.length} {language === 'ar' ? 'في الانتظار' : 'in queue'}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {unrankedInCurrentBatch.map((p) => (
                <div
                  key={p.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, p.id)}
                  onDragEnd={() => {
                    setDraggedProductId(null);
                    setActiveDropZone(null);
                  }}
                  onClick={() => onOpenProductDetail(p)}
                  className="flex items-center gap-1.5 p-1.5 rounded-xl bg-[#1C2541] border border-slate-700 shrink-0 cursor-grab active:cursor-grabbing"
                >
                  <GripVertical className="w-3 h-3 text-slate-500" />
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
                      handleUpdateRankWithSession(p.id, 'favorite');
                    }}
                    className="p-1 text-rose-500"
                  >
                    <Heart className="w-3 h-3 fill-rose-500" />
                  </button>
                </div>
              ))}
              <button
                onClick={onOpenSourcesModal}
                className="w-8 h-8 rounded-xl border border-dashed border-slate-600 flex items-center justify-center text-[#D4AF37] shrink-0 cursor-pointer"
                title="Add products"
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

      {/* MODE 2: QUICK SWIPE - MATCHING 6_d35dd700.png WITH 15-PRODUCT SESSION LIMIT */}
      {mode === 'swipe' && (
        <div className="flex flex-col items-center justify-center min-h-[calc(100vh-220px)] px-2 sm:px-4 py-2 select-none relative">
          {/* Top Segmented Progress Bar (Resets after every 15 products) */}
          <div className="w-full max-w-[340px] sm:max-w-[440px] flex items-center justify-between mb-4 sm:mb-6 px-3">
            <div className="flex items-center gap-2 flex-1 mr-4">
              {/* Segmented gold pill indicator on left */}
              <div className="w-6 h-2 rounded-full border border-[#D4AF37] bg-[#D4AF37]/40 shrink-0" />
              {/* Progress track */}
              <div className="flex-1 h-1.5 bg-slate-800/80 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] transition-all duration-300 rounded-full"
                  style={{
                    width: `${Math.min(100, Math.max(5, progressPercent))}%`,
                  }}
                />
              </div>
            </div>
            {/* Number counter like 5/15 */}
            <span className="text-xs font-mono font-bold text-slate-300 tracking-wider shrink-0">
              {rankedCountInBatch}/{batchTotal}
            </span>
          </div>

          {/* If Batch is completed (15 products ranked in this batch), show Batch Complete Screen */}
          {unrankedInCurrentBatch.length === 0 && currentBatchIds.length > 0 ? (
            <div className="w-full max-w-md mx-auto p-6 sm:p-8 rounded-3xl border border-[#D4AF37]/50 bg-[#0B132B]/95 text-center shadow-2xl animate-in zoom-in-95 duration-300">
              <div className="w-16 h-16 rounded-full bg-[#D4AF37]/20 border-2 border-[#D4AF37] flex items-center justify-center mx-auto mb-4 text-[#D4AF37]">
                <Sparkles className="w-8 h-8 animate-pulse" />
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/40 mb-3 inline-block font-arabic">
                {language === 'ar' ? 'اكتملت الدفعة (١٥/١٥)' : 'Batch Complete (15/15)'}
              </span>
              <h3 className="text-lg sm:text-xl font-bold font-serif-brand text-white mb-2">
                Awesome! You ranked 15 products.
              </h3>
              <p className="text-xs text-slate-300 mb-6 leading-relaxed font-arabic">
                {language === 'ar'
                  ? 'رائع! لقد قيّمتِ 15 منتجاً بنجاح. شاركي لوحتكِ كصورة مميزة أو ابدئي دفعة جديدة من قائمة الانتظار.'
                  : 'Awesome! You ranked 15 products. Share your ranking or start a new batch from the queue.'}
              </p>

              <div className="flex flex-col gap-2.5">
                <button
                  onClick={() => {
                    onOpenShareModal();
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs sm:text-sm shadow-xl hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic flex items-center justify-center gap-2"
                >
                  <Share2 className="w-4 h-4 fill-slate-950 text-slate-950" />
                  <span>{language === 'ar' ? 'مشاركة تقييمي (Share My Ranking)' : 'Share My Ranking'}</span>
                </button>

                {remainingQueue.length > 0 ? (
                  <button
                    onClick={handleStartNewBatch}
                    className="w-full py-2.5 px-4 rounded-xl border border-slate-700 hover:border-[#D4AF37] text-slate-200 text-xs font-semibold hover:bg-white/5 transition-all cursor-pointer font-arabic flex items-center justify-center gap-2"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{language === 'ar' ? 'بدء دفعة جديدة (15 منتج)' : 'Start New Batch (15 Products)'}</span>
                  </button>
                ) : (
                  <button
                    onClick={handleSaveToLibrary}
                    className="w-full py-2.5 px-4 rounded-xl border border-slate-700 hover:border-[#D4AF37] text-slate-200 text-xs font-semibold hover:bg-white/5 transition-all cursor-pointer font-arabic flex items-center justify-center gap-2"
                  >
                    <Bookmark className="w-4 h-4 text-[#D4AF37]" />
                    <span>{language === 'ar' ? 'حفظ في مكتبتي' : 'Save to Library'}</span>
                  </button>
                )}

                <button
                  onClick={onNavigateToLibrary}
                  className="w-full py-2 px-4 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer font-arabic"
                >
                  {language === 'ar' ? 'الانتقال إلى مكتبتي' : 'Go to Library'}
                </button>
              </div>
            </div>
          ) : (
            /* Central Horizontal Arena: Left Wing (Skip) | Card Frame | Right Wing (Favorite) */
            <div className="relative flex items-center justify-center my-auto w-full max-w-xl">
              {/* LEFT WING: SKIP (Matching 6_d35dd700.png: Red glowing arc + arrow '<' + circle 'X' + 'Skip' text) */}
              <div className="absolute left-0 sm:left-4 md:left-8 top-1/2 -translate-y-1/2 z-20 flex items-center gap-1.5 sm:gap-2">
                <div className="relative flex flex-col items-center">
                  {/* Red Circular Glow Arc / Aura */}
                  <div className="absolute -inset-2.5 sm:-inset-3.5 rounded-full border border-red-500/30 bg-gradient-to-r from-red-600/15 to-transparent pointer-events-none" />
                  <button
                    onClick={() => handleSwipeAction('skip')}
                    className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full border border-red-500/70 bg-[#1A0A10]/90 hover:bg-red-950 text-rose-400 flex items-center justify-center shadow-xl shadow-red-950/60 transition-all hover:scale-110 active:scale-95 cursor-pointer"
                    title="Skip"
                  >
                    <X className="w-5 h-5 stroke-[2.5]" />
                  </button>
                  <span className="text-[11px] font-bold text-rose-300 font-arabic mt-1.5 tracking-wide">
                    {language === 'ar' ? 'تخطي' : 'Skip'}
                  </span>
                </div>

                {/* Directional arrow '<' pointing toward skip */}
                <ChevronLeft className="w-5 h-5 text-[#D4AF37]/80 hidden xs:block" />
              </div>

              {/* RIGHT WING: FAVORITE (Matching 6_d35dd700.png: arrow '>' + Gold glowing arc + circle heart + 'Favorite' text) */}
              <div className="absolute right-0 sm:right-4 md:right-8 top-1/2 -translate-y-1/2 z-20 flex items-center gap-1.5 sm:gap-2">
                {/* Directional arrow '>' pointing toward favorite */}
                <ChevronRight className="w-5 h-5 text-[#D4AF37]/80 hidden xs:block" />

                <div className="relative flex flex-col items-center">
                  {/* Gold Circular Glow Arc / Aura */}
                  <div className="absolute -inset-2.5 sm:-inset-3.5 rounded-full border border-amber-500/30 bg-gradient-to-l from-amber-500/15 to-transparent pointer-events-none" />
                  <button
                    onClick={() => handleSwipeAction('favorite')}
                    className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 border-[#D4AF37] bg-[#1A1408]/90 hover:bg-amber-950 text-[#D4AF37] flex items-center justify-center shadow-xl shadow-amber-950/60 transition-all hover:scale-110 active:scale-95 cursor-pointer"
                    title="Favorite"
                  >
                    <Heart className="w-5 h-5 text-[#D4AF37] stroke-[2]" />
                  </button>
                  <span className="text-[11px] font-bold text-[#D4AF37] font-arabic mt-1.5 tracking-wide">
                    {language === 'ar' ? 'مفضل' : 'Favorite'}
                  </span>
                </div>
              </div>

              {/* CENTER CARD (Matching 6_d35dd700.png compact cohesive card with centered text and 8-12px gap) */}
              <div className="relative w-[240px] xs:w-[255px] sm:w-[270px] h-[330px] sm:h-[345px] flex items-center justify-center mx-auto">
                {/* TOP: RECOMMEND PILL (Matching 6_d35dd700.png) */}
                <div className="absolute -top-6 left-1/2 -translate-x-1/2 z-20">
                  <button
                    onClick={() => handleSwipeAction('recommend')}
                    className="px-5 py-1.5 rounded-2xl bg-[#142344]/95 hover:bg-[#1a2d56] border border-slate-600/70 text-slate-200 text-xs font-semibold shadow-xl flex flex-col items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95 whitespace-nowrap font-arabic"
                  >
                    <ArrowUp className="w-3.5 h-3.5 text-slate-300 mb-0.5" />
                    <span>{language === 'ar' ? 'أوصي به' : 'Recommend'}</span>
                  </button>
                </div>

                {/* BOTTOM: MAYBE PILL (Matching 6_d35dd700.png) */}
                <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 z-20">
                  <button
                    onClick={() => handleSwipeAction('maybe')}
                    className="px-5 py-1.5 rounded-full bg-[#142344]/95 hover:bg-[#1a2d56] border border-slate-600/70 text-slate-200 text-xs font-semibold shadow-xl flex items-center gap-2 cursor-pointer transition-all hover:scale-105 active:scale-95 whitespace-nowrap font-arabic"
                  >
                    <Circle className="w-3.5 h-3.5 text-slate-300" />
                    <span>{language === 'ar' ? 'ممكن' : 'Maybe'}</span>
                  </button>
                </div>

                {/* Translucent Glass Outer Container */}
                <div className="w-full h-full rounded-[24px] border border-slate-700/60 bg-[#0B132B]/80 backdrop-blur-md shadow-2xl p-2 sm:p-2.5 flex flex-col justify-center">
                  {currentProduct ? (
                    <div
                      onClick={() => onOpenProductDetail(currentProduct)}
                      className="w-full h-full rounded-2xl border border-[#D4AF37]/50 bg-[#070D1E] overflow-hidden flex flex-col items-center justify-center p-2 sm:p-2.5 cursor-pointer group transition-all"
                    >
                      {/* Cinematic Product Photo Area */}
                      <div className="relative w-full h-[195px] sm:h-[210px] bg-gradient-to-b from-[#0e172e] via-[#091024] to-[#050917] rounded-xl overflow-hidden flex items-center justify-center p-2 mb-2">
                        <img
                          src={currentProduct.imageUrl}
                          alt={currentProduct.name}
                          className="w-full h-full object-contain filter brightness-95 group-hover:scale-105 transition-transform duration-500"
                          referrerPolicy="no-referrer"
                        />
                        {/* Rating Badge on top right */}
                        <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-slate-950/85 border border-[#D4AF37]/50 text-[#D4AF37] text-[11px] font-bold flex items-center gap-1 shadow-md">
                          <span>★</span>
                          <span className="font-mono tabular-nums">{currentProduct.rating.toFixed(1)}</span>
                          <span className="text-[9px] text-slate-400">({currentProduct.reviewsCount})</span>
                        </div>
                      </div>

                      {/* Lower Info Text Area */}
                      <div className="w-full text-center px-1 flex flex-col items-center justify-center space-y-0.5 leading-snug">
                        <h4 className="text-xs sm:text-sm font-bold text-white tracking-wide truncate max-w-full">
                          {currentProduct.brand}
                        </h4>
                        <p className="text-xs text-slate-200 truncate max-w-full font-medium font-arabic">
                          {language === 'ar' && currentProduct.nameAr ? currentProduct.nameAr : currentProduct.name}
                        </p>
                        <p className="text-[10px] text-slate-400 truncate max-w-full">
                          {currentProduct.category} · {currentProduct.priceEgp} EGP
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="w-full h-full rounded-2xl border border-slate-800 bg-[#070D1E] flex flex-col items-center justify-center p-4 text-center">
                      <CheckCircle2 className="w-9 h-9 text-[#D4AF37] mb-2" />
                      <h4 className="text-sm font-bold text-white mb-1 font-arabic">
                        {language === 'ar'
                          ? 'لقد قمتِ بتقييم جميع المنتجات المتاحة!'
                          : 'You have ranked all available products!'}
                      </h4>
                      <p className="text-xs text-slate-400 mb-2 font-arabic">
                        {language === 'ar' ? 'احفظي اللوحة في مكتبتك أو اضغطي تقييم المزيد' : 'Save your board to library or rank more.'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Bottom Undo / Save Controls */}
          <div className="mt-8 flex items-center gap-3">
            <button
              onClick={handleUndo}
              disabled={history.length === 0}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-full border text-xs font-semibold transition-all cursor-pointer ${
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
              className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs sm:text-sm shadow-xl shadow-[#D4AF37]/25 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic"
            >
              <Bookmark className="w-4 h-4 fill-slate-950" />
              <span>{language === 'ar' ? 'حفظ في مكتبتي' : 'Save to Library'}</span>
            </button>
          </div>
        </div>
      )}

      {/* SUCCESS MODAL (Saved to Library with 'Rank More Products' Option) */}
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
            <p className="text-xs text-slate-400 mb-4 font-arabic">
              {language === 'ar'
                ? 'تم تحديث لوحة ذوق الخاصة بكِ ويمكنك متابعة تقييم منتجات جديدة أو مشاركتها الآن'
                : 'Your personalized skincare rank board has been updated.'}
            </p>

            {/* Empty State Banner if all available products have been ranked */}
            {allProductsRankedEmptyState && (
              <div className="p-3 mb-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs text-center font-arabic animate-in fade-in">
                <p className="font-semibold mb-0.5">
                  {language === 'ar'
                    ? 'لقد قمتِ بتقييم جميع المنتجات المتاحة! تفقد اللوحة لاحقاً لمتابعة أحدث الصيحات.'
                    : 'You have ranked all available products! Check back later for new trends.'}
                </p>
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              {/* 1. Rank More Products Button */}
              <button
                onClick={handleRankMoreProducts}
                disabled={isFetchingMore}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs shadow-md hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic disabled:opacity-50"
              >
                {isFetchingMore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                    <span>{language === 'ar' ? 'جاري جلب منتجات جديدة...' : 'Fetching new products...'}</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4 text-slate-950" />
                    <span>{language === 'ar' ? 'تقييم المزيد من المنتجات (١٥ منتج)' : 'Rank More Products (15 Items)'}</span>
                  </>
                )}
              </button>

              {/* 2. Share on Social Media */}
              <button
                onClick={() => {
                  setIsSuccessModalOpen(false);
                  onOpenShareModal();
                }}
                className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-[#10192d] border-[#D4AF37]/50 text-[#F5F5F0] hover:bg-[#152342]'
                    : 'bg-[#F5F5F0] border-[#E5E5DF] text-[#0A1128] hover:bg-white'
                }`}
              >
                <Share2 className="w-4 h-4 text-[#D4AF37]" />
                <span>{language === 'ar' ? 'مشاركة عبر وسائل التواصل' : 'Share on Social Media'}</span>
              </button>

              {/* 3. Go to Library */}
              <button
                onClick={() => {
                  setIsSuccessModalOpen(false);
                  onNavigateToLibrary();
                }}
                className={`w-full py-2.5 px-4 rounded-xl border border-slate-700/80 text-xs font-semibold hover:border-slate-500 transition-colors cursor-pointer font-arabic ${
                  isDark ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                {language === 'ar' ? 'الانتقال إلى مكتبتي' : 'Go to Library'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. BATCH COMPLETION SUCCESS MODAL (Automatic trigger upon completing 15/15 products) */}
      {isBatchCompleteModalOpen && (
        <div
          onClick={() => setIsBatchCompleteModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full max-w-sm rounded-3xl border shadow-2xl p-6 text-center ${
              isDark ? 'bg-[#0E162E] border-[#D4AF37]/50 text-[#F5F5F0]' : 'bg-white border-[#E5E5DF] text-[#0A1128]'
            }`}
          >
            <button
              onClick={() => setIsBatchCompleteModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[#D4AF37]/25 to-amber-500/20 border-2 border-[#D4AF37] flex items-center justify-center mx-auto mb-4 text-[#D4AF37] shadow-[0_0_24px_rgba(212,175,55,0.35)]">
              <Sparkles className="w-8 h-8 animate-pulse text-[#D4AF37]" />
            </div>

            <h3 className="text-lg sm:text-xl font-bold font-serif-brand mb-1 text-white">
              Awesome! You ranked 15 products.
            </h3>
            <p className="text-xs sm:text-sm font-semibold text-[#D4AF37] mb-2 font-arabic">
              {language === 'ar' ? 'رائع! لقد قيّمتِ 15 منتجاً.' : 'Batch Complete • 15 / 15 Ranked'}
            </p>

            <p className="text-xs text-slate-300 mb-5 leading-relaxed font-arabic">
              {language === 'ar'
                ? 'لقد أنهيتِ هذه الدفعة بنجاح! شاركي لوحتكِ المرتبة كصورة عالية الدقة أو ابدئي دفعة جديدة من 15 منتجاً من قائمة الانتظار.'
                : 'All 15 products have been categorized into your tiers. Share your ranking or start a new batch from the queue.'}
            </p>

            {/* Modal Buttons */}
            <div className="flex flex-col gap-3">
              {/* Gold Button: 'Share My Ranking' (Captures ONLY the Rank Board content: 4 tiers + products inside) */}
              <button
                onClick={() => {
                  setIsBatchCompleteModalOpen(false);
                  onOpenShareModal();
                }}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#C79448] text-slate-950 font-extrabold text-xs sm:text-sm shadow-xl shadow-[#D4AF37]/30 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic"
              >
                <Share2 className="w-4 h-4 fill-slate-950 text-slate-950" />
                <span>{language === 'ar' ? 'مشاركة تقييمي (Share My Ranking)' : 'Share My Ranking'}</span>
              </button>

              {/* Secondary Button: 'Start New Batch' (Loads next 15 from Queue, resets progress bar to 0/15) */}
              <button
                onClick={handleStartNewBatch}
                className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer font-arabic ${
                  isDark
                    ? 'bg-[#152342] hover:bg-[#1a2d56] border-slate-700 text-slate-100 hover:border-[#D4AF37]'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                }`}
              >
                <RefreshCw className="w-4 h-4 text-[#D4AF37]" />
                <span>{language === 'ar' ? 'بدء دفعة جديدة (Start New Batch)' : 'Start New Batch'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RE-RANK FROM LIBRARY MODAL */}
      {isReRankModalOpen && (
        <div
          onClick={() => setIsReRankModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full max-w-md rounded-3xl border shadow-2xl p-5 overflow-hidden flex flex-col max-h-[80vh] ${
              isDark ? 'bg-[#0E162E] border-[#D4AF37]/40 text-[#F5F5F0]' : 'bg-white border-[#E5E5DF] text-[#0A1128]'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-3">
              <div className="flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-[#D4AF37]" />
                <h3 className="text-sm font-bold font-arabic">
                  {language === 'ar' ? 'إعادة تقييم منتج من مكتبتكِ' : 'Re-rank Product from Library'}
                </h3>
              </div>
              <button
                onClick={() => setIsReRankModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-3 font-arabic">
              {language === 'ar'
                ? 'اختاري المنتج الذي ترغبين بإعادته لقائمة "بانتظار التقييم" لتعديل مرتبته:'
                : 'Select any product from your ranked library to move it back to Unranked for re-ranking:'}
            </p>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {rankedLibraryProducts.map((p) => {
                const currentStatus = userRanks[p.id];
                return (
                  <div
                    key={p.id}
                    onClick={() => handleReRankFromLibrary(p.id)}
                    className={`flex items-center justify-between p-2.5 rounded-2xl border transition-all cursor-pointer group ${
                      isDark
                        ? 'bg-[#090F24] hover:bg-[#131F3F] border-slate-800 hover:border-[#D4AF37]'
                        : 'bg-slate-50 hover:bg-white border-slate-200 hover:border-[#D4AF37]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="w-9 h-9 rounded-xl object-cover shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold truncate group-hover:text-[#D4AF37] transition-colors">
                          {p.name}
                        </h4>
                        <span className="text-[10px] text-slate-400 font-mono capitalize">
                          Current Tier: {currentStatus}
                        </span>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/40 shrink-0">
                      {language === 'ar' ? 'إعادة تقييم' : 'Re-rank'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
