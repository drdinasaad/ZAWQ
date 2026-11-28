import React from 'react';
import { X, Bell, TrendingUp, Sparkles, BookOpen } from 'lucide-react';

interface NotificationItem {
  id: string;
  type: 'trend' | 'routine' | 'community';
  title: string;
  titleAr: string;
  time: string;
  unread: boolean;
}

interface NotificationsPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectNotification: (type: string) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

const NOTIFICATIONS: NotificationItem[] = [
  {
    id: '1',
    type: 'trend',
    title: 'Trending Discovery: Top Serums for Glass Skin in Cairo',
    titleAr: 'اكتشاف رائج: أفضل السيرومات للبشرة الزجاجية في مصر',
    time: '2 hours ago',
    unread: true,
  },
  {
    id: '2',
    type: 'routine',
    title: 'Ingredient Match: La Roche-Posay Effaclar aligns with your Taste DNA',
    titleAr: 'تطابق المكونات: إيفاكلار سيروم يناسب بصمة ذوقكِ الحالية',
    time: '5 hours ago',
    unread: true,
  },
  {
    id: '3',
    type: 'community',
    title: 'New community reviews added for skincare barrier routines',
    titleAr: 'أُضيفت مراجعات مجتمعية جديدة لروتين ترميم حاجز البشرة',
    time: 'Yesterday',
    unread: false,
  },
];

export const NotificationsPopover: React.FC<NotificationsPopoverProps> = ({
  isOpen,
  onClose,
  onSelectNotification,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  if (!isOpen) return null;

  return (
    <>
      {/* Invisible backdrop to dismiss click outside */}
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px]"
      />

      <div
        onClick={(e) => e.stopPropagation()}
        className={`fixed top-20 end-4 sm:end-12 z-50 w-[calc(100vw-2rem)] sm:w-96 max-w-sm rounded-2xl border shadow-2xl p-4 animate-in fade-in slide-in-from-top-3 ${
          isDark
            ? 'bg-[#1C2541] border-[#D4AF37]/30 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_10px_35px_rgba(10,17,40,0.12)]'
        }`}
      >
        <div className={`flex items-center justify-between gap-2 pb-3 border-b mb-3 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <h4 className="text-xs font-bold uppercase tracking-wider truncate">
              {language === 'ar' ? 'التنبيهات الذكية' : 'Smart Alerts & Restocks'}
            </h4>
          </div>
          <button
            onClick={onClose}
            className={`p-1 rounded-lg transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          {NOTIFICATIONS.map((n) => {
            return (
              <button
                key={n.id}
                onClick={() => {
                  onSelectNotification(n.type);
                  onClose();
                }}
                className={`w-full text-start p-3 rounded-xl border transition-colors cursor-pointer group flex items-start gap-3 ${
                  isDark
                    ? 'bg-[#10192d] hover:bg-[#15233d] border-slate-800 hover:border-[#D4AF37]/40'
                    : 'bg-[#F5F5F0] hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37]'
                }`}
              >
                <div
                  className={`p-2 rounded-lg border text-[#D4AF37] shrink-0 mt-0.5 ${
                    isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-white border-[#E5E5DF]'
                  }`}
                >
                  {n.type === 'trend' && <TrendingUp className="w-4 h-4" />}
                  {n.type === 'routine' && <Sparkles className="w-4 h-4" />}
                  {n.type === 'community' && <BookOpen className="w-4 h-4" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold leading-snug group-hover:text-[#D4AF37] transition-colors font-arabic">
                    {language === 'ar' ? n.titleAr : n.title}
                  </p>
                  <span className="text-[10px] text-slate-400 font-mono mt-1 block">
                    {n.time}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
};
