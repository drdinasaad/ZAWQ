import React from 'react';
import {
  Heart,
  MessageCircle,
  Share2,
  Bookmark,
  CheckCircle2,
  MoreVertical,
  Trash2,
  EyeOff,
  Flag,
  ArrowRightLeft,
  User as UserIcon,
  Copy,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { Product, ProductStatus } from '../../types';
import { FeedPost, countAllComments, computeBeautyTwinScore } from '../../services/feedService';
import type { TasteDNAProfile } from '../../services/tasteDnaService';
import { findProductByIdOrAlias, findRankByIdOrAlias, isProductIdInListOrAlias } from '../../services/productIdentity';
import { ExpertTipPulse } from '../ExpertTipPulse';
import { AvatarWithFallback, MediaWithFallback } from './AvatarWithFallback';
import { normalizeAuthorKey } from './socialTypes';

interface SocialPostCardProps {
  post: FeedPost;
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  tasteDna?: TasteDNAProfile;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
  isAuthorFollowed: boolean;
  currentUid?: string;
  isMenuOpen: boolean;
  inlineCommentValue: string;
  comparingProductIds?: string[];
  onToggleMenu: (postId: string, e: React.MouseEvent) => void;
  onCloseMenu: () => void;
  onOpenMemberProfile: (post: FeedPost) => void;
  onOpenPostDetail: (post: FeedPost) => void;
  onToggleFollowAuthor: (authorName: string, e: React.MouseEvent) => void;
  onToggleTranslation: (postId: string, e: React.MouseEvent) => void;
  onToggleLike: (post: FeedPost, e: React.MouseEvent) => void;
  onOpenCommentsModal: (post: FeedPost, e?: React.MouseEvent) => void;
  onSharePost: (post: FeedPost, e: React.MouseEvent) => void;
  onToggleWishlist: (productId: string) => void;
  onOpenProductDetail: (product: Product) => void;
  onToggleCompare?: (product: Product, e: React.MouseEvent) => void;
  onInlineCommentChange: (postId: string, value: string) => void;
  onInlineCommentSubmit: (postId: string, e: React.FormEvent) => void;
  onHidePost: (postId: string) => void;
  onReportPost: (postId: string) => void;
  onDeletePost: (post: FeedPost) => void;
}

export const SocialPostCard: React.FC<SocialPostCardProps> = ({
  post,
  products,
  userRanks,
  tasteDna,
  language,
  theme,
  isAuthorFollowed,
  currentUid,
  isMenuOpen,
  inlineCommentValue,
  comparingProductIds = [],
  onToggleMenu,
  onCloseMenu,
  onOpenMemberProfile,
  onOpenPostDetail,
  onToggleFollowAuthor,
  onToggleTranslation,
  onToggleLike,
  onOpenCommentsModal,
  onSharePost,
  onToggleWishlist,
  onOpenProductDetail,
  onToggleCompare,
  onInlineCommentChange,
  onInlineCommentSubmit,
  onHidePost,
  onReportPost,
  onDeletePost,
}) => {
  const isAr = language === 'ar';
  const matchedProduct = findProductByIdOrAlias(products, post.productId);
  const resolvedProduct = matchedProduct || products[0];
  const isWishlisted = findRankByIdOrAlias(userRanks, post.productId) === 'wishlist';
  const isComparing = isProductIdInListOrAlias(comparingProductIds, post.productId);
  const commentsCount = countAllComments(post.comments);
  const latestComment = post.comments && post.comments.length > 0 ? post.comments[post.comments.length - 1] : null;
  const twinMatch = computeBeautyTwinScore(post, tasteDna, products, userRanks);
  const isOwnPost = Boolean(currentUid && post.authorUid && post.authorUid === currentUid);

  const hasDistinctTranslation = Boolean(
    post.reviewTextEn &&
      post.reviewTextAr &&
      post.reviewTextEn.trim() !== post.reviewTextAr.trim()
  );

  const displayedReviewText = hasDistinctTranslation
    ? post.showTranslation
      ? isAr
        ? post.reviewTextEn
        : post.reviewTextAr
      : isAr
      ? post.reviewTextAr
      : post.reviewTextEn
    : post.reviewTextAr || post.reviewTextEn;

  const tierLabel =
    post.tier === 'favorite'
      ? isAr
        ? 'المفضلة ★'
        : 'Favorite ★'
      : post.tier === 'recommend'
      ? isAr
        ? 'موصى به'
        : 'Recommended'
      : post.tier === 'maybe'
      ? isAr
        ? 'محتمل'
        : 'Maybe'
      : isAr
      ? 'غير مناسب'
      : 'Skip';

  const acquisitionLabel =
    post.acquisitionType === 'sample'
      ? isAr
        ? 'حجم تجربة / عينة'
        : 'Mini / Travel Size'
      : post.acquisitionType === 'gifted'
      ? isAr
        ? 'هدية'
        : 'Gifted'
      : post.acquisitionType === 'self_purchased'
      ? isAr
        ? 'شراء شخصي'
        : 'Self-Purchased'
      : null;

  const skinTypeLabel = post.reviewerSkinType
    ? isAr
      ? post.reviewerSkinType === 'Sensitive'
        ? 'بشرة حساسة'
        : post.reviewerSkinType === 'Oily'
        ? 'بشرة دهنية'
        : post.reviewerSkinType === 'Dry'
        ? 'بشرة جافة'
        : post.reviewerSkinType === 'Combination'
        ? 'بشرة مختلطة'
        : 'لكل أنواع البشرة'
      : `${post.reviewerSkinType} Skin`
    : null;

  const productCategoryLabel = matchedProduct?.category || (isAr ? 'العناية' : 'Skincare');
  const cleanBenefit = post.benefitTag ? post.benefitTag.replace(/^✦\s*/, '') : null;

  const hasDedicatedBeforeAfter = Boolean(
    post.beforeImage &&
      post.afterImage &&
      post.beforeImage !== post.productImage &&
      post.afterImage !== post.productImage
  );

  const hasSingleExperienceImage = Boolean(
    !hasDedicatedBeforeAfter &&
      ((post.afterImage && post.afterImage !== post.productImage) ||
        (post.beforeImage && post.beforeImage !== post.productImage))
  );
  const singleExperienceImage = hasSingleExperienceImage
    ? post.afterImage && post.afterImage !== post.productImage
      ? post.afterImage
      : post.beforeImage
    : undefined;

  const experienceMetaParts = [
    tierLabel,
    post.usageDuration ? (isAr ? `استخدام: ${post.usageDuration}` : `Used ${post.usageDuration}`) : null,
    skinTypeLabel,
    acquisitionLabel,
  ].filter(Boolean) as string[];

  return (
    <article
      className="w-full rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-3.5 sm:p-6 shadow-[0_2px_14px_rgba(10,17,40,0.06)] flex flex-col gap-4 relative text-start transition-colors hover:border-[#D4AF37]/60"
    >
      {/* 1. AUTHOR INFO */}
      <header
        data-section="post-author"
        className="flex items-start justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onOpenMemberProfile(post)}
            className="shrink-0 rounded-full focus:outline-none cursor-pointer group"
            aria-label={isAr ? `عرض ملف ${post.userName}` : `View ${post.userName} profile`}
          >
            <AvatarWithFallback
              src={post.userAvatar}
              name={post.userName}
              sizeClass="w-11 h-11"
              className="border-2 border-[#D4AF37]/70 group-hover:border-[#D4AF37] transition-colors"
            />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onOpenMemberProfile(post)}
                className="text-[15px] font-bold text-[#0A1128] hover:text-[#8C6D1F] transition-colors cursor-pointer truncate font-arabic leading-snug"
              >
                {post.userName}
              </button>
              {post.isVerified && (
                <CheckCircle2
                  className="w-3.5 h-3.5 text-[#D4AF37] shrink-0"
                  aria-label={isAr ? 'حساب موثّق' : 'Verified reviewer'}
                />
              )}
              {twinMatch && (
                <span className="text-xs font-semibold text-emerald-700 font-arabic tabular-nums">
                  · {twinMatch.score}% {isAr ? twinMatch.labelAr : twinMatch.labelEn}
                </span>
              )}
            </div>

            <p className="text-xs text-[#64748B] font-arabic mt-0.5 truncate">
              {post.timestamp}
              {post.userCity ? ` · ${post.userCity}` : ''}
              {post.userTag ? ` · ${post.userTag}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative">
          {!isOwnPost && normalizeAuthorKey(post.userName) && (
            <button
              type="button"
              onClick={(e) => onToggleFollowAuthor(post.userName, e)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer font-arabic whitespace-nowrap shrink-0 ${
                isAuthorFollowed
                  ? 'bg-[#0A1128] text-[#D4AF37] border border-[#0A1128]'
                  : 'bg-[#FAF8F4] border border-[#D4AF37] text-[#8C6D1F] hover:bg-[#D4AF37] hover:text-[#0A1128]'
              }`}
            >
              {isAuthorFollowed
                ? isAr
                  ? 'متابَع ✓'
                  : 'Following ✓'
                : isAr
                ? 'متابعة'
                : 'Follow'}
            </button>
          )}

          <button
            type="button"
            onClick={(e) => onToggleMenu(post.id, e)}
            aria-label={isAr ? 'خيارات المنشور' : 'Post options'}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#64748B] hover:text-[#0A1128] hover:bg-[#FAF8F4] cursor-pointer transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {isMenuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute end-0 top-10 z-30 w-48 rounded-xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] shadow-xl p-1 text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  onOpenMemberProfile(post);
                  onCloseMenu();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-start hover:bg-[#FAF8F4] cursor-pointer font-arabic"
              >
                <UserIcon className="w-3.5 h-3.5 text-[#8C6D1F]" />
                <span>{isAr ? 'عرض ملف العضوة' : 'View member profile'}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  onSharePost(post, e);
                  onCloseMenu();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-start hover:bg-[#FAF8F4] cursor-pointer font-arabic"
              >
                <Copy className="w-3.5 h-3.5 text-[#64748B]" />
                <span>{isAr ? 'مشاركة أو نسخ الرابط' : 'Share or copy link'}</span>
              </button>
              {isOwnPost && (
                <button
                  type="button"
                  onClick={() => onDeletePost(post)}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-start text-rose-600 hover:bg-rose-50 cursor-pointer font-arabic"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حذف منشوري' : 'Delete my post'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onHidePost(post.id)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-start hover:bg-[#FAF8F4] cursor-pointer font-arabic"
              >
                <EyeOff className="w-3.5 h-3.5 text-[#64748B]" />
                <span>{isAr ? 'إخفاء المنشور' : 'Hide post'}</span>
              </button>
              <button
                type="button"
                onClick={() => onReportPost(post.id)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-start text-rose-600 hover:bg-rose-50 cursor-pointer font-arabic"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{isAr ? 'إبلاغ عن المحتوى' : 'Report content'}</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* 2. CONTENT (CONTEXT + REVIEW PROSE + PROS/CONS + TRANSFORMATION MEDIA) */}
      <section data-section="post-content" className="space-y-3">
        {(experienceMetaParts.length > 0 || post.isSponsored) && (
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs font-medium text-[#64748B] font-arabic">
            <span className="leading-snug">{experienceMetaParts.join(' · ')}</span>
            {post.isSponsored && (
              <span className="text-xs font-bold text-amber-700">
                {isAr ? 'محتوى برعاية / هدية ترويجية' : 'Sponsored / PR'}
              </span>
            )}
          </div>
        )}

        <p className="text-[15px] text-[#0A1128] font-arabic leading-[1.65]">
          {displayedReviewText}
        </p>

        {hasDistinctTranslation && (
          <button
            type="button"
            onClick={(e) => onToggleTranslation(post.id, e)}
            className="text-xs font-bold text-[#8C6D1F] hover:underline cursor-pointer font-arabic"
          >
            {post.showTranslation
              ? isAr
                ? 'العودة للنص العربي'
                : 'Show English original'
              : isAr
              ? 'عرض النص الإنجليزي'
              : 'See Arabic translation'}
          </button>
        )}

        {(post.likedAspects || post.dislikedAspects) && (
          <div
            className={`grid grid-cols-1 ${
              post.likedAspects && post.dislikedAspects ? 'sm:grid-cols-2' : ''
            } gap-2.5 pt-0.5 text-xs font-arabic leading-relaxed`}
          >
            {post.likedAspects && (
              <div className="text-emerald-800 bg-emerald-50/80 border border-emerald-200/80 rounded-xl px-3 py-2">
                + {post.likedAspects}
              </div>
            )}
            {post.dislikedAspects && (
              <div className="text-rose-800 bg-rose-50/80 border border-rose-200/80 rounded-xl px-3 py-2">
                − {post.dislikedAspects}
              </div>
            )}
          </div>
        )}

        {hasDedicatedBeforeAfter && (
          <div
            onClick={() => onOpenPostDetail(post)}
            className="grid grid-cols-2 gap-2.5 pt-1 cursor-pointer"
          >
            <div className="relative h-32 sm:h-36 rounded-xl overflow-hidden border border-[#E5DFD3] bg-[#FAF8F4]">
              <MediaWithFallback
                src={post.beforeImage}
                alt={isAr ? 'قبل الاستخدام' : 'Before'}
                className="w-full h-full"
              />
              <span className="absolute top-2 start-2 px-2 py-0.5 rounded bg-[#0A1128]/85 text-[#FFFFFF] text-[11px] font-bold font-arabic">
                {isAr ? 'قبل' : 'Before'}
              </span>
            </div>
            <div className="relative h-32 sm:h-36 rounded-xl overflow-hidden border border-[#D4AF37]/60 bg-[#FAF8F4]">
              <MediaWithFallback
                src={post.afterImage}
                alt={isAr ? 'بعد الاستخدام' : 'After'}
                className="w-full h-full"
              />
              <span className="absolute top-2 start-2 px-2 py-0.5 rounded bg-[#D4AF37] text-[#0A1128] text-[11px] font-bold font-arabic">
                {isAr ? 'بعد' : 'After'}
              </span>
            </div>
          </div>
        )}

        {hasSingleExperienceImage && singleExperienceImage && (
          <div
            onClick={() => onOpenPostDetail(post)}
            data-testid="single-experience-photo"
            className="relative h-56 sm:h-64 rounded-xl overflow-hidden border border-[#E5DFD3] bg-[#FAF8F4] pt-0 cursor-pointer"
          >
            <MediaWithFallback
              src={singleExperienceImage}
              alt={isAr ? `صورة تجربة ${post.productName}` : `${post.productName} experience photo`}
              className="w-full h-full"
            />
          </div>
        )}
      </section>

      {/* 3. LINKED PRODUCT SNIPPET */}
      <section data-section="post-product">
        <div
          onClick={() => onOpenProductDetail(resolvedProduct)}
          className="rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] p-3 sm:p-4 hover:border-[#D4AF37] transition-colors cursor-pointer group flex items-center gap-2.5 sm:gap-4"
        >
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg bg-[#FFFFFF] border border-[#E5DFD3] p-2 shrink-0 flex items-center justify-center overflow-hidden">
            <MediaWithFallback
              src={post.productImage}
              alt={post.productName}
              objectFit="contain"
              className="w-full h-full group-hover:scale-105 transition-transform duration-300"
            />
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#8C6D1F] truncate">
                {post.productBrand} · {productCategoryLabel}
              </span>
              {typeof post.rating === 'number' && post.rating > 0 && (
                <span className="text-xs font-bold text-[#0A1128] font-mono tabular-nums shrink-0 flex items-center gap-0.5">
                  <span className="text-[#D4AF37]">★</span>
                  <span>{post.rating.toFixed(1)}</span>
                </span>
              )}
            </div>

            <h4 className="text-sm sm:text-[15px] font-bold text-[#0A1128] group-hover:text-[#8C6D1F] transition-colors truncate leading-snug">
              {post.productName}
            </h4>

            <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
              <div className="text-xs text-[#475569] font-arabic truncate">
                {cleanBenefit && <span className="font-medium">{cleanBenefit}</span>}
                {typeof matchedProduct?.priceEgp === 'number' && matchedProduct.priceEgp > 0 && (
                  <span className="font-mono tabular-nums text-[11px] text-[#64748B]">
                    {cleanBenefit ? ' · ' : ''}
                    {matchedProduct.priceEgp.toLocaleString()} EGP
                    {matchedProduct.priceVerified ? '' : isAr ? ' (تقديري)' : ' (est.)'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                <ExpertTipPulse product={resolvedProduct} language={language} theme={theme} size="sm" />
                <button
                  type="button"
                  onClick={() => onOpenProductDetail(resolvedProduct)}
                  className="text-xs font-bold text-[#0A1128] hover:text-[#8C6D1F] flex items-center gap-1 cursor-pointer font-arabic whitespace-nowrap"
                >
                  <span>{isAr ? 'التفاصيل' : 'Details'}</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. INTERACTION ACTIONS & DISCUSSION */}
      <footer
        data-section="post-actions"
        className="pt-3.5 border-t border-[#EFECE4] space-y-3"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex flex-wrap items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={(e) => onToggleLike(post, e)}
              className={`min-h-[36px] px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                post.isLiked
                  ? 'text-rose-600 bg-rose-50/70'
                  : 'text-[#475569] hover:text-rose-600 hover:bg-[#FAF8F4]'
              }`}
              aria-label={post.isLiked ? (isAr ? 'إلغاء الإعجاب' : 'Unlike') : (isAr ? 'إعجاب' : 'Like')}
            >
              <Heart className={`w-4 h-4 ${post.isLiked ? 'fill-rose-600 text-rose-600' : ''}`} />
              <span className="font-mono tabular-nums">{post.likesCount}</span>
            </button>

            <button
              type="button"
              onClick={(e) => onOpenCommentsModal(post, e)}
              className="min-h-[36px] px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-bold text-[#475569] hover:text-[#8C6D1F] hover:bg-[#FAF8F4] transition-colors cursor-pointer"
              aria-label={isAr ? 'التعليقات' : 'Comments'}
            >
              <MessageCircle className="w-4 h-4" />
              <span className="font-mono tabular-nums">{commentsCount}</span>
            </button>

            <button
              type="button"
              onClick={(e) => onSharePost(post, e)}
              className="min-h-[36px] px-2.5 rounded-lg flex items-center gap-1 text-xs font-semibold text-[#475569] hover:text-[#0A1128] hover:bg-[#FAF8F4] transition-colors cursor-pointer"
              aria-label={isAr ? 'مشاركة المنشور' : 'Share post'}
            >
              <Share2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onOpenPostDetail(post)}
              className="min-h-[36px] px-2.5 rounded-lg text-xs font-bold text-[#8C6D1F] hover:bg-[#FAF8F4] hover:underline cursor-pointer font-arabic whitespace-nowrap"
            >
              {isAr ? 'عرض التجربة كاملة' : 'Full Review'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {onToggleCompare && (
              <button
                type="button"
                onClick={(e) => onToggleCompare(resolvedProduct, e)}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border font-arabic whitespace-nowrap ${
                  isComparing
                    ? 'bg-[#0A1128] text-[#D4AF37] border-[#0A1128]'
                    : 'bg-[#FAF8F4] border-[#E5DFD3] text-[#475569] hover:border-[#D4AF37] hover:text-[#0A1128]'
                }`}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>{isAr ? (isComparing ? 'في المقارنة' : 'مقارنة') : isComparing ? 'Comparing' : 'Compare'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleWishlist(post.productId);
              }}
              className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                isWishlisted
                  ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#8C6D1F]'
                  : 'bg-[#FAF8F4] border-[#E5DFD3] text-[#64748B] hover:text-[#8C6D1F]'
              }`}
              title={isWishlisted ? (isAr ? 'محفوظ في المفضلة' : 'Saved to Wishlist') : (isAr ? 'حفظ في المفضلة' : 'Save to Wishlist')}
              aria-label={isWishlisted ? 'Saved to Wishlist' : 'Save to Wishlist'}
            >
              <Bookmark className={`w-4 h-4 ${isWishlisted ? 'fill-[#8C6D1F]' : ''}`} />
            </button>
          </div>
        </div>

        {/* HONEST LATEST COMMENT PREVIEW (ONLY IF REAL COMMENTS EXIST) */}
        {latestComment ? (
          <div
            onClick={(e) => onOpenCommentsModal(post, e)}
            className="p-3 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] hover:border-[#D4AF37]/70 transition-colors cursor-pointer flex items-start gap-2.5"
          >
            <AvatarWithFallback
              src={latestComment.userAvatar}
              name={latestComment.userName}
              sizeClass="w-7 h-7"
              className="border border-[#D4AF37]/40 mt-0.5"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0A1128] truncate font-arabic">
                  {latestComment.userName}
                </span>
                <time className="text-xs font-medium text-[#475569] font-mono tabular-nums shrink-0">
                  {latestComment.timestamp}
                </time>
              </div>
              <p className="text-xs text-[#475569] font-arabic mt-0.5 line-clamp-2 leading-relaxed">
                {latestComment.text}
              </p>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={(e) => onOpenCommentsModal(post, e)}
            className="w-full text-start text-xs text-[#64748B] hover:text-[#8C6D1F] font-arabic py-1 cursor-pointer flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
            <span>
              {isAr
                ? 'لا توجد تعليقات بعد — كوني أول من يطرح سؤالاً أو يشارك رأيه'
                : 'No comments yet — ask a question or share your thoughts'}
            </span>
          </button>
        )}

        {/* INLINE QUICK COMMENT BAR */}
        <form onSubmit={(e) => onInlineCommentSubmit(post.id, e)} className="flex items-center gap-2">
          <input
            type="text"
            value={inlineCommentValue}
            onChange={(e) => onInlineCommentChange(post.id, e.target.value)}
            placeholder={isAr ? 'أضيفي تعليقاً أو سؤالاً...' : 'Write a quick comment...'}
            className="flex-1 min-w-0 min-h-[40px] py-2 px-3.5 bg-[#FAF8F4] border border-[#E5DFD3] rounded-full text-xs text-[#0A1128] placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37] font-arabic"
          />
          <button
            type="submit"
            disabled={!inlineCommentValue.trim()}
            className="min-w-[40px] min-h-[40px] rounded-full bg-[#0A1128] text-[#D4AF37] hover:bg-[#121C38] disabled:opacity-40 flex items-center justify-center transition-all cursor-pointer shrink-0"
            aria-label={isAr ? 'إرسال التعليق' : 'Send comment'}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`w-4 h-4 ${isAr ? 'rotate-180' : ''}`}
            >
              <path d="M22 2 11 13" />
              <path d="m22 2-7 20-4-9-9-4Z" />
            </svg>
          </button>
        </form>
      </footer>
    </article>
  );
};
