import React from 'react';
import { Droplet, Sparkles, Scissors, Wine, Heart, Wrench } from 'lucide-react';
import { Category } from '../types';

interface CategoryBarProps {
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

const CATEGORIES: { id: Category; labelEn: string; labelAr: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'Skincare', labelEn: 'Skincare', labelAr: 'العناية بالبشرة', icon: Droplet },
  { id: 'Makeup', labelEn: 'Makeup', labelAr: 'المكياج', icon: Sparkles },
  { id: 'Haircare', labelEn: 'Haircare', labelAr: 'العناية بالشعر', icon: Scissors },
  { id: 'Fragrance', labelEn: 'Fragrance', labelAr: 'العطور', icon: Wine },
  { id: 'Bodycare', labelEn: 'Bodycare', labelAr: 'العناية بالجسم', icon: Heart },
  { id: 'Tools', labelEn: 'Tools', labelAr: 'الأدوات والأجهزة', icon: Wrench },
];

export const CategoryBar: React.FC<CategoryBarProps> = ({
  selectedCategory,
  onSelectCategory,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';

  return (
    <div className="w-full overflow-x-auto no-scrollbar py-2">
      <div className="flex items-center gap-2.5 min-w-max">
        <button
          onClick={() => onSelectCategory('all')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
            selectedCategory === 'all'
              ? 'bg-[#D4AF37] text-slate-950 font-bold border-[#D4AF37] shadow-xs'
              : isDark
              ? 'bg-[#1C2541] text-slate-300 border-slate-700/80 hover:border-slate-600 hover:text-white'
              : 'bg-white text-slate-700 border-[#E5E5DF] hover:border-slate-400 hover:text-[#0A1128] shadow-xs'
          }`}
        >
          <span className="font-arabic">{language === 'ar' ? 'الكل' : 'All Products'}</span>
        </button>

        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const isActive = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => onSelectCategory(cat.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                isActive
                  ? 'bg-[#D4AF37] text-slate-950 font-bold border-[#D4AF37] shadow-xs'
                  : isDark
                  ? 'bg-[#1C2541] text-slate-300 border-slate-700/80 hover:border-slate-600 hover:text-white'
                  : 'bg-white text-slate-700 border-[#E5E5DF] hover:border-slate-400 hover:text-[#0A1128] shadow-xs'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-slate-950' : isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`} />
              <span className="font-arabic">{language === 'ar' ? cat.labelAr : cat.labelEn}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
