import React from 'react';
import { X, Library, TrendingUp, Video, Award, Users, ChevronRight } from 'lucide-react';

interface LibrarySourcesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectSource: (sourceId: 'library' | 'trends' | 'vloggers' | 'editors' | 'community') => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

const SOURCES = [
  {
    id: 'library' as const,
    titleEn: 'Your Library',
    titleAr: 'مكتبتي',
    descEn: 'Your personal collection',
    descAr: 'مجموعتكِ المحفوظة وسجل تقييماتك',
    icon: Library,
  },
  {
    id: 'trends' as const,
    titleEn: 'Trends',
    titleAr: 'ترندات',
    descEn: "What's popular on TikTok & Instagram now",
    descAr: 'المنتجات الأكثر رواجاً على تيك توك وإنستغرام',
    icon: TrendingUp,
  },
  {
    id: 'vloggers' as const,
    titleEn: 'Vloggers',
    titleAr: 'مؤثرين',
    descEn: 'Trusted beauty creators & influencers',
    descAr: 'ترشيحات صناع محتوى التجميل الموثوقين',
    icon: Video,
  },
  {
    id: 'editors' as const,
    titleEn: "Editors' Picks",
    titleAr: 'اختيارات المحررين',
    descEn: 'Curated by dermatologists & beauty editors',
    descAr: 'مختارات أطباء الجلد وخبراء العناية بالبشرة',
    icon: Award,
  },
  {
    id: 'community' as const,
    titleEn: 'Community',
    titleAr: 'المجتمع',
    descEn: 'Real people, real unvarnished reviews in Egypt',
    descAr: 'تجارب وتقييمات حقيقية من مجتمع ذوق في مصر',
    icon: Users,
  },
];

export const LibrarySourcesModal: React.FC<LibrarySourcesModalProps> = ({
  isOpen,
  onClose,
  onSelectSource,
  language,
  theme,
}) => {
  if (!isOpen) return null;
  const isDark = theme === 'dark';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-md rounded-2xl border shadow-2xl p-6 overflow-hidden ${
          isDark
            ? 'bg-[#1C2541] border-[#D4AF37]/30 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128]'
        }`}
      >
        {/* Header */}
        <div className={`flex items-center justify-between pb-3 border-b mb-4 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <div>
            <h3 className="text-lg font-bold font-serif-brand font-arabic">
              {language === 'ar' ? 'مصادر الإضافة للمكتبة' : 'Library Sources'}
            </h3>
            <p className="text-xs text-slate-400 font-arabic">
              {language === 'ar'
                ? 'من أين ترغبين في إضافة منتجات للوحة التقييم؟'
                : 'Where would you like to add products from?'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Source Cards */}
        <div className="flex flex-col gap-2.5">
          {SOURCES.map((source) => {
            const Icon = source.icon;
            return (
              <button
                key={source.id}
                onClick={() => {
                  onSelectSource(source.id);
                  onClose();
                }}
                className={`group flex items-center justify-between p-3.5 rounded-xl border transition-all cursor-pointer text-left ${
                  isDark
                    ? 'bg-[#10192d] hover:bg-[#15223c] border-slate-800 hover:border-[#D4AF37]/60'
                    : 'bg-[#F5F5F0] hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-sm'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center text-[#D4AF37] group-hover:scale-105 transition-transform ${
                      isDark ? 'bg-[#0A1128] border-slate-700/60' : 'bg-white border-[#E5E5DF]'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold group-hover:text-[#D4AF37] transition-colors font-arabic">
                      {language === 'ar' ? source.titleAr : `${source.titleEn} (${source.titleAr})`}
                    </h4>
                    <p className="text-xs text-slate-400">
                      {language === 'ar' ? source.descAr : source.descEn}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-[#D4AF37] group-hover:translate-x-0.5 transition-all" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
