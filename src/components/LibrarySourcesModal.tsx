import React, { useState } from 'react';
import {
  X,
  Library,
  TrendingUp,
  Video,
  Award,
  Users,
  ChevronRight,
  Sparkles,
  ExternalLink,
  Heart,
  Bookmark,
  CheckCircle2,
} from 'lucide-react';

export interface CommunityLibraryItem {
  id: string;
  nameEn: string;
  nameAr: string;
  curatorName: string;
  curatorRoleEn: string;
  curatorRoleAr: string;
  curatorAvatar: string;
  coverImage: string;
  type: 'editor' | 'vlogger' | 'user';
  itemCount: number;
  likesCount: number;
  tags: string[];
}

interface LibrarySourcesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectSource: (sourceId: 'library' | 'trends' | 'vloggers' | 'editors' | 'community') => void;
  onBrowseLibrary?: (library: CommunityLibraryItem) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const COMMUNITY_LIBRARIES: CommunityLibraryItem[] = [
  {
    id: 'dr-salma-acne',
    nameEn: 'Dr. Salma’s Acne & Pore Refining Protocol',
    nameAr: 'بروتوكول د. سلمى لعلاج الحبوب والمسام الواسعة',
    curatorName: 'Dr. Salma Soliman',
    curatorRoleEn: 'Board-Certified Cairo Dermatologist',
    curatorRoleAr: 'أخصائية جلدية وتجميل - القاهرة',
    curatorAvatar: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=150&auto=format&fit=crop&q=80',
    coverImage: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=600&auto=format&fit=crop&q=80',
    type: 'editor',
    itemCount: 8,
    likesCount: 1420,
    tags: ['Salicylic Acid', 'Effaclar', 'CeraVe SA', 'Non-Comedogenic'],
  },
  {
    id: 'farida-glass-skin',
    nameEn: 'Farida’s Cairo Summer Glass Skin Routine',
    nameAr: 'روتين فريدة للبشرة الزجاجية في صيف القاهرة',
    curatorName: 'Farida Beauty',
    curatorRoleEn: 'Beauty Content Creator (145k followers)',
    curatorRoleAr: 'صانعة محتوى تجميل موثقة (145 ألف متابع)',
    curatorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    coverImage: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=600&auto=format&fit=crop&q=80',
    type: 'vlogger',
    itemCount: 12,
    likesCount: 2890,
    tags: ['COSRX Snail', 'Niacinamide', 'Dewy Sunscreen', 'K-Beauty'],
  },
  {
    id: 'omar-oud-vault',
    nameEn: 'Omar’s Eastern Amber & Smoky Oud Vault',
    nameAr: 'خزانة عمر لعطور العود والعنبر والفانيلا الدافئة',
    curatorName: 'Omar El-Attar',
    curatorRoleEn: 'Niche Fragrance Enthusiast & Reviewer',
    curatorRoleAr: 'جامع عطور النيش والعطور الشرقية',
    curatorAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    coverImage: 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=600&auto=format&fit=crop&q=80',
    type: 'user',
    itemCount: 9,
    likesCount: 975,
    tags: ['Oud', 'Vanilla', 'Amber', 'Winter Sillage'],
  },
  {
    id: 'nour-barrier-rescue',
    nameEn: 'Nour’s Retinol & Peeling Barrier Rescuers',
    nameAr: 'منقذات حاجز البشرة المتهتك والتهاب التقشير',
    curatorName: 'Nourhan Mostafa',
    curatorRoleEn: 'Zawq Top Verified Reviewer (32 Reviews)',
    curatorRoleAr: 'مراجِعة موثقة في ذوق (32 مراجعة)',
    curatorAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
    coverImage: 'https://images.unsplash.com/photo-1608248597359-0a149a37704b?w=600&auto=format&fit=crop&q=80',
    type: 'user',
    itemCount: 7,
    likesCount: 640,
    tags: ['Ceramides', 'Centella', 'Cicaplast', 'Soothing'],
  },
  {
    id: 'yara-pharmacy-gems',
    nameEn: 'Yara’s Egyptian Pharmacy Affordable Gems',
    nameAr: 'كنوز الصيدليات المصرية البديلة للماركات العالمية',
    curatorName: 'Yara Skincare Editor',
    curatorRoleEn: 'Zawq Editorial Team',
    curatorRoleAr: 'فريق تحرير منصة ذوق',
    curatorAvatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80',
    coverImage: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=600&auto=format&fit=crop&q=80',
    type: 'editor',
    itemCount: 11,
    likesCount: 3120,
    tags: ['Under 200 EGP', 'Egyptian Made', 'Dupes', 'Cruelty Free'],
  },
];

export const LibrarySourcesModal: React.FC<LibrarySourcesModalProps> = ({
  isOpen,
  onClose,
  onSelectSource,
  onBrowseLibrary,
  language,
  theme,
}) => {
  if (!isOpen) return null;
  const isDark = theme === 'dark';
  const [filterType, setFilterType] = useState<'all' | 'editor' | 'vlogger' | 'user'>('all');

  const filteredLibraries =
    filterType === 'all'
      ? COMMUNITY_LIBRARIES
      : COMMUNITY_LIBRARIES.filter((lib) => lib.type === filterType);

  const handleBrowse = (lib: CommunityLibraryItem) => {
    if (onBrowseLibrary) {
      onBrowseLibrary(lib);
    } else {
      onSelectSource(lib.type === 'editor' ? 'editors' : lib.type === 'vlogger' ? 'vloggers' : 'community');
    }
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-2xl max-h-[90vh] rounded-3xl border shadow-2xl p-4 sm:p-6 overflow-hidden flex flex-col ${
          isDark
            ? 'bg-[#0E162E] border-[#D4AF37]/40 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128]'
        }`}
      >
        {/* Header */}
        <div className={`flex items-center justify-between gap-2 pb-3 border-b mb-3 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/50 flex items-center justify-center text-[#D4AF37] shrink-0">
              <Library className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-bold font-serif-brand font-arabic flex items-center flex-wrap gap-2">
                <span>{language === 'ar' ? 'مكتبات المجتمع والمؤثرين' : 'Community & Creator Libraries'}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] font-sans font-bold">
                  Curated
                </span>
              </h3>
              <p className="text-xs text-slate-400 font-arabic">
                {language === 'ar'
                  ? 'تصفحي مكتبات حقيقية من صناع المحتوى وأطباء الجلدية والمستخدمين في مصر'
                  : 'Browse authentic libraries from editors, top vloggers, and fellow beauty enthusiasts.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
              isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 pb-3 max-w-full overflow-x-auto no-scrollbar">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              filterType === 'all'
                ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                : isDark
                ? 'bg-[#152243] text-slate-300 hover:bg-[#1a2b55]'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {language === 'ar' ? 'الكل' : 'All Libraries'} ({COMMUNITY_LIBRARIES.length})
          </button>
          <button
            onClick={() => setFilterType('editor')}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
              filterType === 'editor'
                ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                : isDark
                ? 'bg-[#152243] text-slate-300 hover:bg-[#1a2b55]'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'أطباء ومحررين' : 'Derms & Editors'}</span>
          </button>
          <button
            onClick={() => setFilterType('vlogger')}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
              filterType === 'vlogger'
                ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                : isDark
                ? 'bg-[#152243] text-slate-300 hover:bg-[#1a2b55]'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'صناع محتوى' : 'Vloggers'}</span>
          </button>
          <button
            onClick={() => setFilterType('user')}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
              filterType === 'user'
                ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                : isDark
                ? 'bg-[#152243] text-slate-300 hover:bg-[#1a2b55]'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'أعضاء زوق' : 'Community Members'}</span>
          </button>
        </div>

        {/* Real Community Libraries Grid */}
        <div className="flex-1 overflow-y-auto pe-1 space-y-3">
          {filteredLibraries.map((lib) => (
            <div
              key={lib.id}
              className={`group rounded-2xl border p-3.5 sm:p-4 transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
                isDark
                  ? 'bg-[#090F24] hover:bg-[#111A3A] border-slate-800 hover:border-[#D4AF37]/60'
                  : 'bg-slate-50 hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-xs'
              }`}
            >
              {/* Left: Cover Image + Creator + Info */}
              <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                {/* Visual Cover Image */}
                <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border border-slate-700 shrink-0 shadow-md">
                  <img
                    src={lib.coverImage}
                    alt={lib.nameEn}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    referrerPolicy="no-referrer"
                  />
                  <span className="absolute bottom-1 end-1 px-1.5 py-0.5 rounded-md bg-slate-950/80 backdrop-blur-xs text-[#D4AF37] text-[10px] font-mono font-bold">
                    {lib.itemCount} items
                  </span>
                </div>

                {/* Details */}
                <div className="min-w-0 flex-1">
                  {/* Curator Bar */}
                  <div className="flex items-center flex-wrap gap-1.5 mb-1">
                    <img
                      src={lib.curatorAvatar}
                      alt={lib.curatorName}
                      className="w-5 h-5 rounded-full object-cover border border-[#D4AF37]"
                      referrerPolicy="no-referrer"
                    />
                    <span className={`text-xs font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{lib.curatorName}</span>
                    <span
                      className={`text-[9px] px-2 py-0.5 rounded-full font-semibold uppercase ${
                        lib.type === 'editor'
                          ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                          : lib.type === 'vlogger'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      }`}
                    >
                      {language === 'ar' ? lib.curatorRoleAr : lib.curatorRoleEn}
                    </span>
                  </div>

                  {/* Title */}
                  <h4
                    className={`text-sm sm:text-base font-bold font-arabic line-clamp-1 group-hover:text-[#D4AF37] transition-colors ${
                      isDark ? 'text-white' : 'text-[#0A1128]'
                    }`}
                  >
                    {language === 'ar' ? lib.nameAr : lib.nameEn}
                  </h4>

                  {/* Tags */}
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {lib.tags.slice(0, 3).map((tag, idx) => (
                      <span
                        key={idx}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800/60 text-slate-300 border border-slate-700/60 font-mono"
                      >
                        #{tag}
                      </span>
                    ))}
                    <span className="text-[10px] text-slate-400 flex items-center gap-1 ms-1 font-mono">
                      <Heart className="w-3 h-3 text-rose-500 fill-rose-500" />
                      <span>{lib.likesCount}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: Working Browse Button */}
              <div className="w-full sm:w-auto flex items-center justify-end shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800">
                <button
                  onClick={() => handleBrowse(lib)}
                  className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs shadow-md hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{language === 'ar' ? 'تصفحي المكتبة' : 'Browse'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
