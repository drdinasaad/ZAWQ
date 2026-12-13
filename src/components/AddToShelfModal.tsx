import React, { useState } from 'react';
import { X, Bookmark, Plus, Check, FolderPlus, Sparkles } from 'lucide-react';
import { Product } from '../types';
import { CustomShelf, zawqStore } from '../services/store';
import { sanitizeImageUrl } from '../services/catalogSanitizer';
import { isProductIdInListOrAlias } from '../services/productIdentity';
import type { ShelfMutationEvent } from '../services/shelvesSyncService';

interface AddToShelfModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  shelves: CustomShelf[];
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
  onShelfUpdated: () => void;
  onShelfMutation?: (event: ShelfMutationEvent) => void;
}

export const AddToShelfModal: React.FC<AddToShelfModalProps> = ({
  isOpen,
  onClose,
  product,
  shelves,
  language,
  theme,
  onShelfUpdated,
  onShelfMutation,
}) => {
  const isDark = theme === 'dark';
  const [isCreatingShelf, setIsCreatingShelf] = useState(false);
  const [newShelfName, setNewShelfName] = useState('');
  const [newShelfDesc, setNewShelfDesc] = useState('');

  if (!isOpen || !product) return null;

  const handleToggleProductInShelf = (shelf: CustomShelf) => {
    const isIncluded = isProductIdInListOrAlias(shelf.productIds, product.id);
    if (isIncluded) {
      zawqStore.removeProductFromShelf(shelf.id, product.id);
      onShelfMutation?.({ type: 'remove_item', shelfId: shelf.id, productId: product.id });
    } else {
      zawqStore.addProductToShelf(shelf.id, product.id);
      onShelfMutation?.({
        type: 'add_item',
        shelfId: shelf.id,
        productId: product.id,
        shelfSnapshot: shelf,
      });
    }
    onShelfUpdated();
  };

  const handleCreateShelf = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShelfName.trim()) return;
    const shelf = zawqStore.createShelf(newShelfName.trim(), newShelfDesc.trim(), product.imageUrl);
    zawqStore.addProductToShelf(shelf.id, product.id);
    const updatedShelf =
      zawqStore.getShelves().find((s) => s.id === shelf.id) || {
        ...shelf,
        productIds: [product.id],
      };
    onShelfMutation?.({ type: 'create', shelf: updatedShelf });
    setNewShelfName('');
    setNewShelfDesc('');
    setIsCreatingShelf(false);
    onShelfUpdated();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-md rounded-3xl p-4 sm:p-6 shadow-2xl border transition-all ${
          isDark
            ? 'bg-[#0E162E] border-slate-700/80 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_4px_30px_rgba(10,17,40,0.08)]'
        } animate-in zoom-in-95 duration-200`}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className={`absolute top-4 end-4 p-2 rounded-full transition-colors cursor-pointer ${
            isDark
              ? 'text-slate-400 hover:text-white hover:bg-white/10'
              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
          }`}
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Product preview banner */}
        <div className="flex items-center gap-3 pb-4 mb-4 border-b border-slate-700/40 pe-8">
          <div className="w-12 h-14 rounded-xl overflow-hidden bg-slate-900 border border-slate-700/60 shrink-0 flex items-center justify-center">
            {sanitizeImageUrl(product.imageUrl) ? (
              <img src={sanitizeImageUrl(product.imageUrl)} alt={product.name} className="w-full h-full object-cover" />
            ) : (
              <Sparkles className="w-4 h-4 text-[#D4AF37]/70" />
            )}
          </div>
          <div className="min-w-0 flex-1 overflow-hidden">
            <span className="text-[10px] text-[#D4AF37] font-semibold uppercase tracking-wider">
              {product.brand}
            </span>
            <h4 className="text-sm font-bold truncate">{product.name}</h4>
            <p className="text-xs text-slate-400 font-arabic">
              {language === 'ar' ? 'أضيفي إلى مجموعاتكِ المخصصة' : 'Add to your Custom Shelves'}
            </p>
          </div>
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-base font-bold font-serif-brand flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-[#D4AF37]" />
            <span>{language === 'ar' ? 'مجموعاتي الخاصة' : 'My Shelves'}</span>
          </h3>
          <button
            onClick={() => setIsCreatingShelf(!isCreatingShelf)}
            className="text-xs font-semibold text-[#D4AF37] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'مجموعة جديدة' : 'New Shelf'}</span>
          </button>
        </div>

        {/* Create new shelf inline box */}
        {isCreatingShelf && (
          <form
            onSubmit={handleCreateShelf}
            className={`p-3.5 rounded-2xl border mb-3 space-y-2.5 animate-in fade-in duration-200 ${
              isDark ? 'bg-[#141E3D] border-[#D4AF37]/40' : 'bg-[#F8FAFC] border-[#D4AF37]/50'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37]">
              <FolderPlus className="w-4 h-4" />
              <span>{language === 'ar' ? 'إنشاء مجموعة جديدة' : 'Create Custom Shelf'}</span>
            </div>
            <input
              type="text"
              required
              value={newShelfName}
              onChange={(e) => setNewShelfName(e.target.value)}
              placeholder={language === 'ar' ? 'اسم المجموعة (مثال: روتين النضارة الصباحي)' : 'Shelf Name (e.g., Morning Glow)'}
              className={`w-full text-xs py-2 px-3 rounded-xl border focus:outline-none focus:border-[#D4AF37] ${
                isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-[#E5E5DF] text-black'
              }`}
            />
            <input
              type="text"
              value={newShelfDesc}
              onChange={(e) => setNewShelfDesc(e.target.value)}
              placeholder={language === 'ar' ? 'وصف مختصر (اختياري)' : 'Short description (optional)'}
              className={`w-full text-xs py-2 px-3 rounded-xl border focus:outline-none focus:border-[#D4AF37] ${
                isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-[#E5E5DF] text-black'
              }`}
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsCreatingShelf(false)}
                className={`px-3 py-1 rounded-lg text-xs transition-colors cursor-pointer ${
                  isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {language === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs cursor-pointer shadow-xs"
              >
                {language === 'ar' ? 'حفظ وإضافة' : 'Save & Add'}
              </button>
            </div>
          </form>
        )}

        {/* Existing Shelves list */}
        <div className="space-y-2 max-h-60 overflow-y-auto pe-1">
          {shelves.length === 0 ? (
            <div className={`text-center py-6 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {language === 'ar'
                ? 'لا توجد مجموعات بعد. اضغطي على "مجموعة جديدة" لإنشاء أول رف لكِ!'
                : 'No custom shelves yet. Click "+ New Shelf" to create your first one!'}
            </div>
          ) : (
            shelves.map((shelf) => {
              const isIncluded = isProductIdInListOrAlias(shelf.productIds, product.id);
              return (
                <div
                  key={shelf.id}
                  onClick={() => handleToggleProductInShelf(shelf)}
                  className={`flex items-center justify-between gap-2 p-3 rounded-2xl border cursor-pointer transition-all ${
                    isIncluded
                      ? isDark
                        ? 'bg-[#18254A] border-[#D4AF37] shadow-sm'
                        : 'bg-[#FDF9EE] border-[#D4AF37] shadow-sm'
                      : isDark
                      ? 'bg-[#121B38] border-slate-700/80 hover:border-slate-500'
                      : 'bg-white border-[#E5E5DF] hover:border-[#D4AF37]/50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl overflow-hidden bg-slate-900 border border-slate-700/60 shrink-0 flex items-center justify-center">
                      {shelf.coverImage ? (
                        <img src={shelf.coverImage} alt={shelf.name} className="w-full h-full object-cover" />
                      ) : (
                        <Sparkles className="w-4 h-4 text-[#D4AF37]/70" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h5 className="text-xs font-bold leading-tight truncate">{shelf.name}</h5>
                      <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {shelf.productIds.length} {language === 'ar' ? 'منتج' : 'products'}
                      </span>
                    </div>
                  </div>

                  <div
                    className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      isIncluded
                        ? 'bg-[#D4AF37] border-[#D4AF37] text-slate-950'
                        : isDark
                        ? 'border-slate-600 text-transparent'
                        : 'border-slate-300 text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Done button */}
        <div className={`mt-5 pt-3 border-t flex justify-end ${isDark ? 'border-slate-700/40' : 'border-slate-200'}`}>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs shadow-md shadow-[#D4AF37]/20 hover:brightness-110 cursor-pointer"
          >
            {language === 'ar' ? 'تم الحفظ' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};
