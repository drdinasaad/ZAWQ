import React, { useState } from 'react';
import {
  Search,
  Heart,
  ThumbsUp,
  Bookmark,
  X,
  Sparkles,
  Share2,
  ArrowRight,
  Plus,
  FolderPlus,
  Layers,
  Trash2,
  Check,
  ExternalLink,
  ArrowRightLeft,
  Edit3,
  Copy,
  AlertTriangle,
  RotateCcw,
  PackageCheck,
  Lock,
  RefreshCw,
  CloudOff,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, ProductStatus, RankTier } from '../types';
import { CustomShelf, zawqStore } from '../services/store';
import type { ShelfMutationEvent } from '../services/shelvesSyncService';
import { LibraryMetadataMap, getProductMeta } from '../services/libraryMetadataService';
import { LegacyMigrationReport } from '../services/legacyMigrationService';
import { LibrarySyncStatus } from '../services/librarySyncService';
import {
  areEquivalentProductIds,
  deduplicateCatalogProducts,
  findRankByIdOrAlias,
  isProductIdInListOrAlias,
} from '../services/productIdentity';
import { ProductCard } from './ProductCard';

interface LibraryViewProps {
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  shelves: CustomShelf[];
  libraryMeta?: LibraryMetadataMap;
  onOpenQuickAction: (product: Product, e: React.MouseEvent) => void;
  onCardClick: (product: Product) => void;
  onExploreTrends: () => void;
  onStartRanking: () => void;
  onShareLibrary: () => void;
  onOpenAddToShelf: (product: Product) => void;
  onShelfUpdated: () => void;
  onShelfMutation?: (event: ShelfMutationEvent) => void;
  onToggleCompare?: (product: Product, e?: React.MouseEvent) => void;
  comparingProductIds?: string[];
  onOpenCompare?: () => void;
  onUpdateRank?: (productId: string, status: ProductStatus) => void;
  legacyMigrationReport?: LegacyMigrationReport | null;
  onImportLegacyData?: () => void;
  onDismissLegacyReview?: () => void;
  isLibrarySyncing?: boolean;
  librarySyncStatus?: LibrarySyncStatus;
  pendingSyncCount?: number;
  onRetrySync?: () => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

type MainLibraryTab = 'tried' | 'want_to_try' | 'my_shelves';
type TierFilter = 'all' | 'favorite' | 'recommend' | 'maybe' | 'skip';

export const LibraryView: React.FC<LibraryViewProps> = ({
  products,
  userRanks,
  shelves,
  libraryMeta = {},
  onOpenQuickAction,
  onCardClick,
  onExploreTrends,
  onStartRanking,
  onShareLibrary,
  onOpenAddToShelf,
  onShelfUpdated,
  onShelfMutation,
  onToggleCompare,
  comparingProductIds = [],
  onOpenCompare,
  onUpdateRank,
  legacyMigrationReport,
  onImportLegacyData,
  onDismissLegacyReview,
  isLibrarySyncing = false,
  librarySyncStatus = 'idle',
  pendingSyncCount = 0,
  onRetrySync,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [mainTab, setMainTab] = useState<MainLibraryTab>('tried');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedShelf, setSelectedShelf] = useState<CustomShelf | null>(null);

  // New shelf creation modal state
  const [isCreatingShelf, setIsCreatingShelf] = useState(false);
  const [newShelfTitle, setNewShelfTitle] = useState('');
  const [newShelfDescription, setNewShelfDescription] = useState('');

  // Edit shelf modal state
  const [editingShelf, setEditingShelf] = useState<CustomShelf | null>(null);
  const [editShelfTitle, setEditShelfTitle] = useState('');
  const [editShelfDescription, setEditShelfDescription] = useState('');

  // Delete shelf confirmation modal state
  const [shelfToDelete, setShelfToDelete] = useState<CustomShelf | null>(null);

  // Feedback notifications / toasts
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedShelfLink, setCopiedShelfLink] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  };

  const uniqueCatalogProducts = deduplicateCatalogProducts(products);

  // 1. "Tried" Products (Ranked as Favorite, Recommend, Maybe, or Skip)
  const triedProducts = uniqueCatalogProducts.filter((p) => {
    const status = findRankByIdOrAlias(userRanks, p.id);
    return status === 'favorite' || status === 'recommend' || status === 'maybe' || status === 'skip';
  });

  // 2. "Want to Try" Products (Wishlist)
  const wantToTryProducts = uniqueCatalogProducts.filter((p) => findRankByIdOrAlias(userRanks, p.id) === 'wishlist');

  // Derive unique categories present in the active pool
  const currentPool = mainTab === 'tried' ? triedProducts : wantToTryProducts;
  const availableCategories = ['all', ...Array.from(new Set(currentPool.map((p) => p.category)))];

  // Filtered Tried Products
  const filteredTriedProducts = triedProducts.filter((p) => {
    if (tierFilter !== 'all' && findRankByIdOrAlias(userRanks, p.id) !== tierFilter) return false;
    if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
    if (ownedOnly && !getProductMeta(p.id, libraryMeta)?.alreadyOwned) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const matchName = p.name.toLowerCase().includes(q) || (p.nameAr && p.nameAr.includes(q));
    const matchBrand = p.brand.toLowerCase().includes(q);
    return matchName || matchBrand;
  });

  // Filtered Want to Try Products
  const filteredWantToTryProducts = wantToTryProducts.filter((p) => {
    if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
    if (ownedOnly && !getProductMeta(p.id, libraryMeta)?.alreadyOwned) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const matchName = p.name.toLowerCase().includes(q) || (p.nameAr && p.nameAr.includes(q));
    const matchBrand = p.brand.toLowerCase().includes(q);
    return matchName || matchBrand;
  });

  // 3. Products in Selected Custom Shelf
  const selectedShelfProducts = selectedShelf
    ? uniqueCatalogProducts.filter((p) => isProductIdInListOrAlias(selectedShelf.productIds, p.id))
    : [];

  const handleCreateNewShelf = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShelfTitle.trim()) return;
    const firstImg = products[0]?.imageUrl || '/assets/images/hero_skincare_bottles_stone_1792766346523.jpg';
    const newShelf = zawqStore.createShelf(newShelfTitle.trim(), newShelfDescription.trim(), firstImg);
    onShelfMutation?.({ type: 'create', shelf: newShelf });
    setNewShelfTitle('');
    setNewShelfDescription('');
    setIsCreatingShelf(false);
    onShelfUpdated();
    setSelectedShelf(newShelf);
    showToast(
      language === 'ar'
        ? `تم إنشاء مجموعة "${newShelf.name}" بنجاح!`
        : `Shelf "${newShelf.name}" created successfully!`
    );
  };

  const handleStartEditShelf = (shelf: CustomShelf, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingShelf(shelf);
    setEditShelfTitle(shelf.name);
    setEditShelfDescription(shelf.description || '');
  };

  const handleSaveEditShelf = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShelf || !editShelfTitle.trim()) return;
    const updates = {
      name: editShelfTitle.trim(),
      description: editShelfDescription.trim(),
    };
    zawqStore.updateShelf(editingShelf.id, updates);
    onShelfMutation?.({ type: 'update', shelfId: editingShelf.id, updates });
    const updated = {
      ...editingShelf,
      ...updates,
    };
    if (selectedShelf?.id === editingShelf.id) {
      setSelectedShelf(updated);
    }
    setEditingShelf(null);
    onShelfUpdated();
    showToast(
      language === 'ar'
        ? 'تم تحديث بيانات المجموعة بنجاح'
        : 'Shelf updated successfully'
    );
  };

  const handleConfirmDeleteShelf = () => {
    if (!shelfToDelete) return;
    const deletedName = shelfToDelete.name;
    const deletedId = shelfToDelete.id;
    zawqStore.deleteShelf(deletedId);
    onShelfMutation?.({ type: 'delete', shelfId: deletedId });
    if (selectedShelf?.id === deletedId) {
      setSelectedShelf(null);
    }
    setShelfToDelete(null);
    onShelfUpdated();
    showToast(
      language === 'ar'
        ? `تم حذف مجموعة "${deletedName}" مع الاحتفاظ بمنتجاتك في المكتبة.`
        : `Shelf "${deletedName}" deleted. Products remain in your library.`
    );
  };

  const handleRemoveFromShelf = (productId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (selectedShelf) {
      // CRITICAL: Only modifies shelf.productIds, never deletes from userRanks
      zawqStore.removeProductFromShelf(selectedShelf.id, productId);
      onShelfMutation?.({ type: 'remove_item', shelfId: selectedShelf.id, productId });
      setSelectedShelf({
        ...selectedShelf,
        productIds: selectedShelf.productIds.filter((id) => !areEquivalentProductIds(id, productId)),
      });
      onShelfUpdated();
      showToast(
        language === 'ar'
          ? 'تمت إزالة المنتج من المجموعة (مع بقائه محفوظاً في مكتبتكِ العامة)'
          : 'Removed from shelf (still kept in your main library)'
      );
    }
  };

  const handleRemoveFromLibrary = (productId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (onUpdateRank) {
      onUpdateRank(productId, 'unranked');
      showToast(
        language === 'ar'
          ? 'تمت إزالة المنتج من مكتبتكِ'
          : 'Product removed from your library'
      );
    }
  };

  const handleShareCustomShelf = async () => {
    if (!selectedShelf) return;
    confetti({
      particleCount: 40,
      spread: 60,
      origin: { y: 0.6 },
      colors: ['#D4AF37', '#F3E5AB'],
    });

    const shareUrl = `${window.location.origin}/#shelf-${selectedShelf.id}`;
    const shareText = language === 'ar'
      ? `شاهدي مجموعتي الخاصة "${selectedShelf.name}" على ذوق (Zawq) للعناية بالبشرة:`
      : `Check out my curated shelf "${selectedShelf.name}" on Zawq:`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Zawq Shelf: ${selectedShelf.name}`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      setCopiedShelfLink(true);
      showToast(
        language === 'ar'
          ? 'تم نسخ رابط المجموعة لمشاركته مع صديقاتكِ!'
          : 'Shelf link copied to clipboard!'
      );
      setTimeout(() => setCopiedShelfLink(false), 2500);
    } catch {
      showToast(shareUrl);
    }
  };

  return (
    <div id="library-container" className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 animate-in fade-in duration-300">
      {/* Toast Feedback Banner */}
      {toastMessage && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-2xl bg-[#0A1128]/95 border border-[#D4AF37] text-[#D4AF37] text-xs font-semibold shadow-2xl backdrop-blur-md animate-in slide-in-from-top-4 duration-200 font-arabic text-center flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#D4AF37]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header Bar */}
      <div
        className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-5 border-b ${
          isDark ? 'border-slate-800' : 'border-[#E5E5DF]'
        }`}
      >
        <div>
          <div className="flex items-center flex-wrap gap-2.5">
            <h2
              className={`text-2xl sm:text-3xl font-bold font-serif-brand ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              {language === 'ar' ? 'مكتبتي الخاصة' : 'My Beauty Library'}
            </h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/30 font-sans font-medium">
              {triedProducts.length + wantToTryProducts.length} items
            </span>
            {(isLibrarySyncing || librarySyncStatus === 'syncing') && (
              <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-lg bg-[#D4AF37]/10 text-[#D4AF37] border border-[#D4AF37]/30 font-arabic">
                <RefreshCw className="w-3 h-3 animate-spin" />
                {language === 'ar' ? 'جاري المزامنة...' : 'Syncing...'}
              </span>
            )}
            {!isLibrarySyncing && (librarySyncStatus === 'offline_queued' || librarySyncStatus === 'error' || pendingSyncCount > 0) && (
              <button
                type="button"
                onClick={onRetrySync}
                className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/35 hover:bg-amber-500/25 transition-colors cursor-pointer font-arabic"
              >
                <CloudOff className="w-3 h-3" />
                <span>
                  {language === 'ar'
                    ? `تغييرات بانتظار المزامنة (${pendingSyncCount || 1}) · إعادة المحاولة`
                    : `${pendingSyncCount || 1} pending sync · Retry`}
                </span>
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5 font-arabic">
            {language === 'ar'
              ? 'تصنيف تجاربكِ الشخصية (جربتها / أريد تجربتها) وتنظيم مجموعاتكِ المخصصة'
              : 'Track products you tested, wishlist future trials, and organize custom shelves.'}
          </p>
        </div>

        {/* Action Buttons: Compare + Share Dynamic Card + Rank More */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {onOpenCompare && (
            <button
              onClick={onOpenCompare}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                comparingProductIds.length > 0
                  ? 'bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 border-[#D4AF37] font-bold shadow-md'
                  : isDark
                  ? 'bg-[#1C2541] border-slate-700 text-slate-300 hover:text-white'
                  : 'bg-white border-[#E5E5DF] text-slate-700 shadow-sm'
              }`}
              title="Compare selected products side-by-side"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span className="font-arabic">
                {language === 'ar' ? 'مقارنة' : 'Compare'}
                {comparingProductIds.length > 0 && ` (${comparingProductIds.length}/3)`}
              </span>
            </button>
          )}

          <button
            onClick={onShareLibrary}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
              isDark
                ? 'bg-[#1C2541] border-[#D4AF37]/40 hover:border-[#D4AF37] text-[#D4AF37]'
                : 'bg-white border-[#E5E5DF] hover:border-[#D4AF37] text-[#0A1128] shadow-sm hover:shadow'
            }`}
            title="Share your Dynamic Skincare Shelf"
          >
            <Share2 className="w-4 h-4 text-[#D4AF37]" />
            <span className="font-arabic">{language === 'ar' ? 'مشاركة المكتبة' : 'Share Library'}</span>
          </button>

          <button
            onClick={onStartRanking}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
              isDark
                ? 'bg-[#131d33] border-slate-700 hover:border-[#D4AF37] text-slate-200'
                : 'bg-white border-[#E5E5DF] hover:border-[#D4AF37] text-[#0A1128] shadow-sm hover:shadow'
            }`}
          >
            <Sparkles className="w-4 h-4 text-[#D4AF37]" />
            <span className="font-arabic">
              {language === 'ar' ? 'لوحة التقييم' : 'Rank More Products'}
            </span>
          </button>
        </div>
      </div>

      {/* Preserved Legacy Local Data Review Banner (explicit ownership confirmation only) */}
      {legacyMigrationReport && legacyMigrationReport.requiresReviewCount > 0 && (
        <div
          className={`mt-4 p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isDark
              ? 'bg-[#10192d] border-[#D4AF37]/40 text-[#F5F5F0]'
              : 'bg-amber-50/90 border-amber-300 text-[#0A1128]'
          }`}
        >
          <div className="space-y-1 font-arabic">
            <p className="text-xs sm:text-sm font-bold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span>
                {language === 'ar'
                  ? `يوجد ${legacyMigrationReport.requiresReviewCount} سجل محفوظ مسبقاً على هذا المتصفح`
                  : `Found ${legacyMigrationReport.requiresReviewCount} previously saved local record(s) on this browser`}
              </span>
            </p>
            <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
              {language === 'ar'
                ? 'تم حفظ البيانات السابقة بأمان دون دمجها تلقائياً. يمكنكِ استيرادها إلى حسابكِ الحالي إذا كانت تخصكِ، أو تجاهلها دون حذف أي بيانات.'
                : 'Legacy data is safely preserved separately and not auto-claimed. Import it only if these records belong to your account.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 font-arabic">
            {onDismissLegacyReview && (
              <button
                type="button"
                onClick={onDismissLegacyReview}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  isDark
                    ? 'border-slate-700 text-slate-300 hover:text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {language === 'ar' ? 'تجاهل لحسابي' : 'Not Mine'}
              </button>
            )}
            {onImportLegacyData && (
              <button
                type="button"
                onClick={onImportLegacyData}
                className="px-3.5 py-1.5 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs cursor-pointer hover:brightness-105"
              >
                {language === 'ar' ? 'استيراد إلى مكتبتي' : 'Import to My Account'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3 Main Information Architecture Tabs (Separating Status from Organization) */}
      <div className="flex flex-wrap items-center justify-between gap-4 mt-6 mb-4">
        <div
          className={`flex items-center p-1 rounded-2xl border max-w-full overflow-x-auto no-scrollbar ${
            isDark ? 'bg-[#0E162E] border-slate-800' : 'bg-white border-[#E5E5DF] shadow-sm'
          }`}
        >
          {/* Tab 1: Tried (Status) */}
          <button
            onClick={() => {
              setMainTab('tried');
              setSelectedShelf(null);
            }}
            className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 font-arabic ${
              mainTab === 'tried'
                ? 'bg-[#D4AF37] text-slate-950 shadow-md shadow-[#D4AF37]/20'
                : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-black'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'جربتها وصنفتها' : 'Tried & Ranked'}</span>
            <span className="text-[10px] opacity-80 font-mono">({triedProducts.length})</span>
          </button>

          {/* Tab 2: Want to Try (Status) */}
          <button
            onClick={() => {
              setMainTab('want_to_try');
              setSelectedShelf(null);
            }}
            className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 font-arabic ${
              mainTab === 'want_to_try'
                ? 'bg-[#D4AF37] text-slate-950 shadow-md shadow-[#D4AF37]/20'
                : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-black'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'أرغب بتجربتها' : 'Want to Try'}</span>
            <span className="text-[10px] opacity-80 font-mono">({wantToTryProducts.length})</span>
          </button>

          {/* Tab 3: My Shelves (Organization) */}
          <button
            onClick={() => setMainTab('my_shelves')}
            className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 font-arabic ${
              mainTab === 'my_shelves'
                ? 'bg-[#D4AF37] text-slate-950 shadow-md shadow-[#D4AF37]/20'
                : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-black'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'مجموعاتي المخصصة' : 'My Shelves'}</span>
            <span className="text-[10px] opacity-80 font-mono">({shelves.length})</span>
          </button>
        </div>

        {/* Local Search Input */}
        {mainTab !== 'my_shelves' && (
          <div className="relative w-full sm:w-64">
            <Search className="absolute start-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={language === 'ar' ? 'ابحثي بالاسم أو الماركة...' : 'Filter by name or brand...'}
              className={`w-full py-2 ps-9 pe-3 rounded-xl text-xs border focus:outline-none focus:border-[#D4AF37] ${
                isDark ? 'bg-[#121B38] border-slate-700 text-white' : 'bg-white border-[#E5E5DF] text-black'
              }`}
            />
          </div>
        )}
      </div>

      {/* Category & Already-Owned filter strip for Tried and Want to Try */}
      {mainTab !== 'my_shelves' && (
        <div className="flex flex-wrap items-center gap-1.5 pb-2 mb-3 text-xs">
          {availableCategories.length > 2 && (
            <>
              <span className={`text-[11px] shrink-0 me-1 font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {language === 'ar' ? 'القسم:' : 'Category:'}
              </span>
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/50 font-bold'
                      : isDark
                      ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                      : 'text-slate-600 hover:text-black hover:bg-slate-100'
                  }`}
                >
                  {cat === 'all'
                    ? language === 'ar' ? 'الكل' : 'All'
                    : cat}
                </button>
              ))}
            </>
          )}

          <button
            type="button"
            onClick={() => setOwnedOnly((prev) => !prev)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors flex items-center gap-1 whitespace-nowrap border ${
              ownedOnly
                ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/40 font-bold'
                : isDark
                ? 'border-slate-800 text-slate-400 hover:text-emerald-400'
                : 'border-[#E5E5DF] bg-white text-slate-700 hover:border-emerald-500'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span className="font-arabic">{language === 'ar' ? 'أملكها بالفعل فقط' : 'Already Owned'}</span>
          </button>
        </div>
      )}

      {/* SUB-VIEW 1: TRIED & CLASSIFIED (Status with Tiers chips) */}
      {mainTab === 'tried' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Tier Filter Chips */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              onClick={() => setTierFilter('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border whitespace-nowrap ${
                tierFilter === 'all'
                  ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37]'
                  : isDark
                  ? 'bg-[#141F3C] text-slate-300 border-slate-700'
                  : 'bg-white text-slate-700 border-[#E5E5DF]'
              }`}
            >
              {language === 'ar' ? 'جميع المستويات' : 'All Tiers'} ({triedProducts.length})
            </button>

            <button
              onClick={() => setTierFilter('favorite')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border flex items-center gap-1.5 whitespace-nowrap ${
                tierFilter === 'favorite'
                  ? 'bg-amber-400 text-slate-950 border-amber-400'
                  : isDark
                  ? 'bg-[#141F3C] text-amber-300 border-amber-500/30'
                  : 'bg-white text-amber-600 border-amber-300'
              }`}
            >
              <Heart className="w-3.5 h-3.5 fill-current" />
              <span>{language === 'ar' ? 'مفضل (Favorite)' : 'Favorite'}</span>
            </button>

            <button
              onClick={() => setTierFilter('recommend')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border flex items-center gap-1.5 whitespace-nowrap ${
                tierFilter === 'recommend'
                  ? 'bg-sky-400 text-slate-950 border-sky-400'
                  : isDark
                  ? 'bg-[#141F3C] text-sky-300 border-sky-500/30'
                  : 'bg-white text-sky-600 border-sky-300'
              }`}
            >
              <ThumbsUp className="w-3.5 h-3.5 fill-current" />
              <span>{language === 'ar' ? 'أوصي به (Recommend)' : 'Recommend'}</span>
            </button>

            <button
              onClick={() => setTierFilter('maybe')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border flex items-center gap-1.5 whitespace-nowrap ${
                tierFilter === 'maybe'
                  ? 'bg-purple-400 text-slate-950 border-purple-400'
                  : isDark
                  ? 'bg-[#141F3C] text-purple-300 border-purple-500/30'
                  : 'bg-white text-purple-600 border-purple-300'
              }`}
            >
              <span>🤔</span>
              <span>{language === 'ar' ? 'ممكن (Maybe)' : 'Maybe'}</span>
            </button>

            <button
              onClick={() => setTierFilter('skip')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border flex items-center gap-1.5 whitespace-nowrap ${
                tierFilter === 'skip'
                  ? 'bg-rose-400 text-slate-950 border-rose-400'
                  : isDark
                  ? 'bg-[#141F3C] text-rose-300 border-rose-500/30'
                  : 'bg-white text-rose-600 border-rose-300'
              }`}
            >
              <X className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>{language === 'ar' ? 'تخطي (Skip)' : 'Skip'}</span>
            </button>
          </div>

          {/* Grid */}
          {filteredTriedProducts.length === 0 ? (
            <div
              className={`text-center py-16 rounded-3xl border ${
                isDark ? 'bg-[#0E162E] border-slate-800' : 'bg-white border-[#E5E5DF]'
              }`}
            >
              <Sparkles className="w-10 h-10 text-[#D4AF37] mx-auto mb-3 opacity-60" />
              <h4 className="text-base font-bold font-serif-brand">
                {language === 'ar' ? 'لا توجد منتجات مجربة في هذا التصنيف' : 'No tried products in this tier'}
              </h4>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto font-arabic">
                {language === 'ar'
                  ? 'يمكنكِ تقييم المنتجات من الكتالوج العام أو لوحة التقييم السريع لبناء ذوقكِ الخاص.'
                  : 'Rank products from the catalog or Quick Swipe board to build your taste tiers.'}
              </p>
              <button
                onClick={onStartRanking}
                className="mt-4 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs cursor-pointer font-arabic"
              >
                {language === 'ar' ? 'بدء تقييم المنتجات' : 'Start Ranking Products'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
              {filteredTriedProducts.map((p) => {
                const meta = getProductMeta(p.id, libraryMeta);
                const hasNote = Boolean(
                  meta?.personalNote?.trim() ||
                    (meta?.experienceLogs && meta.experienceLogs.length > 0) ||
                    (meta?.conflictingNotes && meta.conflictingNotes.length > 0)
                );
                return (
                <div key={p.id} className="relative group flex flex-col">
                  <ProductCard
                    product={p}
                    status={findRankByIdOrAlias(userRanks, p.id) || 'unranked'}
                    onOpenQuickAction={onOpenQuickAction}
                    onCardClick={onCardClick}
                    isComparing={isProductIdInListOrAlias(comparingProductIds, p.id)}
                    onToggleCompare={onToggleCompare}
                    language={language}
                    theme={theme}
                  />

                  {(meta?.alreadyOwned || hasNote) && (
                    <div className="mt-1.5 px-1 flex flex-wrap items-center gap-2 text-[10px] font-arabic">
                      {meta?.alreadyOwned && (
                        <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold">
                          <PackageCheck className="w-3 h-3" />
                          <span>{language === 'ar' ? 'أملكه' : 'Owned'}</span>
                        </span>
                      )}
                      {hasNote && (
                        <span className="inline-flex items-center gap-1 text-[#D4AF37] font-semibold">
                          <Lock className="w-3 h-3" />
                          <span>{language === 'ar' ? 'ملاحظات خاصة' : 'Private note'}</span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Card Action Controls: Add to Shelf + Remove from Library */}
                  <div className="absolute top-3 start-3 z-20 flex items-center gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenAddToShelf(p);
                      }}
                      className="px-2 py-1 rounded-lg bg-black/75 hover:bg-[#D4AF37] hover:text-slate-950 text-white text-[10px] font-semibold flex items-center gap-1 backdrop-blur-sm transition-all border border-slate-700 shadow-sm cursor-pointer"
                      title={language === 'ar' ? 'إضافة إلى مجموعة مخصصة' : 'Add to Custom Shelf'}
                    >
                      <Bookmark className="w-3 h-3" />
                      <span>+ Shelf</span>
                    </button>

                    <button
                      onClick={(e) => handleRemoveFromLibrary(p.id, e)}
                      className="p-1 rounded-lg bg-black/75 hover:bg-rose-500/80 text-slate-400 hover:text-white backdrop-blur-sm transition-all border border-slate-700 shadow-sm cursor-pointer opacity-0 group-hover:opacity-100"
                      title={language === 'ar' ? 'إزالة من المكتبة' : 'Remove from library'}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 2: WANT TO TRY (Wishlist Status) */}
      {mainTab === 'want_to_try' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {filteredWantToTryProducts.length === 0 ? (
            <div
              className={`text-center py-16 rounded-3xl border ${
                isDark ? 'bg-[#0E162E] border-slate-800' : 'bg-white border-[#E5E5DF]'
              }`}
            >
              <Bookmark className="w-10 h-10 text-[#D4AF37] mx-auto mb-3 opacity-60" />
              <h4 className="text-base font-bold font-serif-brand">
                {language === 'ar' ? 'قائمة "أرغب بتجربتها" فارغة' : 'Your Want to Try list is empty'}
              </h4>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto font-arabic">
                {language === 'ar'
                  ? 'تصفحي المنتجات الرائجة واضغطي على "نفسي أجربه" لحفظ المنتجات التي تخططين لتجربتها لاحقاً.'
                  : 'Explore trending products and click "Want to Try" to save products you want to try later.'}
              </p>
              <button
                onClick={onExploreTrends}
                className="mt-4 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs cursor-pointer font-arabic"
              >
                {language === 'ar' ? 'استكشاف المنتجات' : 'Explore Trending Serums'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
              {filteredWantToTryProducts.map((p) => {
                const meta = getProductMeta(p.id, libraryMeta);
                const hasNote = Boolean(
                  meta?.personalNote?.trim() ||
                    (meta?.experienceLogs && meta.experienceLogs.length > 0) ||
                    (meta?.conflictingNotes && meta.conflictingNotes.length > 0)
                );
                return (
                <div key={p.id} className="relative group flex flex-col">
                  <ProductCard
                    product={p}
                    status={findRankByIdOrAlias(userRanks, p.id) || 'unranked'}
                    onOpenQuickAction={onOpenQuickAction}
                    onCardClick={onCardClick}
                    isComparing={isProductIdInListOrAlias(comparingProductIds, p.id)}
                    onToggleCompare={onToggleCompare}
                    language={language}
                    theme={theme}
                  />

                  {(meta?.alreadyOwned || hasNote) && (
                    <div className="mt-1.5 px-1 flex flex-wrap items-center gap-2 text-[10px] font-arabic">
                      {meta?.alreadyOwned && (
                        <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold">
                          <PackageCheck className="w-3 h-3" />
                          <span>{language === 'ar' ? 'أملكه' : 'Owned'}</span>
                        </span>
                      )}
                      {hasNote && (
                        <span className="inline-flex items-center gap-1 text-[#D4AF37] font-semibold">
                          <Lock className="w-3 h-3" />
                          <span>{language === 'ar' ? 'ملاحظات خاصة' : 'Private note'}</span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Card Action Controls: Add to Shelf + Remove from Library */}
                  <div className="absolute top-3 start-3 z-20 flex items-center gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenAddToShelf(p);
                      }}
                      className="px-2 py-1 rounded-lg bg-black/75 hover:bg-[#D4AF37] hover:text-slate-950 text-white text-[10px] font-semibold flex items-center gap-1 backdrop-blur-sm transition-all border border-slate-700 shadow-sm cursor-pointer"
                      title={language === 'ar' ? 'إضافة إلى مجموعة مخصصة' : 'Add to Custom Shelf'}
                    >
                      <Bookmark className="w-3 h-3" />
                      <span>+ Shelf</span>
                    </button>

                    <button
                      onClick={(e) => handleRemoveFromLibrary(p.id, e)}
                      className="p-1 rounded-lg bg-black/75 hover:bg-rose-500/80 text-slate-400 hover:text-white backdrop-blur-sm transition-all border border-slate-700 shadow-sm cursor-pointer opacity-0 group-hover:opacity-100"
                      title={language === 'ar' ? 'إزالة من قائمة الرغبات' : 'Remove from Wishlist'}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 3: MY SHELVES (Independent Custom Organization) */}
      {mainTab === 'my_shelves' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Subview Header with "+ Create New Shelf" */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3
                className={`text-lg font-bold font-serif-brand ${
                  isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                }`}
              >
                {selectedShelf ? selectedShelf.name : language === 'ar' ? 'مجموعاتي المخصصة' : 'Custom Shelves'}
              </h3>
              <p className="text-xs text-slate-400 font-arabic">
                {selectedShelf
                  ? selectedShelf.description
                  : language === 'ar'
                  ? 'نظمي منتجاتكِ حسب المواسم، الروتين الصباحي، أو أهداف البشرة المستقلة'
                  : 'Group products by Season, Morning Routine, or Skincare Goals'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedShelf && (
                <>
                  <button
                    onClick={() => setSelectedShelf(null)}
                    className={`px-3 py-1.5 rounded-xl border text-xs cursor-pointer font-arabic transition-colors ${
                      isDark
                        ? 'border-slate-700 text-slate-300 hover:text-white'
                        : 'border-[#D5D5CE] text-slate-700 hover:text-slate-950 bg-white hover:bg-slate-50'
                    }`}
                  >
                    {language === 'ar' ? 'عرض جميع المجموعات' : 'All Shelves'}
                  </button>

                  <button
                    onClick={handleShareCustomShelf}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs cursor-pointer font-arabic transition-colors ${
                      isDark
                        ? 'border-[#D4AF37]/50 text-[#D4AF37] hover:bg-[#D4AF37]/10'
                        : 'border-[#8C6D1F]/50 text-[#8C6D1F] hover:bg-[#8C6D1F]/10 bg-white'
                    }`}
                    title="Share Shelf"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'مشاركة المجموعة' : 'Share Shelf'}</span>
                  </button>

                  <button
                    onClick={(e) => handleStartEditShelf(selectedShelf, e)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs cursor-pointer font-arabic transition-colors ${
                      isDark
                        ? 'border-slate-700 text-slate-300 hover:text-white'
                        : 'border-[#D5D5CE] text-slate-700 hover:text-slate-950 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{language === 'ar' ? 'تعديل' : 'Edit'}</span>
                  </button>
                </>
              )}

              <button
                onClick={() => setIsCreatingShelf(true)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs shadow-md shadow-[#D4AF37]/20 hover:brightness-110 cursor-pointer font-arabic"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{language === 'ar' ? 'إنشاء مجموعة جديدة' : '+ Create New Shelf'}</span>
              </button>
            </div>
          </div>

          {/* Create Shelf Modal */}
          {isCreatingShelf && (
            <div
              onClick={() => setIsCreatingShelf(false)}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={`w-full max-w-md rounded-3xl p-6 border shadow-2xl ${
                  isDark ? 'bg-[#0E162E] border-slate-700 text-white' : 'bg-white border-[#E5E5DF] text-black'
                }`}
              >
                <h4 className="text-base font-bold font-serif-brand mb-1">
                  {language === 'ar' ? 'إنشاء مجموعة مخصصة' : 'Create Custom Shelf'}
                </h4>
                <p className="text-xs text-slate-400 mb-4 font-arabic">
                  {language === 'ar'
                    ? 'اكتبي اسماً للمجموعة مثل: "روتين الصباح"، "مفضلات الساحل"، أو "ترميم الحاجز"'
                    : 'Give your shelf a name like "Summer Routine" or "Brightening Products"'}
                </p>

                <form onSubmit={handleCreateNewShelf} className="space-y-3 font-arabic">
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {language === 'ar' ? 'اسم المجموعة *' : 'Shelf Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={newShelfTitle}
                      onChange={(e) => setNewShelfTitle(e.target.value)}
                      placeholder={language === 'ar' ? 'مثال: روتين العناية الصباحي' : 'e.g. Summer Glow Routine'}
                      className={`w-full py-2.5 px-3 rounded-xl text-xs border focus:outline-none focus:border-[#D4AF37] ${
                        isDark ? 'bg-[#141F3C] border-slate-700 text-white' : 'bg-[#F8FAFC] border-[#E5E5DF] text-black'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {language === 'ar' ? 'الوصف (اختياري)' : 'Description (optional)'}
                    </label>
                    <textarea
                      rows={2}
                      value={newShelfDescription}
                      onChange={(e) => setNewShelfDescription(e.target.value)}
                      placeholder={language === 'ar' ? 'المنتجات التي أستخدمها صباحاً للحصول على نضارة طبيعية...' : 'Products I use in the morning for a glowing barrier...'}
                      className={`w-full py-2 px-3 rounded-xl text-xs border focus:outline-none focus:border-[#D4AF37] ${
                        isDark ? 'bg-[#141F3C] border-slate-700 text-white' : 'bg-[#F8FAFC] border-[#E5E5DF] text-black'
                      }`}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsCreatingShelf(false)}
                      className={`px-4 py-2 rounded-xl text-xs cursor-pointer transition-colors ${
                        isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100'
                      }`}
                    >
                      {language === 'ar' ? 'إلغاء' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs shadow-md cursor-pointer"
                    >
                      {language === 'ar' ? 'إنشاء المجموعة' : 'Create Shelf'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Edit Shelf Modal */}
          {editingShelf && (
            <div
              onClick={() => setEditingShelf(null)}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={`w-full max-w-md rounded-3xl p-6 border shadow-2xl ${
                  isDark ? 'bg-[#0E162E] border-slate-700 text-white' : 'bg-white border-[#E5E5DF] text-black'
                }`}
              >
                <h4 className="text-base font-bold font-serif-brand mb-1">
                  {language === 'ar' ? 'تعديل بيانات المجموعة' : 'Edit Shelf Details'}
                </h4>
                <p className="text-xs text-slate-400 mb-4 font-arabic">
                  {language === 'ar'
                    ? 'يمكنكِ تعديل اسم المجموعة أو وصفها التوضيحي.'
                    : 'Update your shelf title and description.'}
                </p>

                <form onSubmit={handleSaveEditShelf} className="space-y-3 font-arabic">
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {language === 'ar' ? 'اسم المجموعة *' : 'Shelf Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={editShelfTitle}
                      onChange={(e) => setEditShelfTitle(e.target.value)}
                      className={`w-full py-2.5 px-3 rounded-xl text-xs border focus:outline-none focus:border-[#D4AF37] ${
                        isDark ? 'bg-[#141F3C] border-slate-700 text-white' : 'bg-[#F8FAFC] border-[#E5E5DF] text-black'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {language === 'ar' ? 'الوصف (اختياري)' : 'Description (optional)'}
                    </label>
                    <textarea
                      rows={2}
                      value={editShelfDescription}
                      onChange={(e) => setEditShelfDescription(e.target.value)}
                      className={`w-full py-2 px-3 rounded-xl text-xs border focus:outline-none focus:border-[#D4AF37] ${
                        isDark ? 'bg-[#141F3C] border-slate-700 text-white' : 'bg-[#F8FAFC] border-[#E5E5DF] text-black'
                      }`}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditingShelf(null)}
                      className={`px-4 py-2 rounded-xl text-xs cursor-pointer transition-colors ${
                        isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100'
                      }`}
                    >
                      {language === 'ar' ? 'إلغاء' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs shadow-md cursor-pointer"
                    >
                      {language === 'ar' ? 'حفظ التعديلات' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Delete Shelf Confirmation Modal (Replaces browser confirm) */}
          {shelfToDelete && (
            <div
              onClick={() => setShelfToDelete(null)}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={`w-full max-w-sm rounded-3xl p-6 border shadow-2xl text-center ${
                  isDark ? 'bg-[#0E162E] border-slate-700 text-white' : 'bg-white border-[#E5E5DF] text-black'
                }`}
              >
                <div className="w-12 h-12 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-500 flex items-center justify-center mx-auto mb-3">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <h4 className="text-base font-bold font-serif-brand mb-1">
                  {language === 'ar' ? 'حذف هذه المجموعة؟' : 'Delete this shelf?'}
                </h4>
                <p className="text-xs text-slate-400 mb-5 leading-relaxed font-arabic">
                  {language === 'ar'
                    ? `هل أنتِ متأكدة من حذف "${shelfToDelete.name}"؟ لن يتم حذف أي منتج من مكتبتكِ، وسيتم حذف تصنيف المجموعة فقط.`
                    : `Are you sure you want to delete "${shelfToDelete.name}"? Products will remain in your library.`}
                </p>

                <div className="flex items-center justify-center gap-2">
                  <button
                    onClick={() => setShelfToDelete(null)}
                    className={`px-4 py-2 rounded-xl text-xs border cursor-pointer font-arabic transition-colors ${
                      isDark
                        ? 'border-slate-700 text-slate-300 hover:text-white'
                        : 'border-[#D5D5CE] text-slate-700 hover:text-slate-950 bg-white hover:bg-slate-50'
                    }`}
                  >
                    {language === 'ar' ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    onClick={handleConfirmDeleteShelf}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md cursor-pointer font-arabic"
                  >
                    {language === 'ar' ? 'نعم، حذف المجموعة' : 'Yes, Delete Shelf'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* When a shelf is clicked, show its products view */}
          {selectedShelf ? (
            <div className="space-y-4">
              <div
                className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
                  isDark ? 'bg-[#0E162E] border-slate-700/80' : 'bg-white border-[#E5E5DF]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900 border border-slate-700 shrink-0 flex items-center justify-center">
                    {selectedShelf.coverImage ? (
                      <img src={selectedShelf.coverImage} alt={selectedShelf.name} className="w-full h-full object-cover" />
                    ) : (
                      <Layers className="w-5 h-5 text-[#D4AF37]/70" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-sm font-bold">{selectedShelf.name}</h4>
                    <p className="text-xs text-slate-400 font-arabic">
                      {selectedShelf.productIds.length} {language === 'ar' ? 'منتجات محفوظة في هذا الرف' : 'saved items'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={(e) => handleStartEditShelf(selectedShelf, e)}
                    className={`p-2 rounded-xl transition-colors cursor-pointer ${
                      isDark ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                    title={language === 'ar' ? 'تعديل المجموعة' : 'Edit Shelf'}
                  >
                    <Edit3 className="w-4 h-4 text-[#D4AF37]" />
                  </button>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShelfToDelete(selectedShelf);
                    }}
                    className="p-2 rounded-xl text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    title={language === 'ar' ? 'حذف المجموعة' : 'Delete Shelf'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedShelfProducts.length === 0 ? (
                <div
                  className={`text-center py-12 rounded-2xl border ${
                    isDark ? 'bg-[#0E162E] border-slate-800' : 'bg-white border-[#E5E5DF]'
                  }`}
                >
                  <FolderPlus className="w-8 h-8 text-[#D4AF37] mx-auto mb-2 opacity-60" />
                  <p className="text-xs text-slate-400 font-arabic">
                    {language === 'ar'
                      ? 'هذه المجموعة فارغة حالياً. اضغطي على "+ Shelf" في أي منتج لإضافته هنا!'
                      : 'This shelf is currently empty. Click "+ Shelf" on any product to save it here!'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
                  {selectedShelfProducts.map((p) => (
                    <div key={p.id} className="relative group flex flex-col">
                      <ProductCard
                        product={p}
                        status={findRankByIdOrAlias(userRanks, p.id) || 'unranked'}
                        onOpenQuickAction={onOpenQuickAction}
                        onCardClick={onCardClick}
                        isComparing={isProductIdInListOrAlias(comparingProductIds, p.id)}
                        onToggleCompare={onToggleCompare}
                        language={language}
                        theme={theme}
                      />
                      {/* Remove from Shelf button: Explicitly does NOT delete from userRanks */}
                      <button
                        onClick={(e) => handleRemoveFromShelf(p.id, e)}
                        className="absolute top-3 start-3 z-20 px-2 py-1 rounded-lg bg-rose-950/85 hover:bg-rose-600 text-rose-300 hover:text-white text-[10px] font-semibold flex items-center gap-1 backdrop-blur-sm transition-all border border-rose-500/40 shadow-sm cursor-pointer"
                        title={language === 'ar' ? 'إزالة من هذا الرف فقط' : 'Remove from this shelf'}
                      >
                        <X className="w-3 h-3" />
                        <span>{language === 'ar' ? 'إزالة من الرف' : 'Remove'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Visual Grid of Custom Shelves */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {shelves.map((shelf) => (
                <div
                  key={shelf.id}
                  onClick={() => setSelectedShelf(shelf)}
                  className={`group rounded-3xl border overflow-hidden cursor-pointer transition-all hover:scale-[1.02] ${
                    isDark
                      ? 'bg-[#111A3A] border-slate-700/80 hover:border-[#D4AF37]'
                      : 'bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-[0_4px_25px_rgba(10,17,40,0.05)]'
                  }`}
                >
                  {/* Cover Image Banner */}
                  <div className="h-36 w-full relative overflow-hidden bg-slate-900 flex items-center justify-center">
                    {shelf.coverImage ? (
                      <img
                        src={shelf.coverImage}
                        alt={shelf.name}
                        className="w-full h-full object-cover filter brightness-85 group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 text-slate-400">
                        <Layers className="w-7 h-7 text-[#D4AF37]/70" />
                        <span className="text-[10px] font-medium tracking-wide uppercase text-slate-400">
                          {language === 'ar' ? 'رف مخصص' : 'Custom Shelf'}
                        </span>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                    <div className="absolute bottom-3 start-3 end-3 flex items-center justify-between text-white">
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#D4AF37] text-slate-950 font-bold uppercase tracking-wider font-mono">
                        {shelf.productIds.length} {language === 'ar' ? 'منتج' : 'items'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={(e) => handleStartEditShelf(shelf, e)}
                          className="p-1.5 rounded-full bg-black/60 hover:bg-[#D4AF37] text-slate-300 hover:text-slate-950 transition-colors"
                          title={language === 'ar' ? 'تعديل' : 'Edit Shelf'}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setShelfToDelete(shelf);
                          }}
                          className="p-1.5 rounded-full bg-black/60 hover:bg-rose-500/80 text-slate-300 hover:text-white transition-colors"
                          title={language === 'ar' ? 'حذف المجموعة' : 'Delete Shelf'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Body Content */}
                  <div className="p-4 space-y-1">
                    <h4
                      className={`text-sm font-bold font-serif-brand truncate ${
                        isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                      }`}
                    >
                      {shelf.name}
                    </h4>
                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed font-arabic">
                      {shelf.description}
                    </p>
                    <div className="pt-2 flex items-center justify-between text-[11px] text-[#D4AF37] font-semibold font-arabic">
                      <span>{language === 'ar' ? 'استعراض المجموعة' : 'Open Shelf'}</span>
                      <ArrowRight className={`w-3.5 h-3.5 transition-transform ${language === 'ar' ? 'rotate-180 group-hover:-translate-x-1' : 'group-hover:translate-x-1'}`} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
