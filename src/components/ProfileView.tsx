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
  Recycle,
  CheckCheck,
  Bell,
  Globe,
  Truck,
  Gift,
} from 'lucide-react';
import { UserProfile, Product, ProductStatus } from '../types';
import { CustomShelf } from '../services/store';

interface ProfileViewProps {
  userProfile: UserProfile;
  products?: Product[];
  userRanks?: Record<string, ProductStatus>;
  shelves?: CustomShelf[];
  onOpenProductDetail?: (product: Product) => void;
  onNavigateToTab: (tab: 'home' | 'rank' | 'library' | 'community') => void;
  onOpenEcoPoints: () => void;
  onOpenSavedBrand: (brand: string) => void;
  onOpenAuth?: () => void;
  language: 'en' | 'ar';
  onToggleLanguage: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onBack: () => void;
  onShareLibrary?: () => void;
  onViewPublicLibrary?: (username: string) => void;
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
    pointsDelta?: number;
    trackingStatus?: string;
    actionLabel?: string;
  };
  read?: boolean;
}

const INITIAL_SYSTEM_MESSAGES: ChatMessage[] = [
  {
    id: 'msg-1',
    sender: 'system',
    text: 'Welcome to Zawq (ذوق)! ✨ We have credited your account with 120 Eco Points to start your clean beauty discovery journey. Explore our sample vials and curate your personalized routine.',
    textAr: 'أهلاً بكِ في ذوق (Zawq)! ✨ تم إيداع 120 نقطة بيئية في حسابك لتبدأي رحلة استكشاف الجمال النظيف. تصفحي عينات المنتجات ورتبي روتينكِ الخاص.',
    time: '10:14 AM',
    category: 'welcome',
    details: {
      pointsDelta: 120,
      actionLabel: 'Explore Samples',
    },
    read: true,
  },
  {
    id: 'msg-2',
    sender: 'user',
    text: 'Thank you! Can I order a curated sample box directly to New Cairo?',
    textAr: 'شكراً جزيلاً! هل يمكنني طلب صندوق عينات مختار لمنطقة القاهرة الجديدة؟',
    time: '10:16 AM',
    read: true,
  },
  {
    id: 'msg-3',
    sender: 'system',
    text: 'Yes absolutely! Your custom 5-piece sample box order #ZQ-9482 has been confirmed and packed at our Cairo dispensary.',
    textAr: 'نعم بالتأكيد! تم تأكيد طلبك #ZQ-9482 لصندوق العينات المكون من 5 قطع وتم تجهيزه في معمل التعبئة بالقاهرة.',
    time: '10:17 AM',
    category: 'order',
    details: {
      orderId: 'ZQ-9482',
      items: '5x 2ml Discovery Vials (Niacinamide, Snail Mucin, SPF50)',
      trackingStatus: 'Dispatched via Aramex Express',
    },
    read: true,
  },
  {
    id: 'msg-4',
    sender: 'system',
    text: '📦 Order Update #ZQ-9482: Your shipment is Out for Delivery with Captain Ahmed. Estimated delivery window: Today, 3:30 PM - 5:30 PM.',
    textAr: '📦 تحديث الشحنة #ZQ-9482: طلبك الآن في مرحلة التوصيل مع الكابتن أحمد. موعد الوصول المتوقع: اليوم بين 3:30 و 5:30 مساءً.',
    time: '01:25 PM',
    category: 'order',
    details: {
      orderId: 'ZQ-9482',
      trackingStatus: 'Out for delivery (New Cairo - Sector 1)',
      actionLabel: 'Track Delivery',
    },
    read: true,
  },
  {
    id: 'msg-5',
    sender: 'user',
    text: 'Confirmed! I deposited 2 empty glass vials at the Arkan Plaza Can Bank station today.',
    textAr: 'تم الاستلام والتأكيد! كما قمت بإيداع عبوتين زجاجيتين فارغتين في ماكينة Can Bank في أركان بلازا اليوم.',
    time: '03:40 PM',
    read: true,
  },
  {
    id: 'msg-6',
    sender: 'system',
    text: '🌿 Eco Points Earned! +50 Eco Points successfully deposited into your wallet for recycling 2 glass cosmetic containers. You are 30 points away from a FREE 5ml luxury sample!',
    textAr: '🌿 تم كسب نقاط بيئية! +50 نقطة بيئية أضيفت لمحفظتك بعد إعادة تدوير عبوتين زجاجيتين. أنتِ على بعد 30 نقطة فقط من عينة مجانية فاخرة 5ml!',
    time: '03:42 PM',
    category: 'points',
    details: {
      pointsDelta: 50,
      actionLabel: 'View Eco Wallet',
    },
    read: true,
  },
];

export const ProfileView: React.FC<ProfileViewProps> = ({
  userProfile,
  products = [],
  userRanks = {},
  shelves = [],
  onOpenProductDetail,
  onNavigateToTab,
  onOpenEcoPoints,
  onOpenSavedBrand,
  onOpenAuth,
  language,
  onToggleLanguage,
  theme,
  onToggleTheme,
  onBack,
  onShareLibrary,
  onViewPublicLibrary,
  defaultTab = 'clubs',
}) => {
  const isDark = theme === 'dark';
  const [profileTab, setProfileTab] = useState<'clubs' | 'library' | 'messages' | 'saved' | 'reviews' | 'settings'>(defaultTab);
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_SYSTEM_MESSAGES);
  const [inputMessage, setInputMessage] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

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
      if (lower.includes('track') || lower.includes('order') || lower.includes('شحن') || lower.includes('طلب')) {
        replyText = '📦 Order #ZQ-9482 is in transit with Aramex Cairo. Driver phone: +20 10 9876 5432.';
        replyAr = '📦 الطلب #ZQ-9482 قيد التوصيل مع أرامكس القاهرة. هاتف المندوب: +20 10 9876 5432.';
        category = 'order';
        details = { orderId: 'ZQ-9482', trackingStatus: 'Driver nearby in District 5' };
      } else if (lower.includes('point') || lower.includes('eco') || lower.includes('نقاط') || lower.includes('تدوير')) {
        replyText = `🌿 Your active balance is ${userProfile.points} Eco Points. You can redeem 100 points for a 50 EGP voucher!`;
        replyAr = `🌿 رصيدك الحالي هو ${userProfile.points} نقطة بيئية. يمكنك استبدال 100 نقطة بكوبون خصم 50 جنيه!`;
        category = 'points';
        details = { pointsDelta: 0, actionLabel: 'Redeem Voucher' };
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

  // Sample User Curated Shelves
  const defaultLibraryShelves = [
    {
      id: 'shelf-holy-grail',
      nameEn: 'Top Picks (Holy Grails)',
      nameAr: 'أفضل الاختيارات (Holy Grails)',
      count: '8 Products',
      cover: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=500&auto=format&fit=crop&q=80',
      badge: 'Tier 1 Favorites',
    },
    {
      id: 'shelf-wishlist',
      nameEn: 'Want to Try (Wishlist)',
      nameAr: 'قائمة الرغبات (Wishlist)',
      count: '14 Products',
      cover: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=500&auto=format&fit=crop&q=80',
      badge: 'Discovery Queue',
    },
    {
      id: 'shelf-tested',
      nameEn: 'Tested & Verified',
      nameAr: 'تمت تجربتها والتقييم',
      count: '12 Reviews',
      cover: 'https://images.unsplash.com/photo-1512290900672-1f413a967732?w=500&auto=format&fit=crop&q=80',
      badge: 'Community Proven',
    },
    {
      id: 'shelf-routine',
      nameEn: 'Glass Skin Morning Routine',
      nameAr: 'روتين الصباح للبشرة الزجاجية',
      count: '6 Products',
      cover: 'https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?w=500&auto=format&fit=crop&q=80',
      badge: 'AM Routine',
    },
  ];

  return (
    <div className="w-full max-w-xl mx-auto px-2 sm:px-4 py-4 animate-in fade-in duration-300 text-left">
      {/* Top Mobile Frame Header matching Zawq_Social_Community_App_profile_fa1501a5.png */}
      <div className="relative rounded-3xl border border-slate-800 bg-[#070D1E] p-3 sm:p-6 shadow-2xl overflow-hidden">
        {/* Soft Background Radial Glow */}
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />

        {/* Top bar with Back and Quick Moved Controls */}
        <div className="flex items-center justify-between pb-3 sm:pb-4 border-b border-slate-800/80 mb-4 sm:mb-5">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-[#D4AF37] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="font-arabic">{language === 'ar' ? 'الرئيسية' : 'Back'}</span>
          </button>

          {/* Quick Header Indicators (Language, Eco Points, Settings) */}
          <div className="flex items-center gap-2">
            {/* Eco Points Quick Badge */}
            <button
              onClick={onOpenEcoPoints}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-mono cursor-pointer transition-all ${
                isDark
                  ? 'bg-[#1C2541] border border-[#D4AF37]/30 text-[#D4AF37] hover:border-[#D4AF37]'
                  : 'bg-[#F5F5F0] border border-[#D4AF37]/50 text-[#8C6D1F] hover:border-[#8C6D1F]'
              }`}
              title="Eco Points Balance"
            >
              <Star className="w-3.5 h-3.5 fill-current" />
              <span>{userProfile.points}</span>
            </button>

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

        {/* Profile Card Header (Avatar + Name + Tagline + Stats) */}
        <div className="flex flex-col items-center text-center pb-4 sm:pb-5">
          <div className="relative mb-3">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full p-1 bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] shadow-xl shadow-[#D4AF37]/20">
              <img
                src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80"
                alt="Doaa Saad"
                className="w-full h-full object-cover rounded-full filter brightness-95"
                referrerPolicy="no-referrer"
              />
            </div>
            <span className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-emerald-500 border-2 border-[#070D1E]" />
          </div>

          <h3 className="text-xl sm:text-2xl font-bold font-serif-brand text-white tracking-tight">
            {userProfile.name || 'Doaa Saad'}
          </h3>
          <p className="text-xs text-slate-400 mt-0.5 font-medium">
            Skincare Lover · Cairo, Egypt
          </p>

          {/* 3 Stats Row matching image: 12 Clubs | 248 Followers | 356 Following */}
          <div className="grid grid-cols-3 gap-2 w-full max-w-xs mt-4 pt-3.5 border-t border-slate-800/80 text-center font-mono">
            <div
              onClick={() => setProfileTab('clubs')}
              className="cursor-pointer hover:opacity-80 transition-opacity"
            >
              <span className="text-base sm:text-lg font-extrabold text-[#D4AF37] block">12</span>
              <span className="text-[11px] text-slate-400 font-sans">Clubs</span>
            </div>

            <div className="border-x border-slate-800">
              <span className="text-base sm:text-lg font-extrabold text-[#D4AF37] block">248</span>
              <span className="text-[11px] text-slate-400 font-sans">Followers</span>
            </div>

            <div>
              <span className="text-base sm:text-lg font-extrabold text-[#D4AF37] block">356</span>
              <span className="text-[11px] text-slate-400 font-sans">Following</span>
            </div>
          </div>
        </div>

        {/* ========================================================
            NAVIGATION TABS (My Clubs | My Library | My Messages | Saved | Reviews | Settings)
           ======================================================== */}
        <div className="flex items-center justify-between border-b border-slate-800/80 pt-2 pb-1 overflow-x-auto no-scrollbar gap-1">
          {/* Tab 1: My Clubs */}
          <button
            onClick={() => setProfileTab('clubs')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'clubs' ? 'text-[#D4AF37] font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'نواديي' : 'My Clubs'}
            </span>
            {profileTab === 'clubs' && (
              <span className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 2: My Library */}
          <button
            onClick={() => setProfileTab('library')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'library' ? 'text-[#D4AF37] font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bookmark className="w-4 h-4" />
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'مكتبتي' : 'My Library'}
            </span>
            {profileTab === 'library' && (
              <span className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 3: System Messages (WhatsApp Chat Interface - USER REQUIREMENT) */}
          <button
            onClick={() => setProfileTab('messages')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'messages' ? 'text-[#D4AF37] font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="relative">
              <MessageSquare className="w-4 h-4" />
              <span className="absolute -top-1 -right-2 w-2 h-2 rounded-full bg-[#D4AF37] animate-pulse" />
            </div>
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'رسائل النظام' : 'Messages'}
            </span>
            {profileTab === 'messages' && (
              <span className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 4: Saved */}
          <button
            onClick={() => setProfileTab('saved')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'saved' ? 'text-[#D4AF37] font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'المحفوظات' : 'Saved'}
            </span>
            {profileTab === 'saved' && (
              <span className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 5: Reviews */}
          <button
            onClick={() => setProfileTab('reviews')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'reviews' ? 'text-[#D4AF37] font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Star className="w-4 h-4" />
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'مراجعاتي' : 'Reviews'}
            </span>
            {profileTab === 'reviews' && (
              <span className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 6: Settings */}
          <button
            onClick={() => setProfileTab('settings')}
            className={`relative flex flex-col items-center gap-1 py-2 px-2.5 sm:px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'settings' ? 'text-[#D4AF37] font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span className="text-[11px] sm:text-xs font-arabic">
              {language === 'ar' ? 'الإعدادات' : 'Settings'}
            </span>
            {profileTab === 'settings' && (
              <span className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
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
                <h4 className="text-sm font-bold text-white font-arabic">
                  {language === 'ar' ? 'نواديي (My Clubs)' : 'My Clubs'}
                </h4>
                <button
                  onClick={() => onNavigateToTab('community')}
                  className="text-xs text-[#D4AF37] hover:underline font-semibold font-arabic cursor-pointer"
                >
                  {language === 'ar' ? 'عرض الكل >' : 'See all >'}
                </button>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#090F24] border border-slate-800/90 hover:border-[#D4AF37]/50 transition-all">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src="https://images.unsplash.com/photo-1556228720-195a672e8a03?w=200&auto=format&fit=crop&q=80"
                      alt="Skincare Routine Club"
                      className="w-11 h-11 rounded-2xl object-cover border border-[#D4AF37]/40 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                        Skincare Routine Club
                      </h5>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        6.2K members · <span className="text-[#D4AF37]">Member</span>
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => onNavigateToTab('community')}
                    className="px-4 py-1.5 rounded-full border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs transition-all cursor-pointer shrink-0"
                  >
                    View
                  </button>
                </div>

                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#090F24] border border-slate-800/90 hover:border-[#D4AF37]/50 transition-all">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src="https://images.unsplash.com/photo-1615397349754-cfa2066a298e?w=200&auto=format&fit=crop&q=80"
                      alt="Eastern Perfume Lovers"
                      className="w-11 h-11 rounded-2xl object-cover border border-[#D4AF37]/40 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                        Eastern Perfume Lovers
                      </h5>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        4.8K members · <span className="text-[#D4AF37]">Member</span>
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => onNavigateToTab('community')}
                    className="px-4 py-1.5 rounded-full border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs transition-all cursor-pointer shrink-0"
                  >
                    View
                  </button>
                </div>

                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#090F24] border border-slate-800/90 hover:border-[#D4AF37]/50 transition-all">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src="https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=200&auto=format&fit=crop&q=80"
                      alt="Makeup Addicts"
                      className="w-11 h-11 rounded-2xl object-cover border border-[#D4AF37]/40 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                        Makeup Addicts
                      </h5>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        3.9K members · <span className="text-[#D4AF37]">Member</span>
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => onNavigateToTab('community')}
                    className="px-4 py-1.5 rounded-full border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs transition-all cursor-pointer shrink-0"
                  >
                    View
                  </button>
                </div>
              </div>
            </div>

            {/* Suggested Communities */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {language === 'ar' ? 'مجتمعات مقترحة' : 'Suggested Communities'}
                </h4>
              </div>
              <div className="flex items-center justify-between p-3 rounded-2xl bg-[#090F24] border border-slate-800">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="https://images.unsplash.com/photo-1571781926291-c477ebfd024b?w=200&auto=format&fit=crop&q=80"
                    alt="Body Care & Glow"
                    className="w-11 h-11 rounded-2xl object-cover border border-slate-800 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div>
                    <h5 className="text-xs sm:text-sm font-bold text-white">Body Care & Glow</h5>
                    <p className="text-[11px] text-slate-400">2.7K members</p>
                  </div>
                </div>
                <button
                  onClick={() => toggleJoinClub('club-body')}
                  className={`px-4 py-1.5 rounded-full font-bold text-xs transition-all cursor-pointer ${
                    joinedClubs['club-body']
                      ? 'border border-slate-700 text-slate-400'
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
            {/* Branded Canonical Short URL Share Banner */}
            <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
              isDark ? 'bg-[#090F24] border-[#D4AF37]/35' : 'bg-slate-50 border-[#E5E5DF] shadow-xs'
            }`}>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#D4AF37]" />
                  <span className={`text-xs font-bold font-arabic ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                    {language === 'ar' ? 'رابط مكتبتكِ المعتمدة' : 'Your Branded Public Library'}
                  </span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold font-arabic ${
                    userProfile.isLibraryPublic !== false
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                  }`}>
                    {userProfile.isLibraryPublic !== false
                      ? (language === 'ar' ? '🌐 عامة' : '🌐 Public')
                      : (language === 'ar' ? '🔒 خاصة' : '🔒 Private')}
                  </span>
                </div>
                <p className="text-xs font-mono text-[#D4AF37]">
                  zawq.app/library/{userProfile.username || 'sarah_a'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                {onViewPublicLibrary && (
                  <button
                    onClick={() => onViewPublicLibrary(userProfile.username || 'sarah_a')}
                    className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer font-arabic transition-colors ${
                      isDark ? 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white' : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {language === 'ar' ? 'معاينة كزائر' : 'Preview'}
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
              {defaultLibraryShelves.map((sh) => (
                <div
                  key={sh.id}
                  onClick={() => onNavigateToTab('library')}
                  className="group relative rounded-2xl overflow-hidden border border-slate-800 hover:border-[#D4AF37]/60 transition-all cursor-pointer bg-[#090F24]"
                >
                  <div className="h-24 w-full relative overflow-hidden">
                    <img
                      src={sh.cover}
                      alt={sh.nameEn}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 filter brightness-90"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#090F24] via-[#090F24]/50 to-transparent" />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-900/80 text-[#D4AF37] border border-[#D4AF37]/30">
                      {sh.badge}
                    </span>
                  </div>
                  <div className="p-3">
                    <h5 className="text-xs sm:text-sm font-bold text-white group-hover:text-[#D4AF37] transition-colors truncate">
                      {language === 'ar' ? sh.nameAr : sh.nameEn}
                    </h5>
                    <p className="text-[11px] text-slate-400 mt-0.5">{sh.count}</p>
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
              <div className="p-3 bg-[#0D1630] border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="relative">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] p-0.5 flex items-center justify-center text-slate-950 font-bold text-xs shadow-md">
                      <span className="font-serif-brand font-black">Z</span>
                    </div>
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-[#0D1630]" />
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
                        {/* System Tag if Order or Points */}
                        {isSys && msg.category && (
                          <div className="flex items-center gap-1 text-[10px] font-bold text-[#D4AF37] mb-1 uppercase tracking-wider">
                            {msg.category === 'order' && <Truck className="w-3 h-3" />}
                            {msg.category === 'points' && <Recycle className="w-3 h-3 text-emerald-400" />}
                            {msg.category === 'welcome' && <Gift className="w-3 h-3" />}
                            <span>
                              {msg.category === 'order'
                                ? 'Order Update'
                                : msg.category === 'points'
                                ? 'Eco Points Earned'
                                : 'Welcome Bonus'}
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
                            {msg.details.pointsDelta !== undefined && (
                              <div className="flex items-center justify-between font-mono">
                                <span className="text-emerald-400 font-bold">
                                  +{msg.details.pointsDelta} pts deposited
                                </span>
                                <span className="text-[10px] text-slate-400">Instant Verification</span>
                              </div>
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
                  <div className="flex items-center gap-2 text-slate-400 text-xs pl-8">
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
                  onClick={() => handleSendMessage('Track my order #ZQ-9482')}
                  className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#1C2541] hover:bg-[#D4AF37] hover:text-slate-950 text-slate-300 transition-colors shrink-0 cursor-pointer"
                >
                  📦 Track Order #ZQ-9482
                </button>
                <button
                  onClick={() => handleSendMessage('How many eco points do I have?')}
                  className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#1C2541] hover:bg-[#D4AF37] hover:text-slate-950 text-slate-300 transition-colors shrink-0 cursor-pointer"
                >
                  🌿 Check Eco Points
                </button>
                <button
                  onClick={() => handleSendMessage('Dermatologist usage advice')}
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
                  className="flex-1 text-xs px-3.5 py-2 rounded-full bg-[#1C2541] text-white placeholder:text-slate-500 border border-slate-700 focus:outline-none focus:border-[#D4AF37]"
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
        {profileTab === 'saved' && (
          <div className="pt-4 space-y-3 animate-in fade-in duration-200">
            <h4 className="text-sm font-bold text-white font-arabic">
              {language === 'ar' ? 'العناصر المحفوظة وقائمة الرغبات' : 'Saved & Wishlist Items'}
            </h4>

            <div className="space-y-2">
              {products.slice(0, 4).map((prod) => (
                <div
                  key={prod.id}
                  onClick={() => onOpenProductDetail && onOpenProductDetail(prod)}
                  className="flex items-center justify-between p-2.5 rounded-2xl bg-[#090F24] border border-slate-800 hover:border-[#D4AF37]/50 transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      className="w-10 h-10 rounded-xl object-contain bg-white/5 p-1 border border-slate-800"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <span className="text-[9px] text-[#D4AF37] font-bold uppercase block truncate">
                        {prod.brand}
                      </span>
                      <h5 className="text-xs font-bold text-white truncate">{prod.name}</h5>
                    </div>
                  </div>

                  <span className="text-xs font-mono text-[#D4AF37] font-bold">
                    {prod.samplePriceEgp} EGP
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 5: REVIEWS
           ======================================================== */}
        {profileTab === 'reviews' && (
          <div className="pt-4 space-y-3 animate-in fade-in duration-200">
            <h4 className="text-sm font-bold text-white font-arabic">
              {language === 'ar' ? 'تجاربي وتقييماتي المنشورة' : 'My Published Reviews'}
            </h4>

            <div className="p-3.5 rounded-2xl bg-[#090F24] border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">The Ordinary · Niacinamide 10% + Zinc 1%</span>
                <span className="text-[10px] text-slate-500 font-mono">2d ago</span>
              </div>
              <p className="text-xs text-slate-300 font-arabic leading-relaxed">
                "فرق ملحوظ في تنظيم إفراز الدهون وتصغير حجم المسام. استخدمت عينة الـ 2ml أولاً وتأكدت إنه آمن على بشرتي."
              </p>
              <div className="flex items-center gap-3 text-[11px] text-slate-400 pt-1">
                <span className="flex items-center gap-1 text-rose-400 font-bold">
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
        {profileTab === 'settings' && (
          <div className="pt-4 space-y-3.5 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-white font-arabic">
                {language === 'ar' ? 'إعدادات الحساب والتطبيق' : 'Account & App Settings'}
              </h4>
              <span className="text-[10px] text-[#D4AF37] font-semibold bg-[#D4AF37]/10 px-2 py-0.5 rounded-full border border-[#D4AF37]/20">
                Preferences
              </span>
            </div>

            {/* 1. Language Selection (Moved from Header) */}
            <div className="p-3.5 rounded-2xl bg-[#090F24] border border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center text-[#D4AF37]">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-xs font-bold text-white block">
                    {language === 'ar' ? 'لغة التطبيق' : 'App Language'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {language === 'ar' ? 'العربية (Arabic Active)' : 'English (Active)'}
                  </span>
                </div>
              </div>
              <button
                onClick={onToggleLanguage}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs text-[#D4AF37] transition-all cursor-pointer"
              >
                {language === 'ar' ? 'Switch to English' : 'التحويل للعربية'}
              </button>
            </div>

            {/* 2. Eco-Reward Points (Moved from Header) */}
            <div
              onClick={onOpenEcoPoints}
              className="p-3.5 rounded-2xl bg-[#090F24] border border-emerald-500/30 flex items-center justify-between cursor-pointer hover:border-emerald-500 transition-all group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-400">
                  <Star className="w-4 h-4 fill-emerald-400" />
                </div>
                <div>
                  <span className="text-xs font-bold text-white flex items-center gap-1 group-hover:text-emerald-400 transition-colors">
                    Eco-Reward Wallet 🌿
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {userProfile.points} points · Redeem for free sample vouchers
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-mono font-bold text-emerald-400">
                  {userProfile.points} pts
                </span>
                <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400" />
              </div>
            </div>

            {/* 3. System & Social Notifications Bell Setting (Moved from Header) */}
            <div
              onClick={() => setProfileTab('messages')}
              className="p-3.5 rounded-2xl bg-[#090F24] border border-slate-800 flex items-center justify-between cursor-pointer hover:border-[#D4AF37]/40 transition-all group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center text-[#D4AF37]">
                  <Bell className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-xs font-bold text-white group-hover:text-[#D4AF37] transition-colors">
                    {language === 'ar' ? 'إشعارات النظام والرسائل' : 'System Notifications & Chat'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Order updates, restock alerts, & WhatsApp concierge
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="text-xs text-[#D4AF37] font-semibold">Active</span>
                <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-[#D4AF37]" />
              </div>
            </div>

            {/* 4. Appearance Theme */}
            <div className="p-3.5 rounded-2xl bg-[#090F24] border border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center text-[#D4AF37]">
                  {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                </div>
                <div>
                  <span className="text-xs font-bold text-white block">
                    {language === 'ar' ? 'المظهر' : 'Appearance'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {isDark ? 'Dark Mode (Luxury Blue)' : 'Light Mode (Pearl)'}
                  </span>
                </div>
              </div>
              <button
                onClick={onToggleTheme}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs text-[#D4AF37] transition-all cursor-pointer"
              >
                {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{isDark ? 'Light' : 'Dark'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
