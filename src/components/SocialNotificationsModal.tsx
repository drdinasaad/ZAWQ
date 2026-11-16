import React, { useState, useEffect } from 'react';
import {
  X,
  Heart,
  MessageCircle,
  UserPlus,
  Check,
  Sparkles,
  ExternalLink,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';

export interface SocialNotification {
  id: string;
  type: 'like' | 'comment' | 'follow' | 'mention';
  user: {
    name: string;
    avatar: string;
    handle: string;
    verified?: boolean;
  };
  content: string;
  contentAr: string;
  targetPreview?: string;
  time: string;
  unread: boolean;
}

interface SocialNotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToCommunity?: () => void;
  onUnreadCountChange?: (count: number) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

const INITIAL_SOCIAL_NOTIFICATIONS: SocialNotification[] = [
  {
    id: 'notif-1',
    type: 'comment',
    user: {
      name: 'Mona Ahmed',
      handle: '@mona_skincare',
      avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&auto=format&fit=crop&q=80',
      verified: true,
    },
    content: 'replied to your review of The Ordinary Niacinamide: "فعلاً اللي نضارة البشرة وقلل من الحبوب عند عندي فرق أسبوعين!"',
    contentAr: 'علّقت على تقييمك لـ The Ordinary Niacinamide: "فعلاً اللي نضارة البشرة وقلل من الحبوب عند عندي فرق أسبوعين!"',
    targetPreview: 'The Ordinary Niacinamide 10% + Zinc 1%',
    time: '12m ago',
    unread: true,
  },
  {
    id: 'notif-2',
    type: 'like',
    user: {
      name: 'Rana Salah',
      handle: '@ranasalah_glow',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    },
    content: 'and 18 others liked your shelf "Glass Skin Morning Routine"',
    contentAr: 'و 18 آخرون أُعجبوا برف "روتين الصباح للبشرة الزجاجية"',
    targetPreview: 'Shelf: Glass Skin Morning Routine',
    time: '45m ago',
    unread: true,
  },
  {
    id: 'notif-3',
    type: 'follow',
    user: {
      name: 'Yasmine Khalil',
      handle: '@yasmine_k',
      avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150&auto=format&fit=crop&q=80',
      verified: true,
    },
    content: 'started following your taste library and product ratings',
    contentAr: 'بدأت بمتابعة مكتبة تقييماتك ومفضلاتك على ذوق',
    time: '2h ago',
    unread: true,
  },
  {
    id: 'notif-4',
    type: 'comment',
    user: {
      name: 'Dr. Nourhan (Dermatologist)',
      handle: '@dr_nourhan_derm',
      avatar: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=150&auto=format&fit=crop&q=80',
      verified: true,
    },
    content: 'replied to your question: "Pair it with Hyaluronic Acid on damp skin for zero irritation!"',
    contentAr: 'أجابت على استفسارك الطبي: "استخدميه مع الهيالورونيك على بشرة رطبة لتجنب أي تحسس!"',
    targetPreview: 'Skincare Routine Club',
    time: '5h ago',
    unread: false,
  },
  {
    id: 'notif-5',
    type: 'like',
    user: {
      name: 'Karim Mansour',
      handle: '@karim_scents',
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    },
    content: 'liked your review in Eastern Perfume Lovers',
    contentAr: 'أعجب بمراجعتك في نادي عشاق العطور الشرقية',
    targetPreview: 'Khamrah Lattafa Eau de Parfum',
    time: 'Yesterday',
    unread: false,
  },
];

export const SocialNotificationsModal: React.FC<SocialNotificationsModalProps> = ({
  isOpen,
  onClose,
  onNavigateToCommunity,
  onUnreadCountChange,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [filter, setFilter] = useState<'all' | 'comment' | 'like' | 'follow'>('all');
  const [notifications, setNotifications] = useState<SocialNotification[]>(INITIAL_SOCIAL_NOTIFICATIONS);

  const unreadCount = notifications.filter((n) => n.unread).length;

  useEffect(() => {
    onUnreadCountChange?.(unreadCount);
  }, [unreadCount, onUnreadCountChange]);

  if (!isOpen) return null;

  const filteredNotifications = notifications.filter((n) => {
    if (filter === 'all') return true;
    return n.type === filter;
  });

  const markAllAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  const markItemAsRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, unread: false } : n))
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className={`relative w-full max-w-lg rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[88vh] ${
          isDark
            ? 'bg-[#0A1128] border-[#1C2541] text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128]'
        }`}
      >
        {/* Header */}
        <div
          className={`p-4 sm:p-5 border-b flex items-center justify-between shrink-0 ${
            isDark ? 'border-slate-800 bg-[#070D1E]' : 'border-[#E5E5DF] bg-[#FAF9F5]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#D4AF37]/15 flex items-center justify-center text-[#D4AF37]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold font-serif-brand">
                  {language === 'ar' ? 'إشعارات المجتمع' : 'Social Notifications'}
                </h3>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#D4AF37] text-slate-950">
                    {unreadCount} {language === 'ar' ? 'جديد' : 'New'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                {language === 'ar'
                  ? 'التعليقات، الإعجابات، والمتابعون الجدد'
                  : 'Comments, Likes, & New Followers'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={markAllAsRead}
                className="text-xs text-[#D4AF37] hover:underline font-semibold cursor-pointer hidden sm:block"
              >
                {language === 'ar' ? 'تحديد الكل كمقروء' : 'Mark all read'}
              </button>
            )}
            <button
              onClick={onClose}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                isDark
                  ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div
          className={`px-4 py-2.5 border-b flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0 ${
            isDark ? 'border-slate-800/80 bg-[#090F24]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition-all shrink-0 cursor-pointer ${
              filter === 'all'
                ? 'bg-[#D4AF37] text-slate-950 shadow-sm'
                : isDark
                ? 'bg-slate-800/80 text-slate-300 hover:text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            {language === 'ar' ? 'الكل' : 'All'} ({notifications.length})
          </button>

          <button
            onClick={() => setFilter('comment')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all shrink-0 cursor-pointer ${
              filter === 'comment'
                ? 'bg-[#D4AF37] text-slate-950 shadow-sm'
                : isDark
                ? 'bg-slate-800/80 text-slate-300 hover:text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'التعليقات' : 'Comments'}</span>
          </button>

          <button
            onClick={() => setFilter('like')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all shrink-0 cursor-pointer ${
              filter === 'like'
                ? 'bg-[#D4AF37] text-slate-950 shadow-sm'
                : isDark
                ? 'bg-slate-800/80 text-slate-300 hover:text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            <Heart className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'الإعجابات' : 'Likes'}</span>
          </button>

          <button
            onClick={() => setFilter('follow')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all shrink-0 cursor-pointer ${
              filter === 'follow'
                ? 'bg-[#D4AF37] text-slate-950 shadow-sm'
                : isDark
                ? 'bg-slate-800/80 text-slate-300 hover:text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'المتابعون' : 'Followers'}</span>
          </button>
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 divide-y divide-slate-800/30">
          {filteredNotifications.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              <MessageCircle className="w-8 h-8 mx-auto text-slate-600 mb-2 opacity-50" />
              <p className="text-sm font-medium">
                {language === 'ar' ? 'لا توجد إشعارات في هذا التصنيف' : 'No notifications in this category'}
              </p>
            </div>
          ) : (
            filteredNotifications.map((n) => (
              <div
                key={n.id}
                onClick={() => {
                  markItemAsRead(n.id);
                  if (onNavigateToCommunity) {
                    onNavigateToCommunity();
                    onClose();
                  }
                }}
                className={`pt-2.5 first:pt-0 p-2.5 rounded-2xl transition-all cursor-pointer flex items-start gap-3 group ${
                  n.unread
                    ? isDark
                      ? 'bg-[#10192d] border border-[#D4AF37]/30'
                      : 'bg-amber-50/50 border border-[#D4AF37]/40'
                    : isDark
                    ? 'hover:bg-slate-800/40 border border-transparent'
                    : 'hover:bg-slate-50 border border-transparent'
                }`}
              >
                {/* User Avatar with Badge */}
                <div className="relative shrink-0 mt-0.5">
                  <img
                    src={n.user.avatar}
                    alt={n.user.name}
                    className="w-10 h-10 rounded-full object-cover border border-slate-700"
                    referrerPolicy="no-referrer"
                  />
                  <span
                    className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center text-[10px] text-white shadow-md ${
                      n.type === 'like'
                        ? 'bg-rose-500'
                        : n.type === 'comment'
                        ? 'bg-sky-500'
                        : 'bg-emerald-500'
                    }`}
                  >
                    {n.type === 'like' && <Heart className="w-2.5 h-2.5 fill-current" />}
                    {n.type === 'comment' && <MessageCircle className="w-2.5 h-2.5" />}
                    {n.type === 'follow' && <UserPlus className="w-2.5 h-2.5" />}
                  </span>
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`text-xs font-bold group-hover:text-[#D4AF37] transition-colors ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                      {n.user.name}
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono">{n.user.handle}</span>
                    {n.unread && (
                      <span className="w-2 h-2 rounded-full bg-[#D4AF37] ml-auto shrink-0" />
                    )}
                  </div>

                  <p className={`text-xs mt-1 leading-relaxed font-arabic ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    {language === 'ar' ? n.contentAr : n.content}
                  </p>

                  {n.targetPreview && (
                    <div
                      className={`mt-2 p-2 rounded-xl text-[11px] border flex items-center justify-between ${
                        isDark
                          ? 'bg-[#070D1E] border-slate-800 text-slate-400'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <span className="truncate">{n.targetPreview}</span>
                      <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#D4AF37]" />
                    </div>
                  )}

                  <span className="text-[10px] text-slate-500 font-mono mt-1.5 block">
                    {n.time}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div
          className={`p-3 sm:p-4 border-t flex items-center justify-between shrink-0 text-xs ${
            isDark ? 'border-slate-800 bg-[#070D1E]' : 'border-[#E5E5DF] bg-[#FAF9F5]'
          }`}
        >
          <span className="text-[11px] text-slate-400">
            {language === 'ar'
              ? 'تصلك تنبيهات المجتمع فور تفاعل الأعضاء'
              : 'Community alerts update in real-time'}
          </span>
          <button
            onClick={() => {
              if (onNavigateToCommunity) onNavigateToCommunity();
              onClose();
            }}
            className="flex items-center gap-1 text-[#D4AF37] font-bold hover:underline cursor-pointer"
          >
            <span>{language === 'ar' ? 'فتح المجتمع' : 'Go to Community'}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
