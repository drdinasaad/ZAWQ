import React, { useState, useEffect, useRef } from 'react';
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
  ChevronUp,
  ChevronDown,
  Circle,
  GripVertical,
  Loader2,
  Sparkles,
  RefreshCw,
  Download,
  Copy,
  Check,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import confetti from 'canvas-confetti';
import { Product, ProductStatus, RankTier } from '../types';
import { fetchProductsFromFirestore, saveBatchUserLibraryToFirestore } from '../services/firebase';
import { zawqStore } from '../services/store';
import { useAuth } from '../contexts/AuthContext';
import { sanitizeImageUrl, hasVerifiedRating, hasVerifiedReviewsCount } from '../services/catalogSanitizer';
import {
  StorageScope,
  USER_SCOPED_KEYS,
  readScopedJson,
  readScopedString,
  resolveUserScope,
  writeScopedJson,
  writeScopedString,
} from '../services/userStorage';
import {
  deduplicateCatalogProducts,
  deduplicateProductIdsCanonical,
  findRankByIdOrAlias,
  getEquivalentProductIds,
  isProductIdInListOrAlias,
  normalizeUserRanks,
  resolveCanonicalProductId,
} from '../services/productIdentity';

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
  const { isAuthenticated, firebaseUser } = useAuth();
  const activeScope: StorageScope = resolveUserScope(firebaseUser?.uid);
  const activeScopeRef = useRef<StorageScope>(activeScope);
  activeScopeRef.current = activeScope;

  const readBatchIndexForScope = (scope: StorageScope): number => {
    const saved = readScopedString(scope, USER_SCOPED_KEYS.RANK_BATCH_INDEX);
    if (saved !== null) {
      const val = parseInt(saved, 10);
      if (!isNaN(val) && val >= 0) return val;
    }
    return 0;
  };

  const readSessionRanksForScope = (scope: StorageScope): Record<string, ProductStatus> => {
    const parsed = readScopedJson<Record<string, ProductStatus> | null>(
      scope,
      USER_SCOPED_KEYS.RANK_SESSION_RANKS,
      null
    );
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? normalizeUserRanks(parsed)
      : {};
  };

  const readBatchIdsForScope = (scope: StorageScope): string[] => {
    const parsed = readScopedJson<string[] | null>(
      scope,
      USER_SCOPED_KEYS.RANK_CURRENT_BATCH_IDS,
      null
    );
    return Array.isArray(parsed) ? deduplicateProductIdsCanonical(parsed) : [];
  };

  const readCycleNumberForScope = (scope: StorageScope): number => {
    const saved = readScopedString(scope, USER_SCOPED_KEYS.RANK_CYCLE_NUMBER);
    if (saved !== null) {
      const val = parseInt(saved, 10);
      if (!isNaN(val) && val >= 1) return val;
    }
    return 1;
  };

  const [mode, setMode] = useState<'manual' | 'swipe'>('manual');
  const [swipeIndexState, setSwipeIndexState] = useState<{ scope: StorageScope; data: number }>(() => ({
    scope: activeScope,
    data: readBatchIndexForScope(activeScope),
  }));
  const currentSwipeIndex =
    swipeIndexState.scope === activeScope ? swipeIndexState.data : readBatchIndexForScope(activeScope);

  const setCurrentSwipeIndex = (updater: number | ((prev: number) => number)) => {
    const targetScope = activeScopeRef.current;
    setSwipeIndexState((prev) => {
      const base = prev.scope === targetScope ? prev.data : readBatchIndexForScope(targetScope);
      const next = typeof updater === 'function' ? updater(base) : updater;
      writeScopedString(targetScope, USER_SCOPED_KEYS.RANK_BATCH_INDEX, String(next));
      return { scope: targetScope, data: next };
    });
  };

  const [history, setHistory] = useState<{ productId: string; previousStatus: ProductStatus }[]>([]);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [isReRankModalOpen, setIsReRankModalOpen] = useState(false);
  const [draggedProductId, setDraggedProductId] = useState<string | null>(null);
  const [activeDropZone, setActiveDropZone] = useState<ProductStatus | null>(null);

  // 15-Product Batch System with Isolated Local Session Ranks persisted per UID
  const BATCH_SIZE = 15;
  const [sessionRanksState, setSessionRanksState] = useState<{
    scope: StorageScope;
    data: Record<string, ProductStatus>;
  }>(() => ({
    scope: activeScope,
    data: readSessionRanksForScope(activeScope),
  }));
  const sessionRanks =
    sessionRanksState.scope === activeScope
      ? sessionRanksState.data
      : readSessionRanksForScope(activeScope);

  const setSessionRanks = (
    updater:
      | Record<string, ProductStatus>
      | ((prev: Record<string, ProductStatus>) => Record<string, ProductStatus>)
  ) => {
    const targetScope = activeScopeRef.current;
    setSessionRanksState((prev) => {
      const base = prev.scope === targetScope ? prev.data : readSessionRanksForScope(targetScope);
      const next = typeof updater === 'function' ? updater(base) : updater;
      writeScopedJson(targetScope, USER_SCOPED_KEYS.RANK_SESSION_RANKS, next);
      return { scope: targetScope, data: next };
    });
  };

  const [batchIdsState, setBatchIdsState] = useState<{ scope: StorageScope; data: string[] }>(() => ({
    scope: activeScope,
    data: readBatchIdsForScope(activeScope),
  }));
  const currentBatchIds =
    batchIdsState.scope === activeScope ? batchIdsState.data : readBatchIdsForScope(activeScope);

  const setCurrentBatchIds = (updater: string[] | ((prev: string[]) => string[])) => {
    const targetScope = activeScopeRef.current;
    setBatchIdsState((prev) => {
      const base = prev.scope === targetScope ? prev.data : readBatchIdsForScope(targetScope);
      const next = typeof updater === 'function' ? updater(base) : updater;
      writeScopedJson(targetScope, USER_SCOPED_KEYS.RANK_CURRENT_BATCH_IDS, next);
      return { scope: targetScope, data: next };
    });
  };

  const [cycleNumberState, setCycleNumberState] = useState<{ scope: StorageScope; data: number }>(() => ({
    scope: activeScope,
    data: readCycleNumberForScope(activeScope),
  }));
  const cycleNumber =
    cycleNumberState.scope === activeScope ? cycleNumberState.data : readCycleNumberForScope(activeScope);

  const setCycleNumber = (updater: number | ((prev: number) => number)) => {
    const targetScope = activeScopeRef.current;
    setCycleNumberState((prev) => {
      const base = prev.scope === targetScope ? prev.data : readCycleNumberForScope(targetScope);
      const next = typeof updater === 'function' ? updater(base) : updater;
      writeScopedString(targetScope, USER_SCOPED_KEYS.RANK_CYCLE_NUMBER, String(next));
      return { scope: targetScope, data: next };
    });
  };

  const [isMobileTrayCollapsed, setIsMobileTrayCollapsed] = useState(false);
  const [isBatchCompleteModalOpen, setIsBatchCompleteModalOpen] = useState(false);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [allProductsRankedEmptyState, setAllProductsRankedEmptyState] = useState(false);

  // Reordered Save & Share Sequence States (Steps 1 -> 2 -> 3 -> 4)
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isDatabaseSaved, setIsDatabaseSaved] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [pauseToast, setPauseToast] = useState(false);

  // Reload and reset RankBoard state cleanly on logout / account switch
  useEffect(() => {
    setSwipeIndexState({ scope: activeScope, data: readBatchIndexForScope(activeScope) });
    setSessionRanksState({ scope: activeScope, data: readSessionRanksForScope(activeScope) });
    setBatchIdsState({ scope: activeScope, data: readBatchIdsForScope(activeScope) });
    setCycleNumberState({ scope: activeScope, data: readCycleNumberForScope(activeScope) });
    setHistory([]);
    setCapturedPreviewUrl(null);
    setIsPreviewModalOpen(false);
    setIsSuccessModalOpen(false);
    setIsBatchCompleteModalOpen(false);
    setIsReRankModalOpen(false);
    setIsDatabaseSaved(false);
    setAllProductsRankedEmptyState(false);
    setIsCapturing(false);
    setIsSaving(false);
    setIsFetchingMore(false);
  }, [activeScope]);

  // 1. Data Fetching (Debug log as requested by user)
  useEffect(() => {
    console.log('RankBoard products from database/store:', products);
  }, [products]);

  const dedupedProducts = React.useMemo(
    () => deduplicateCatalogProducts(products),
    [products]
  );

  // Helper: check if product is already saved in the user's library (tried/ranked with a tier)
  const isProductInLibrary = (productId: string) => {
    const status = findRankByIdOrAlias(userRanks, productId);
    // Only exclude products that have an assigned tier
    return (
      status === 'favorite' ||
      status === 'recommend' ||
      status === 'maybe' ||
      status === 'skip'
    );
  };

  // 2. Review Filtering Logic: Ensure it is not accidentally filtering out ALL products!
  // Filter products: products not in user_library and not placed in a tier in the current session
  const unrankedEligible = dedupedProducts.filter((p) => {
    const s = findRankByIdOrAlias(sessionRanks, p.id);
    return !isProductInLibrary(p.id) && (!s || s === 'unranked');
  });

  // If user has not ranked anything yet or if user_library filtering filtered out all items,
  // ensure the Unranked area shows the first 15 products from the database:
  const effectiveEligible =
    unrankedEligible.length > 0
      ? unrankedEligible
      : dedupedProducts.filter((p) => {
          const s = findRankByIdOrAlias(sessionRanks, p.id);
          return !s || s === 'unranked';
        });

  // Initialize or re-synchronize batch with ONLY 15 products from the database
  useEffect(() => {
    const validBatchProducts = dedupedProducts.filter((p) =>
      isProductIdInListOrAlias(currentBatchIds, p.id)
    );
    if (currentBatchIds.length === 0 || validBatchProducts.length === 0) {
      if (effectiveEligible.length > 0) {
        const initialBatch = effectiveEligible
          .slice(0, BATCH_SIZE)
          .map((p) => resolveCanonicalProductId(p.id));
        setCurrentBatchIds(initialBatch);
      }
    }
  }, [dedupedProducts, userRanks, effectiveEligible.length]);

  // Unranked products currently in the active batch
  let unrankedInCurrentBatch = dedupedProducts.filter((p) => {
    const s = findRankByIdOrAlias(sessionRanks, p.id);
    return isProductIdInListOrAlias(currentBatchIds, p.id) && (!s || s === 'unranked');
  });

  // CRITICAL FALLBACK: If user has not ranked anything yet, show the first 15 products from database!
  if (
    unrankedInCurrentBatch.length === 0 &&
    Object.keys(sessionRanks).length === 0 &&
    effectiveEligible.length > 0
  ) {
    unrankedInCurrentBatch = effectiveEligible.slice(0, BATCH_SIZE);
  }

  // Products in current batch that have been ranked into a tier during this session
  const rankedInCurrentBatch = dedupedProducts.filter((p) => {
    const s = findRankByIdOrAlias(sessionRanks, p.id);
    return isProductIdInListOrAlias(currentBatchIds, p.id) && Boolean(s) && s !== 'unranked';
  });

  // Remaining products in Queue (Do not load until current batch is finished)
  const remainingQueue = effectiveEligible.filter(
    (p) => !isProductIdInListOrAlias(currentBatchIds, p.id)
  );

  const batchTotal = Math.min(
    BATCH_SIZE,
    currentBatchIds.length || Math.min(BATCH_SIZE, effectiveEligible.length)
  );
  const rankedCountInBatch = rankedInCurrentBatch.length;
  const progressPercent = batchTotal > 0 ? (rankedCountInBatch / batchTotal) * 100 : 0;

  // Real-time batch completion trigger: once all 15 products in the batch are ranked, show Success Modal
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

  // 4 Tiers: ALWAYS start EMPTY on mount/refresh/navigate because they depend purely on sessionRanks!
  const favoriteProducts = dedupedProducts.filter((p) => findRankByIdOrAlias(sessionRanks, p.id) === 'favorite');
  const recommendProducts = dedupedProducts.filter((p) => findRankByIdOrAlias(sessionRanks, p.id) === 'recommend');
  const maybeProducts = dedupedProducts.filter((p) => findRankByIdOrAlias(sessionRanks, p.id) === 'maybe');
  const skipProducts = dedupedProducts.filter((p) => findRankByIdOrAlias(sessionRanks, p.id) === 'skip');

  // All tried/ranked products in user's permanent library (for ReRank modal)
  const rankedLibraryProducts = dedupedProducts.filter((p) => isProductInLibrary(p.id));
  const totalRanked = rankedLibraryProducts.length;

  const swipeableProducts = unrankedInCurrentBatch;
  const currentProduct =
    swipeableProducts.length > 0
      ? swipeableProducts[currentSwipeIndex % swipeableProducts.length]
      : null;

  // Local session update only: does not write to library until 'Save to Library'
  const handleUpdateRankWithSession = (productId: string, tier: ProductStatus) => {
    const canonicalId = resolveCanonicalProductId(productId);
    setSessionRanks((prev) => {
      const next = { ...prev };
      for (const eq of getEquivalentProductIds(canonicalId)) {
        if (eq !== canonicalId) delete next[eq];
      }
      next[canonicalId] = tier;
      return next;
    });
  };

  const assignProductTier = (productId: string, tier: ProductStatus) => {
    const prev = sessionRanks[productId] || 'unranked';
    setHistory((prevH) => [...prevH, { productId, previousStatus: prev }]);
    handleUpdateRankWithSession(productId, tier);
    if (tier === 'favorite') {
      confetti({
        particleCount: 30,
        spread: 50,
        origin: { y: 0.6 },
        colors: ['#D4AF37', '#FF6B6B', '#F3E5AB'],
      });
    }
  };

  const [isSwipeDebouncing, setIsSwipeDebouncing] = useState(false);

  const handleSwipeAction = (tier: RankTier) => {
    if (!currentProduct || isSwipeDebouncing) return;
    setIsSwipeDebouncing(true);
    setTimeout(() => setIsSwipeDebouncing(false), 200);

    assignProductTier(currentProduct.id, tier);

    if (swipeableProducts.length <= 1) {
      setCurrentSwipeIndex(0);
    } else {
      setCurrentSwipeIndex((prev) => prev % (swipeableProducts.length - 1));
    }
  };

  const handleSkipWithoutRanking = () => {
    if (swipeableProducts.length <= 1) return;
    setCurrentSwipeIndex((prev) => (prev + 1) % swipeableProducts.length);
  };

  // Keyboard navigation for Quick Swipe mode
  useEffect(() => {
    if (mode !== 'swipe' || !currentProduct) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSwipeAction('favorite');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSwipeAction('skip');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleSwipeAction('recommend');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleSwipeAction('maybe');
      } else if ((e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) || e.key === 'Backspace') {
        e.preventDefault();
        handleUndo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, currentProduct, history]);

  const handleUndo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    handleUpdateRankWithSession(last.productId, last.previousStatus);
    setHistory((prev) => prev.slice(0, -1));
    setIsBatchCompleteModalOpen(false);
    setCurrentSwipeIndex((prev) => Math.max(0, prev - 1));
  };

  // Guaranteed high-resolution Canvas renderer for Rank Board capturing 4 Tiers with current session products
  const generateRankBoardCanvasFallback = (): string => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 1120;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      // Luxury dark navy gradient background (#0A1128)
      const gradient = ctx.createLinearGradient(0, 0, 0, 1120);
      gradient.addColorStop(0, '#060B19');
      gradient.addColorStop(0.5, '#0A1128');
      gradient.addColorStop(1, '#070D1E');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 900, 1120);

      // Gold framing (#D4AF37)
      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = 3;
      ctx.strokeRect(24, 24, 852, 1072);

      ctx.strokeStyle = 'rgba(212, 175, 55, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(32, 32, 836, 1056);

      // Header branding
      ctx.fillStyle = '#D4AF37';
      ctx.font = 'bold 36px serif';
      ctx.textAlign = 'center';
      ctx.fillText('Zawq. ذوق', 450, 85);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(language === 'ar' ? 'لوحة تقييم المنتجات' : 'Manual Rank Board', 450, 125);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '13px sans-serif';
      ctx.fillText('Verified Beauty Taste Shelf & 4-Tier Rank Board', 450, 155);

      const favs = dedupedProducts.filter((p) => findRankByIdOrAlias(sessionRanks, p.id) === 'favorite');
      const recs = dedupedProducts.filter((p) => findRankByIdOrAlias(sessionRanks, p.id) === 'recommend');
      const mbs = dedupedProducts.filter((p) => findRankByIdOrAlias(sessionRanks, p.id) === 'maybe');
      const skps = dedupedProducts.filter((p) => findRankByIdOrAlias(sessionRanks, p.id) === 'skip');

      const tiers = [
        { name: language === 'ar' ? 'FAVORITE / مفضل' : 'FAVORITE', color: '#D4AF37', items: favs },
        { name: language === 'ar' ? 'RECOMMEND / أوصي به' : 'RECOMMEND', color: '#38BDF8', items: recs },
        { name: language === 'ar' ? 'MAYBE / ممكن' : 'MAYBE', color: '#C084FC', items: mbs },
        { name: language === 'ar' ? 'SKIP / تخطي' : 'SKIP', color: '#FB7185', items: skps },
      ];

      let y = 185;
      tiers.forEach((tier) => {
        ctx.fillStyle = 'rgba(16, 25, 45, 0.9)';
        ctx.fillRect(50, y, 800, 175);
        ctx.strokeStyle = tier.color;
        ctx.lineWidth = 2;
        ctx.strokeRect(50, y, 800, 175);

        ctx.fillStyle = tier.color;
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${tier.name} (${tier.items.length})`, 70, y + 30);

        const prods = tier.items.slice(0, 3);
        if (prods.length === 0) {
          ctx.fillStyle = '#64748B';
          ctx.font = 'italic 12px sans-serif';
          ctx.fillText(
            language === 'ar' ? 'لا توجد منتجات مسقطة في هذه الخانة' : 'No products ranked in this tier',
            70,
            y + 65
          );
        } else {
          prods.forEach((p, idx) => {
            const px = 70 + idx * 250;
            const py = y + 45;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
            ctx.fillRect(px, py, 235, 110);
            ctx.fillStyle = '#FFFFFF';
            ctx.font = 'bold 13px sans-serif';
            ctx.fillText(p.brand.substring(0, 18), px + 12, py + 26);
            ctx.fillStyle = '#CBD5E1';
            ctx.font = '11px sans-serif';
            ctx.fillText(p.name.substring(0, 24), px + 12, py + 50);
            ctx.fillStyle = '#D4AF37';
            ctx.font = '10px monospace';
            ctx.fillText(
              typeof p.priceEgp === 'number'
                ? `${p.priceEgp} EGP${p.priceVerified ? '' : ' (est.)'}`
                : 'Price unavailable',
              px + 12,
              py + 75
            );
          });
        }

        y += 195;
      });

      // Watermark
      ctx.fillStyle = '#64748B';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('zawq.eg • اكتشفي، جربي، وقيمي بأمان', 450, 1065);

      return canvas.toDataURL('image/png');
    } catch (e) {
      console.error('Canvas generator error:', e);
      return '';
    }
  };

  // =========================================================================
  // REORDERED FLOW: 4 STRICT SEQUENTIAL STEPS (No premature state clearing)
  // Step 1 (Capture): FIRST capture #rank-board-capture while products are in tiers
  // Step 2 (Show Preview): Display captured image in Preview Modal for download/share
  // Step 3 (Save to Database): Only AFTER capture is successful, save to Firestore
  // Step 4 (Clear State): Finally, clear the Tiers and Unranked area for next session
  // =========================================================================
  const handleSaveAndShare = async () => {
    const callScope = activeScopeRef.current;
    const rankedEntries = Object.entries(sessionRanks).filter(
      ([_, status]) => status && status !== 'unranked'
    );

    if (rankedEntries.length === 0) {
      // If nothing has been ranked yet in this session
      alert(
        language === 'ar'
          ? 'يرجى وضع منتج واحد على الأقل في إحدى الخانات أولاً قبل الحفظ والمشاركة'
          : 'Please rank at least one product into a tier before saving and sharing'
      );
      return;
    }

    if (!isAuthenticated) {
      onUpdateRank(rankedEntries[0][0], rankedEntries[0][1]);
      return;
    }

    setIsCapturing(true);

    try {
      // 1. STEP 1 (Capture):
      // Crucial: Ensure the DOM element being captured is fully rendered and visible at the moment of capture.
      // Do not trigger any state reset before the html-to-image promise resolves!
      if (mode !== 'manual') {
        setMode('manual');
        await new Promise((r) => setTimeout(r, 160));
      } else {
        await new Promise((r) => setTimeout(r, 100));
      }

      let dataUrl = '';
      const targetEl = document.getElementById('rank-board-capture');
      if (targetEl) {
        try {
          dataUrl = await toPng(targetEl, {
            cacheBust: false,
            quality: 0.95,
            pixelRatio: 1.5,
            skipFonts: true,
            filter: (node) => {
              if (node instanceof HTMLElement) {
                const tag = node.tagName.toLowerCase();
                if (tag === 'header' || tag === 'nav' || tag === 'button') return false;
                if (
                  node.classList?.contains('no-share') ||
                  node.getAttribute('data-no-capture') === 'true'
                ) {
                  return false;
                }
              }
              return true;
            },
          });
        } catch (domErr) {
          console.warn('html-to-image capture note, using fallback canvas:', domErr);
        }
      }

      if (!dataUrl) {
        dataUrl = generateRankBoardCanvasFallback();
      }

      // 2. STEP 2 (Show Preview):
      if (activeScopeRef.current !== callScope) return;
      // Display the captured image in a Preview Modal for the user to download/share
      setCapturedPreviewUrl(dataUrl);
      setIsPreviewModalOpen(true);
      setIsBatchCompleteModalOpen(false);
      setIsCapturing(false);

      // 3. STEP 3 (Save to Database):
      // Only AFTER the capture is successful, save the rankings to Firestore (user_library)
      setIsSaving(true);
      setIsDatabaseSaved(false);
      try {
        await saveBatchUserLibraryToFirestore(sessionRanks as Record<string, string>);
        if (activeScopeRef.current !== callScope) return;
        setIsDatabaseSaved(true);
      } catch (dbErr) {
        console.warn('Firestore user_library save note:', dbErr);
      }

      if (activeScopeRef.current !== callScope) return;

      // Update parent library state & localStorage
      rankedEntries.forEach(([productId, status]) => {
        onUpdateRank(productId, status);
      });
      setIsSaving(false);

      // 4. STEP 4 (Clear State):
      // Finally, clear the Tiers and the Unranked area (reset the state) to prepare for the next session
      setSessionRanks({});
      setHistory([]);

      // Advance batch from remaining queue
      const queueProducts = dedupedProducts.filter(
        (p) =>
          !isProductIdInListOrAlias(currentBatchIds, p.id) &&
          !isProductInLibrary(p.id) &&
          !findRankByIdOrAlias(sessionRanks, p.id)
      );
      if (queueProducts.length > 0) {
        setCurrentBatchIds(queueProducts.slice(0, BATCH_SIZE).map((p) => resolveCanonicalProductId(p.id)));
      } else {
        setCurrentBatchIds([]);
      }

      confetti({
        particleCount: 85,
        spread: 75,
        origin: { y: 0.6 },
        colors: ['#D4AF37', '#F3E5AB', '#FFFFFF', '#4ADE80'],
      });
    } catch (err) {
      console.error('Save & Share flow error:', err);
      if (activeScopeRef.current === callScope) {
        setIsCapturing(false);
        setIsSaving(false);
      }
    }
  };

  // 'Save to Library': Also captures board image FIRST before resetting state
  const handleSaveToLibrary = async () => {
    const callScope = activeScopeRef.current;
    const rankedEntries = Object.entries(sessionRanks).filter(
      ([_, status]) => status && status !== 'unranked'
    );

    if (rankedEntries.length === 0) {
      return;
    }

    if (!isAuthenticated) {
      onUpdateRank(rankedEntries[0][0], rankedEntries[0][1]);
      return;
    }

    setIsSaving(true);

    // 1. Capture image FIRST while products are in the tiers
    let dataUrl = '';
    const targetEl = document.getElementById('rank-board-capture');
    if (targetEl) {
      try {
        dataUrl = await toPng(targetEl, {
          cacheBust: false,
          quality: 0.95,
          pixelRatio: 1.5,
          skipFonts: true,
          filter: (node) => {
            if (node instanceof HTMLElement) {
              const tag = node.tagName.toLowerCase();
              if (tag === 'header' || tag === 'nav' || tag === 'button') return false;
            }
            return true;
          },
        });
      } catch (e) {
        dataUrl = generateRankBoardCanvasFallback();
      }
    }
    if (activeScopeRef.current !== callScope) return;
    if (!dataUrl) {
      dataUrl = generateRankBoardCanvasFallback();
    }
    setCapturedPreviewUrl(dataUrl);

    // 2. Save ranked products to Firestore user_library
    try {
      await saveBatchUserLibraryToFirestore(sessionRanks as Record<string, string>);
    } catch (err) {
      console.warn('Firestore user_library save note:', err);
    }

    if (activeScopeRef.current !== callScope) return;

    // 3. Persist to parent library state & localStorage
    rankedEntries.forEach(([productId, status]) => {
      onUpdateRank(productId, status);
    });

    // 4. Clear the Tiers only AFTER capture and saving
    setSessionRanks({});
    setHistory([]);

    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#D4AF37', '#F3E5AB', '#E2B56E', '#FFFFFF'],
    });

    setIsSaving(false);
    setIsSuccessModalOpen(true);
  };

  const handleDownloadCapture = () => {
    if (!capturedPreviewUrl) return;
    setIsDownloading(true);
    confetti({
      particleCount: 70,
      spread: 60,
      origin: { y: 0.6 },
      colors: ['#D4AF37', '#F3E5AB', '#FFFFFF'],
    });
    try {
      const link = document.createElement('a');
      link.download = `zawq-rank-board-${Date.now()}.png`;
      link.href = capturedPreviewUrl;
      link.click();
    } catch (err) {
      console.error('Download error:', err);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleShareNative = async () => {
    confetti({
      particleCount: 50,
      spread: 50,
      origin: { y: 0.7 },
      colors: ['#D4AF37', '#F3E5AB'],
    });

    if (navigator.share && capturedPreviewUrl) {
      try {
        const res = await fetch(capturedPreviewUrl);
        const blob = await res.blob();
        const file = new File([blob], 'zawq-rank-board.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'Zawq - Skincare Rank Board',
            text: 'Check out my verified skincare rank board on Zawq (ذوق)!',
            files: [file],
          });
          return;
        }
      } catch {
        // Fall back to link share
      }
    }

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Zawq - Skincare Rank Board',
          text: 'Check out my skincare rank board on Zawq:',
          url: window.location.href,
        });
      } catch {
        // user cancelled
      }
    } else {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  // =========================================================================
  // CYCLE SYSTEM: Loads the next 15 products from Firestore / Database,
  // excludes any products already saved in user_library or ranked,
  // resets the 4 Tiers to empty, increments cycle count, and updates state.
  // =========================================================================
  const handleStartNextCycle = async () => {
    const callScope = activeScopeRef.current;
    const rankedEntries = Object.entries(sessionRanks).filter(
      ([_, status]) => status && status !== 'unranked'
    );
    if (rankedEntries.length > 0 && !isAuthenticated) {
      onUpdateRank(rankedEntries[0][0], rankedEntries[0][1]);
      return;
    }

    setIsFetchingMore(true);
    setAllProductsRankedEmptyState(false);

    // 1. Persist current session ranks so finished cycle is safely committed
    if (rankedEntries.length > 0) {
      try {
        await saveBatchUserLibraryToFirestore(sessionRanks as Record<string, string>);
      } catch (e) {
        console.warn('Note on saving cycle to Firestore:', e);
      }
      if (activeScopeRef.current !== callScope) return;
      rankedEntries.forEach(([productId, status]) => {
        onUpdateRank(productId, status);
      });
    }

    try {
      // 2. Fetch fresh products from Firestore
      let freshProducts: Product[] = [];
      if (onRefreshProducts) {
        freshProducts = await onRefreshProducts();
      } else {
        freshProducts = await fetchProductsFromFirestore();
        if (freshProducts && freshProducts.length > 0) {
          zawqStore.syncProducts(freshProducts);
        }
      }

      if (activeScopeRef.current !== callScope) return;

      const activeProductList = deduplicateCatalogProducts(
        freshProducts && freshProducts.length > 0 ? freshProducts : products
      );

      // 3. Filter: exclude products in user_library and products already ranked
      const newlyRankedCanonical = new Set(
        Object.keys(sessionRanks).map((id) => resolveCanonicalProductId(id))
      );
      const remainingEligible = activeProductList.filter(
        (p) => !isProductInLibrary(p.id) && !newlyRankedCanonical.has(resolveCanonicalProductId(p.id))
      );

      if (remainingEligible.length === 0) {
        setAllProductsRankedEmptyState(true);
        setIsFetchingMore(false);
        setSessionRanks({});
        setHistory([]);
        setCurrentBatchIds([]);
        return;
      }

      // 4. Take the next 15 products
      const nextBatch = remainingEligible.slice(0, BATCH_SIZE).map((p) => resolveCanonicalProductId(p.id));
      setCurrentBatchIds(nextBatch);
      setSessionRanks({});
      setHistory([]);
      setCycleNumber((prev) => prev + 1);
      setIsBatchCompleteModalOpen(false);
      setIsSuccessModalOpen(false);
      setCurrentSwipeIndex(0);

      confetti({
        particleCount: 55,
        spread: 65,
        origin: { y: 0.5 },
        colors: ['#D4AF37', '#4ADE80', '#F3E5AB'],
      });
    } catch (err) {
      console.warn('Error fetching fresh cycle products:', err);
      if (activeScopeRef.current !== callScope) return;
      // Fallback using in-memory queue
      const newlyRankedCanonical = new Set(
        Object.keys(sessionRanks).map((id) => resolveCanonicalProductId(id))
      );
      const queueProducts = dedupedProducts.filter(
        (p) =>
          !isProductInLibrary(p.id) &&
          !newlyRankedCanonical.has(resolveCanonicalProductId(p.id)) &&
          !isProductIdInListOrAlias(currentBatchIds, p.id)
      );
      if (queueProducts.length === 0) {
        setAllProductsRankedEmptyState(true);
      } else {
        const nextBatch = queueProducts.slice(0, BATCH_SIZE).map((p) => resolveCanonicalProductId(p.id));
        setCurrentBatchIds(nextBatch);
        setSessionRanks({});
        setHistory([]);
        setCycleNumber((prev) => prev + 1);
        setIsBatchCompleteModalOpen(false);
        setIsSuccessModalOpen(false);
        setCurrentSwipeIndex(0);
      }
    } finally {
      if (activeScopeRef.current === callScope) {
        setIsFetchingMore(false);
      }
    }
  };

  // Aliases for compatibility
  const handleStartNewBatch = handleStartNextCycle;
  const handleRankMoreProducts = handleStartNextCycle;

  const handleReRankFromLibrary = (productId: string) => {
    const canonicalId = resolveCanonicalProductId(productId);
    if (!isAuthenticated) {
      onUpdateRank(canonicalId, 'unranked');
      return;
    }
    onUpdateRank(canonicalId, 'unranked');
    setCurrentBatchIds((prev) =>
      isProductIdInListOrAlias(prev, canonicalId) ? prev : [canonicalId, ...prev]
    );
    setSessionRanks((prev) => {
      const next = { ...prev };
      for (const eq of getEquivalentProductIds(canonicalId)) {
        delete next[eq];
      }
      return next;
    });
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
      assignProductTier(productId, tier);
    }
    setDraggedProductId(null);
    setActiveDropZone(null);
  };

  return (
    <div id="rank-board-container" className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 pb-24 animate-in fade-in duration-300">
      {/* Top Header Controls */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            onClick={() => onNavigateToLibrary()}
            className={`p-2 rounded-xl border transition-colors cursor-pointer shrink-0 ${
              isDark
                ? 'bg-[#1C2541] border-slate-700 text-slate-300 hover:text-[#D4AF37]'
                : 'bg-white border-[#E5E5DF] text-slate-700 hover:text-[#D4AF37] shadow-sm'
            }`}
            aria-label="Back to library"
          >
            <ArrowLeft className={`w-4 h-4 ${language === 'ar' ? 'rotate-180' : ''}`} />
          </button>
          <div className="min-w-0">
            <h2
              className={`text-lg sm:text-xl font-bold font-serif-brand flex flex-wrap items-center gap-2 ${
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

        {/* Mode Switcher Tabs */}
        <div className="flex items-center gap-2">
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
          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-lg bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#D4AF37] font-bold text-xs font-mono shadow-sm">
              {language === 'ar' ? `الدورة ${cycleNumber}` : `Cycle ${cycleNumber}`}
            </span>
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
              {language === 'ar' ? '(تُحمّل بعد إنهاء الدورة الحالية)' : '(loads in next cycle)'}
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
          TWO-COLUMN MANUAL RANK BOARD (15 PRODUCTS PER BATCH/CYCLE)
          Left: The 4 Tiers (id="rank-board-capture" for clean image capture)
          Right: Fixed vertical sidebar for ONLY 15 unranked products
          Mobile: Optimized bottom dock with touch ranking & collapse toggle
         ======================================================== */}
      {mode === 'manual' && (
        <div className="relative pb-64 md:pb-20">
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
                    <div>
                      <h4
                        className={`font-bold text-xs font-arabic ${
                          isDark ? 'text-[#E6C587]' : 'text-[#8C6D1F]'
                        }`}
                      >
                        {language === 'ar' ? 'مفضل (Favorite)' : 'Favorite'}
                      </h4>
                      <p className="text-[10px] text-slate-400 font-arabic leading-tight">
                        {language === 'ar' ? 'المنتجات الأساسية التي لا غنى عنها' : 'Must-haves & holy grails'}
                      </p>
                    </div>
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
                        {sanitizeImageUrl(p.imageUrl) ? (
                          <img
                            src={sanitizeImageUrl(p.imageUrl)}
                            alt={p.name}
                            className="w-7 h-7 rounded-lg object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-lg bg-slate-800/40 flex items-center justify-center shrink-0">
                            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]/60" />
                          </div>
                        )}
                        <div className="text-left">
                          <p className="text-[11px] font-bold line-clamp-1 max-w-[110px]">{p.name}</p>
                          <p className="text-[9px] text-slate-400">{p.brand}</p>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            assignProductTier(p.id, 'unranked');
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
                    <div>
                      <h4
                        className={`font-bold text-xs font-arabic ${
                          isDark ? 'text-sky-300' : 'text-sky-700'
                        }`}
                      >
                        {language === 'ar' ? 'أوصي به (Recommend)' : 'Recommend'}
                      </h4>
                      <p className="text-[10px] text-slate-400 font-arabic leading-tight">
                        {language === 'ar' ? 'منتجات أثبتت فعاليتها وتنصحين بها' : 'Proven products you endorse'}
                      </p>
                    </div>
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
                        {sanitizeImageUrl(p.imageUrl) ? (
                          <img
                            src={sanitizeImageUrl(p.imageUrl)}
                            alt={p.name}
                            className="w-7 h-7 rounded-lg object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-lg bg-slate-800/40 flex items-center justify-center shrink-0">
                            <Sparkles className="w-3.5 h-3.5 text-sky-400/60" />
                          </div>
                        )}
                        <div className="text-left">
                          <p className="text-[11px] font-bold line-clamp-1 max-w-[110px]">{p.name}</p>
                          <p className="text-[9px] text-slate-400">{p.brand}</p>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            assignProductTier(p.id, 'unranked');
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 transition-opacity"
                          title="Move back to Unranked tray"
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
                    <div>
                      <h4
                        className={`font-bold text-xs font-arabic ${
                          isDark ? 'text-slate-200' : 'text-slate-700'
                        }`}
                      >
                        {language === 'ar' ? 'ممكن (Maybe)' : 'Maybe'}
                      </h4>
                      <p className="text-[10px] text-slate-400 font-arabic leading-tight">
                        {language === 'ar' ? 'منتجات جيدة أو قيد التجربة' : 'Neutral or testing phase'}
                      </p>
                    </div>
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
                        {sanitizeImageUrl(p.imageUrl) ? (
                          <img
                            src={sanitizeImageUrl(p.imageUrl)}
                            alt={p.name}
                            className="w-7 h-7 rounded-lg object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-lg bg-slate-800/40 flex items-center justify-center shrink-0">
                            <Sparkles className="w-3.5 h-3.5 text-slate-400/60" />
                          </div>
                        )}
                        <div className="text-left">
                          <p className="text-[11px] font-bold line-clamp-1 max-w-[110px]">{p.name}</p>
                          <p className="text-[9px] text-slate-400">{p.brand}</p>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            assignProductTier(p.id, 'unranked');
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 transition-opacity"
                          title="Move back to Unranked tray"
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
                    <div>
                      <h4
                        className={`font-bold text-xs font-arabic ${
                          isDark ? 'text-rose-300' : 'text-rose-700'
                        }`}
                      >
                        {language === 'ar' ? 'تخطي (Skip)' : 'Skip'}
                      </h4>
                      <p className="text-[10px] text-slate-400 font-arabic leading-tight">
                        {language === 'ar' ? 'منتجات لم تناسبك أو قررتِ تخطيها' : 'Did not work or skipped'}
                      </p>
                    </div>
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
                        {sanitizeImageUrl(p.imageUrl) ? (
                          <img
                            src={sanitizeImageUrl(p.imageUrl)}
                            alt={p.name}
                            className="w-7 h-7 rounded-lg object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-lg bg-slate-800/40 flex items-center justify-center shrink-0">
                            <Sparkles className="w-3.5 h-3.5 text-rose-400/60" />
                          </div>
                        )}
                        <div className="text-left">
                          <p className="text-[11px] font-bold line-clamp-1 max-w-[110px]">{p.name}</p>
                          <p className="text-[9px] text-slate-400">{p.brand}</p>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            assignProductTier(p.id, 'unranked');
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 transition-opacity"
                          title="Move back to Unranked tray"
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
                          {sanitizeImageUrl(p.imageUrl) ? (
                            <img
                              src={sanitizeImageUrl(p.imageUrl)}
                              alt={p.name}
                              className="w-10 h-10 rounded-lg object-cover shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-slate-800/40 flex items-center justify-center shrink-0">
                              <Sparkles className="w-4 h-4 text-[#D4AF37]/60" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate line-clamp-1">{p.name}</p>
                            <p className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                              {p.brand} ·{' '}
                              {typeof p.priceEgp === 'number'
                                ? `${p.priceEgp} EGP${p.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                                : p.size || (language === 'ar' ? 'السعر غير متوفر' : 'Price unavailable')}
                            </p>
                          </div>
                        </div>

                        {/* One-click fast assignment buttons */}
                        <div className="flex items-center gap-1 shrink-0 opacity-80 group-hover:opacity-100">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              assignProductTier(p.id, 'favorite');
                            }}
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/30 text-rose-500 transition-transform active:scale-90"
                            title="Move to Favorite"
                          >
                            <Heart className="w-3.5 h-3.5 fill-rose-500" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              assignProductTier(p.id, 'recommend');
                            }}
                            className="p-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/30 text-sky-400 transition-transform active:scale-90"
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

          {/* MOBILE: RESPONSIVE BOTTOM DOCK FOR UNRANKED PRODUCTS (Fixed above MobileBottomNav at bottom-14) */}
          <div
            id="mobile-unranked-container"
            onDragOver={(e) => handleDragOver(e, 'unranked')}
            onDragLeave={(e) => handleDragLeave(e, 'unranked')}
            onDrop={(e) => handleDropOnTier(e, 'unranked')}
            className={`md:hidden fixed bottom-14 start-0 end-0 z-30 min-h-[150px] border-t shadow-2xl backdrop-blur-xl flex flex-col justify-between transition-all duration-300 ${
              activeDropZone === 'unranked'
                ? 'bg-[#D4AF37]/25 border-[#D4AF37]'
                : isDark
                ? 'bg-[#080E21]/95 border-slate-800/90'
                : 'bg-white/95 border-[#E5E5DF]'
            }`}
          >
            {/* Dock Header with Cycle counter, collapse toggle, and quick Save & Share button */}
            <div className="flex items-center justify-between gap-1.5 px-2.5 sm:px-3 py-2 border-b border-slate-800/60 bg-slate-900/40">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-md bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#D4AF37] font-bold text-[10px] font-mono shrink-0">
                  {language === 'ar' ? `دورة ${cycleNumber}` : `Cycle ${cycleNumber}`}
                </span>
                <span className="text-[11px] font-bold text-slate-300 font-mono truncate">
                  {unrankedInCurrentBatch.length}{' '}
                  <span className="text-slate-400 font-normal font-arabic">
                    {language === 'ar' ? 'بانتظار التقييم' : 'unranked'}
                  </span>
                </span>
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                {/* Primary Save Action for Mobile */}
                <button
                  onClick={handleSaveToLibrary}
                  disabled={isCapturing || isSaving}
                  className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#C79448] text-slate-950 font-extrabold text-[11px] shadow-sm hover:brightness-105 active:scale-95 transition-all font-arabic disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {isSaving ? (
                    <Loader2 className="w-3 h-3 animate-spin text-slate-950" />
                  ) : (
                    <Bookmark className="w-3 h-3 fill-slate-950 text-slate-950" />
                  )}
                  <span>{language === 'ar' ? 'حفظ التقييم' : 'Save'}</span>
                </button>

                {/* Secondary Share Action for Mobile */}
                <button
                  onClick={handleSaveAndShare}
                  disabled={isCapturing || isSaving}
                  title={language === 'ar' ? 'مشاركة كصورة' : 'Share Image'}
                  className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                    isDark
                      ? 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white'
                      : 'bg-white border-[#E5E5DF] text-slate-700 hover:text-slate-950 shadow-xs'
                  }`}
                >
                  {isCapturing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                  )}
                </button>

                {/* Collapse / Expand Toggle */}
                <button
                  onClick={() => setIsMobileTrayCollapsed((prev) => !prev)}
                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                    isDark
                      ? 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white'
                      : 'bg-white border-[#E5E5DF] text-slate-600 hover:text-slate-950 shadow-xs'
                  }`}
                  title={isMobileTrayCollapsed ? 'Expand Dock' : 'Collapse Dock'}
                >
                  {isMobileTrayCollapsed ? (
                    <ChevronUp className="w-3.5 h-3.5 text-[#D4AF37]" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
              </div>
            </div>

            {/* Dock Content Area (Expands / Collapses) */}
            {!isMobileTrayCollapsed && (
              <div className="p-2.5 flex-1 flex flex-col justify-center">
                {products.length === 0 ? (
                  /* Fallback State: truly no products in database */
                  <div className="py-6 px-3 text-center flex flex-col items-center justify-center">
                    <p className="text-xs font-semibold text-slate-300 font-arabic">
                      {language === 'ar'
                        ? 'لا توجد منتجات للتقييم حالياً. يرجى التحقق مرة أخرى لاحقاً.'
                        : 'No products to rank right now. Please check back later.'}
                    </p>
                  </div>
                ) : unrankedInCurrentBatch.length > 0 ? (
                  <div className="flex flex-row items-center gap-2.5 overflow-x-auto no-scrollbar pb-1 w-full">
                    {unrankedInCurrentBatch.map((p) => (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, p.id)}
                        onDragEnd={() => {
                          setDraggedProductId(null);
                          setActiveDropZone(null);
                        }}
                        className="flex flex-col p-2 rounded-2xl bg-[#142344]/95 border border-slate-700/80 shadow-md shrink-0 w-[145px] select-none"
                      >
                        <div
                          onClick={() => onOpenProductDetail(p)}
                          className="flex items-center gap-2 mb-1.5 cursor-pointer"
                        >
                          {sanitizeImageUrl(p.imageUrl) ? (
                            <img
                              src={sanitizeImageUrl(p.imageUrl)}
                              alt={p.name}
                              className="w-10 h-10 rounded-xl object-cover shrink-0 border border-slate-700"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-slate-800/60 border border-slate-700 flex items-center justify-center shrink-0">
                              <Sparkles className="w-4 h-4 text-[#D4AF37]/60" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-bold text-white truncate">{p.brand}</p>
                            <p className="text-[9px] text-slate-300 truncate">{p.name}</p>
                            <p className="text-[9px] text-[#D4AF37] font-mono font-bold">
                              {typeof p.priceEgp === 'number'
                                ? `${p.priceEgp} EGP${p.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                                : language === 'ar'
                                ? 'السعر غير متوفر'
                                : 'Unavailable'}
                            </p>
                          </div>
                        </div>

                        {/* 4 Instant Touch Buttons for Mobile: ❤️ Fav, 👍 Rec, 🤔 May, ⏭️ Skip */}
                        <div className="grid grid-cols-4 gap-1 pt-1.5 border-t border-slate-800/90">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              assignProductTier(p.id, 'favorite');
                            }}
                            title={language === 'ar' ? 'مفضل' : 'Favorite'}
                            className="h-7 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-400 border border-amber-500/30 flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
                          >
                            <Heart className="w-3.5 h-3.5 fill-amber-400" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              assignProductTier(p.id, 'recommend');
                            }}
                            title={language === 'ar' ? 'أوصي به' : 'Recommend'}
                            className="h-7 rounded-lg bg-sky-500/15 hover:bg-sky-500/30 text-sky-400 border border-sky-500/30 flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
                          >
                            <ThumbsUp className="w-3.5 h-3.5 fill-sky-400" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              assignProductTier(p.id, 'maybe');
                            }}
                            title={language === 'ar' ? 'ممكن' : 'Maybe'}
                            className="h-7 rounded-lg bg-purple-500/15 hover:bg-purple-500/30 text-purple-400 border border-purple-500/30 flex items-center justify-center transition-transform active:scale-90 cursor-pointer text-xs"
                          >
                            🤔
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              assignProductTier(p.id, 'skip');
                            }}
                            title={language === 'ar' ? 'تخطي' : 'Skip'}
                            className="h-7 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-400 border border-rose-500/30 flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}

                    <button
                      onClick={onOpenSourcesModal}
                      className="w-10 h-20 rounded-2xl border border-dashed border-slate-700 hover:border-[#D4AF37] flex flex-col items-center justify-center text-[#D4AF37] shrink-0 cursor-pointer bg-slate-900/50"
                      title="Add products"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  /* When unranked list is empty on mobile (Cycle finished) */
                  <div className="flex items-center justify-between p-2.5 rounded-2xl bg-gradient-to-r from-[#D4AF37]/15 to-emerald-500/10 border border-[#D4AF37]/40 w-full animate-in fade-in">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-[#D4AF37] animate-pulse shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white font-arabic truncate">
                          {language === 'ar' ? `اكتملت الدورة ${cycleNumber}! 🎉` : `Cycle ${cycleNumber} Complete! 🎉`}
                        </p>
                        <p className="text-[10px] text-slate-300 font-arabic truncate">
                          {language === 'ar' ? 'جاهزة للـ 15 منتجاً التالية؟' : 'Ready for next 15 products?'}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={handleStartNextCycle}
                      disabled={isFetchingMore}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-extrabold text-[11px] shadow-md active:scale-95 transition-all font-arabic shrink-0 cursor-pointer"
                    >
                      {isFetchingMore ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>{language === 'ar' ? 'بدء الدورة التالية' : 'Next Cycle'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* DESKTOP-ONLY FLOATING ACTION BUTTONS (Hidden on mobile to avoid overlapping Bottom Nav) */}
          <div className="hidden md:flex fixed bottom-4 left-0 right-0 z-20 justify-center items-center gap-3 pointer-events-none p-3">
            {/* 1. Primary Action: Save Rankings to Library */}
            <button
              onClick={handleSaveToLibrary}
              disabled={isCapturing || isSaving}
              className="pointer-events-auto flex items-center gap-2 px-6 sm:px-8 py-3 rounded-full bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#C79448] text-slate-950 font-extrabold text-xs sm:text-sm shadow-2xl shadow-[#D4AF37]/35 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                  <span>{language === 'ar' ? 'جاري الحفظ في مكتبتي...' : 'Saving to Library...'}</span>
                </>
              ) : (
                <>
                  <Bookmark className="w-4 h-4 fill-slate-950 text-slate-950" />
                  <span>{language === 'ar' ? 'حفظ التقييم في مكتبتي' : 'Save Rankings to Library'}</span>
                </>
              )}
            </button>

            {/* 2. Secondary Action: Share Board as Image */}
            <button
              onClick={handleSaveAndShare}
              disabled={isCapturing || isSaving}
              className={`pointer-events-auto flex items-center gap-2 px-5 py-3 rounded-full border text-xs font-semibold shadow-xl active:scale-95 transition-all cursor-pointer font-arabic disabled:opacity-50 ${
                isDark
                  ? 'bg-[#142344]/95 border-slate-700/80 hover:border-[#D4AF37] text-slate-200 hover:text-white hover:bg-[#1a2d56]'
                  : 'bg-white/95 border-[#D5D5CE] hover:border-[#8C6D1F] text-slate-800 hover:text-slate-950 hover:bg-slate-50'
              }`}
            >
              {isCapturing ? (
                <Loader2 className="w-4 h-4 text-[#D4AF37] animate-spin" />
              ) : (
                <Share2 className="w-4 h-4 text-[#D4AF37]" />
              )}
              <span>{language === 'ar' ? 'مشاركة كصورة' : 'Share as Image'}</span>
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: QUICK SWIPE - MATCHING 6_d35dd700.png WITH 15-PRODUCT SESSION LIMIT */}
      {mode === 'swipe' && (
        <div className="flex flex-col items-center justify-center min-h-[calc(100vh-220px)] px-2 sm:px-4 py-2 select-none relative">
          {/* Top Segmented Progress Bar (Resets after every 15 products) */}
          <div className="w-full max-w-[340px] sm:max-w-[440px] flex items-center justify-between mb-4 sm:mb-6 px-3">
            <div className="flex items-center gap-2 flex-1 me-4">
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
                  onClick={handleSaveAndShare}
                  disabled={isCapturing}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs sm:text-sm shadow-xl hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isCapturing ? (
                    <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                  ) : (
                    <Share2 className="w-4 h-4 fill-slate-950 text-slate-950" />
                  )}
                  <span>{language === 'ar' ? 'مشاركة تقييمي (Share My Ranking)' : 'Share My Ranking'}</span>
                </button>

                {remainingQueue.length > 0 ? (
                  <button
                    onClick={handleStartNewBatch}
                    className={`w-full py-2.5 px-4 rounded-xl border text-xs font-semibold transition-all cursor-pointer font-arabic flex items-center justify-center gap-2 ${
                      isDark
                        ? 'border-slate-700 hover:border-[#D4AF37] text-slate-200 hover:bg-white/5'
                        : 'border-[#D5D5CE] hover:border-[#8C6D1F] text-slate-800 bg-white hover:bg-slate-50 shadow-xs'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{language === 'ar' ? 'بدء دفعة جديدة (15 منتج)' : 'Start New Batch (15 Products)'}</span>
                  </button>
                ) : (
                  <button
                    onClick={handleSaveToLibrary}
                    className={`w-full py-2.5 px-4 rounded-xl border text-xs font-semibold transition-all cursor-pointer font-arabic flex items-center justify-center gap-2 ${
                      isDark
                        ? 'border-slate-700 hover:border-[#D4AF37] text-slate-200 hover:bg-white/5'
                        : 'border-[#D5D5CE] hover:border-[#8C6D1F] text-slate-800 bg-white hover:bg-slate-50 shadow-xs'
                    }`}
                  >
                    <Bookmark className="w-4 h-4 text-[#D4AF37]" />
                    <span>{language === 'ar' ? 'حفظ في مكتبتي' : 'Save to Library'}</span>
                  </button>
                )}

                <button
                  onClick={onNavigateToLibrary}
                  className={`w-full py-2 px-4 text-xs transition-colors cursor-pointer font-arabic ${
                    isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-950'
                  }`}
                >
                  {language === 'ar' ? 'الانتقال إلى مكتبتي' : 'Go to Library'}
                </button>
              </div>
            </div>
          ) : (
            /* Central Horizontal Arena: Left Wing (Skip) | Card Frame | Right Wing (Favorite) */
            <div dir="ltr" className="relative flex items-center justify-between sm:justify-center gap-1.5 sm:gap-0 my-auto w-full max-w-xl px-1 sm:px-0">
              {/* LEFT WING: SKIP */}
              <div className="relative sm:absolute sm:left-4 md:left-8 sm:top-1/2 sm:-translate-y-1/2 z-20 flex items-center gap-1 sm:gap-2 shrink-0">
                <div className="relative flex flex-col items-center">
                  {/* Red Circular Glow Arc / Aura */}
                  <div className="absolute -inset-1.5 sm:-inset-3.5 rounded-full border border-red-500/30 bg-gradient-to-r from-red-600/15 to-transparent pointer-events-none" />
                  <button
                    onClick={() => handleSwipeAction('skip')}
                    className="relative w-10 h-10 sm:w-14 sm:h-14 rounded-full border border-red-500/70 bg-[#1A0A10]/90 hover:bg-red-950 text-rose-400 flex items-center justify-center shadow-xl shadow-red-950/60 transition-all hover:scale-110 active:scale-95 cursor-pointer"
                    title="Skip"
                  >
                    <X className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
                  </button>
                  <span className="text-[10px] sm:text-[11px] font-bold text-rose-300 font-arabic mt-1.5 tracking-wide">
                    {language === 'ar' ? 'تخطي' : 'Skip'}
                  </span>
                </div>

                {/* Directional arrow '<' pointing toward skip */}
                <ChevronLeft className="w-5 h-5 text-[#D4AF37]/80 hidden sm:block" />
              </div>

              {/* CENTER CARD */}
              <div
                dir={language === 'ar' ? 'rtl' : 'ltr'}
                className="relative flex-1 sm:flex-initial max-w-[204px] min-[360px]:max-w-[232px] min-[400px]:max-w-[252px] sm:w-[270px] sm:max-w-none h-[310px] sm:h-[345px] flex items-center justify-center mx-auto"
              >
                {/* TOP: RECOMMEND PILL */}
                <div className="absolute -top-6 left-1/2 -translate-x-1/2 z-20">
                  <button
                    onClick={() => handleSwipeAction('recommend')}
                    className="px-4 sm:px-5 py-1.5 rounded-2xl bg-[#142344]/95 hover:bg-[#1a2d56] border border-sky-500/40 text-sky-300 text-xs font-semibold shadow-xl flex flex-col items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95 whitespace-nowrap font-arabic"
                  >
                    <ThumbsUp className="w-3.5 h-3.5 text-sky-400 mb-0.5 fill-sky-400/20" />
                    <span>{language === 'ar' ? 'أوصي به' : 'Recommend'}</span>
                  </button>
                </div>

                {/* BOTTOM: MAYBE PILL */}
                <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 z-20">
                  <button
                    onClick={() => handleSwipeAction('maybe')}
                    className="px-4 sm:px-5 py-1.5 rounded-full bg-[#142344]/95 hover:bg-[#1a2d56] border border-purple-500/40 text-purple-300 text-xs font-semibold shadow-xl flex items-center gap-1.5 cursor-pointer transition-all hover:scale-105 active:scale-95 whitespace-nowrap font-arabic"
                  >
                    <span className="text-xs">🤔</span>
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
                      <div className="relative w-full h-[180px] sm:h-[210px] bg-gradient-to-b from-[#0e172e] via-[#091024] to-[#050917] rounded-xl overflow-hidden flex items-center justify-center p-2 mb-2">
                        {sanitizeImageUrl(currentProduct.imageUrl) ? (
                          <img
                            src={sanitizeImageUrl(currentProduct.imageUrl)}
                            alt={currentProduct.name}
                            className="w-full h-full object-contain filter brightness-95 group-hover:scale-105 transition-transform duration-500"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center text-slate-400">
                            <Sparkles className="w-8 h-8 text-[#D4AF37]/60 mb-1" />
                            <span className="text-[10px] uppercase tracking-wider font-bold">{currentProduct.brand}</span>
                          </div>
                        )}
                        {/* Rating Badge on top end — only displayed when rating exists */}
                        {hasVerifiedRating(currentProduct) && typeof currentProduct.rating === 'number' && (
                          <div className="absolute top-2 end-2 px-2 py-0.5 rounded-full bg-slate-950/85 border border-[#D4AF37]/50 text-[#D4AF37] text-[11px] font-bold flex items-center gap-1 shadow-md">
                            <span>★</span>
                            <span className="font-mono tabular-nums">
                              {currentProduct.rating.toFixed(1)}
                            </span>
                            {hasVerifiedReviewsCount(currentProduct) && typeof currentProduct.reviewsCount === 'number' && (
                              <span className="text-[9px] text-slate-400">({currentProduct.reviewsCount})</span>
                            )}
                          </div>
                        )}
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
                          {currentProduct.category} ·{' '}
                          {typeof currentProduct.priceEgp === 'number'
                            ? `${currentProduct.priceEgp} EGP${currentProduct.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                            : language === 'ar'
                            ? 'السعر غير متوفر'
                            : 'Price unavailable'}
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

              {/* RIGHT WING: FAVORITE */}
              <div className="relative sm:absolute sm:right-4 md:right-8 sm:top-1/2 sm:-translate-y-1/2 z-20 flex items-center gap-1 sm:gap-2 shrink-0">
                {/* Directional arrow '>' pointing toward favorite */}
                <ChevronRight className="w-5 h-5 text-[#D4AF37]/80 hidden sm:block" />

                <div className="relative flex flex-col items-center">
                  {/* Gold Circular Glow Arc / Aura */}
                  <div className="absolute -inset-1.5 sm:-inset-3.5 rounded-full border border-amber-500/30 bg-gradient-to-l from-amber-500/15 to-transparent pointer-events-none" />
                  <button
                    onClick={() => handleSwipeAction('favorite')}
                    className="relative w-10 h-10 sm:w-14 sm:h-14 rounded-full border-2 border-[#D4AF37] bg-[#1A1408]/90 hover:bg-amber-950 text-[#D4AF37] flex items-center justify-center shadow-xl shadow-amber-950/60 transition-all hover:scale-110 active:scale-95 cursor-pointer"
                    title="Favorite"
                  >
                    <Heart className="w-4 h-4 sm:w-5 sm:h-5 text-[#D4AF37] stroke-[2]" />
                  </button>
                  <span className="text-[10px] sm:text-[11px] font-bold text-[#D4AF37] font-arabic mt-1.5 tracking-wide">
                    {language === 'ar' ? 'مفضل' : 'Favorite'}
                  </span>
                </div>
              </div>

              {/* Skip for now without ranking button */}
              {currentProduct && swipeableProducts.length > 1 && (
                <div className="absolute -bottom-10 left-1/2 -translate-x-1/2 z-10 w-max max-w-full px-2 text-center">
                  <button
                    onClick={handleSkipWithoutRanking}
                    className="text-[11px] text-slate-400 hover:text-[#D4AF37] transition-colors cursor-pointer font-arabic inline-flex items-center justify-center gap-1 underline underline-offset-4"
                  >
                    <span>{language === 'ar' ? 'تخطي هذا المنتج بدون تقييم مؤقتاً' : 'Skip for now without ranking'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Bottom Undo / Pause / Save Controls */}
          <div className="mt-14 flex flex-wrap items-center justify-center gap-3">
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
              onClick={() => {
                setPauseToast(true);
                setTimeout(() => setPauseToast(false), 3000);
              }}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-full border text-xs font-medium transition-all cursor-pointer ${
                isDark
                  ? 'bg-slate-900/80 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                  : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <span>{language === 'ar' ? 'حفظ مؤقت واستئناف لاحقاً' : 'Pause & Resume Later'}</span>
            </button>

            <button
              onClick={handleSaveToLibrary}
              disabled={isSaving}
              className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs sm:text-sm shadow-xl shadow-[#D4AF37]/25 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
              ) : (
                <Bookmark className="w-4 h-4 fill-slate-950" />
              )}
              <span>{isSaving ? (language === 'ar' ? 'جاري الحفظ...' : 'Saving...') : (language === 'ar' ? 'حفظ في مكتبتي' : 'Save to Library')}</span>
            </button>
          </div>

          {pauseToast && (
            <div className="mt-3 max-w-md mx-auto px-4 py-2 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#D4AF37] text-xs font-arabic animate-in fade-in duration-200 text-center">
              {language === 'ar'
                ? 'تم حفظ تقدمكِ تلقائياً في المتصفح. يمكنكِ العودة في أي وقت لإكمال التقييم!'
                : 'Your ranking session is saved locally. You can resume anytime!'}
            </div>
          )}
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
                  if (capturedPreviewUrl) {
                    setIsPreviewModalOpen(true);
                  } else {
                    onOpenShareModal();
                  }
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
              className={`absolute top-4 right-4 p-1.5 rounded-lg transition-colors cursor-pointer ${
                isDark
                  ? 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[#D4AF37]/25 to-amber-500/20 border-2 border-[#D4AF37] flex items-center justify-center mx-auto mb-4 text-[#D4AF37] shadow-[0_0_24px_rgba(212,175,55,0.35)]">
              <Sparkles className="w-8 h-8 animate-pulse text-[#D4AF37]" />
            </div>

            <h3 className={`text-lg sm:text-xl font-bold font-serif-brand mb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Cycle Complete! Ready for the next 15 products?
            </h3>
            <p className="text-xs sm:text-sm font-semibold text-[#D4AF37] mb-2 font-arabic">
              {language === 'ar'
                ? `اكتملت الدورة ${cycleNumber}! هل أنتِ مستعدة للـ 15 منتجاً التالية؟`
                : `Cycle ${cycleNumber} Complete • 15 / 15 Ranked`}
            </p>

            <p className={`text-xs mb-4 leading-relaxed font-arabic ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              {language === 'ar'
                ? 'لقد قيّمتِ جميع منتجات هذه الدورة بنجاح. شاركي لوحتكِ المرتبة أو ابدئي الدورة التالية لجلب 15 منتجاً جديداً.'
                : 'All 15 products have been ranked in this cycle. Share your ranking or start the next cycle for 15 new products.'}
            </p>

            {/* Empty State Banner if all available products in the database have been ranked */}
            {allProductsRankedEmptyState && (
              <div className="p-3 mb-4 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs text-center font-arabic animate-in fade-in">
                <p className="font-semibold mb-0.5">
                  {language === 'ar'
                    ? 'لقد قيّمتِ جميع المنتجات المتاحة! تفقدّي التطبيق لاحقاً للحصول على صيحات ومنتجات جديدة.'
                    : 'You have ranked all available products! Check back later for new trends.'}
                </p>
              </div>
            )}

            {/* Modal Buttons */}
            <div className="flex flex-col gap-2.5">
              {/* Primary Gold Button: 'Start Next Cycle' (or 'Load More') */}
              <button
                onClick={handleStartNextCycle}
                disabled={isFetchingMore}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#C79448] text-slate-950 font-extrabold text-xs sm:text-sm shadow-xl shadow-[#D4AF37]/30 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic disabled:opacity-50"
              >
                {isFetchingMore ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                ) : (
                  <RefreshCw className="w-4 h-4 text-slate-950" />
                )}
                <span>
                  {language === 'ar'
                    ? 'بدء الدورة التالية (Start Next Cycle)'
                    : 'Start Next Cycle (Load More)'}
                </span>
              </button>

              {/* Secondary Button: 'Share My Ranking' */}
              <button
                onClick={handleSaveAndShare}
                disabled={isCapturing}
                className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer font-arabic ${
                  isDark
                    ? 'bg-[#152342] hover:bg-[#1a2d56] border-slate-700 text-slate-100 hover:border-[#D4AF37]'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                }`}
              >
                {isCapturing ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#D4AF37]" />
                ) : (
                  <Share2 className="w-4 h-4 text-[#D4AF37]" />
                )}
                <span>
                  {language === 'ar'
                    ? 'مشاركة تقييمي كصورة (Share My Ranking)'
                    : 'Share My Ranking'}
                </span>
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
            <div className={`flex items-center justify-between pb-3 border-b mb-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-[#D4AF37]" />
                <h3 className="text-sm font-bold font-arabic">
                  {language === 'ar' ? 'إعادة تقييم منتج من مكتبتكِ' : 'Re-rank Product from Library'}
                </h3>
              </div>
              <button
                onClick={() => setIsReRankModalOpen(false)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isDark
                    ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className={`text-xs mb-3 font-arabic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {language === 'ar'
                ? 'اختاري المنتج الذي ترغبين بإعادته لقائمة "بانتظار التقييم" لتعديل مرتبته:'
                : 'Select any product from your ranked library to move it back to Unranked for re-ranking:'}
            </p>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {rankedLibraryProducts.map((p) => {
                const currentStatus = findRankByIdOrAlias(userRanks, p.id);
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
                      {sanitizeImageUrl(p.imageUrl) ? (
                        <img
                          src={sanitizeImageUrl(p.imageUrl)}
                          alt={p.name}
                          className="w-9 h-9 rounded-xl object-cover shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-slate-800/40 flex items-center justify-center shrink-0">
                          <Sparkles className="w-4 h-4 text-[#D4AF37]/60" />
                        </div>
                      )}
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

      {/* ========================================================
          STEP 2: PREVIEW MODAL (Show Preview of Captured Image)
          Display captured image for user to download/share.
          Rankings are saved in Step 3 and state cleared in Step 4.
         ======================================================== */}
      {isPreviewModalOpen && capturedPreviewUrl && (
        <div
          onClick={() => setIsPreviewModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg rounded-[32px] overflow-hidden shadow-2xl border border-[#D4AF37]/50 bg-[#070C1D] text-[#F5F5F0] flex flex-col p-4 sm:p-6 animate-in zoom-in-95 duration-200 my-auto"
          >
            {/* Close Button */}
            <button
              onClick={() => setIsPreviewModalOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors z-20 cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Header / Badges */}
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
              <div className="flex items-center gap-2 text-xs text-[#D4AF37] font-semibold">
                <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                <span className="font-serif-brand font-bold text-sm text-white">
                  {language === 'ar' ? 'معاينة بطاقة التقييم' : 'Rank Board Preview'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-mono flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <span>{isDatabaseSaved ? 'Saved to Firestore' : 'Captured'}</span>
                </span>
              </div>
            </div>

            {/* Captured Preview Image */}
            <div className="relative w-full rounded-2xl border border-slate-800 bg-[#0A1128] overflow-hidden max-h-[380px] flex items-center justify-center shadow-inner mb-4">
              <div className="relative w-full h-full max-h-[380px] overflow-y-auto rounded-xl">
                {capturedPreviewUrl?.trim() ? (
                  <img
                    src={capturedPreviewUrl}
                    alt="Captured Rank Board"
                    className="w-full h-auto object-contain rounded-xl"
                  />
                ) : null}
                <div className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-slate-950/85 backdrop-blur-sm text-[10px] font-mono text-emerald-400 border border-emerald-500/30 flex items-center gap-1 shadow-md">
                  <Check className="w-3 h-3" />
                  <span>100% Clean Capture</span>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2">
              {/* Button 1: Download PNG */}
              <button
                onClick={handleDownloadCapture}
                disabled={isDownloading}
                className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-[#E2C366] to-[#D4AF37] text-slate-950 font-extrabold text-xs sm:text-sm shadow-lg shadow-[#D4AF37]/25 hover:brightness-110 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer font-arabic disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>
                  {isDownloading
                    ? language === 'ar'
                      ? 'جاري التحميل...'
                      : 'Downloading...'
                    : language === 'ar'
                    ? 'تحميل بطاقة التقييم (PNG)'
                    : 'Download Rank Card (PNG)'}
                </span>
              </button>

              {/* Button 2: Native Share to Story / Feed */}
              <button
                onClick={handleShareNative}
                className="w-full py-2.5 rounded-2xl bg-[#141F3C] border border-slate-600/80 hover:border-[#D4AF37] text-[#F5F5F0] font-semibold text-xs sm:text-sm hover:bg-[#1A284D] active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer font-arabic"
              >
                <Share2 className="w-4 h-4 text-[#D4AF37]" />
                <span>
                  {language === 'ar' ? 'مشاركة عبر التطبيقات / القصة' : 'Share to Story / Feed'}
                </span>
              </button>
            </div>

            {/* Quick Share Icons + Copy Link */}
            <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  onClick={handleShareNative}
                  className="w-8 h-8 rounded-full bg-[#141F3C] border border-slate-700/80 flex items-center justify-center text-rose-400 hover:border-rose-400 hover:scale-110 transition-all cursor-pointer shadow-sm"
                  title="Instagram"
                >
                  <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                  </svg>
                </button>
                <button
                  onClick={handleShareNative}
                  className="w-8 h-8 rounded-full bg-[#141F3C] border border-slate-700/80 flex items-center justify-center text-teal-400 hover:border-teal-400 hover:scale-110 transition-all cursor-pointer shadow-sm"
                  title="TikTok"
                >
                  <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 3 15.66a6.34 6.34 0 0 0 10.82 4.49 6.3 6.3 0 0 0 1.87-4.49V8.69a8.18 8.18 0 0 0 4.79 1.52V6.76a4.85 4.85 0 0 1-.89-.07z"/>
                  </svg>
                </button>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(window.location.href);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2500);
                  }}
                  className={`w-8 h-8 rounded-full bg-[#141F3C] border flex items-center justify-center transition-all cursor-pointer shadow-sm ${
                    copiedLink
                      ? 'border-emerald-500 text-emerald-400'
                      : 'border-slate-700/80 text-amber-400 hover:border-amber-400'
                  }`}
                  title="Copy link"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* Next batch CTA button */}
              <button
                onClick={() => {
                  setIsPreviewModalOpen(false);
                  if (remainingQueue.length > 0) {
                    handleStartNewBatch();
                  }
                }}
                className="px-3.5 py-1.5 rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37] hover:text-slate-950 text-[#D4AF37] border border-[#D4AF37]/40 text-xs font-bold transition-all cursor-pointer font-arabic flex items-center gap-1.5"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{language === 'ar' ? 'بدء الدفعة التالية' : 'Next Batch'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
