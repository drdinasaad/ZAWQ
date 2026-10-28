import React, { useState } from 'react';
import { Search, Heart, ThumbsUp, Bookmark, X, Sparkles, Share2, ArrowRight, Plus, FolderPlus, Layers, Trash2, Check, ExternalLink, ArrowRightLeft } from 'lucide-react';
import { Product, ProductStatus } from '../types';
import { CustomShelf, zawqStore } from '../services/store';
import { ProductCard } from './ProductCard';

interface LibraryViewProps {
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  shelves: CustomShelf[];
  onOpenQuickAction: (product: Product, e: React.MouseEvent) => void;
  onCardClick: (product: Product) => void;
  onExploreTrends: () => void;
  onStartRanking: () => void;
  onShareLibrary: () => void;
  onOpenAddToShelf: (product: Product) => void;
  onShelfUpdated: () => void;
  onToggleCompare?: (product: Product, e?: React.MouseEvent) => void;
  comparingProductIds?: string[];
  onOpenCompare?: () => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

type MainLibraryTab = 'tried' | 'want_to_try' | 'my_shelves';
type TierFilter = 'all' | 'favorite' | 'recommend' | 'maybe' | 'skip';

export const LibraryView: React.FC<LibraryViewProps> = ({
  products,
  userRanks,
  shelves,
  onOpenQuickAction,
  onCardClick,
  onExploreTrends,
  onStartRanking,
  onShareLibrary,
  onOpenAddToShelf,
  onShelfUpdated,
  onToggleCompare,
  comparingProductIds = [],
  onOpenCompare,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [mainTab, setMainTab] = useState<MainLibraryTab>('tried');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedShelf, setSelectedShelf] = useState<CustomShelf | null>(null);

  // New shelf creation modal state
  const [isCreatingShelf, setIsCreatingShelf] = useState(false);
  const [newShelfTitle, setNewShelfTitle] = useState('');
  const [newShelfDescription, setNewShelfDescription] = useState('');

  // 1. "Tried" Products (Ranked as Favorite, Recommend, Maybe, or Skip)
  const triedProducts = products.filter((p) => {
    const status = userRanks[p.id];
    return status === 'favorite' || status === 'recommend' || status === 'maybe' || status === 'skip';
  });

  const filteredTriedProducts = triedProducts.filter((p) => {
    if (tierFilter !== 'all' && userRanks[p.id] !== tierFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q);
  });

  // 2. "Want to Try" Products (Wishlist)
  const wantToTryProducts = products.filter((p) => userRanks[p.id] === 'wishlist').filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q);
  });

  // 3. Products in Selected Custom Shelf
  const selectedShelfProducts = selectedShelf
    ? products.filter((p) => selectedShelf.productIds.includes(p.id))
    : [];

  const handleCreateNewShelf = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShelfTitle.trim()) return;
    const firstImg = products[0]?.imageUrl || '/src/assets/images/hero_skincare_bottles_stone_1792766346523.jpg';
    zawqStore.createShelf(newShelfTitle.trim(), newShelfDescription.trim(), firstImg);
    setNewShelfTitle('');
    setNewShelfDescription('');
    setIsCreatingShelf(false);
    onShelfUpdated();
  };

  const handleDeleteShelf = (shelfId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm(language === 'ar' ? 'هل أنت متأكدة من حذف هذه المجموعة؟' : 'Delete this custom shelf?')) {
      zawqStore.deleteShelf(shelfId);
      if (selectedShelf?.id === shelfId) setSelectedShelf(null);
      onShelfUpdated();
    }
  };

  const handleRemoveFromShelf = (productId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (selectedShelf) {
      zawqStore.removeProductFromShelf(selectedShelf.id, productId);
      // update local view
      setSelectedShelf({
        ...selectedShelf,
        productIds: selectedShelf.productIds.filter((id) => id !== productId),
      });
      onShelfUpdated();
    }
  };

  return (
    <div id="library-container" className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 animate-in fade-in duration-300">
      {/* Header Bar */}
      <div
        className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-5 border-b ${
          isDark ? 'border-slate-800' : 'border-[#E5E5DF]'
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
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
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            {language === 'ar'
              ? 'صنفي تجاربكِ في مستويات مستقلة ونظمي روتيناتكِ في مجموعات مخصصة'
              : 'Independent Status (Tried/Want to Try) & Custom Organization (My Shelves)'}
          </p>
        </div>

        {/* Action Buttons: Compare + Share Dynamic Card + Rank More */}
        <div className="flex items-center gap-2.5">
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
                {comparingProductIds.length > 0 && ` (${comparingProductIds.length}/2)`}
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
            <span className="font-arabic">{language === 'ar' ? 'مشاركة الرف' : 'Share Shelf'}</span>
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

      {/* 3 Main Information Architecture Tabs (Separating Status from Organization) */}
      <div className="flex flex-wrap items-center justify-between gap-4 mt-6 mb-4">
        <div
          className={`flex items-center p-1 rounded-2xl border ${
            isDark ? 'bg-[#0E162E] border-slate-800' : 'bg-white border-[#E5E5DF] shadow-sm'
          }`}
        >
          {/* Tab 1: Tried (Status) */}
          <button
            onClick={() => {
              setMainTab('tried');
              setSelectedShelf(null);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              mainTab === 'tried'
                ? 'bg-[#D4AF37] text-slate-950 shadow-md shadow-[#D4AF37]/20'
                : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-black'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'تمت تجربتها (Tried)' : 'Tried (Tiers)'}</span>
            <span className="text-[10px] opacity-80">({triedProducts.length})</span>
          </button>

          {/* Tab 2: Want to Try (Status) */}
          <button
            onClick={() => {
              setMainTab('want_to_try');
              setSelectedShelf(null);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              mainTab === 'want_to_try'
                ? 'bg-[#D4AF37] text-slate-950 shadow-md shadow-[#D4AF37]/20'
                : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-black'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'أرغب بتجربتها' : 'Want to Try'}</span>
            <span className="text-[10px] opacity-80">({wantToTryProducts.length})</span>
          </button>

          {/* Tab 3: My Shelves (Organization) */}
          <button
            onClick={() => setMainTab('my_shelves')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              mainTab === 'my_shelves'
                ? 'bg-[#D4AF37] text-slate-950 shadow-md shadow-[#D4AF37]/20'
                : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-black'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'مجموعاتي (My Shelves)' : 'My Shelves'}</span>
            <span className="text-[10px] opacity-80">({shelves.length})</span>
          </button>
        </div>

        {/* Local Search Input */}
        {mainTab !== 'my_shelves' && (
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={language === 'ar' ? 'ابحثي في مكتبتك...' : 'Filter in library...'}
              className={`w-full py-2 pl-9 pr-3 rounded-xl text-xs border focus:outline-none focus:border-[#D4AF37] ${
                isDark ? 'bg-[#121B38] border-slate-700 text-white' : 'bg-white border-[#E5E5DF] text-black'
              }`}
            />
          </div>
        )}
      </div>

      {/* SUB-VIEW 1: TRIED (Status with Tiers chips) */}
      {mainTab === 'tried' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Tier Filter Chips */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => setTierFilter('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border ${
                tierFilter === 'all'
                  ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37]'
                  : isDark
                  ? 'bg-[#141F3C] text-slate-300 border-slate-700'
                  : 'bg-white text-slate-700 border-[#E5E5DF]'
              }`}
            >
              All Tiers ({triedProducts.length})
            </button>
            <button
              onClick={() => setTierFilter('favorite')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border flex items-center gap-1.5 ${
                tierFilter === 'favorite'
                  ? 'bg-amber-400 text-slate-950 border-amber-400'
                  : isDark
                  ? 'bg-[#141F3C] text-amber-300 border-amber-500/30'
                  : 'bg-white text-amber-600 border-amber-300'
              }`}
            >
              <Heart className="w-3.5 h-3.5 fill-current" />
              <span>Favorite</span>
            </button>
            <button
              onClick={() => setTierFilter('recommend')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border flex items-center gap-1.5 ${
                tierFilter === 'recommend'
                  ? 'bg-blue-400 text-slate-950 border-blue-400'
                  : isDark
                  ? 'bg-[#141F3C] text-blue-300 border-blue-500/30'
                  : 'bg-white text-blue-600 border-blue-300'
              }`}
            >
              <ThumbsUp className="w-3.5 h-3.5 fill-current" />
              <span>Recommend</span>
            </button>
            <button
              onClick={() => setTierFilter('maybe')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border ${
                tierFilter === 'maybe'
                  ? 'bg-purple-400 text-slate-950 border-purple-400'
                  : isDark
                  ? 'bg-[#141F3C] text-purple-300 border-purple-500/30'
                  : 'bg-white text-purple-600 border-purple-300'
              }`}
            >
              🤔 Maybe
            </button>
            <button
              onClick={() => setTierFilter('skip')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border ${
                tierFilter === 'skip'
                  ? 'bg-rose-400 text-slate-950 border-rose-400'
                  : isDark
                  ? 'bg-[#141F3C] text-rose-300 border-rose-500/30'
                  : 'bg-white text-rose-600 border-rose-300'
              }`}
            >
              ❌ Skip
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
              <h4 className="text-base font-bold font-serif-brand">No tried products in this tier</h4>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                Rank products from the Home catalog or Quick Swipe board to build your taste tiers.
              </p>
              <button
                onClick={onStartRanking}
                className="mt-4 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs"
              >
                Start Ranking Products
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {filteredTriedProducts.map((p) => (
                <div key={p.id} className="relative group">
                  <ProductCard
                    product={p}
                    status={userRanks[p.id] || 'unranked'}
                    onOpenQuickAction={onOpenQuickAction}
                    onCardClick={onCardClick}
                    isComparing={comparingProductIds.includes(p.id)}
                    onToggleCompare={onToggleCompare}
                    language={language}
                    theme={theme}
                  />
                  {/* Secondary Action: Add to Shelf Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenAddToShelf(p);
                    }}
                    className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-lg bg-black/70 hover:bg-[#D4AF37] hover:text-slate-950 text-white text-[10px] font-semibold flex items-center gap-1 backdrop-blur-sm transition-all border border-slate-700 shadow-sm cursor-pointer"
                    title="Add to Custom Shelf"
                  >
                    <Bookmark className="w-3 h-3" />
                    <span>+ Shelf</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 2: WANT TO TRY (Wishlist Status) */}
      {mainTab === 'want_to_try' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {wantToTryProducts.length === 0 ? (
            <div
              className={`text-center py-16 rounded-3xl border ${
                isDark ? 'bg-[#0E162E] border-slate-800' : 'bg-white border-[#E5E5DF]'
              }`}
            >
              <Bookmark className="w-10 h-10 text-[#D4AF37] mx-auto mb-3 opacity-60" />
              <h4 className="text-base font-bold font-serif-brand">Your Want to Try list is empty</h4>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                Explore trending serums and click "Want to Try" to save what you plan to sample.
              </p>
              <button
                onClick={onExploreTrends}
                className="mt-4 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs"
              >
                Explore Trending Serums
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {wantToTryProducts.map((p) => (
                <div key={p.id} className="relative group">
                  <ProductCard
                    product={p}
                    status={userRanks[p.id] || 'unranked'}
                    onOpenQuickAction={onOpenQuickAction}
                    onCardClick={onCardClick}
                    isComparing={comparingProductIds.includes(p.id)}
                    onToggleCompare={onToggleCompare}
                    language={language}
                    theme={theme}
                  />
                  {/* Secondary Action: Add to Shelf Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenAddToShelf(p);
                    }}
                    className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-lg bg-black/70 hover:bg-[#D4AF37] hover:text-slate-950 text-white text-[10px] font-semibold flex items-center gap-1 backdrop-blur-sm transition-all border border-slate-700 shadow-sm cursor-pointer"
                    title="Add to Custom Shelf"
                  >
                    <Bookmark className="w-3 h-3" />
                    <span>+ Shelf</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 3: MY SHELVES (Independent Organization) */}
      {mainTab === 'my_shelves' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Subview Header with "+ Create New Shelf" */}
          <div className="flex items-center justify-between">
            <div>
              <h3
                className={`text-lg font-bold font-serif-brand ${
                  isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                }`}
              >
                {selectedShelf ? selectedShelf.name : language === 'ar' ? 'مجموعاتي المخصصة' : 'Custom Shelves'}
              </h3>
              <p className="text-xs text-slate-400">
                {selectedShelf
                  ? selectedShelf.description
                  : language === 'ar'
                  ? 'نظمي منتجاتكِ حسب المواسم، الروتين الصباحي، أو أهداف البشرة'
                  : 'Group serums by Season, Morning Routine, or Skincare Goals'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {selectedShelf && (
                <button
                  onClick={() => setSelectedShelf(null)}
                  className="px-3 py-1.5 rounded-xl border border-slate-700 text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  {language === 'ar' ? 'عرض جميع المجموعات' : 'All Shelves'}
                </button>
              )}

              <button
                onClick={() => setIsCreatingShelf(true)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs shadow-md shadow-[#D4AF37]/20 hover:brightness-110 cursor-pointer"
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
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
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
                <p className="text-xs text-slate-400 mb-4">
                  {language === 'ar'
                    ? 'اكتبي اسماً للمجموعة مثل: "روتين الصيف" أو "تفتيح ونضارة"'
                    : 'Give your shelf a name like "Summer Routine" or "Brightening Products"'}
                </p>

                <form onSubmit={handleCreateNewShelf} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {language === 'ar' ? 'اسم المجموعة *' : 'Shelf Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={newShelfTitle}
                      onChange={(e) => setNewShelfTitle(e.target.value)}
                      placeholder="e.g. Summer Glow Routine"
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
                      placeholder="Products I use during beach trips in Sahel..."
                      className={`w-full py-2 px-3 rounded-xl text-xs border focus:outline-none focus:border-[#D4AF37] ${
                        isDark ? 'bg-[#141F3C] border-slate-700 text-white' : 'bg-[#F8FAFC] border-[#E5E5DF] text-black'
                      }`}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsCreatingShelf(false)}
                      className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white"
                    >
                      {language === 'ar' ? 'إلغاء' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs shadow-md"
                    >
                      {language === 'ar' ? 'إنشاء' : 'Create Shelf'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* When a shelf is clicked, show its products view */}
          {selectedShelf ? (
            <div className="space-y-4">
              <div
                className={`p-4 rounded-2xl border flex items-center justify-between ${
                  isDark ? 'bg-[#0E162E] border-slate-700/80' : 'bg-white border-[#E5E5DF]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900 border border-slate-700 shrink-0">
                    <img src={selectedShelf.coverImage} alt={selectedShelf.name} className="w-full h-full object-cover" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold">{selectedShelf.name}</h4>
                    <p className="text-xs text-slate-400">
                      {selectedShelf.productIds.length} {language === 'ar' ? 'منتجات محفوظة' : 'saved items'}
                    </p>
                  </div>
                </div>

                <button
                  onClick={(e) => handleDeleteShelf(selectedShelf.id, e)}
                  className="p-2 rounded-xl text-rose-400 hover:bg-rose-500/10 transition-colors"
                  title="Delete Shelf"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {selectedShelfProducts.length === 0 ? (
                <div
                  className={`text-center py-12 rounded-2xl border ${
                    isDark ? 'bg-[#0E162E] border-slate-800' : 'bg-white border-[#E5E5DF]'
                  }`}
                >
                  <FolderPlus className="w-8 h-8 text-[#D4AF37] mx-auto mb-2 opacity-60" />
                  <p className="text-xs text-slate-400">
                    {language === 'ar'
                      ? 'هذه المجموعة فارغة حالياً. اضغطي على "+ Shelf" في أي منتج لإضافته هنا!'
                      : 'This shelf is currently empty. Click "+ Shelf" on any product to save it here!'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                  {selectedShelfProducts.map((p) => (
                    <div key={p.id} className="relative group">
                      <ProductCard
                        product={p}
                        status={userRanks[p.id] || 'unranked'}
                        onOpenQuickAction={onOpenQuickAction}
                        onCardClick={onCardClick}
                        isComparing={comparingProductIds.includes(p.id)}
                        onToggleCompare={onToggleCompare}
                        language={language}
                        theme={theme}
                      />
                      <button
                        onClick={(e) => handleRemoveFromShelf(p.id, e)}
                        className="absolute top-3 left-3 z-20 px-2 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-600 text-rose-300 hover:text-white text-[10px] font-semibold flex items-center gap-1 backdrop-blur-sm transition-all border border-rose-500/40 shadow-sm cursor-pointer"
                        title="Remove from this Shelf"
                      >
                        <X className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Visual Grid of Custom Shelves matching user request */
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
                  <div className="h-36 w-full relative overflow-hidden bg-slate-900">
                    <img
                      src={shelf.coverImage}
                      alt={shelf.name}
                      className="w-full h-full object-cover filter brightness-85 group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white">
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#D4AF37] text-slate-950 font-bold uppercase tracking-wider">
                        {shelf.productIds.length} {language === 'ar' ? 'منتج' : 'items'}
                      </span>
                      <button
                        onClick={(e) => handleDeleteShelf(shelf.id, e)}
                        className="p-1.5 rounded-full bg-black/60 hover:bg-rose-500/80 text-slate-300 hover:text-white transition-colors"
                        title="Delete Shelf"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                      {shelf.description}
                    </p>
                    <div className="pt-2 flex items-center justify-between text-[11px] text-[#D4AF37] font-semibold">
                      <span>{language === 'ar' ? 'استعراض المجموعة' : 'Open Shelf'}</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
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
