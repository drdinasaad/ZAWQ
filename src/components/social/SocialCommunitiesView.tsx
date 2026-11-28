import React, { useRef, useEffect } from 'react';
import {
  Search,
  Users,
  Plus,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  MessageCircle,
  Shield,
  LogOut,
  ShoppingBag,
  Bookmark,
  Trash2,
  Send,
  Sparkles,
  Share2,
  Info,
} from 'lucide-react';
import { Product, ProductStatus } from '../../types';
import { findProductByIdOrAlias, findRankByIdOrAlias } from '../../services/productIdentity';
import { AvatarWithFallback, MediaWithFallback } from './AvatarWithFallback';
import {
  BeautyClub,
  ClubShelfProduct,
  SocialMemberProfile,
  resolveMemberProfile,
} from './socialTypes';

interface SocialDiscoverCommunitiesProps {
  clubs: BeautyClub[];
  searchQuery: string;
  selectedCategory: string;
  language: 'en' | 'ar';
  isOuterDark: boolean;
  onSearchChange: (q: string) => void;
  onSelectCategory: (cat: string) => void;
  onOpenClub: (club: BeautyClub) => void;
  onToggleJoin: (clubId: string, e?: React.MouseEvent) => void;
  onOpenCreateClub: () => void;
}

const CLUB_CATEGORIES = ['All', 'Skincare', 'Perfume', 'Makeup', 'Body'] as const;

function translateCategory(cat: string, isAr: boolean): string {
  if (!isAr) return cat;
  switch (cat) {
    case 'All':
      return 'الكل';
    case 'Skincare':
      return 'العناية بالبشرة';
    case 'Perfume':
      return 'العطور';
    case 'Makeup':
      return 'المكياج';
    case 'Body':
      return 'الجسم';
    default:
      return cat;
  }
}

export const SocialDiscoverCommunities: React.FC<SocialDiscoverCommunitiesProps> = ({
  clubs,
  searchQuery,
  selectedCategory,
  language,
  isOuterDark,
  onSearchChange,
  onSelectCategory,
  onOpenClub,
  onToggleJoin,
  onOpenCreateClub,
}) => {
  const isAr = language === 'ar';

  const searchedClubs = clubs.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      c.nameEn.toLowerCase().includes(q) ||
      c.nameAr.includes(searchQuery.trim()) ||
      c.descEn.toLowerCase().includes(q) ||
      c.descAr.includes(searchQuery.trim());
    const matchesCat = selectedCategory === 'All' || c.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  return (
    <div className="space-y-5 animate-in fade-in duration-200 text-start">
      {/* Header Row: Title + Create Community inline CTA (no overlap FAB!) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2
            className={`text-lg sm:text-xl font-bold font-arabic ${
              isOuterDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
            }`}
          >
            {isAr ? 'استكشفي مجتمعات ذوق' : 'Discover Beauty Communities'}
          </h2>
          <p
            className={`text-xs font-arabic mt-0.5 ${
              isOuterDark ? 'text-slate-300' : 'text-[#475569]'
            }`}
          >
            {isAr
              ? 'انضمي إلى نوادي الجمال المتخصصة، ناقشي الروتينات، وتصفحي الرفوف المشتركة.'
              : 'Join dedicated clubs, chat with beauty peers, and explore shared shelves.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreateClub}
          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full bg-[#D4AF37] text-[#0A1128] font-bold text-xs shadow-sm hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>{isAr ? 'إنشاء مجتمع جديد' : 'Create Community'}</span>
        </button>
      </div>

      {/* Search & Category Filter Card */}
      <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-3.5 shadow-[0_2px_12px_rgba(10,17,40,0.05)] space-y-3">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-[#64748B] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              isAr ? 'ابحثي باسم المجتمع أو الموضوع...' : 'Search communities by name or topic...'
            }
            className="w-full min-h-[40px] py-2 ps-10 pe-4 bg-[#FAF8F4] border border-[#E5DFD3] rounded-xl text-xs text-[#0A1128] placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37] font-arabic"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {CLUB_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategory(cat)}
              className={`min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer shrink-0 font-arabic ${
                selectedCategory === cat
                  ? 'bg-[#0A1128] text-[#D4AF37]'
                  : 'bg-[#FAF8F4] text-[#475569] border border-[#E5DFD3] hover:border-[#D4AF37] hover:text-[#0A1128]'
              }`}
            >
              {translateCategory(cat, isAr)}
            </button>
          ))}
        </div>
      </div>

      {/* Community Cards Grid (1 col mobile, 2 cols tablet/desktop) */}
      {searchedClubs.length === 0 ? (
        <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-8 text-center space-y-3">
          <Users className="w-7 h-7 text-[#D4AF37] mx-auto" />
          <p className="text-sm font-bold font-arabic">
            {isAr ? 'لم يتم العثور على مجتمعات مطابقة' : 'No matching communities found'}
          </p>
          <button
            type="button"
            onClick={() => {
              onSearchChange('');
              onSelectCategory('All');
            }}
            className="px-4 py-2 rounded-full border border-[#D4AF37] text-[#8C6D1F] text-xs font-bold hover:bg-[#D4AF37] hover:text-[#0A1128] cursor-pointer font-arabic transition-colors"
          >
            {isAr ? 'عرض جميع المجتمعات' : 'Reset filters'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {searchedClubs.map((club) => (
            <div
              key={club.id}
              onClick={() => onOpenClub(club)}
              className="group rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] overflow-hidden shadow-[0_2px_12px_rgba(10,17,40,0.05)] hover:border-[#D4AF37] transition-all cursor-pointer flex flex-col justify-between"
            >
              <div>
                {/* Consistent 16:9 Cover Banner */}
                <div className="relative h-28 w-full bg-[#FAF8F4] overflow-hidden border-b border-[#E5DFD3]">
                  <MediaWithFallback
                    src={club.coverImage}
                    alt={isAr ? club.nameAr : club.nameEn}
                    className="w-full h-full group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0A1128]/55 via-transparent to-transparent" />
                  <span className="absolute bottom-2.5 start-3 px-2.5 py-0.5 rounded-full bg-[#FFFFFF]/95 text-[#0A1128] text-[11px] font-bold font-arabic">
                    {translateCategory(club.category, isAr)}
                  </span>
                </div>

                {/* Card Body */}
                <div className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-[#0A1128] group-hover:text-[#8C6D1F] transition-colors font-arabic line-clamp-1">
                      {isAr ? club.nameAr : club.nameEn}
                    </h3>
                  </div>

                  <p className="text-xs text-[#475569] font-arabic line-clamp-2 leading-relaxed">
                    {isAr ? club.descAr : club.descEn}
                  </p>
                </div>
              </div>

              {/* Card Footer */}
              <div className="px-4 pb-4 pt-2 flex items-center justify-between gap-3 border-t border-[#E5DFD3]/70">
                <div className="flex items-center gap-1.5 text-xs text-[#64748B] font-arabic">
                  <Users className="w-3.5 h-3.5 text-[#8C6D1F]" />
                  <span className="font-mono tabular-nums font-semibold text-[#0A1128]">
                    {club.membersCount}
                  </span>
                  <span>{isAr ? 'عضوة' : 'members'}</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => onToggleJoin(club.id, e)}
                    className={`min-h-[34px] px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer font-arabic ${
                      club.isJoined
                        ? 'bg-[#FAF8F4] text-[#8C6D1F] border border-[#D4AF37] hover:bg-[#EFEAE0]'
                        : 'bg-[#0A1128] text-[#D4AF37] hover:brightness-110'
                    }`}
                  >
                    {club.isJoined
                      ? isAr
                        ? 'منضمّة ✓'
                        : 'Joined ✓'
                      : isAr
                      ? 'انضمام'
                      : 'Join'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export interface CommunityChatRoomProps {
  club: BeautyClub;
  clubChatInput: string;
  language: 'en' | 'ar';
  onChatInputChange: (val: string) => void;
  onSendChatMessage: (e: React.FormEvent) => void;
  onToggleJoin: (clubId: string, e?: React.MouseEvent) => void;
  onOpenAddShelfModal: () => void;
  onOpenMemberProfile: (member: SocialMemberProfile) => void;
}

export const CommunityChatRoom: React.FC<CommunityChatRoomProps> = ({
  club,
  clubChatInput,
  language,
  onChatInputChange,
  onSendChatMessage,
  onToggleJoin,
  onOpenAddShelfModal,
  onOpenMemberProfile,
}) => {
  const isAr = language === 'ar';
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [club.chatMessages.length]);

  return (
    <div
      data-section="community-chat-room"
      className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-3.5 sm:p-6 shadow-[0_2px_14px_rgba(10,17,40,0.06)] flex flex-col gap-5"
    >
      {/* Room Conversation Header */}
      <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#EFECE4]">
        <div className="flex items-center gap-2 min-w-0">
          <MessageCircle className="w-4 h-4 text-[#8C6D1F] shrink-0" />
          <span className="text-sm font-bold text-[#0A1128] font-arabic truncate">
            {isAr ? 'غرفة محادثة العضوات' : 'Community Discussion'}
          </span>
        </div>
        <span className="text-xs font-medium text-[#475569] font-mono tabular-nums shrink-0">
          {club.chatMessages.length}{' '}
          {isAr ? 'رسائل' : club.chatMessages.length === 1 ? 'message' : 'messages'}
        </span>
      </div>

      {/* Messages Stream Canvas */}
      <div
        ref={chatScrollRef}
        data-testid="chat-messages-list"
        className="rounded-xl border border-[#E5DFD3] bg-[#F4F1EA] p-3 sm:p-6 overflow-y-auto min-h-[360px] max-h-[460px] flex flex-col gap-5"
      >
        {club.chatMessages.length === 0 ? (
          <div className="my-auto py-12 text-center space-y-2">
            <MessageCircle className="w-7 h-7 text-[#D4AF37] mx-auto" />
            <p className="text-sm font-bold text-[#0A1128] font-arabic">
              {isAr ? 'ابدئي المحادثة مع عضوات النادي' : 'Start the conversation'}
            </p>
            <p className="text-xs text-[#64748B] font-arabic">
              {isAr
                ? 'اسألي عن المنتجات المفضلة أو شاركي تجربتكِ.'
                : 'Ask a question or share a product pick with members.'}
            </p>
          </div>
        ) : (
          club.chatMessages.map((msg) => {
            const isOwnMessage = Boolean(msg.isCurrentUser);
            const senderLabel = isOwnMessage
              ? isAr
                ? 'أنتِ'
                : 'You'
              : msg.userName;
            const curatedUid =
              !isOwnMessage && msg.curatedMemberId ? msg.curatedMemberId : undefined;
            const resolvedChatMember = resolveMemberProfile(
              msg.userName,
              msg.userAvatar,
              undefined,
              undefined,
              curatedUid ? undefined : false,
              curatedUid
            );

            return (
              <div
                key={msg.id}
                data-sender={isOwnMessage ? 'current-user' : 'other-user'}
                className={`flex items-end gap-3 ${
                  isOwnMessage ? 'justify-end' : 'justify-start'
                }`}
              >
                {!isOwnMessage && (
                  <button
                    type="button"
                    onClick={() => onOpenMemberProfile(resolvedChatMember)}
                    className="shrink-0 cursor-pointer rounded-full focus:outline-none"
                    aria-label={msg.userName}
                  >
                    <AvatarWithFallback
                      src={msg.userAvatar}
                      name={msg.userName}
                      sizeClass="w-9 h-9"
                      className="border border-[#D4AF37]/60"
                    />
                  </button>
                )}

                <div
                  className={`flex flex-col gap-2 max-w-[82%] sm:max-w-[68%] ${
                    isOwnMessage ? 'items-end' : 'items-start'
                  }`}
                >
                  {/* High-Contrast Sender + Readable Timestamp Row */}
                  <div
                    className={`flex items-center gap-2 px-1 text-xs leading-none ${
                      isOwnMessage ? 'flex-row-reverse' : 'flex-row'
                    }`}
                  >
                    {isOwnMessage ? (
                      <span className="font-bold text-[#0A1128] font-arabic">
                        {senderLabel}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenMemberProfile(resolvedChatMember)}
                        className="font-bold text-[#8C6D1F] hover:underline cursor-pointer font-arabic"
                      >
                        {senderLabel}
                      </button>
                    )}
                    <span aria-hidden="true" className="text-[#94A3B8]">
                      ·
                    </span>
                    <time className="text-xs font-medium text-[#475569] font-mono tabular-nums whitespace-nowrap">
                      {msg.timestamp}
                    </time>
                  </div>

                  {/* Distinct Message Bubble */}
                  <div
                    className={`px-4 py-3 text-sm font-arabic leading-[1.6] ${
                      isOwnMessage
                        ? 'bg-[#0A1128] text-[#FFFFFF] rounded-2xl rounded-ee-[4px] border border-[#D4AF37]/55 shadow-[0_2px_10px_rgba(10,17,40,0.14)]'
                        : 'bg-[#FFFFFF] text-[#0A1128] rounded-2xl rounded-es-[4px] border border-[#DDD5C5] shadow-[0_1px_4px_rgba(10,17,40,0.06)]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                    {isOwnMessage && (
                      <div className="mt-2 flex items-center justify-end gap-1.5 text-[11px] font-medium text-[#E6C587] font-mono tabular-nums">
                        <span>{isAr ? 'تم الإرسال' : 'Sent'}</span>
                        <span aria-hidden="true">✓✓</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Chat Composer (or Join Gate if not joined) */}
      <div className="pt-3.5 border-t border-[#EFECE4]">
        {!club.isJoined ? (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3]">
            <span className="text-xs text-[#475569] font-arabic">
              {isAr
                ? 'انضمي إلى النادي للمشاركة في الدردشة والرف المشترك.'
                : 'Join this community to send messages and add to the shared shelf.'}
            </span>
            <button
              type="button"
              onClick={() => onToggleJoin(club.id)}
              className="min-h-[40px] px-5 py-2 rounded-full bg-[#D4AF37] text-[#0A1128] font-bold text-xs cursor-pointer font-arabic shrink-0"
            >
              {isAr ? 'انضمام الآن' : 'Join Community'}
            </button>
          </div>
        ) : (
          <form onSubmit={onSendChatMessage} className="flex items-center gap-2.5">
            <input
              type="text"
              value={clubChatInput}
              onChange={(e) => onChatInputChange(e.target.value)}
              placeholder={isAr ? 'اكتبي رسالة للمجموعة...' : 'Write a message...'}
              className="flex-1 min-w-0 min-h-[44px] py-2.5 px-4 bg-[#FAF8F4] border border-[#E5DFD3] rounded-full text-sm text-[#0A1128] placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37] font-arabic"
            />
            <button
              type="button"
              onClick={onOpenAddShelfModal}
              className="min-w-[44px] min-h-[44px] rounded-full bg-[#FAF8F4] border border-[#E5DFD3] text-[#8C6D1F] hover:border-[#D4AF37] flex items-center justify-center cursor-pointer transition-colors shrink-0"
              title={isAr ? 'إضافة منتج للرف المشترك' : 'Share product to shelf'}
              aria-label={isAr ? 'إضافة منتج للرف المشترك' : 'Share product to shelf'}
            >
              <ShoppingBag className="w-4 h-4" />
            </button>
            <button
              type="submit"
              disabled={!clubChatInput.trim()}
              className="min-w-[44px] min-h-[44px] rounded-full bg-[#D4AF37] text-[#0A1128] font-bold hover:brightness-105 disabled:opacity-40 flex items-center justify-center cursor-pointer transition-all shrink-0"
              aria-label={isAr ? 'إرسال' : 'Send'}
            >
              <Send className={`w-4 h-4 ${isAr ? 'rotate-180' : ''}`} />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

interface SocialClubRoomProps {
  club: BeautyClub;
  mode: 'preview' | 'detail';
  clubDetailTab: 'chat' | 'shelf' | 'info';
  clubChatInput: string;
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  isConfirmLeaveOpen: boolean;
  language: 'en' | 'ar';
  isOuterDark: boolean;
  onBack: () => void;
  onSwitchMode: (mode: 'preview' | 'detail') => void;
  onSelectDetailTab: (tab: 'chat' | 'shelf' | 'info') => void;
  onChatInputChange: (val: string) => void;
  onSendChatMessage: (e: React.FormEvent) => void;
  onToggleJoin: (clubId: string, e?: React.MouseEvent) => void;
  onRequestLeave: () => void;
  onCancelLeave: () => void;
  onConfirmLeave: () => void;
  onOpenAddShelfModal: () => void;
  onRemoveFromShelf: (shelfItemId: string, e: React.MouseEvent) => void;
  onBookmarkProduct: (item: ClubShelfProduct, e: React.MouseEvent) => void;
  onOpenProductDetail: (product: Product) => void;
  onOpenMemberProfile: (member: SocialMemberProfile) => void;
}

export const SocialClubRoom: React.FC<SocialClubRoomProps> = ({
  club,
  mode,
  clubDetailTab,
  clubChatInput,
  products,
  userRanks,
  isConfirmLeaveOpen,
  language,
  isOuterDark,
  onBack,
  onSwitchMode,
  onSelectDetailTab,
  onChatInputChange,
  onSendChatMessage,
  onToggleJoin,
  onRequestLeave,
  onCancelLeave,
  onConfirmLeave,
  onOpenAddShelfModal,
  onRemoveFromShelf,
  onBookmarkProduct,
  onOpenProductDetail,
  onOpenMemberProfile,
}) => {
  const isAr = language === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  const rules = isAr
    ? [
        'الالتزام بالاحترام واللطف مع جميع عضوات المجتمع.',
        'يُمنع الإعلانات المضللة أو الرسائل الترويجية العشوائية.',
        'الحفاظ على الحوارات مرتبطة بتخصص النادي واهتماماته.',
        'مشاركة التجارب الحقيقية والمراجعات الصادقة فقط.',
      ]
    : [
        'Be respectful and kind to all beauty community members.',
        'No spam, misleading promotions, or unsolicited affiliate links.',
        'Keep discussions relevant to the community topic.',
        'Share authentic experiences and honest product impressions only.',
      ];

  return (
    <div className="max-w-4xl mx-auto w-full space-y-5 animate-in fade-in duration-200 text-start">
      {/* Top Navigation Row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer font-arabic ${
            isOuterDark
              ? 'bg-[#121C38] border-[#1C2541] text-[#F5F5F0] hover:border-[#D4AF37]'
              : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#0A1128] hover:border-[#D4AF37]'
          }`}
        >
          <BackIcon className="w-4 h-4 text-[#D4AF37]" />
          <span>{isAr ? 'المجتمعات' : 'Communities'}</span>
        </button>

        {club.isJoined && (
          <button
            type="button"
            onClick={onRequestLeave}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer font-arabic ${
              isOuterDark
                ? 'bg-[#121C38] border-rose-500/40 text-rose-300 hover:bg-rose-950/40'
                : 'bg-[#FFFFFF] border-rose-200 text-rose-600 hover:bg-rose-50'
            }`}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isAr ? 'مغادرة النادي' : 'Leave'}</span>
          </button>
        )}
      </div>

      {/* Community Header Card (White / Warm Ivory) */}
      <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] overflow-hidden shadow-[0_2px_14px_rgba(10,17,40,0.06)]">
        <div className="relative h-32 sm:h-40 w-full bg-[#FAF8F4]">
          <MediaWithFallback
            src={club.coverImage}
            alt={isAr ? club.nameAr : club.nameEn}
            className="w-full h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A1128]/75 via-[#0A1128]/25 to-transparent" />
          <div className="absolute bottom-3 start-4 end-4 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-lg sm:text-xl font-bold text-white font-arabic truncate">
                  {isAr ? club.nameAr : club.nameEn}
                </h2>
                <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
              </div>
              <p className="text-xs text-slate-200 font-arabic mt-0.5">
                {translateCategory(club.category, isAr)} · {club.membersCount}{' '}
                {isAr ? 'عضوة' : 'members'} · {isAr ? 'نادي عام' : 'Public Community'}
              </p>
            </div>
          </div>
        </div>

        {/* Community Info Summary & Join Action if in preview mode */}
        {mode === 'preview' ? (
          <div className="p-5 space-y-5">
            <p className="text-sm text-[#475569] font-arabic leading-relaxed">
              {isAr ? club.descAr : club.descEn}
            </p>

            {/* Rules Box */}
            <div className="rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] p-4 space-y-2.5">
              <h3 className="text-xs font-bold text-[#0A1128] font-arabic flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#8C6D1F]" />
                <span>{isAr ? 'قوانين وإرشادات المجتمع' : 'Community Guidelines'}</span>
              </h3>
              <ol className="space-y-1.5 text-xs text-[#475569] font-arabic list-decimal list-inside">
                {rules.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ol>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              {!club.isJoined ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleJoin(club.id);
                      onSwitchMode('detail');
                      onSelectDetailTab('chat');
                    }}
                    className="flex-1 min-h-[44px] py-2.5 px-5 rounded-full bg-[#D4AF37] text-[#0A1128] font-bold text-xs sm:text-sm hover:brightness-105 cursor-pointer font-arabic flex items-center justify-center gap-2"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{isAr ? 'انضمام ودخول المحادثة' : 'Join & Enter Chat'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSwitchMode('detail');
                      onSelectDetailTab('shelf');
                    }}
                    className="min-h-[44px] py-2.5 px-5 rounded-full border border-[#E5DFD3] bg-[#FAF8F4] text-[#0A1128] hover:border-[#D4AF37] font-bold text-xs cursor-pointer font-arabic"
                  >
                    {isAr ? 'تصفح الرف المشترك' : 'Browse Shared Shelf'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onSwitchMode('detail');
                    onSelectDetailTab('chat');
                  }}
                  className="flex-1 min-h-[44px] py-2.5 px-5 rounded-full bg-[#0A1128] text-[#D4AF37] font-bold text-xs sm:text-sm hover:brightness-110 cursor-pointer font-arabic flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{isAr ? 'دخول غرفة المحادثة والرف' : 'Open Community Chat & Shelf'}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Room Navigation Tabs: Chat | Shared Shelf | Info & Members */
          <div className="flex items-center border-t border-[#E5DFD3] bg-[#FFFFFF] text-xs font-bold overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                {
                  id: 'chat',
                  labelEn: `Chat (${club.chatMessages.length})`,
                  labelAr: `المحادثة (${club.chatMessages.length})`,
                  Icon: MessageCircle,
                },
                {
                  id: 'shelf',
                  labelEn: `Shared Shelf (${club.shelfProducts.length})`,
                  labelAr: `الرف المشترك (${club.shelfProducts.length})`,
                  Icon: Bookmark,
                },
                {
                  id: 'info',
                  labelEn: 'Info & Members',
                  labelAr: 'المعلومات والأعضاء',
                  Icon: Info,
                },
              ] as const
            ).map(({ id, labelEn, labelAr, Icon }) => {
              const active = clubDetailTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectDetailTab(id)}
                  className={`flex-1 min-h-[44px] py-3 px-2.5 whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 transition-colors cursor-pointer relative font-arabic ${
                    active ? 'text-[#0A1128]' : 'text-[#64748B] hover:text-[#0A1128]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#8C6D1F]' : ''}`} />
                  <span className="truncate">{isAr ? labelAr : labelEn}</span>
                  {active && (
                    <span className="absolute bottom-0 start-0 end-0 h-0.5 bg-[#D4AF37]" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* DETAIL TABS BODY */}
      {mode === 'detail' && clubDetailTab === 'chat' && (
        <CommunityChatRoom
          club={club}
          clubChatInput={clubChatInput}
          language={language}
          onChatInputChange={onChatInputChange}
          onSendChatMessage={onSendChatMessage}
          onToggleJoin={onToggleJoin}
          onOpenAddShelfModal={onOpenAddShelfModal}
          onOpenMemberProfile={onOpenMemberProfile}
        />
      )}

      {mode === 'detail' && clubDetailTab === 'shelf' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h3
                className={`text-sm sm:text-base font-bold font-arabic ${
                  isOuterDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                }`}
              >
                {isAr ? 'الرف المشترك لأعضاء النادي' : 'Community Shared Shelf'}
              </h3>
              <p
                className={`text-xs font-arabic ${
                  isOuterDark ? 'text-slate-300' : 'text-[#475569]'
                }`}
              >
                {isAr
                  ? 'ترشيحات العضوات الحقيقية — اضغطي على أي منتج لعرض التفاصيل أو حفظه.'
                  : 'Member-curated picks — open any product for ingredients & details.'}
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenAddShelfModal}
              className="min-h-[38px] px-4 py-2 rounded-full bg-[#D4AF37] text-[#0A1128] font-bold text-xs inline-flex items-center justify-center gap-1.5 hover:brightness-105 cursor-pointer font-arabic shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? 'إضافة منتج للرف' : 'Add Product to Shelf'}</span>
            </button>
          </div>

          {club.shelfProducts.length === 0 ? (
            <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-8 text-center space-y-2.5">
              <Bookmark className="w-7 h-7 text-[#D4AF37] mx-auto" />
              <p className="text-sm font-bold font-arabic">
                {isAr ? 'الرف المشترك فارغ حالياً' : 'No products on this shelf yet'}
              </p>
              <p className="text-xs text-[#64748B] font-arabic">
                {isAr
                  ? 'كوني أول من يضيف منتجاً مفضلاً لمشاركة النادي.'
                  : 'Be the first member to add a favorite product to this shared shelf.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {club.shelfProducts.map((item) => {
                const pId = item.productId || item.id;
                const matchedProd = findProductByIdOrAlias(products, pId);
                const isWishlisted = findRankByIdOrAlias(userRanks, pId) === 'wishlist';
                const displayPrice =
                  typeof matchedProd?.priceEgp === 'number' && matchedProd.priceEgp > 0
                    ? matchedProd.priceEgp
                    : item.priceEgp;
                const isVerifiedPrice = Boolean(matchedProd?.priceVerified);

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (matchedProd) {
                        onOpenProductDetail(matchedProd);
                      } else if (products[0]) {
                        onOpenProductDetail(products[0]);
                      }
                    }}
                    className="group rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-3 sm:p-3.5 hover:border-[#D4AF37] transition-all cursor-pointer flex items-center gap-2.5 sm:gap-3.5 min-w-0 shadow-[0_2px_12px_rgba(10,17,40,0.05)]"
                  >
                    <div className="w-20 h-20 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] p-2 shrink-0 flex items-center justify-center overflow-hidden">
                      <MediaWithFallback
                        src={matchedProd?.imageUrl || item.image}
                        alt={item.name}
                        objectFit="contain"
                        className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <span className="text-[11px] font-bold text-[#8C6D1F] uppercase block truncate">
                        {item.brand} · {matchedProd?.category || item.category}
                      </span>
                      <h4 className="text-xs sm:text-sm font-bold text-[#0A1128] truncate">
                        {item.name}
                      </h4>
                      <div className="flex items-center gap-2 text-[11px] text-[#64748B] font-mono">
                        {typeof item.rating === 'number' && item.rating > 0 && (
                          <span className="text-[#0A1128] font-bold">
                            <span className="text-[#D4AF37]">★</span> {item.rating.toFixed(1)}
                          </span>
                        )}
                        {typeof displayPrice === 'number' && displayPrice > 0 && (
                          <span>
                            {displayPrice.toLocaleString()} EGP
                            {isVerifiedPrice ? '' : isAr ? ' (تقديري)' : ' (est.)'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={(e) => onBookmarkProduct(item, e)}
                        className={`min-w-[34px] min-h-[34px] rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                          isWishlisted
                            ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#8C6D1F]'
                            : 'bg-[#FAF8F4] border-[#E5DFD3] text-[#64748B] hover:text-[#8C6D1F]'
                        }`}
                        title={isWishlisted ? 'Saved to Wishlist' : 'Save to Wishlist'}
                      >
                        <Bookmark className={`w-4 h-4 ${isWishlisted ? 'fill-[#8C6D1F]' : ''}`} />
                      </button>

                      {club.isJoined && (
                        <button
                          type="button"
                          onClick={(e) => onRemoveFromShelf(item.id, e)}
                          className="min-w-[34px] min-h-[34px] rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] text-[#64748B] hover:text-rose-600 hover:border-rose-300 flex items-center justify-center transition-colors cursor-pointer"
                          title={isAr ? 'إزالة من الرف' : 'Remove from shelf'}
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
      )}

      {mode === 'detail' && clubDetailTab === 'info' && (
        <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-5 space-y-5 shadow-[0_2px_14px_rgba(10,17,40,0.06)]">
          <div>
            <h3 className="text-sm font-bold text-[#0A1128] font-arabic mb-1">
              {isAr ? 'عن المجتمع' : 'About this Community'}
            </h3>
            <p className="text-xs sm:text-sm text-[#475569] font-arabic leading-relaxed">
              {isAr ? club.descAr : club.descEn}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] space-y-2">
            <h4 className="text-xs font-bold text-[#0A1128] font-arabic flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-[#8C6D1F]" />
              <span>{isAr ? 'قوانين النادي' : 'Community Guidelines'}</span>
            </h4>
            <ol className="space-y-1.5 text-xs text-[#475569] font-arabic list-decimal list-inside">
              {rules.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ol>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-[#0A1128] font-arabic">
              {isAr ? 'أعضاء نشطون في المجتمع' : 'Featured Members'}
            </h4>
            {club.featuredMembers.length === 0 ? (
              <p className="text-xs text-[#64748B] font-arabic">
                {isAr ? `${club.membersCount} عضوة مسجلة` : `${club.membersCount} members enrolled`}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {club.featuredMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      onOpenMemberProfile(
                        resolveMemberProfile(
                          m.name,
                          m.avatar,
                          isAr ? m.cityAr : m.cityEn,
                          undefined,
                          m.curatedMemberId ? undefined : false,
                          m.curatedMemberId
                        )
                      )
                    }
                    className="flex items-center gap-3 p-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] hover:border-[#D4AF37] text-start transition-colors cursor-pointer"
                  >
                    <AvatarWithFallback
                      src={m.avatar}
                      name={isAr ? m.nameAr : m.name}
                      sizeClass="w-10 h-10"
                      className="border border-[#D4AF37]/60"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0A1128] truncate font-arabic">
                        {isAr ? m.nameAr : m.name}
                      </p>
                      <p className="text-[11px] text-[#8C6D1F] font-arabic truncate">
                        {isAr ? m.roleAr : m.roleEn}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Leave Club Confirmation Modal */}
      {isConfirmLeaveOpen && (
        <div
          onClick={onCancelLeave}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A1128]/70 backdrop-blur-sm animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-6 shadow-2xl text-center space-y-4"
          >
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
              <LogOut className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-base font-bold font-arabic">
                {isAr ? 'مغادرة هذا النادي؟' : 'Leave this community?'}
              </h4>
              <p className="text-xs text-[#475569] font-arabic leading-relaxed">
                {isAr
                  ? 'يمكنكِ الانضمام مرة أخرى في أي وقت للمشاركة في الدردشة والرف المشترك.'
                  : 'You can rejoin anytime to participate in group chats and the shared shelf.'}
              </p>
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onCancelLeave}
                className="flex-1 min-h-[40px] py-2 rounded-full border border-[#E5DFD3] bg-[#FAF8F4] text-[#0A1128] font-bold text-xs cursor-pointer font-arabic"
              >
                {isAr ? 'البقاء' : 'Stay'}
              </button>
              <button
                type="button"
                onClick={onConfirmLeave}
                className="flex-1 min-h-[40px] py-2 rounded-full bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 cursor-pointer font-arabic"
              >
                {isAr ? 'نعم، مغادرة' : 'Leave'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface SocialMyClubsViewProps {
  clubs: BeautyClub[];
  myClubsTab: 'joined' | 'created';
  language: 'en' | 'ar';
  isOuterDark: boolean;
  onBack: () => void;
  onSelectTab: (tab: 'joined' | 'created') => void;
  onOpenClub: (club: BeautyClub) => void;
  onOpenCreateClub: () => void;
  onCopyInvite: () => void;
}

export const SocialMyClubsView: React.FC<SocialMyClubsViewProps> = ({
  clubs,
  myClubsTab,
  language,
  isOuterDark,
  onBack,
  onSelectTab,
  onOpenClub,
  onOpenCreateClub,
  onCopyInvite,
}) => {
  const isAr = language === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const ForwardChevron = isAr ? ChevronLeft : ChevronRight;
  const joinedClubs = clubs.filter((c) => c.isJoined);
  const createdClubs = clubs.filter((c) => c.isCreatedByMe);
  const activeList = myClubsTab === 'joined' ? joinedClubs : createdClubs;

  return (
    <div className="max-w-4xl mx-auto w-full space-y-5 animate-in fade-in duration-200 text-start">
      <div className="flex items-center justify-between gap-2 pb-2">
        <button
          type="button"
          onClick={onBack}
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer font-arabic ${
            isOuterDark
              ? 'bg-[#121C38] border-[#1C2541] text-[#F5F5F0] hover:border-[#D4AF37]'
              : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#0A1128] hover:border-[#D4AF37]'
          }`}
        >
          <BackIcon className="w-4 h-4 text-[#D4AF37]" />
          <span>{isAr ? 'نواديي' : 'My Clubs'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenCreateClub}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#D4AF37] text-[#0A1128] text-xs font-bold cursor-pointer font-arabic"
        >
          <Plus className="w-4 h-4" />
          <span>{isAr ? 'إنشاء نادي' : 'Create Club'}</span>
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center p-1 rounded-xl bg-[#FFFFFF] border border-[#E5DFD3] text-xs font-bold">
        <button
          type="button"
          onClick={() => onSelectTab('joined')}
          className={`flex-1 py-2 text-center rounded-lg transition-all cursor-pointer font-arabic ${
            myClubsTab === 'joined'
              ? 'bg-[#0A1128] text-[#D4AF37]'
              : 'text-[#475569] hover:text-[#0A1128]'
          }`}
        >
          {isAr ? `المشتركة بها (${joinedClubs.length})` : `Joined (${joinedClubs.length})`}
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('created')}
          className={`flex-1 py-2 text-center rounded-lg transition-all cursor-pointer font-arabic ${
            myClubsTab === 'created'
              ? 'bg-[#0A1128] text-[#D4AF37]'
              : 'text-[#475569] hover:text-[#0A1128]'
          }`}
        >
          {isAr ? `أنشأتها (${createdClubs.length})` : `Created (${createdClubs.length})`}
        </button>
      </div>

      {/* List */}
      {activeList.length === 0 ? (
        <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-8 text-center space-y-2.5">
          <Users className="w-7 h-7 text-[#D4AF37] mx-auto" />
          <p className="text-sm font-bold font-arabic">
            {myClubsTab === 'created'
              ? isAr
                ? 'لم تنشئي أي نادٍ خاص بعد'
                : 'You have not created a community yet'
              : isAr
              ? 'لم تنضمي لأي نادٍ بعد'
              : 'No joined communities yet'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {activeList.map((club) => (
            <div
              key={club.id}
              onClick={() => onOpenClub(club)}
              className="flex items-center justify-between p-3.5 rounded-2xl bg-[#FFFFFF] border border-[#E5DFD3] hover:border-[#D4AF37] text-[#0A1128] transition-all cursor-pointer shadow-sm"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-xl overflow-hidden border border-[#E5DFD3] shrink-0">
                  <MediaWithFallback
                    src={club.coverImage}
                    alt={isAr ? club.nameAr : club.nameEn}
                    className="w-full h-full"
                  />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-[#0A1128] truncate font-arabic">
                    {isAr ? club.nameAr : club.nameEn}
                  </h4>
                  <p className="text-xs text-[#64748B] font-arabic mt-0.5">
                    {translateCategory(club.category, isAr)} · {club.membersCount}{' '}
                    {isAr ? 'عضوة' : 'members'}
                  </p>
                </div>
              </div>
              <ForwardChevron className="w-4 h-4 text-[#8C6D1F] shrink-0" />
            </div>
          ))}
        </div>
      )}

      {/* Share Invite Card (no window.alert!) */}
      <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-5 text-center space-y-2.5">
        <div className="w-10 h-10 rounded-full bg-[#FAF8F4] border border-[#D4AF37]/40 text-[#8C6D1F] flex items-center justify-center mx-auto">
          <Share2 className="w-4 h-4" />
        </div>
        <h4 className="text-sm font-bold font-arabic">
          {isAr ? 'لقيتي نادي بتحبيه؟' : 'Found a community you love?'}
        </h4>
        <p className="text-xs text-[#475569] font-arabic">
          {isAr
            ? 'ادعي صديقاتكِ للانضمام ومشاركة التجارب والرفوف المشتركة.'
            : 'Invite friends to join discussions and explore shared shelves together.'}
        </p>
        <button
          type="button"
          onClick={onCopyInvite}
          className="mt-1 px-5 py-2 rounded-full bg-[#0A1128] text-[#D4AF37] font-bold text-xs hover:brightness-110 transition-all cursor-pointer font-arabic"
        >
          {isAr ? 'نسخ رابط الدعوة' : 'Copy Invite Link'}
        </button>
      </div>
    </div>
  );
};
