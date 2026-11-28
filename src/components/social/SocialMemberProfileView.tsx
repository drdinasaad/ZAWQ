import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Bookmark,
  Heart,
  MapPin,
  Sparkles,
  BookOpen,
  Plus,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { Product, ProductStatus } from '../../types';
import { FeedPost, countAllComments } from '../../services/feedService';
import { findProductByIdOrAlias, findRankByIdOrAlias } from '../../services/productIdentity';
import { AvatarWithFallback, MediaWithFallback } from './AvatarWithFallback';
import { SocialMemberProfile, normalizeAuthorKey } from './socialTypes';

interface SocialMemberProfileViewProps {
  mode: 'member' | 'own';
  member: SocialMemberProfile;
  allPosts: FeedPost[];
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  isFollowing: boolean;
  followedCount: number;
  ownSavedBio: string;
  isAuthenticated: boolean;
  language: 'en' | 'ar';
  isOuterDark: boolean;
  onBack: () => void;
  onToggleFollow: (authorName: string) => void;
  onOpenPostDetail: (post: FeedPost) => void;
  onOpenProductDetail: (product: Product) => void;
  onOpenCreatePost: () => void;
  onSaveBio: (newBio: string) => void;
  onOpenPublicLibrary?: (username: string) => void;
}

export const SocialMemberProfileView: React.FC<SocialMemberProfileViewProps> = ({
  mode,
  member,
  allPosts,
  products,
  userRanks,
  isFollowing,
  followedCount,
  ownSavedBio,
  isAuthenticated,
  language,
  isOuterDark,
  onBack,
  onToggleFollow,
  onOpenPostDetail,
  onOpenProductDetail,
  onOpenCreatePost,
  onSaveBio,
  onOpenPublicLibrary,
}) => {
  const isAr = language === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const [ownTab, setOwnTab] = useState<'posts' | 'saved' | 'liked'>('posts');
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState(ownSavedBio || (isAr ? member.bioAr : member.bioEn));

  const memberPosts = allPosts.filter((p) => {
    if (member.uid) {
      return p.authorUid === member.uid;
    }
    return (
      !p.isFirestoreBacked &&
      !p.authorUid &&
      normalizeAuthorKey(p.userName) === normalizeAuthorKey(member.name)
    );
  });

  const wishlistProducts = products.filter(
    (prod) => findRankByIdOrAlias(userRanks, prod.id) === 'wishlist'
  );
  const likedPosts = allPosts.filter((p) => p.isLiked);

  const displayName = isAr ? member.nameAr : member.name;
  const displayBio =
    mode === 'own'
      ? ownSavedBio || (isAr ? member.bioAr : member.bioEn)
      : isAr
      ? member.bioAr
      : member.bioEn;

  const followersDisplay =
    mode === 'own'
      ? member.followersBase
      : member.followersBase + (isFollowing ? 1 : 0);

  return (
    <div className="space-y-4 animate-in fade-in duration-200 text-start">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        <button
          type="button"
          onClick={onBack}
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors font-arabic ${
            isOuterDark
              ? 'bg-[#121C38] border-[#1C2541] text-[#F5F5F0] hover:border-[#D4AF37]'
              : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#0A1128] hover:border-[#D4AF37]'
          }`}
        >
          <BackIcon className="w-4 h-4 text-[#D4AF37]" />
          <span>{isAr ? 'العودة إلى المجتمع' : 'Back to Social'}</span>
        </button>

        {mode === 'own' && (
          <button
            type="button"
            onClick={onOpenCreatePost}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#D4AF37] text-[#0A1128] text-xs font-bold hover:brightness-105 cursor-pointer font-arabic shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? 'مشاركة تجربة' : 'Share Experience'}</span>
          </button>
        )}
      </div>

      {/* Editorial White / Warm Ivory Profile Card */}
      <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-4 sm:p-6 shadow-[0_2px_14px_rgba(10,17,40,0.06)] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <AvatarWithFallback
              src={member.avatar}
              name={displayName}
              sizeClass="w-16 h-16 sm:w-20 sm:h-20"
              className="border-2 border-[#D4AF37] shadow-sm"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-lg sm:text-xl font-bold text-[#0A1128] font-arabic truncate">
                  {displayName}
                </h2>
                {member.isVerified && <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />}
              </div>
              <p className="text-xs font-mono text-[#8C6D1F]">{member.handle}</p>
              <div className="flex items-center gap-2 flex-wrap text-xs text-[#64748B] font-arabic">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#D4AF37]" />
                  {isAr ? member.cityAr : member.cityEn}
                </span>
                <span>·</span>
                <span>{isAr ? member.skinTypeAr : member.skinTypeEn}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {mode === 'member' ? (
              <button
                type="button"
                onClick={() => onToggleFollow(member.name)}
                className={`min-h-[40px] px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer font-arabic ${
                  isFollowing
                    ? 'bg-[#0A1128] text-[#D4AF37] border border-[#0A1128]'
                    : 'bg-[#D4AF37] text-[#0A1128] hover:brightness-105'
                }`}
              >
                {isFollowing
                  ? isAr
                    ? 'متابَع ✓'
                    : 'Following ✓'
                  : isAr
                  ? 'متابعة'
                  : 'Follow'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setBioDraft(displayBio);
                  setIsEditingBio((prev) => !prev);
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-full border border-[#E5DFD3] bg-[#FAF8F4] text-[#0A1128] hover:border-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer font-arabic"
              >
                <Pencil className="w-3.5 h-3.5 text-[#8C6D1F]" />
                <span>{isAr ? 'تعديل النبذة' : 'Edit Bio'}</span>
              </button>
            )}

            {member.publicLibrarySlug && onOpenPublicLibrary && (
              <button
                type="button"
                onClick={() => onOpenPublicLibrary(member.publicLibrarySlug!)}
                className="min-h-[40px] px-4 py-2 rounded-full border border-[#D4AF37] bg-[#FAF8F4] text-[#8C6D1F] hover:bg-[#D4AF37] hover:text-[#0A1128] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer font-arabic"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{isAr ? 'عرض المكتبة العامة' : 'Public Library'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Bio / Edit Bio */}
        {isEditingBio && mode === 'own' ? (
          <div className="p-3 rounded-xl bg-[#FAF8F4] border border-[#D4AF37]/50 space-y-2.5">
            <textarea
              rows={2}
              value={bioDraft}
              onChange={(e) => setBioDraft(e.target.value)}
              maxLength={240}
              placeholder={isAr ? 'اكتبي نبذة عن نوع بشرتكِ واهتماماتكِ...' : 'Share a note about your skin type & beauty tastes...'}
              className="w-full p-2.5 rounded-lg bg-[#FFFFFF] border border-[#E5DFD3] text-xs text-[#0A1128] focus:outline-none focus:border-[#D4AF37] font-arabic"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingBio(false)}
                className="px-3 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-bold text-[#64748B] hover:text-[#0A1128] cursor-pointer inline-flex items-center gap-1 font-arabic"
              >
                <X className="w-3.5 h-3.5" />
                <span>{isAr ? 'إلغاء' : 'Cancel'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveBio(bioDraft.trim());
                  setIsEditingBio(false);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#0A1128] text-[#D4AF37] text-xs font-bold cursor-pointer inline-flex items-center gap-1 font-arabic"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ' : 'Save'}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs sm:text-sm text-[#475569] font-arabic leading-relaxed">
            {mode === 'own' && !isAuthenticated && !ownSavedBio
              ? isAr
                ? 'تتصفحين كزائرة — سجلي الدخول لحفظ نبذتكِ ومشاركة تجاربكِ مع مجتمع ذوق.'
                : 'Browsing as guest — sign in to save your bio and publish experiences.'
              : displayBio}
          </p>
        )}

        {/* Stats Strip */}
        <div className="grid grid-cols-3 gap-3 pt-4 border-t border-[#E5DFD3] text-center">
          <div>
            <span className="block text-base sm:text-lg font-bold text-[#0A1128] font-mono tabular-nums">
              {memberPosts.length}
            </span>
            <span className="text-[11px] text-[#64748B] font-arabic">
              {isAr ? 'التجارب' : 'Reviews'}
            </span>
          </div>
          <div>
            <span className="block text-base sm:text-lg font-bold text-[#0A1128] font-mono tabular-nums">
              {followersDisplay.toLocaleString()}
            </span>
            <span className="text-[11px] text-[#64748B] font-arabic">
              {isAr ? 'المتابعون' : 'Followers'}
            </span>
          </div>
          <div>
            <span className="block text-base sm:text-lg font-bold text-[#0A1128] font-mono tabular-nums">
              {mode === 'own' ? followedCount : member.followingBase}
            </span>
            <span className="text-[11px] text-[#64748B] font-arabic">
              {isAr ? 'يتابع' : 'Following'}
            </span>
          </div>
        </div>
      </div>

      {/* Own Profile Tabs vs Member Reviews Heading */}
      {mode === 'own' ? (
        <div className="flex items-center p-1 rounded-xl bg-[#FFFFFF] border border-[#E5DFD3] text-xs font-bold overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              { id: 'posts', labelEn: `My Reviews (${memberPosts.length})`, labelAr: `تجاربي (${memberPosts.length})` },
              { id: 'saved', labelEn: `Saved (${wishlistProducts.length})`, labelAr: `المفضلة (${wishlistProducts.length})` },
              { id: 'liked', labelEn: `Liked (${likedPosts.length})`, labelAr: `الإعجابات (${likedPosts.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setOwnTab(t.id)}
              className={`flex-1 py-2 px-2.5 sm:px-3 whitespace-nowrap shrink-0 rounded-lg text-center transition-all cursor-pointer font-arabic ${
                ownTab === t.id
                  ? 'bg-[#0A1128] text-[#D4AF37]'
                  : 'text-[#475569] hover:text-[#0A1128]'
              }`}
            >
              {isAr ? t.labelAr : t.labelEn}
            </button>
          ))}
        </div>
      ) : (
        <h3 className={`text-sm sm:text-base font-bold font-arabic ${isOuterDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'}`}>
          {isAr ? `تجارب ومراجعات ${displayName} (${memberPosts.length})` : `Reviews by ${displayName} (${memberPosts.length})`}
        </h3>
      )}

      {/* Tab / List Content */}
      {mode === 'own' && ownTab === 'saved' ? (
        wishlistProducts.length === 0 ? (
          <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-8 text-center space-y-2">
            <Bookmark className="w-6 h-6 text-[#D4AF37] mx-auto" />
            <p className="text-sm font-bold font-arabic">
              {isAr ? 'قائمة الرغبات فارغة حالياً' : 'No saved wishlist products yet'}
            </p>
            <p className="text-xs text-[#64748B] font-arabic">
              {isAr ? 'اضغطي على أيقونة الحفظ في أي تجربة لإضافة المنتج هنا.' : 'Bookmark products in any community post or shelf to save them here.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {wishlistProducts.map((prod) => (
              <div
                key={prod.id}
                onClick={() => onOpenProductDetail(prod)}
                className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-3.5 flex items-center gap-3 hover:border-[#D4AF37] cursor-pointer transition-colors"
              >
                <div className="w-14 h-14 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] p-1.5 shrink-0 flex items-center justify-center">
                  <MediaWithFallback src={prod.imageUrl} alt={prod.name} objectFit="contain" className="w-full h-full" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-bold text-[#8C6D1F] uppercase block truncate">{prod.brand}</span>
                  <h4 className="text-xs sm:text-sm font-bold truncate">{prod.name}</h4>
                  {typeof prod.priceEgp === 'number' && prod.priceEgp > 0 && (
                    <span className="text-[11px] text-[#64748B] font-mono">
                      {prod.priceEgp.toLocaleString()} EGP {prod.priceVerified ? '' : isAr ? '(تقديري)' : '(est.)'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        (() => {
          const listToShow = mode === 'own' && ownTab === 'liked' ? likedPosts : memberPosts;
          if (listToShow.length === 0) {
            return (
              <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-8 text-center space-y-2">
                <Sparkles className="w-6 h-6 text-[#D4AF37] mx-auto" />
                <p className="text-sm font-bold font-arabic">
                  {mode === 'own'
                    ? ownTab === 'liked'
                      ? isAr
                        ? 'لم تسجلي إعجابكِ بأي تجربة بعد'
                        : 'No liked reviews yet'
                      : isAr
                      ? 'لم تنشري أي تجربة بعد'
                      : 'You have not shared any reviews yet'
                    : isAr
                    ? 'لا توجد منشورات حالياً لهذه العضوة'
                    : 'No reviews posted yet'}
                </p>
                {mode === 'own' && ownTab === 'posts' && (
                  <button
                    type="button"
                    onClick={onOpenCreatePost}
                    className="mt-2 px-4 py-2 rounded-full bg-[#0A1128] text-[#D4AF37] text-xs font-bold cursor-pointer font-arabic"
                  >
                    {isAr ? '+ انشري أول تجربة' : '+ Share your first experience'}
                  </button>
                )}
              </div>
            );
          }

          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {listToShow.map((post) => {
                const matchedProd = findProductByIdOrAlias(products, post.productId);
                return (
                  <div
                    key={post.id}
                    onClick={() => onOpenPostDetail(post)}
                    className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-4 hover:border-[#D4AF37] transition-colors cursor-pointer space-y-2.5 flex flex-col justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-14 h-14 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] p-1.5 shrink-0 flex items-center justify-center">
                        <MediaWithFallback
                          src={post.afterImage || post.productImage || matchedProd?.imageUrl}
                          alt={post.productName}
                          objectFit="contain"
                          className="w-full h-full"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] font-bold text-[#8C6D1F] uppercase block truncate">
                          {post.productBrand}
                        </span>
                        <h4 className="text-xs sm:text-sm font-bold text-[#0A1128] truncate">
                          {post.productName}
                        </h4>
                        <p className="text-xs text-[#475569] font-arabic line-clamp-2 mt-1">
                          {isAr ? post.reviewTextAr || post.reviewTextEn : post.reviewTextEn || post.reviewTextAr}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#E5DFD3] text-[11px] text-[#64748B] font-mono">
                      <span>{post.timestamp}</span>
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <Heart className={`w-3.5 h-3.5 ${post.isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
                          {post.likesCount}
                        </span>
                        <span>
                          {countAllComments(post.comments)} {isAr ? 'تعليق' : 'comments'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()
      )}
    </div>
  );
};
