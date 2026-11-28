import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Award,
  Settings,
  Users,
  Star,
  ChevronRight,
  Shield,
  MessageSquare,
  Moon,
  Sun,
  Plus,
  ExternalLink,
  Sparkles,
  Heart,
  Share2,
  CheckCircle2,
  Lock,
  Send,
  Package,
  CheckCheck,
  Bell,
  Globe,
  Truck,
  Gift,
  Dna,
  BarChart3,
  Trash2,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  AlertCircle,
  Edit3,
  Check,
} from 'lucide-react';
import { UserProfile, Product, ProductStatus } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { sanitizeImageUrl } from '../services/catalogSanitizer';
import { CustomShelf } from '../services/store';
import {
  loadReminderPrefs,
  saveReminderPrefs,
  isAnalyticsOptedOut,
  setAnalyticsOptedOut,
  getAnalyticsSummary,
  clearAnalyticsEvents,
  ReminderPreferences,
} from '../services/analyticsService';
import { resolveUserScope } from '../services/userStorage';
import {
  deduplicateCatalogProducts,
  findProductByIdOrAlias,
  isProductIdInListOrAlias,
  resolveCanonicalProductId,
} from '../services/productIdentity';

interface ProfileViewProps {
  userProfile: UserProfile;
  products?: Product[];
  userRanks?: Record<string, ProductStatus>;
  shelves?: CustomShelf[];
  ownedProductIds?: string[];
  isLibrarySyncing?: boolean;
  onUpdateRank?: (productId: string, status: ProductStatus) => void;
  onOpenTasteDNA?: () => void;
  onOpenProductDetail?: (product: Product) => void;
  onNavigateToTab: (tab: 'home' | 'rank' | 'library' | 'community') => void;
  onOpenSavedBrand: (brand: string) => void;
  onOpenAuth?: () => void;
  language: 'en' | 'ar';
  onToggleLanguage: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onBack: () => void;
  onShareLibrary?: () => void;
  onViewPublicLibrary?: (username: string) => void;
  onOpenForBrands?: () => void;
  defaultTab?: 'clubs' | 'library' | 'messages' | 'saved' | 'reviews' | 'settings';
}

interface ChatMessage {
  id: string;
  sender: 'system' | 'user';
  text: string;
  textAr?: string;
  time: string;
  category?: 'welcome' | 'order' | 'points' | 'alert';
  details?: {
    orderId?: string;
    items?: string;
    trackingStatus?: string;
    actionLabel?: string;
  };
  read?: boolean;
}

const INITIAL_SYSTEM_MESSAGES: ChatMessage[] = [
  {
    id: 'msg-1',
    sender: 'system',
    text: 'Welcome to Zawq (ذوق)! ✨ Explore verified skincare & fragrance formulas, check ingredient compatibility, and organize your personal beauty library.',
    textAr: 'أهلاً بكِ في ذوق (Zawq)! ✨ استكشفي مستحضرات العناية والعطور الموثقة، راجعي توافق المكونات، ورتبي مكتبتكِ الجمالية الخاصة.',
    time: '10:14 AM',
    category: 'welcome',
    details: {
      actionLabel: 'Open Taste DNA',
    },
    read: true,
  },
  {
    id: 'msg-2',
    sender: 'user',
    text: 'How can I get better product matches for combination skin?',
    textAr: 'كيف أحصل على ترشيحات أدق لبشرتي المختلطة؟',
    time: '10:16 AM',
    read: true,
  },
  {
    id: 'msg-3',
    sender: 'system',
    text: 'You can complete your 3-step Taste DNA profile and rank products you have already tried as Favorite, Recommend, Maybe, or Skip.',
    textAr: 'يمكنكِ تحديد بصمة ذوقكِ في 3 خطوات بسيطة وتقييم المستحضرات التي جربتها بالفعل في لوحة التقييم.',
    time: '10:17 AM',
    category: 'alert',
    details: {
      actionLabel: 'Rank Products',
    },
    read: true,
  },
];

export const ProfileView: React.FC<ProfileViewProps> = ({
  userProfile,
  products = [],
  userRanks = {},
  shelves = [],
  ownedProductIds = [],
  isLibrarySyncing = false,
  onUpdateRank,
  onOpenTasteDNA,
  onOpenProductDetail,
  onNavigateToTab,
  onOpenSavedBrand,
  onOpenAuth,
  language,
  onToggleLanguage,
  theme,
  onToggleTheme,
  onBack,
  onShareLibrary,
  onViewPublicLibrary,
  onOpenForBrands,
  defaultTab = 'clubs',
}) => {
  const isDark = theme === 'dark';
  const {
    firebaseUser,
    isAuthenticated,
    isEmailVerified,
    profileSyncPendingRules,
    pendingDeletionState,
    resendVerificationEmail,
    refreshAuthUser,
    logout,
    deleteAccount,
    completePendingAccountDeletion,
    updateProfileSettings,
  } = useAuth();
  const activeScope = resolveUserScope(userProfile.uid);
  const [profileTab, setProfileTab] = useState<'clubs' | 'library' | 'messages' | 'saved' | 'reviews' | 'settings'>(defaultTab);
  const [savedFilter, setSavedFilter] = useState<'all' | 'favorite' | 'recommend' | 'maybe' | 'wishlist' | 'owned'>('all');
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_SYSTEM_MESSAGES);
  const [inputMessage, setInputMessage] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [reminderPrefs, setReminderPrefs] = useState<ReminderPreferences>(() =>
    loadReminderPrefs(activeScope)
  );
  const [analyticsOptOut, setAnalyticsOptOutState] = useState<boolean>(() =>
    isAnalyticsOptedOut(activeScope)
  );
  const [analyticsTick, setAnalyticsTick] = useState(0);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [editName, setEditName] = useState(userProfile.name || '');
  const [editBio, setEditBio] = useState(userProfile.bio || '');
  const [editUsername, setEditUsername] = useState(userProfile.username || '');
  const [profileSaveStatus, setProfileSaveStatus] = useState<string | null>(null);
  const [showDeleteAccountConfirm, setShowDeleteAccountConfirm] = useState(false);
  const [deleteConfirmPhrase, setDeleteConfirmPhrase] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setReminderPrefs(loadReminderPrefs(activeScope));
    setAnalyticsOptOutState(isAnalyticsOptedOut(activeScope));
    setVerifyNotice(null);
    setProfileSaveStatus(null);
  }, [activeScope]);

  useEffect(() => {
    setEditName(userProfile.isGuest ? '' : userProfile.name || '');
    setEditBio(userProfile.bio || '');
    setEditUsername(userProfile.username || '');
  }, [userProfile.name, userProfile.bio, userProfile.username, userProfile.isGuest]);

  const [joinedClubs, setJoinedClubs] = useState<Record<string, boolean>>({
    'club-skincare': true,
    'club-perfume': true,
    'club-makeup': true,
    'club-body': false,
  });

  const toggleJoinClub = (clubId: string) => {
    setJoinedClubs((prev) => ({
      ...prev,
      [clubId]: !prev[clubId],
    }));
  };

  useEffect(() => {
    if (profileTab === 'messages') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [profileTab, messages]);

  const handleSendMessage = (textToSend?: string) => {
    const text = (textToSend || inputMessage).trim();
    if (!text) return;

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      read: true,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputMessage('');
    setIsTyping(true);

    // Automated smart system concierge response
    setTimeout(() => {
      let replyText = "We've received your request! Our Cairo beauty concierge is looking into it.";
      let replyAr = 'تم استلام طلبك! فريق خدمة عملاء ذوق بالقاهرة يتابع استفسارك حالياً.';
      let category: 'order' | 'points' | 'welcome' | 'alert' = 'alert';
      let details: ChatMessage['details'] = undefined;

      const lower = text.toLowerCase();
      if (lower.includes('dna') || lower.includes('taste') || lower.includes('library') || lower.includes('بصمة') || lower.includes('مكتبة')) {
        replyText = '🧬 Your Taste DNA updates automatically as you save, mark owned products, and rank formulas in your Library.';
        replyAr = '🧬 تتحدث بصمة ذوقكِ تلقائياً مع كل منتج تحفظينه أو تقيّميه في مكتبتكِ.';
        category = 'alert';
      } else if (lower.includes('doctor') || lower.includes('routine') || lower.includes('بشرة') || lower.includes('روتين')) {
        replyText = '✨ Tip from Dr. Nourhan: Keep your routine simple. Cleanser, Niacinamide, Moisturizer, and SPF50.';
        replyAr = '✨ نصيحة د. نورهان: حافظي على بساطة الروتين: غسول، نياسيناميد، مرطب، وواقي شمس SPF50.';
      }

      const botReply: ChatMessage = {
        id: `msg-${Date.now() + 1}`,
        sender: 'system',
        text: replyText,
        textAr: replyAr,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        category,
        details,
        read: true,
      };

      setMessages((prev) => [...prev, botReply]);
      setIsTyping(false);
    }, 900);
  };

  // Live derived counts & real shelves
  const joinedClubCount = Object.values(joinedClubs).filter(Boolean).length;
  const rankedCount = Object.values(userRanks).filter((s) => s && s !== 'unranked' && s !== 'wishlist').length;
  const wishlistCount = Object.values(userRanks).filter((s) => s === 'wishlist').length;
  const favoriteCount = Object.values(userRanks).filter((s) => s === 'favorite').length;

  const liveLibrarySummaryCards = [
    {
      id: 'status-tried',
      nameEn: 'Tried & Ranked',
      nameAr: 'منتجات مجربة ومصنفة',
      count: `${rankedCount} ${language === 'ar' ? 'منتج' : 'items'}`,
      cover: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=500&auto=format&fit=crop&q=80',
      badge: `${favoriteCount} Favorites`,
    },
    {
      id: 'status-wishlist',
      nameEn: 'Want to Try (Wishlist)',
      nameAr: 'أرغب بتجربتها (Wishlist)',
      count: `${wishlistCount} ${language === 'ar' ? 'منتج' : 'items'}`,
      cover: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=500&auto=format&fit=crop&q=80',
      badge: 'Discovery Queue',
    },
    ...shelves.map((shelf) => ({
      id: shelf.id,
      nameEn: shelf.name,
      nameAr: shelf.name,
      count: `${shelf.productIds.length} ${language === 'ar' ? 'منتج' : 'items'}`,
      cover: shelf.coverImage || 'https://images.unsplash.com/photo-1512290900672-1f413a967732?w=500&auto=format&fit=crop&q=80',
      badge: language === 'ar' ? 'رف مخصص' : 'Custom Shelf',
    })),
  ];

  return (
    <div className="w-full max-w-xl mx-auto px-2 sm:px-4 py-4 animate-in fade-in duration-300">
      <div
        className={`relative rounded-3xl border p-3 sm:p-6 shadow-2xl overflow-hidden ${
          isDark ? 'border-slate-800 bg-[#070D1E] text-[#F5F5F0]' : 'border-[#E5E5DF] bg-white text-[#0A1128]'
        }`}
      >
        {/* Soft Background Radial Glow */}
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />

        {/* Top bar with Back and Quick Moved Controls */}
        <div className={`flex items-center justify-between pb-3 sm:pb-4 border-b mb-4 sm:mb-5 ${isDark ? 'border-slate-800/80' : 'border-[#E5E5DF]'}`}>
          <button
            onClick={onBack}
            className={`flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              isDark ? 'text-slate-400 hover:text-[#D4AF37]' : 'text-slate-600 hover:text-[#8C6D1F]'
            }`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="font-arabic">{language === 'ar' ? 'الرئيسية' : 'Back'}</span>
          </button>

          {/* Quick Header Indicators */}
          <div className="flex items-center gap-2">
            {onOpenTasteDNA && (
              <button
                type="button"
                onClick={onOpenTasteDNA}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-all border ${
                  isDark
                    ? 'bg-[#10192d] border-slate-700 text-[#D4AF37] hover:border-[#D4AF37]'
                    : 'bg-[#FAF9F5] border-[#D4AF37]/40 text-[#8C6D1F] hover:border-[#8C6D1F]'
                }`}
              >
                <Dna className="w-3.5 h-3.5" />
                <span>{language === 'ar' ? 'بصمتي' : 'Taste DNA'}</span>
              </button>
            )}

            {/* Language Switch */}
            <button
              onClick={onToggleLanguage}
              className={`px-2 py-1 rounded-xl text-[11px] font-bold cursor-pointer transition-all ${
                isDark
                  ? 'bg-slate-900 border border-slate-800 text-slate-300 hover:text-[#D4AF37]'
                  : 'bg-white border border-[#E5E5DF] text-slate-700 hover:text-[#8C6D1F] shadow-xs'
              }`}
              title="Toggle Language"
            >
              {language.toUpperCase()}
            </button>

            {/* Settings Button */}
            <button
              onClick={() => setProfileTab('settings')}
              className={`p-1.5 sm:p-2 rounded-xl border transition-all cursor-pointer ${
                profileTab === 'settings'
                  ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37]'
                  : isDark
                  ? 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white'
                  : 'bg-white border-[#E5E5DF] text-slate-600 hover:text-slate-950 shadow-xs'
              }`}
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Profile Card Header (Auth-aware Avatar + Name + Verification + Live Stats) */}
        <div className="flex flex-col items-center text-center pb-4 sm:pb-5">
          <div className="relative mb-3">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full p-1 bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] shadow-xl shadow-[#D4AF37]/20">
              {isAuthenticated && userProfile.avatarUrl?.trim() ? (
                <img
                  src={userProfile.avatarUrl.trim()}
                  alt={userProfile.name}
                  className="w-full h-full object-cover rounded-full"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className={`w-full h-full rounded-full flex items-center justify-center font-serif-brand text-2xl font-bold ${isDark ? 'bg-[#0D1630] text-[#D4AF37]' : 'bg-[#FAF9F5] text-[#8C6D1F]'}`}>
                  {isAuthenticated
                    ? (userProfile.name || 'Z').slice(0, 2).toUpperCase()
                    : 'Z'}
                </div>
              )}
            </div>
            <span
              className={`absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 ${
                isAuthenticated
                  ? isEmailVerified
                    ? 'bg-emerald-500'
                    : 'bg-amber-400'
                  : 'bg-slate-500'
              } ${isDark ? 'border-[#070D1E]' : 'border-white'}`}
            />
          </div>

          <h3 className={`text-xl sm:text-2xl font-bold font-serif-brand tracking-tight ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
            {isAuthenticated
              ? userProfile.name || (language === 'ar' ? 'عضوة ذوق' : 'Zawq Member')
              : language === 'ar' ? 'زائرة ذوق' : 'Guest Visitor'}
          </h3>

          {isAuthenticated ? (
            <>
              <p className={`text-xs mt-0.5 font-medium max-w-sm ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {userProfile.email}
                {userProfile.joinedDate ? ` · ${language === 'ar' ? 'عضوة منذ' : 'Joined'} ${userProfile.joinedDate}` : ''}
              </p>
              {userProfile.bio && (
                <p className={`text-xs mt-1 max-w-sm ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {userProfile.bio}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 mt-2.5">
                {isEmailVerified ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-arabic">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{language === 'ar' ? 'البريد مفعّل' : 'Email Verified'}</span>
                  </span>
                ) : (
                  <div className="w-full max-w-sm mt-1 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-2 font-arabic">
                    <div className="flex items-center justify-center gap-1.5 text-amber-400 font-semibold">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {language === 'ar'
                          ? 'يرجى تأكيد بريدكِ الإلكتروني لتأمين حسابكِ'
                          : 'Please verify your email address'}
                      </span>
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        disabled={verifyBusy}
                        onClick={async () => {
                          setVerifyBusy(true);
                          const res = await resendVerificationEmail();
                          setVerifyBusy(false);
                          setVerifyNotice(
                            res.ok
                              ? language === 'ar'
                                ? 'تم إرسال رابط التفعيل إلى بريدكِ.'
                                : 'Verification email sent.'
                              : res.error || 'Error'
                          );
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#D4AF37] text-slate-950 font-bold text-[11px] cursor-pointer disabled:opacity-60"
                      >
                        {language === 'ar' ? 'إعادة إرسال الرابط' : 'Resend Email'}
                      </button>
                      <button
                        type="button"
                        disabled={verifyBusy}
                        onClick={async () => {
                          setVerifyBusy(true);
                          await refreshAuthUser();
                          setVerifyBusy(false);
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                          isDark ? 'border-slate-700 text-slate-200' : 'border-slate-300 text-slate-800'
                        }`}
                      >
                        <RefreshCw className={`w-3 h-3 ${verifyBusy ? 'animate-spin' : ''}`} />
                        <span>{language === 'ar' ? 'تحديث' : 'Refresh'}</span>
                      </button>
                    </div>
                    {verifyNotice && <p className="text-[11px] text-emerald-400">{verifyNotice}</p>}
                  </div>
                )}

                {profileSyncPendingRules && (
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-slate-800/70 text-slate-300 border border-slate-700 font-arabic">
                    {language === 'ar'
                      ? 'بانتظار نشر قواعد Firestore لحفظ الملف سحابياً'
                      : 'Cloud profile sync pending Firestore rules deployment'}
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className={`w-full max-w-sm mt-3 p-4 rounded-2xl border space-y-2.5 font-arabic ${
              isDark ? 'bg-[#090F24] border-[#D4AF37]/30' : 'bg-[#FAF9F5] border-[#D4AF37]/40'
            }`}>
              <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                {language === 'ar'
                  ? 'أنتِ تتصفحين حالياً كزائرة. سجلي الدخول أو أنشئي حساباً لحفظ مكتبتكِ وتقييماتكِ بأمان.'
                  : 'You are browsing as a guest visitor. Sign in or create an account to save your personal beauty library.'}
              </p>
              {onOpenAuth && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs flex items-center justify-center gap-2 hover:brightness-105 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{language === 'ar' ? 'تسجيل الدخول / إنشاء حساب' : 'Sign In / Create Account'}</span>
                </button>
              )}
            </div>
          )}

          {/* Real Live Stats Row */}
          <div className={`grid grid-cols-4 gap-2 w-full max-w-sm mt-4 pt-3.5 border-t text-center font-mono ${isDark ? 'border-slate-800/80' : 'border-[#E5E5DF]'}`}>
            <div
              onClick={() => setProfileTab('clubs')}
              className="cursor-pointer hover:opacity-80 transition-opacity"
            >
              <span className="text-base sm:text-lg font-extrabold text-[#D4AF37] block">{joinedClubCount}</span>
              <span className={`text-[11px] font-sans ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {language === 'ar' ? 'نوادي' : 'Clubs'}
              </span>
            </div>

            <div
              onClick={() => onNavigateToTab('library')}
              className={`border-x cursor-pointer hover:opacity-80 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}
            >
              <span className="text-base sm:text-lg font-extrabold text-[#D4AF37] block">{rankedCount}</span>
              <span className={`text-[11px] font-sans ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {language === 'ar' ? 'تقييمات' : 'Ranked'}
              </span>
            </div>

            <div
              onClick={() => onNavigateToTab('library')}
              className={`border-e cursor-pointer hover:opacity-80 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}
            >
              <span className="text-base sm:text-lg font-extrabold text-[#D4AF37] block">{shelves.length}</span>
              <span className={`text-[11px] font-sans ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {language === 'ar' ? 'رفوف' : 'Shelves'}
              </span>
            </div>

            <div
              onClick={() => onNavigateToTab('library')}
              className="cursor-pointer hover:opacity-80"
            >
              <span className="text-base sm:text-lg font-extrabold text-emerald-500 block">{ownedProductIds.length}</span>
              <span className={`text-[11px] font-sans ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {language === 'ar' ? 'مملوك' : 'Owned'}
              </span>
            </div>
          </div>
        </div>

        {/* ========================================================
            NAVIGATION TABS (My Clubs | My Library | My Messages | Saved | Reviews | Settings)
           ======================================================== */}
        <div className={`flex items-center justify-between border-b pt-2 pb-1 overflow-x-auto no-scrollbar gap-1 ${isDark ? 'border-slate-800/80' : 'border-[#E5E5DF]'}`}>
          {/* Tab 1: My Clubs */}
          <button
            onClick={() => setProfileTab('clubs')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'clubs'
                ? isDark ? 'text-[#D4AF37] font-bold' : 'text-[#8C6D1F] font-bold'
                : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-[#0A1128]'
            }`}
          >
            <Users className="w-4 h-4" />
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'نواديي' : 'My Clubs'}
            </span>
            {profileTab === 'clubs' && (
              <span className="absolute -bottom-1 start-2 end-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 2: My Library */}
          <button
            onClick={() => setProfileTab('library')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'library'
                ? isDark ? 'text-[#D4AF37] font-bold' : 'text-[#8C6D1F] font-bold'
                : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-[#0A1128]'
            }`}
          >
            <Bookmark className="w-4 h-4" />
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'مكتبتي' : 'My Library'}
            </span>
            {profileTab === 'library' && (
              <span className="absolute -bottom-1 start-2 end-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 3: System Messages */}
          <button
            onClick={() => setProfileTab('messages')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'messages'
                ? isDark ? 'text-[#D4AF37] font-bold' : 'text-[#8C6D1F] font-bold'
                : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-[#0A1128]'
            }`}
          >
            <div className="relative">
              <MessageSquare className="w-4 h-4" />
              <span className="absolute -top-1 -end-2 w-2 h-2 rounded-full bg-[#D4AF37] animate-pulse" />
            </div>
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'رسائل النظام' : 'Messages'}
            </span>
            {profileTab === 'messages' && (
              <span className="absolute -bottom-1 start-2 end-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 4: Saved */}
          <button
            onClick={() => setProfileTab('saved')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'saved'
                ? isDark ? 'text-[#D4AF37] font-bold' : 'text-[#8C6D1F] font-bold'
                : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-[#0A1128]'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'المحفوظات' : 'Saved'}
            </span>
            {profileTab === 'saved' && (
              <span className="absolute -bottom-1 start-2 end-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 5: Reviews */}
          <button
            onClick={() => setProfileTab('reviews')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'reviews'
                ? isDark ? 'text-[#D4AF37] font-bold' : 'text-[#8C6D1F] font-bold'
                : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-[#0A1128]'
            }`}
          >
            <Star className="w-4 h-4" />
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'مراجعاتي' : 'Reviews'}
            </span>
            {profileTab === 'reviews' && (
              <span className="absolute -bottom-1 start-2 end-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 6: Settings */}
          <button
            onClick={() => setProfileTab('settings')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'settings'
                ? isDark ? 'text-[#D4AF37] font-bold' : 'text-[#8C6D1F] font-bold'
                : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-[#0A1128]'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'الإعدادات' : 'Settings'}
            </span>
            {profileTab === 'settings' && (
              <span className="absolute -bottom-1 start-2 end-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>
        </div>

        {/* ========================================================
            TAB 1: MY CLUBS
           ======================================================== */}
        {profileTab === 'clubs' && (
          <div className="pt-4 space-y-5 animate-in fade-in duration-200">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h4 className={`text-sm font-bold font-arabic ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                  {language === 'ar' ? 'نواديي (My Clubs)' : 'My Clubs'}
                </h4>
                <button
                  onClick={() => onNavigateToTab('community')}
                  className={`text-xs hover:underline font-semibold font-arabic cursor-pointer ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}
                >
                  {language === 'ar' ? 'عرض الكل >' : 'See all >'}
                </button>
              </div>

              <div className="space-y-2.5">
                {[
                  {
                    name: 'Skincare Routine Club',
                    members: '6.2K members',
                    img: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=200&auto=format&fit=crop&q=80',
                  },
                  {
                    name: 'Eastern Perfume Lovers',
                    members: '4.8K members',
                    img: 'https://images.unsplash.com/photo-1615397349754-cfa2066a298e?w=200&auto=format&fit=crop&q=80',
                  },
                  {
                    name: 'Makeup Addicts',
                    members: '3.9K members',
                    img: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=200&auto=format&fit=crop&q=80',
                  },
                ].map((club) => (
                  <div
                    key={club.name}
                    className={`flex items-center justify-between p-3 rounded-2xl border hover:border-[#D4AF37]/50 transition-all ${
                      isDark ? 'bg-[#090F24] border-slate-800/90' : 'bg-[#FAF9F5] border-[#E5E5DF]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={club.img}
                        alt={club.name}
                        className="w-11 h-11 rounded-2xl object-cover border border-[#D4AF37]/40 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <h5 className={`text-xs sm:text-sm font-bold truncate ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                          {club.name}
                        </h5>
                        <p className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {club.members} · <span className={isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}>Member</span>
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => onNavigateToTab('community')}
                      className={`px-4 py-1.5 rounded-full border border-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs transition-all cursor-pointer shrink-0 ${
                        isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                      }`}
                    >
                      View
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Suggested Communities */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h4 className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {language === 'ar' ? 'مجتمعات مقترحة' : 'Suggested Communities'}
                </h4>
              </div>
              <div
                className={`flex items-center justify-between p-3 rounded-2xl border ${
                  isDark ? 'bg-[#090F24] border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="https://images.unsplash.com/photo-1571781926291-c477ebfd024b?w=200&auto=format&fit=crop&q=80"
                    alt="Body Care & Glow"
                    className="w-11 h-11 rounded-2xl object-cover border border-slate-800 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div>
                    <h5 className={`text-xs sm:text-sm font-bold ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>Body Care & Glow</h5>
                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>2.7K members</p>
                  </div>
                </div>
                <button
                  onClick={() => toggleJoinClub('club-body')}
                  className={`px-4 py-1.5 rounded-full font-bold text-xs transition-all cursor-pointer ${
                    joinedClubs['club-body']
                      ? isDark ? 'border border-slate-700 text-slate-400' : 'border border-slate-300 text-slate-600'
                      : 'bg-[#D4AF37] text-slate-950'
                  }`}
                >
                  {joinedClubs['club-body'] ? 'Joined' : 'Join'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 2: MY LIBRARY
           ======================================================== */}
        {profileTab === 'library' && (
          <div className="pt-4 space-y-4 animate-in fade-in duration-200">
            {/* Branded Canonical Short URL Share Banner (Private by default) */}
            <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
              isDark ? 'bg-[#090F24] border-[#D4AF37]/35' : 'bg-slate-50 border-[#E5E5DF] shadow-xs'
            }`}>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#D4AF37]" />
                  <span className={`text-xs font-bold font-arabic ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                    {language === 'ar' ? 'رابط مكتبتكِ الشخصية' : 'Your Personal Library Link'}
                  </span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold font-arabic ${
                    userProfile.isLibraryPublic === true
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                  }`}>
                    {userProfile.isLibraryPublic === true
                      ? (language === 'ar' ? '🌐 عامة' : '🌐 Public')
                      : (language === 'ar' ? '🔒 خاصة (افتراضي)' : '🔒 Private')}
                  </span>
                </div>
                <p className="text-xs font-mono text-[#D4AF37]">
                  {userProfile.username
                    ? `zawq.app/library/${userProfile.username}`
                    : language === 'ar'
                    ? 'اختاري اسماً للمكتبة من الإعدادات عند الرغبة في المشاركة'
                    : 'Set a custom handle in Settings when you choose to share'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                {onViewPublicLibrary && userProfile.username && (
                  <button
                    onClick={() => onViewPublicLibrary(userProfile.username!)}
                    className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer font-arabic transition-colors ${
                      isDark ? 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white' : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {language === 'ar' ? 'معاينة' : 'Preview'}
                  </button>
                )}
                {onShareLibrary && (
                  <button
                    onClick={onShareLibrary}
                    className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer font-arabic shadow-sm hover:brightness-105 active:scale-95 transition-all"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'مشاركة' : 'Share'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <h4 className={`text-sm font-bold font-arabic ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                {language === 'ar' ? 'رفوف مكتبتي الخاصة' : 'My Curated Shelves'}
              </h4>
              <button
                onClick={() => onNavigateToTab('library')}
                className="text-xs text-[#D4AF37] hover:underline font-semibold font-arabic cursor-pointer"
              >
                {language === 'ar' ? 'فتح المكتبة كاملة' : 'Open Full Library'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {liveLibrarySummaryCards.map((sh) => (
                <div
                  key={sh.id}
                  onClick={() => onNavigateToTab('library')}
                  className={`group relative rounded-2xl overflow-hidden border hover:border-[#D4AF37]/60 transition-all cursor-pointer ${
                    isDark ? 'border-slate-800 bg-[#090F24]' : 'border-[#E5E5DF] bg-white shadow-xs'
                  }`}
                >
                  <div className="h-24 w-full relative overflow-hidden bg-[#090F24] flex items-center justify-center">
                    {sanitizeImageUrl(sh.cover) ? (
                      <img
                        src={sanitizeImageUrl(sh.cover)}
                        alt={sh.nameEn}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 filter brightness-90"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <Sparkles className="w-6 h-6 text-[#D4AF37]/70" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#090F24]/90 via-[#090F24]/30 to-transparent" />
                    <span className="absolute top-2 start-2 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-900/80 text-[#D4AF37] border border-[#D4AF37]/30">
                      {sh.badge}
                    </span>
                  </div>
                  <div className="p-3">
                    <h5 className={`text-xs sm:text-sm font-bold group-hover:text-[#D4AF37] transition-colors truncate ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                      {language === 'ar' ? sh.nameAr : sh.nameEn}
                    </h5>
                    <p className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{sh.count}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 3: SYSTEM MESSAGES (WhatsApp-Style Chat Interface)
           ======================================================== */}
        {profileTab === 'messages' && (
          <div className="pt-3 animate-in fade-in duration-200">
            {/* WhatsApp-Style Chat Container */}
            <div className="rounded-2xl border border-slate-800 bg-[#060B19] overflow-hidden flex flex-col shadow-inner">
              {/* WhatsApp Chat Header */}
              <div className="p-3 bg-[#0D1630] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative shrink-0">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] p-0.5 flex items-center justify-center text-slate-950 font-bold text-xs shadow-md">
                      <span className="font-serif-brand font-black">Z</span>
                    </div>
                    <span className="absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-[#0D1630]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h5 className="text-xs sm:text-sm font-bold text-white">
                        {language === 'ar' ? 'رسائل نظام ذوق والكونسيرج' : 'Zawq System & Concierge'}
                      </h5>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#D4AF37]/20 text-[#D4AF37] font-semibold border border-[#D4AF37]/30">
                        Official
                      </span>
                    </div>
                    <p className="text-[10px] text-emerald-400 font-medium">
                      {language === 'ar' ? 'متصل الآن · القاهرة' : 'Online · Cairo HQ'}
                    </p>
                  </div>
                </div>

                <div className="text-[11px] text-slate-400 font-mono">
                  #ZQ-SYS
                </div>
              </div>

              {/* Chat Messages Body with WhatsApp bubbles */}
              <div className="p-3 sm:p-4 space-y-3.5 max-h-[380px] overflow-y-auto bg-[radial-gradient(#1c2541_1px,transparent_1px)] [background-size:16px_16px] bg-[#060B19]">
                {/* Date separator pill */}
                <div className="text-center my-1">
                  <span className="px-3 py-1 rounded-full text-[10px] font-semibold bg-slate-900/90 text-slate-400 border border-slate-800 shadow-sm">
                    {language === 'ar' ? 'اليوم - تنبيهات وتحديثات النظام' : 'Today · System Updates'}
                  </span>
                </div>

                {messages.map((msg) => {
                  const isSys = msg.sender === 'system';
                  return (
                    <div
                      key={msg.id}
                      className={`flex items-end gap-2 ${isSys ? 'justify-start' : 'justify-end'}`}
                    >
                      {/* Left Avatar for System */}
                      {isSys && (
                        <div className="w-6 h-6 rounded-full bg-[#D4AF37] text-slate-950 flex items-center justify-center text-[10px] font-black shrink-0 shadow-sm">
                          Z
                        </div>
                      )}

                      {/* Chat Bubble */}
                      <div
                        className={`relative max-w-[84%] sm:max-w-[78%] rounded-2xl p-3 text-xs leading-relaxed shadow-md ${
                          isSys
                            ? 'bg-[#10192d] text-slate-100 border border-slate-800 rounded-bl-xs'
                            : 'bg-gradient-to-r from-[#D4AF37] to-[#C59B27] text-slate-950 font-medium rounded-br-xs'
                        }`}
                      >
                        {/* System Tag */}
                        {isSys && msg.category && (
                          <div className="flex items-center gap-1 text-[10px] font-bold text-[#D4AF37] mb-1 uppercase tracking-wider">
                            {msg.category === 'order' && <Truck className="w-3 h-3" />}
                            {msg.category === 'alert' && <Sparkles className="w-3 h-3" />}
                            {msg.category === 'welcome' && <Gift className="w-3 h-3" />}
                            <span>
                              {msg.category === 'order'
                                ? 'Update'
                                : msg.category === 'alert'
                                ? 'Library Tip'
                                : 'Welcome'}
                            </span>
                          </div>
                        )}

                        <p className="font-arabic">
                          {language === 'ar' ? msg.textAr || msg.text : msg.text}
                        </p>

                        {/* Interactive Card inside System Message */}
                        {isSys && msg.details && (
                          <div className="mt-2 p-2 rounded-xl bg-[#090F24]/90 border border-slate-800 text-[11px] space-y-1">
                            {msg.details.orderId && (
                              <div className="flex items-center justify-between text-slate-300">
                                <span className="font-mono font-bold text-[#D4AF37]">
                                  {msg.details.orderId}
                                </span>
                                <span className="text-[10px] text-emerald-400 font-semibold">
                                  {msg.details.trackingStatus}
                                </span>
                              </div>
                            )}
                            {msg.details.items && (
                              <p className="text-[10px] text-slate-400 truncate">
                                {msg.details.items}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Timestamp & Read Checkmarks */}
                        <div
                          className={`flex items-center justify-end gap-1 mt-1 text-[10px] font-mono ${
                            isSys ? 'text-slate-400' : 'text-slate-900/80'
                          }`}
                        >
                          <span>{msg.time}</span>
                          {!isSys && <CheckCheck className="w-3 h-3 text-blue-900" />}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {isTyping && (
                  <div className="flex items-center gap-2 text-slate-400 text-xs ps-8">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] animate-bounce" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] animate-bounce [animation-delay:0.2s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] animate-bounce [animation-delay:0.4s]" />
                    <span className="text-[11px] font-mono">Zawq concierge is typing...</span>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Quick Reply Chips */}
              <div className="px-3 py-1.5 bg-[#0D1630]/70 border-t border-slate-800/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  onClick={() => handleSendMessage('How does Taste DNA improve matches?')}
                  className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#1C2541] hover:bg-[#D4AF37] hover:text-slate-950 text-slate-300 transition-colors shrink-0 cursor-pointer"
                >
                  🧬 Taste DNA Guide
                </button>
                <button
                  onClick={() => handleSendMessage('Dermatologist routine advice')}
                  className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#1C2541] hover:bg-[#D4AF37] hover:text-slate-950 text-slate-300 transition-colors shrink-0 cursor-pointer"
                >
                  ✨ Routine Advice
                </button>
              </div>

              {/* Bottom WhatsApp Message Input */}
              <div className="p-2.5 bg-[#0A1128] border-t border-slate-800 flex items-center gap-2">
                <input
                  type="text"
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                  placeholder={
                    language === 'ar'
                      ? 'اكتبي رداً أو استفساراً لخدمة عملاء ذوق...'
                      : 'Reply or ask Zawq system concierge...'
                  }
                  className="flex-1 min-w-0 text-xs px-3.5 py-2 rounded-full bg-[#1C2541] text-white placeholder:text-slate-500 border border-slate-700 focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  onClick={() => handleSendMessage()}
                  disabled={!inputMessage.trim()}
                  className="p-2 rounded-full bg-[#D4AF37] text-slate-950 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#e0bb40] transition-colors cursor-pointer shrink-0"
                  title="Send"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 4: SAVED
           ======================================================== */}
        {profileTab === 'saved' && (() => {
          const isAr = language === 'ar';
          const dedupedCatalog = deduplicateCatalogProducts(products);
          const canonicalEntries = new Map<
            string,
            { id: string; status: ProductStatus; owned: boolean; product?: Product }
          >();

          for (const [rawId, rawStatus] of Object.entries(userRanks)) {
            if (!rawStatus || rawStatus === 'unranked') continue;
            const cid = resolveCanonicalProductId(rawId);
            const product = findProductByIdOrAlias(dedupedCatalog, cid);
            canonicalEntries.set(cid, {
              id: cid,
              status: rawStatus,
              owned: isProductIdInListOrAlias(ownedProductIds, cid),
              product,
            });
          }

          for (const rawOwnedId of ownedProductIds) {
            const cid = resolveCanonicalProductId(rawOwnedId);
            if (!canonicalEntries.has(cid)) {
              const product = findProductByIdOrAlias(dedupedCatalog, cid);
              canonicalEntries.set(cid, {
                id: cid,
                status: 'unranked',
                owned: true,
                product,
              });
            }
          }

          const allSaved = Array.from(canonicalEntries.values());
          const filteredSaved = allSaved.filter((entry) => {
            if (savedFilter === 'all') return true;
            if (savedFilter === 'owned') return entry.owned;
            return entry.status === savedFilter;
          });

          const statusMeta = (status: ProductStatus, owned: boolean) => {
            if (status === 'favorite') return { label: isAr ? 'المفضلة' : 'Favorite', cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30' };
            if (status === 'recommend') return { label: isAr ? 'أرشحه' : 'Recommend', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' };
            if (status === 'maybe') return { label: isAr ? 'ربما' : 'Maybe', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' };
            if (status === 'skip') return { label: isAr ? 'تخطي' : 'Skip', cls: 'bg-slate-500/15 text-slate-400 border-slate-500/30' };
            if (status === 'wishlist') return { label: isAr ? 'أريد تجربته' : 'Want to Try', cls: 'bg-[#D4AF37]/15 text-[#D4AF37] border-[#D4AF37]/30' };
            if (owned) return { label: isAr ? 'مملوك عندي' : 'Owned', cls: 'bg-sky-500/15 text-sky-400 border-sky-500/30' };
            return { label: isAr ? 'محفوظ' : 'Saved', cls: 'bg-slate-500/15 text-slate-400 border-slate-500/30' };
          };

          const filterChips: Array<{ id: typeof savedFilter; labelEn: string; labelAr: string }> = [
            { id: 'all', labelEn: `All (${allSaved.length})`, labelAr: `الكل (${allSaved.length})` },
            { id: 'wishlist', labelEn: 'Want to Try', labelAr: 'أريد تجربته' },
            { id: 'favorite', labelEn: 'Favorite', labelAr: 'المفضلة' },
            { id: 'recommend', labelEn: 'Recommend', labelAr: 'أرشحه' },
            { id: 'maybe', labelEn: 'Maybe', labelAr: 'ربما' },
            { id: 'owned', labelEn: 'Owned', labelAr: 'مملوك' },
          ];

          return (
            <div className="pt-4 space-y-3 animate-in fade-in duration-200">
              <div className="flex items-center justify-between gap-2">
                <h4 className={`text-sm font-bold font-arabic ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                  {isAr ? 'العناصر المحفوظة وقائمة الرغبات' : 'Saved & Wishlist Items'}
                </h4>
                <button
                  type="button"
                  onClick={() => onNavigateToTab('library')}
                  className="text-[11px] font-semibold text-[#D4AF37] hover:underline cursor-pointer font-arabic"
                >
                  {isAr ? 'فتح المكتبة الكاملة' : 'Open Full Library'}
                </button>
              </div>

              {allSaved.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar font-arabic">
                  {filterChips.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setSavedFilter(chip.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors shrink-0 cursor-pointer ${
                        savedFilter === chip.id
                          ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37]'
                          : isDark
                          ? 'bg-[#090F24] border-slate-800 text-slate-300 hover:border-slate-600'
                          : 'bg-white border-[#E5E5DF] text-slate-700 hover:border-[#D4AF37]/50'
                      }`}
                    >
                      {isAr ? chip.labelAr : chip.labelEn}
                    </button>
                  ))}
                </div>
              )}

              {isLibrarySyncing && allSaved.length === 0 ? (
                <div
                  className={`p-6 rounded-2xl border text-center space-y-2 ${
                    isDark ? 'bg-[#090F24] border-slate-800 text-slate-300' : 'bg-[#FAF9F5] border-[#E5E5DF] text-slate-700'
                  }`}
                >
                  <RefreshCw className="w-5 h-5 text-[#D4AF37] animate-spin mx-auto" />
                  <p className="text-xs font-arabic">
                    {isAr ? 'جاري مزامنة منتجاتكِ المحفوظة من السحابة...' : 'Syncing your saved products from cloud...'}
                  </p>
                </div>
              ) : filteredSaved.length === 0 ? (
                <div
                  className={`p-6 rounded-2xl border text-center space-y-3 ${
                    isDark ? 'bg-[#090F24] border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'
                  }`}
                >
                  <Bookmark className="w-7 h-7 text-[#D4AF37]/70 mx-auto" />
                  <div className="space-y-1 font-arabic">
                    <p className={`text-xs font-bold ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                      {allSaved.length === 0
                        ? isAr
                          ? 'لم تحفظي أي منتجات في حسابكِ بعد'
                          : 'No saved or ranked products yet'
                        : isAr
                        ? 'لا توجد عناصر تطابق هذا التصنيف'
                        : 'No items match this filter'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {allSaved.length === 0
                        ? isAr
                          ? 'استكشفي الكتالوج أو لوحة التقييم لحفظ مستحضراتكِ المفضلة وقائمة الرغبات.'
                          : 'Explore the catalog or Rank Board to save favorites, tried formulas, and wishlist items.'
                        : isAr
                        ? 'جربي اختيار تصنيف آخر لعرض بقية منتجات مكتبتكِ.'
                        : 'Select another filter chip to view the rest of your library.'}
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 font-arabic">
                    {allSaved.length === 0 ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onNavigateToTab('home')}
                          className="px-3.5 py-1.5 rounded-xl bg-[#D4AF37] text-slate-950 text-xs font-bold cursor-pointer"
                        >
                          {isAr ? 'استكشاف المنتجات' : 'Explore Products'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigateToTab('rank')}
                          className={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                            isDark ? 'border-slate-700 text-slate-200' : 'border-[#D5D5CE] text-slate-800 bg-white'
                          }`}
                        >
                          {isAr ? 'لوحة التقييم' : 'Rank Board'}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSavedFilter('all')}
                        className="px-3.5 py-1.5 rounded-xl bg-[#D4AF37] text-slate-950 text-xs font-bold cursor-pointer"
                      >
                        {isAr ? 'عرض الكل' : 'Show All Saved'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredSaved.map((entry) => {
                    const prod = entry.product;
                    const badge = statusMeta(entry.status, entry.owned);
                    const img = prod ? sanitizeImageUrl(prod.imageUrl) : '';
                    return (
                      <div
                        key={entry.id}
                        onClick={() => prod && onOpenProductDetail && onOpenProductDetail(prod)}
                        className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-2.5 rounded-2xl border transition-all ${
                          prod ? 'hover:border-[#D4AF37]/50 cursor-pointer' : ''
                        } ${isDark ? 'bg-[#090F24] border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'}`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {img ? (
                            <img
                              src={img}
                              alt={prod?.name || entry.id}
                              className={`w-10 h-10 rounded-xl object-contain p-1 border shrink-0 ${
                                isDark ? 'bg-white/5 border-slate-800' : 'bg-white border-[#E5E5DF]'
                              }`}
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div
                              className={`w-10 h-10 rounded-xl border shrink-0 flex items-center justify-center ${
                                isDark ? 'bg-white/5 border-slate-800' : 'bg-white border-[#E5E5DF]'
                              }`}
                            >
                              <Sparkles className="w-4 h-4 text-[#D4AF37]/70" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`text-[9px] font-bold uppercase truncate ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                                {prod?.brand || (isAr ? 'منتج محفوظ' : 'Saved Item')}
                              </span>
                              <span className={`text-[9px] px-1.5 py-0.5 rounded-md border font-semibold ${badge.cls}`}>
                                {badge.label}
                              </span>
                              {entry.owned && entry.status !== 'unranked' && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-md border bg-sky-500/10 text-sky-400 border-sky-500/25 font-semibold">
                                  {isAr ? 'مملوك' : 'Owned'}
                                </span>
                              )}
                            </div>
                            <h5 className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                              {prod ? (isAr && prod.nameAr ? prod.nameAr : prod.name) : entry.id}
                            </h5>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 ms-auto sm:ms-0">
                          <span className={`text-xs font-mono font-bold ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                            {prod && typeof prod.priceEgp === 'number' && prod.priceEgp > 0
                              ? `${prod.priceEgp.toLocaleString()} EGP${prod.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                              : language === 'ar'
                              ? 'السعر غير متوفر'
                              : 'Unavailable'}
                          </span>
                          {onUpdateRank && entry.status !== 'unranked' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateRank(entry.id, 'unranked');
                              }}
                              aria-label={isAr ? 'إزالة من المحفوظات' : 'Remove from saved'}
                              title={isAr ? 'إزالة من المحفوظات' : 'Remove from saved'}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* ========================================================
            TAB 5: REVIEWS
           ======================================================== */}
        {profileTab === 'reviews' && (
          <div className="pt-4 space-y-3 animate-in fade-in duration-200">
            <h4 className={`text-sm font-bold font-arabic ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
              {language === 'ar' ? 'تجاربي وتقييماتي المنشورة' : 'My Published Reviews'}
            </h4>

            <div className={`p-3.5 rounded-2xl border space-y-2 ${isDark ? 'bg-[#090F24] border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>The Ordinary · Niacinamide 10% + Zinc 1%</span>
                <span className="text-[10px] text-slate-500 font-mono">2d ago</span>
              </div>
              <p className={`text-xs font-arabic leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                "فرق ملحوظ في تنظيم إفراز الدهون وتصغير حجم المسام. راجعت المكونات والتجارب هنا قبل إضافته لروتيني وتأكدت إنه آمن ومناسب لبشرتي."
              </p>
              <div className={`flex items-center gap-3 text-[11px] pt-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                <span className="flex items-center gap-1 text-rose-500 font-bold">
                  <Heart className="w-3.5 h-3.5 fill-current" /> 42
                </span>
                <span className="flex items-center gap-1">
                  <MessageSquare className="w-3.5 h-3.5" /> 8
                </span>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 6: SETTINGS (MOVED ICONS: Language, Eco Points, Notifications, Theme)
           ======================================================== */}
        {profileTab === 'settings' && (() => {
          const summary = getAnalyticsSummary(activeScope);
          const cardClass = isDark
            ? 'p-3.5 rounded-2xl bg-[#090F24] border border-slate-800'
            : 'p-3.5 rounded-2xl bg-[#FAF9F5] border border-[#E5E5DF]';
          const titleClass = isDark ? 'text-white' : 'text-[#0A1128]';
          const subClass = isDark ? 'text-slate-400' : 'text-slate-600';
          const iconBoxClass = isDark
            ? 'w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center text-[#D4AF37]'
            : 'w-9 h-9 rounded-xl bg-white border border-[#E5E5DF] flex items-center justify-center text-[#8C6D1F]';
          const btnClass = isDark
            ? 'px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs text-[#D4AF37] transition-all cursor-pointer'
            : 'px-3.5 py-1.5 rounded-xl bg-white border border-[#D4AF37]/50 hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs text-[#8C6D1F] transition-all cursor-pointer';

          return (
          <div className="pt-4 space-y-3.5 animate-in fade-in duration-200 font-arabic">
            <div className="flex items-center justify-between">
              <h4 className={`text-sm font-bold ${titleClass}`}>
                {language === 'ar' ? 'إعدادات الحساب والتطبيق' : 'Account & App Settings'}
              </h4>
              <span className="text-[10px] text-[#8C6D1F] dark:text-[#D4AF37] font-semibold bg-[#D4AF37]/10 px-2 py-0.5 rounded-full border border-[#D4AF37]/20">
                Preferences
              </span>
            </div>

            {/* 0. Authenticated Account & Profile Editor or Sign In */}
            {isAuthenticated ? (
              <div className={`${cardClass} space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Edit3 className="w-4 h-4 text-[#D4AF37]" />
                    <span className={`text-xs font-bold ${titleClass}`}>
                      {language === 'ar' ? 'تعديل الملف الشخصي' : 'Edit Account Profile'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await logout();
                    }}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-xl border border-rose-500/40 text-rose-400 hover:bg-rose-500/10 text-xs font-semibold cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className={`block text-[11px] mb-1 ${subClass}`}>
                      {language === 'ar' ? 'الاسم المعروض' : 'Display Name'}
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className={`w-full text-xs px-3 py-2 rounded-xl border focus:outline-none focus:border-[#D4AF37] ${
                        isDark ? 'bg-[#0D1630] border-slate-700 text-white' : 'bg-white border-[#E5DFD3] text-[#0A1128]'
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`block text-[11px] mb-1 ${subClass}`}>
                      {language === 'ar' ? 'اسم المستخدم للمكتبة (اختياري)' : 'Library Handle (optional)'}
                    </label>
                    <input
                      type="text"
                      maxLength={32}
                      value={editUsername}
                      onChange={(e) => setEditUsername(e.target.value)}
                      placeholder="my_beauty_shelf"
                      dir="ltr"
                      className={`w-full text-xs px-3 py-2 rounded-xl border focus:outline-none focus:border-[#D4AF37] ${
                        isDark ? 'bg-[#0D1630] border-slate-700 text-white' : 'bg-white border-[#E5DFD3] text-[#0A1128]'
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-[11px] mb-1 ${subClass}`}>
                    {language === 'ar' ? 'نبذة قصيرة' : 'Bio'}
                  </label>
                  <input
                    type="text"
                    maxLength={280}
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value)}
                    placeholder={language === 'ar' ? 'اهتماماتكِ بالعناية والعطور...' : 'Your skincare & fragrance focus...'}
                    className={`w-full text-xs px-3 py-2 rounded-xl border focus:outline-none focus:border-[#D4AF37] ${
                      isDark ? 'bg-[#0D1630] border-slate-700 text-white' : 'bg-white border-[#E5DFD3] text-[#0A1128]'
                    }`}
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-emerald-400">
                    {profileSaveStatus || ''}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await updateProfileSettings({
                        displayName: editName.trim() || userProfile.name,
                        bio: editBio.trim(),
                        username: editUsername.trim(),
                      });
                      setProfileSaveStatus(
                        res.syncedToFirestore
                          ? language === 'ar'
                            ? 'تم حفظ التعديلات بنجاح'
                            : 'Profile saved'
                          : language === 'ar'
                          ? 'تم الحفظ في الجلسة (بانتظار نشر قواعد Firestore)'
                          : 'Saved in session (pending Firestore rules deploy)'
                      );
                      setTimeout(() => setProfileSaveStatus(null), 3500);
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs cursor-pointer hover:brightness-105"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'حفظ التغييرات' : 'Save Profile'}</span>
                  </button>
                </div>
              </div>
            ) : (
              onOpenAuth && (
                <div className={`${cardClass} flex items-center justify-between gap-3`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`${iconBoxClass} shrink-0`}>
                      <Mail className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className={`text-xs font-bold block ${titleClass}`}>
                        {language === 'ar' ? 'الحساب والمزامنة' : 'Account & Sync'}
                      </span>
                      <span className={`text-[11px] ${subClass}`}>
                        {language === 'ar' ? 'سجلي الدخول لحفظ مكتبتكِ عبر الأجهزة' : 'Sign in to sync your library across devices'}
                      </span>
                    </div>
                  </div>
                  <button type="button" onClick={onOpenAuth} className={`${btnClass} shrink-0`}>
                    {language === 'ar' ? 'تسجيل الدخول' : 'Sign In'}
                  </button>
                </div>
              )
            )}

            {/* 1. Language Selection */}
            <div className={`${cardClass} flex items-center justify-between gap-3`}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={`${iconBoxClass} shrink-0`}>
                  <Globe className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className={`text-xs font-bold block ${titleClass}`}>
                    {language === 'ar' ? 'لغة التطبيق' : 'App Language'}
                  </span>
                  <span className={`text-[11px] ${subClass}`}>
                    {language === 'ar' ? 'العربية (Arabic Active)' : 'English (Active)'}
                  </span>
                </div>
              </div>
              <button onClick={onToggleLanguage} className={`${btnClass} shrink-0`}>
                {language === 'ar' ? 'Switch to English' : 'التحويل للعربية'}
              </button>
            </div>

            {/* 2. Notifications & Messages */}
            <div
              onClick={() => setProfileTab('messages')}
              className={`${cardClass} flex items-center justify-between gap-3 cursor-pointer hover:border-[#D4AF37]/40 transition-all group`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`${iconBoxClass} shrink-0`}>
                  <Bell className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className={`text-xs font-bold group-hover:text-[#D4AF37] transition-colors block ${titleClass}`}>
                    {language === 'ar' ? 'إشعارات النظام والرسائل' : 'System Notifications & Chat'}
                  </span>
                  <span className={`text-[11px] ${subClass}`}>
                    {language === 'ar' ? 'تحديثات الطلبات ورسائل الكونسيرج' : 'Order updates & concierge messages'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs text-[#8C6D1F] dark:text-[#D4AF37] font-semibold">Open</span>
                <ChevronRight className={`w-4 h-4 text-slate-500 group-hover:text-[#D4AF37] ${language === 'ar' ? 'rotate-180' : ''}`} />
              </div>
            </div>

            {/* 4. Appearance Theme */}
            <div className={`${cardClass} flex items-center justify-between gap-3`}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={`${iconBoxClass} shrink-0`}>
                  {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <span className={`text-xs font-bold block ${titleClass}`}>
                    {language === 'ar' ? 'المظهر' : 'Appearance'}
                  </span>
                  <span className={`text-[11px] ${subClass}`}>
                    {isDark ? 'Dark Mode (Luxury Blue)' : 'Light Mode (Pearl)'}
                  </span>
                </div>
              </div>
              <button onClick={onToggleTheme} className={`flex items-center gap-1.5 shrink-0 ${btnClass}`}>
                {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{isDark ? (language === 'ar' ? 'نهاري' : 'Light') : (language === 'ar' ? 'ليلي' : 'Dark')}</span>
              </button>
            </div>

            {onOpenForBrands && (
              <div
                onClick={onOpenForBrands}
                className={`${cardClass} flex items-center justify-between gap-3 cursor-pointer hover:border-[#D4AF37]/40 transition-all group`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`${iconBoxClass} shrink-0`}>
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className={`text-xs font-bold group-hover:text-[#D4AF37] transition-colors block ${titleClass}`}>
                      {language === 'ar' ? 'تعاون العلامات التجارية (For Brands)' : 'For Brands & Partners'}
                    </span>
                    <span className={`text-[11px] ${subClass}`}>
                      {language === 'ar' ? 'انضمي كشريك معتمد في كتالوج ذوق' : 'Explore brand collaborations with Zawq'}
                    </span>
                  </div>
                </div>
                <ChevronRight className={`w-4 h-4 text-slate-500 group-hover:text-[#D4AF37] shrink-0 ${language === 'ar' ? 'rotate-180' : ''}`} />
              </div>
            )}

            {/* 5. User-Controlled Reminder Preferences */}
            <div className={`${cardClass} space-y-2.5`}>
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#D4AF37]" />
                <span className={`text-xs font-bold ${titleClass}`}>
                  {language === 'ar' ? 'تفضيلات التذكير الاختيارية' : 'Optional Reminder Preferences'}
                </span>
              </div>

              <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                <span className={subClass}>
                  {language === 'ar'
                    ? 'تذكير أسبوعي بمراجعة روتين البشرة والملاحظات'
                    : 'Weekly routine & library log check-in reminder'}
                </span>
                <input
                  type="checkbox"
                  checked={reminderPrefs.weeklyRoutineCheckIn}
                  onChange={(e) =>
                    setReminderPrefs(
                      saveReminderPrefs(
                        { ...reminderPrefs, weeklyRoutineCheckIn: e.target.checked },
                        activeScope
                      )
                    )
                  }
                  className="w-4 h-4 accent-[#D4AF37] cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                <span className={subClass}>
                  {language === 'ar'
                    ? 'ملخص الاكتشافات الجديدة المطابقة لبصمة ذوقكِ'
                    : 'Personalized Taste DNA discovery digest'}
                </span>
                <input
                  type="checkbox"
                  checked={reminderPrefs.discoveryDigest}
                  onChange={(e) =>
                    setReminderPrefs(
                      saveReminderPrefs(
                        { ...reminderPrefs, discoveryDigest: e.target.checked },
                        activeScope
                      )
                    )
                  }
                  className="w-4 h-4 accent-[#D4AF37] cursor-pointer"
                />
              </label>
            </div>

            {/* 6. Privacy-Safe Local Activity & Analytics Controls */}
            <div className={`${cardClass} space-y-2.5`} data-tick={analyticsTick}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#D4AF37]" />
                  <span className={`text-xs font-bold ${titleClass}`}>
                    {language === 'ar' ? 'خصوصية الإحصائيات المحلية (بدون بيانات شخصية)' : 'Privacy-Safe Local Activity Log'}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-[#8C6D1F] dark:text-[#D4AF37]">
                  {summary.totalEvents} {language === 'ar' ? 'حدث' : 'events'}
                </span>
              </div>

              <p className={`text-[11px] leading-relaxed ${subClass}`}>
                {language === 'ar'
                  ? 'يتم حفظ عدادات الاستخدام المجهولة محلياً في متصفحكِ فقط لتحسين تجربتكِ. تتبع المشتريات الخارجية بعد النقر على روابط المتاجر غير متاح.'
                  : 'Anonymous usage counts are stored locally in your browser only with zero PII. External merchant purchase conversions beyond outbound link clicks are unavailable.'}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!analyticsOptOut}
                    onChange={(e) => {
                      const nextOptOut = !e.target.checked;
                      setAnalyticsOptedOut(nextOptOut, activeScope);
                      setAnalyticsOptOutState(nextOptOut);
                    }}
                    className="w-4 h-4 accent-[#D4AF37] cursor-pointer"
                  />
                  <span className={titleClass}>
                    {language === 'ar' ? 'تفعيل الإحصائيات المحلية المجهولة' : 'Enable anonymous local activity counts'}
                  </span>
                </label>

                {summary.totalEvents > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearAnalyticsEvents(activeScope);
                      setAnalyticsTick((t) => t + 1);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-500/40 text-rose-500 text-[11px] font-semibold hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{language === 'ar' ? 'مسح السجل' : 'Clear Data'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* 7. Account Deletion Danger Zone (Bottom-Up Firestore Cleanup -> Auth Delete) */}
            {isAuthenticated && (() => {
              const hasPasswordProvider = Boolean(
                firebaseUser?.providerData?.some((p) => p?.providerId === 'password')
              );
              const hasGoogleProvider = Boolean(
                firebaseUser?.providerData?.some((p) => p?.providerId === 'google.com')
              );
              const hasSupportedReauthProvider = hasPasswordProvider || hasGoogleProvider;
              const normalizedPhrase = deleteConfirmPhrase.trim().toUpperCase();
              const phraseValid = normalizedPhrase === 'DELETE' || deleteConfirmPhrase.trim() === 'حذف';
              const passwordReady = !hasPasswordProvider || deletePassword.length > 0;
              const hasPendingDeletion = pendingDeletionState.status !== 'none';

              return (
                <div className={`${cardClass} border-rose-500/30 space-y-2.5`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Trash2 className="w-4 h-4 text-rose-500" />
                      <span className="text-xs font-bold text-rose-500">
                        {language === 'ar' ? 'حذف الحساب نهائياً' : 'Delete Account Permanently'}
                      </span>
                    </div>
                    {!showDeleteAccountConfirm && !hasPendingDeletion && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowDeleteAccountConfirm(true);
                          setDeleteError(null);
                        }}
                        className="px-3 py-1 rounded-xl border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-xs font-semibold cursor-pointer"
                      >
                        {language === 'ar' ? 'حذف الحساب' : 'Delete Account'}
                      </button>
                    )}
                  </div>

                  <p className={`text-[11px] leading-relaxed ${subClass}`}>
                    {language === 'ar'
                      ? 'سيؤدي حذف الحساب إلى مسح ملفكِ الشخصي ورفوفكِ ومكتبتكِ وملاحظاتكِ وبصمة ذوقكِ والروابط المشاركة والمنشورات والتعليقات والإعجابات المملوكة لكِ أولاً قبل إزالة حساب المصادقة نهائياً.'
                      : 'Deleting your account permanently removes your profile, shelves, library rankings, notes, Taste DNA, owned shared libraries, authored community posts, and your own comments/likes before removing your authentication account.'}
                  </p>

                  {hasPendingDeletion && (
                    <div className="space-y-2 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30">
                      <div className="flex items-start gap-1.5 text-[11px] text-rose-500 font-semibold">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          {pendingDeletionState.status === 'auth_pending'
                            ? language === 'ar'
                              ? 'تم مسح بيانات حسابكِ، وتبقى خطوة إزالة حساب المصادقة نهائياً.'
                              : 'Your Firestore data has been removed. Re-authenticate below to finish deleting your authentication account.'
                            : language === 'ar'
                            ? 'توجد عملية حذف غير مكتملة لبيانات الحساب. أعيدي المحاولة أدناه لإتمام التنظيف.'
                            : 'An account deletion cleanup was interrupted. Re-authenticate below to safely finish removing your data and account.'}
                        </span>
                      </div>
                      {pendingDeletionState.error && (
                        <p className="text-[11px] text-rose-400">{pendingDeletionState.error}</p>
                      )}
                      {hasPasswordProvider && (
                        <input
                          type="password"
                          value={deletePassword}
                          onChange={(e) => setDeletePassword(e.target.value)}
                          placeholder={language === 'ar' ? 'كلمة المرور الحالية لإتمام الحذف' : 'Current password to finish deletion'}
                          autoComplete="current-password"
                          dir="ltr"
                          className={`w-full text-xs px-3 py-2 rounded-xl border focus:outline-none focus:border-rose-500 ${
                            isDark ? 'bg-[#0D1630] border-slate-700 text-white' : 'bg-white border-[#E5DFD3] text-[#0A1128]'
                          }`}
                        />
                      )}
                      {!hasSupportedReauthProvider && (
                        <p className="text-[11px] text-amber-500">
                          {language === 'ar'
                            ? 'إعادة التحقق داخل التطبيق تدعم حسابات البريد الإلكتروني وGoogle فقط. يرجى تسجيل الخروج ثم تسجيل الدخول مجدداً قبل إتمام الحذف.'
                            : 'In-app re-authentication only supports Email/Password and Google accounts. Please sign out and sign back in cleanly before completing deletion.'}
                        </p>
                      )}
                      {deleteError && (
                        <p className="text-[11px] text-rose-500">{deleteError}</p>
                      )}
                      <button
                        type="button"
                        disabled={deleteBusy || !passwordReady || !hasSupportedReauthProvider}
                        onClick={async () => {
                          setDeleteBusy(true);
                          setDeleteError(null);
                          try {
                            const res = await completePendingAccountDeletion({
                              currentPassword: hasPasswordProvider ? deletePassword : undefined,
                            });
                            if (!res.ok) {
                              setDeleteError(
                                res.error ||
                                  (language === 'ar'
                                    ? 'تعذر إتمام حذف الحساب. يمكنكِ المحاولة مجدداً.'
                                    : 'Could not complete pending account deletion. You can safely retry.')
                              );
                            } else {
                              setDeleteConfirmPhrase('');
                              setDeletePassword('');
                            }
                          } finally {
                            setDeleteBusy(false);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white font-bold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-rose-700"
                      >
                        {deleteBusy
                          ? language === 'ar'
                            ? 'جارٍ الإتمام...'
                            : 'Completing...'
                          : language === 'ar'
                          ? 'إتمام حذف الحساب المعلق'
                          : 'Complete Pending Deletion'}
                      </button>
                    </div>
                  )}

                  {showDeleteAccountConfirm && !hasPendingDeletion && (
                    <div className="space-y-2.5 pt-1 border-t border-rose-500/20">
                      <div>
                        <label className={`block text-[11px] mb-1 ${subClass}`}>
                          {language === 'ar'
                            ? 'اكتبي DELETE أو حذف للتأكيد'
                            : 'Type DELETE to confirm'}
                        </label>
                        <input
                          type="text"
                          value={deleteConfirmPhrase}
                          onChange={(e) => setDeleteConfirmPhrase(e.target.value)}
                          placeholder={language === 'ar' ? 'DELETE أو حذف' : 'DELETE'}
                          dir="ltr"
                          className={`w-full text-xs px-3 py-2 rounded-xl border focus:outline-none focus:border-rose-500 ${
                            isDark ? 'bg-[#0D1630] border-slate-700 text-white' : 'bg-white border-[#E5DFD3] text-[#0A1128]'
                          }`}
                        />
                      </div>

                      {hasPasswordProvider ? (
                        <div>
                          <label className={`block text-[11px] mb-1 ${subClass}`}>
                            {language === 'ar'
                              ? 'كلمة المرور الحالية (لإعادة التحقق الأمني)'
                              : 'Current Password (required to re-authenticate)'}
                          </label>
                          <input
                            type="password"
                            value={deletePassword}
                            onChange={(e) => setDeletePassword(e.target.value)}
                            autoComplete="current-password"
                            dir="ltr"
                            className={`w-full text-xs px-3 py-2 rounded-xl border focus:outline-none focus:border-rose-500 ${
                              isDark ? 'bg-[#0D1630] border-slate-700 text-white' : 'bg-white border-[#E5DFD3] text-[#0A1128]'
                            }`}
                          />
                        </div>
                      ) : hasGoogleProvider ? (
                        <p className={`text-[11px] ${subClass}`}>
                          {language === 'ar'
                            ? 'سيُطلب منكِ إعادة تأكيد تسجيل الدخول عبر Google قبل إتمام الحذف.'
                            : 'You will be asked to re-confirm via Google sign-in before deletion completes.'}
                        </p>
                      ) : (
                        <p className="text-[11px] text-amber-500">
                          {language === 'ar'
                            ? 'إعادة التحقق داخل التطبيق تدعم حسابات البريد الإلكتروني وGoogle فقط. يرجى التواصل مع الدعم أو تسجيل الدخول بطريقة مدعومة لحذف الحساب.'
                            : 'In-app re-authentication only supports Email/Password and Google accounts. Unsupported auth providers cannot delete the account directly from this screen.'}
                        </p>
                      )}

                      {deleteError && (
                        <div className="flex items-start gap-1.5 text-[11px] text-rose-500">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{deleteError}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={deleteBusy}
                          onClick={() => {
                            setShowDeleteAccountConfirm(false);
                            setDeleteConfirmPhrase('');
                            setDeletePassword('');
                            setDeleteError(null);
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                            isDark ? 'bg-slate-800 text-slate-300' : 'bg-white border border-[#E5DFD3] text-slate-700'
                          }`}
                        >
                          {language === 'ar' ? 'إلغاء' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          disabled={deleteBusy || !phraseValid || !passwordReady || !hasSupportedReauthProvider}
                          onClick={async () => {
                            setDeleteBusy(true);
                            setDeleteError(null);
                            try {
                              const res = await deleteAccount({
                                currentPassword: hasPasswordProvider ? deletePassword : undefined,
                              });
                              if (!res.ok) {
                                setDeleteError(
                                  res.error ||
                                    (language === 'ar'
                                      ? 'تعذر إتمام حذف الحساب. يمكنكِ المحاولة مجدداً.'
                                      : 'Could not complete account deletion. You can safely retry.')
                                );
                              } else {
                                setShowDeleteAccountConfirm(false);
                                setDeleteConfirmPhrase('');
                                setDeletePassword('');
                              }
                            } finally {
                              setDeleteBusy(false);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white font-bold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-rose-700"
                        >
                          {deleteBusy
                            ? language === 'ar'
                              ? 'جارٍ الحذف...'
                              : 'Deleting...'
                            : language === 'ar'
                            ? 'تأكيد حذف الحساب نهائياً'
                            : 'Confirm Permanent Deletion'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
          );
        })()}
      </div>
    </div>
  );
};
