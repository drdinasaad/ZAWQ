import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  onSnapshot,
  updateDoc,
  serverTimestamp,
  QuerySnapshot,
  DocumentData,
  Timestamp,
} from 'firebase/firestore';
import { db, auth } from './firebase';
import {
  StorageLike,
  StorageScope,
  USER_SCOPED_KEYS,
  getActiveStorageScope,
  getDefaultStorage,
  readScopedJson,
  writeScopedJson,
} from './userStorage';
import { findProductByIdOrAlias, findRankByIdOrAlias } from './productIdentity';
import { verifyFirebaseAdminAccess } from './adminAuthService';
import { sanitizeImageUrl } from './catalogSanitizer';
import type { Product, ProductStatus } from '../types';
import type { TasteDNAProfile } from './tasteDnaService';

export interface FeedComment {
  id: string;
  postId?: string;
  authorUid?: string;
  userName: string;
  userAvatar: string;
  text: string;
  timestamp: string;
  createdAtMs?: number;
  isEdited?: boolean;
  isAuthor?: boolean;
  likesCount?: number;
  isLiked?: boolean;
  parentId?: string | null;
  rootParentId?: string | null;
  replyToUserName?: string | null;
  isPersistedSubcollection?: boolean;
  replies?: FeedComment[];
}

export interface FeedPost {
  id: string;
  authorUid?: string;
  userName: string;
  userAvatar: string;
  userCity: string;
  userTag: string;
  isVerified: boolean;
  timestamp: string;
  createdAtMs?: number;
  productId: string;
  productName: string;
  productBrand: string;
  productImage: string;
  beforeImage?: string;
  afterImage?: string;
  benefitTag?: string;
  rating?: number;
  samplePriceEgp: number;
  tier: 'favorite' | 'recommend' | 'maybe' | 'skip';
  reviewTextEn: string;
  reviewTextAr: string;
  likesCount: number;
  baseLikesCount?: number;
  isLiked?: boolean;
  isFollowed?: boolean;
  showTranslation?: boolean;
  usageDuration?: '< 1 week' | '1-4 weeks' | '1-3 months' | '3+ months';
  reviewerSkinType?: 'Oily' | 'Dry' | 'Sensitive' | 'Combination' | 'All';
  reviewerTasteTags?: string[];
  acquisitionType?: 'self_purchased' | 'sample' | 'gifted';
  isSponsored?: boolean;
  likedAspects?: string;
  dislikedAspects?: string;
  comments: FeedComment[];
  legacyComments?: FeedComment[];
  isFirestoreBacked?: boolean;
}

export const INITIAL_FEED_POSTS: FeedPost[] = [
  {
    id: 'post-1',
    authorUid: 'curated-mona-ahmed',
    userName: 'Mona Ahmed',
    userAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
    userCity: 'Cairo, Egypt',
    userTag: 'Barrier Repair Tester',
    isVerified: true,
    timestamp: '2h ago',
    productId: 'lrp-cicaplast',
    productName: 'Cicaplast Baume B5+',
    productBrand: 'La Roche-Posay',
    productImage: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=500&auto=format&fit=crop&q=80',
    beforeImage: 'https://images.unsplash.com/photo-1512290900672-1f413a967732?w=450&auto=format&fit=crop&q=80',
    afterImage: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=450&auto=format&fit=crop&q=80',
    benefitTag: '✦ Barrier Repair & Redness Relief',
    rating: 4.9,
    samplePriceEgp: 50,
    tier: 'favorite',
    reviewTextEn:
      'After 3 weeks of using Cicaplast Baume B5+, the persistent flaking around my nose completely vanished! Redness calmed down in 48 hours.',
    reviewTextAr:
      'بعد 3 أسابيع من استخدام سيكابلاست بوم B5+، القشور حول الأنف اختفت تماماً والاحمرار هدي خلال 48 ساعة فقط! مستحيل أستغنى عنه.',
    likesCount: 142,
    baseLikesCount: 142,
    isLiked: false,
    isFollowed: false,
    showTranslation: false,
    usageDuration: '1-4 weeks',
    reviewerSkinType: 'Sensitive',
    reviewerTasteTags: ['Barrier', 'Redness', 'Calm', 'Fragrance-free'],
    acquisitionType: 'self_purchased',
    isSponsored: false,
    isFirestoreBacked: false,
    comments: [
      {
        id: 'c1',
        userName: 'Sama Nour',
        userAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80',
        text: 'Did it cause any clogged pores on your forehead?',
        timestamp: '1h ago',
        likesCount: 5,
        isLiked: false,
        replies: [
          {
            id: 'c1-1',
            authorUid: 'curated-mona-ahmed',
            userName: 'Mona Ahmed',
            userAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
            text: 'Not at all! I used only a pea-sized amount over damp skin.',
            timestamp: '45m ago',
            isAuthor: true,
            parentId: 'c1',
            replyToUserName: 'Sama Nour',
            likesCount: 12,
            isLiked: false,
            replies: [
              {
                id: 'c1-1-1',
                userName: 'Nouran K.',
                userAvatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80',
                text: 'Seconding this! Tapping it gently onto damp skin works miracles.',
                timestamp: '30m ago',
                parentId: 'c1-1',
                replyToUserName: 'Mona Ahmed',
                likesCount: 4,
                isLiked: false,
              },
            ],
          },
        ],
      },
      {
        id: 'c2-top',
        userName: 'Laila Farouk',
        userAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=120&auto=format&fit=crop&q=80',
        text: 'Can this be used as a buffer before Retinol?',
        timestamp: '35m ago',
        likesCount: 7,
        isLiked: false,
        replies: [
          {
            id: 'c2-1',
            authorUid: 'curated-mona-ahmed',
            userName: 'Mona Ahmed',
            userAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
            text: 'Yes! It is the classic dermatological sandwich buffer method with Retinoids.',
            timestamp: '20m ago',
            isAuthor: true,
            parentId: 'c2-top',
            replyToUserName: 'Laila Farouk',
            likesCount: 9,
            isLiked: true,
          },
        ],
      },
    ],
  },
  {
    id: 'post-2',
    authorUid: 'curated-sama-karim',
    userName: 'Sama Karim',
    userAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=120&auto=format&fit=crop&q=80',
    userCity: 'Alexandria',
    userTag: 'Hyperpigmentation Guide',
    isVerified: true,
    timestamp: '4h ago',
    productId: 'ord-niacinamide',
    productName: 'Niacinamide 10% + Zinc 1%',
    productBrand: 'The Ordinary',
    productImage: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=500&auto=format&fit=crop&q=80',
    beforeImage: 'https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?w=450&auto=format&fit=crop&q=80',
    afterImage: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=450&auto=format&fit=crop&q=80',
    benefitTag: '✦ Dark Spots & Sebum Balance',
    rating: 4.7,
    samplePriceEgp: 45,
    tier: 'favorite',
    reviewTextEn:
      'Look at the comparison on my cheek! Cairo humidity used to make my pores look massive by noon. 5 drops every morning changed my entire skin texture.',
    reviewTextAr:
      'شوفوا الفرق على خدي في الصور! رطوبة الصيف كانت بتخلي المسام واسعة جداً. 5 نقط الصبح مع واقي الشمس غيرت ملمس البشرة تماماً في أسبوعين.',
    likesCount: 98,
    baseLikesCount: 98,
    isLiked: true,
    isFollowed: true,
    showTranslation: false,
    usageDuration: '1-4 weeks',
    reviewerSkinType: 'Oily',
    reviewerTasteTags: ['Sebum', 'Pores', 'Brightening', 'Acne'],
    acquisitionType: 'self_purchased',
    isSponsored: false,
    isFirestoreBacked: false,
    comments: [
      {
        id: 'c3',
        userName: 'Heba Adel',
        userAvatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80',
        text: 'Did you start with 2-3 drops a few nights a week to avoid tingling?',
        timestamp: '2h ago',
        likesCount: 3,
        isLiked: false,
        replies: [
          {
            id: 'c3-1',
            authorUid: 'curated-sama-karim',
            userName: 'Sama Karim',
            userAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=120&auto=format&fit=crop&q=80',
            text: 'Yes! Starting slowly every other night protects your skin barrier and lets it adjust.',
            timestamp: '1h ago',
            isAuthor: true,
            parentId: 'c3',
            replyToUserName: 'Heba Adel',
            likesCount: 6,
            isLiked: false,
          },
        ],
      },
    ],
  },
  {
    id: 'post-3',
    authorUid: 'curated-nour-eldin',
    userName: 'Nour El-Din',
    userAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
    userCity: 'Giza, Egypt',
    userTag: 'Eastern Perfumes',
    isVerified: true,
    timestamp: '6h ago',
    productId: 'lattafa-khamrah',
    productName: 'Khamrah Eau de Parfum',
    productBrand: 'Lattafa',
    productImage: 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=500&auto=format&fit=crop&q=80',
    beforeImage: 'https://images.unsplash.com/photo-1588405748480-1c404f8e3360?w=450&auto=format&fit=crop&q=80',
    afterImage: 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=450&auto=format&fit=crop&q=80',
    benefitTag: '✦ Warm Gourmand & Dates',
    rating: 4.9,
    samplePriceEgp: 55,
    tier: 'recommend',
    reviewTextEn:
      'Rich cinnamon and dates opening. Projection easily 6+ hours, sillage filled the room. An incredible cool-weather gourmand addition to my shelf.',
    reviewTextAr:
      'قرفة فاخرة وبداية دافئة بريحة البلح والفانيلا. الفوحان أكتر من 6 ساعات في الجو البارد. إضافة غنية جداً لرف العطور الشتوي.',
    likesCount: 187,
    baseLikesCount: 187,
    isLiked: false,
    isFollowed: false,
    showTranslation: false,
    usageDuration: '1-4 weeks',
    reviewerSkinType: 'All',
    reviewerTasteTags: ['Warm', 'Gourmand', 'Vanilla', 'Cinnamon'],
    acquisitionType: 'self_purchased',
    isSponsored: false,
    isFirestoreBacked: false,
    comments: [],
  },
];

const COLLECTION_NAME = 'feed_posts';
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

// Tracks posts that actually exist in Firestore so fallback/demo posts never trigger invalid subcollection writes
const firestoreBackedPostIds = new Set<string>();

export function isValidFirestoreDocId(id: string): boolean {
  return VALID_ID_REGEX.test(id);
}

export function isFirestoreBackedPost(postId: string): boolean {
  return isValidFirestoreDocId(postId) && firestoreBackedPostIds.has(postId);
}

function toEpochMs(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Timestamp) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'object' && value !== null && 'toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function formatRelativeTimestamp(value: unknown, fallback = 'Recent'): string {
  const ms = toEpochMs(value);
  if (!ms) return fallback;
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const VALID_FEED_TIERS = new Set<FeedPost['tier']>(['favorite', 'recommend', 'maybe', 'skip']);

export function deriveCommentIsAuthor(
  postAuthorUid: string | null | undefined,
  commentAuthorUid: string | null | undefined
): boolean {
  const cleanPostUid = typeof postAuthorUid === 'string' ? postAuthorUid.trim() : '';
  const cleanCommentUid = typeof commentAuthorUid === 'string' ? commentAuthorUid.trim() : '';
  return Boolean(cleanPostUid && cleanCommentUid && cleanPostUid === cleanCommentUid);
}

function sanitizeLegacyCommentsList(raw: unknown, postAuthorUid?: string): FeedComment[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: FeedComment[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const c = item as Partial<FeedComment>;
    if (typeof c.id !== 'string' || !c.id.trim() || typeof c.text !== 'string' || !c.text.trim()) {
      continue;
    }
    const commentAuthorUid = typeof c.authorUid === 'string' ? c.authorUid.slice(0, 128) : undefined;
    cleaned.push({
      id: c.id.trim().slice(0, 128),
      ...(typeof c.postId === 'string' ? { postId: c.postId.slice(0, 128) } : {}),
      ...(commentAuthorUid ? { authorUid: commentAuthorUid } : {}),
      userName: typeof c.userName === 'string' && c.userName.trim() ? c.userName.slice(0, 80) : 'Beauty Lover',
      userAvatar: sanitizeImageUrl(typeof c.userAvatar === 'string' ? c.userAvatar : ''),
      text: c.text.slice(0, 1000),
      timestamp: typeof c.timestamp === 'string' && c.timestamp.trim() ? c.timestamp.slice(0, 64) : 'Recent',
      ...(typeof c.createdAtMs === 'number' && Number.isFinite(c.createdAtMs) ? { createdAtMs: c.createdAtMs } : {}),
      isEdited: Boolean(c.isEdited),
      isAuthor: deriveCommentIsAuthor(postAuthorUid, commentAuthorUid),
      likesCount: typeof c.likesCount === 'number' && Number.isFinite(c.likesCount) && c.likesCount >= 0 ? c.likesCount : 0,
      isLiked: Boolean(c.isLiked),
    });
  }
  return cleaned;
}

/**
 * Maps a Firestore doc to FeedPost
 */
export function mapDocToFeedPost(id: string, data: DocumentData): FeedPost {
  const baseLikesCount =
    typeof data.likesCount === 'number' && Number.isFinite(data.likesCount) && data.likesCount >= 0
      ? data.likesCount
      : 0;
  const postAuthorUid = typeof data.authorUid === 'string' ? data.authorUid : undefined;
  const legacyComments = sanitizeLegacyCommentsList(data.comments, postAuthorUid);
  const createdAtMs = toEpochMs(data.createdAt);
  const createdAtLabel =
    typeof data.timestamp === 'string' && data.timestamp.trim()
      ? data.timestamp
      : formatRelativeTimestamp(data.createdAt, 'Recent');

  const safeAvatar =
    sanitizeImageUrl(typeof data.userAvatar === 'string' ? data.userAvatar : '') ||
    'https://placehold.co/120x120/0A1128/D4AF37?text=Z';
  const safeProductImage =
    sanitizeImageUrl(typeof data.productImage === 'string' ? data.productImage : '') ||
    'https://placehold.co/400x400/0A1128/D4AF37?text=Product';
  const safeBeforeImage =
    typeof data.beforeImage === 'string' ? sanitizeImageUrl(data.beforeImage) || undefined : undefined;
  const safeAfterImage =
    typeof data.afterImage === 'string' ? sanitizeImageUrl(data.afterImage) || undefined : undefined;
  const safeTags = Array.isArray(data.reviewerTasteTags)
    ? data.reviewerTasteTags
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().slice(0, 40))
        .slice(0, 8)
    : undefined;

  return {
    id: id || (typeof data.id === 'string' ? data.id : ''),
    authorUid: typeof data.authorUid === 'string' ? data.authorUid : undefined,
    userName: typeof data.userName === 'string' && data.userName.trim() ? data.userName : 'Beauty Lover',
    userAvatar: safeAvatar,
    userCity: typeof data.userCity === 'string' && data.userCity.trim() ? data.userCity : 'Cairo, Egypt',
    userTag: typeof data.userTag === 'string' && data.userTag.trim() ? data.userTag : 'Community Tester',
    isVerified: data.isVerified === true,
    timestamp: createdAtLabel,
    ...(createdAtMs > 0 ? { createdAtMs } : {}),
    productId: typeof data.productId === 'string' ? data.productId : '',
    productName: typeof data.productName === 'string' && data.productName.trim() ? data.productName : 'Featured Product',
    productBrand: typeof data.productBrand === 'string' && data.productBrand.trim() ? data.productBrand : 'Zawq Brand',
    productImage: safeProductImage,
    beforeImage: safeBeforeImage,
    afterImage: safeAfterImage,
    benefitTag: typeof data.benefitTag === 'string' ? data.benefitTag : undefined,
    rating:
      typeof data.rating === 'number' && Number.isFinite(data.rating) && data.rating >= 0 && data.rating <= 5
        ? data.rating
        : 4.8,
    samplePriceEgp:
      typeof data.samplePriceEgp === 'number' && Number.isFinite(data.samplePriceEgp) && data.samplePriceEgp >= 0
        ? data.samplePriceEgp
        : 45,
    tier:
      typeof data.tier === 'string' && VALID_FEED_TIERS.has(data.tier as FeedPost['tier'])
        ? (data.tier as FeedPost['tier'])
        : 'favorite',
    reviewTextEn: typeof data.reviewTextEn === 'string' ? data.reviewTextEn : '',
    reviewTextAr: typeof data.reviewTextAr === 'string' ? data.reviewTextAr : '',
    likesCount: baseLikesCount,
    baseLikesCount,
    isLiked: false,
    isFollowed: Boolean(data.isFollowed),
    showTranslation: Boolean(data.showTranslation),
    usageDuration: typeof data.usageDuration === 'string' ? (data.usageDuration as FeedPost['usageDuration']) : undefined,
    reviewerSkinType:
      typeof data.reviewerSkinType === 'string'
        ? (data.reviewerSkinType as FeedPost['reviewerSkinType'])
        : undefined,
    reviewerTasteTags: safeTags,
    acquisitionType:
      typeof data.acquisitionType === 'string'
        ? (data.acquisitionType as FeedPost['acquisitionType'])
        : undefined,
    isSponsored: Boolean(data.isSponsored),
    likedAspects: typeof data.likedAspects === 'string' ? data.likedAspects : undefined,
    dislikedAspects: typeof data.dislikedAspects === 'string' ? data.dislikedAspects : undefined,
    comments: legacyComments,
    legacyComments,
    isFirestoreBacked: true,
  };
}

/**
 * Explicit admin-only seeding utility (never auto-runs on page load or guest sessions).
 * Checks getDoc per document and never overwrites existing Firestore posts.
 */
export async function seedInitialPostsAsAdmin(): Promise<{
  ok: boolean;
  seededCount: number;
  skippedCount: number;
  error?: string;
}> {
  const currentUser = auth.currentUser;
  const adminCheck = await verifyFirebaseAdminAccess(currentUser);
  if (!adminCheck.isAdmin || !currentUser) {
    return {
      ok: false,
      seededCount: 0,
      skippedCount: 0,
      error: 'Verified admin access required to seed initial feed posts.',
    };
  }

  let seededCount = 0;
  let skippedCount = 0;

  try {
    for (const post of INITIAL_FEED_POSTS) {
      if (!isValidFirestoreDocId(post.id)) continue;
      const postRef = doc(db, COLLECTION_NAME, post.id);
      const existingSnap = await getDoc(postRef);
      if (existingSnap.exists()) {
        skippedCount += 1;
        continue;
      }

      const cleanPayload: Record<string, unknown> = {
        id: post.id,
        authorUid: post.authorUid || currentUser.uid,
        userName: post.userName,
        userAvatar: post.userAvatar,
        userCity: post.userCity,
        userTag: post.userTag,
        isVerified: Boolean(post.isVerified),
        timestamp: post.timestamp,
        productId: post.productId,
        productName: post.productName,
        productBrand: post.productBrand,
        productImage: post.productImage,
        tier: post.tier,
        reviewTextEn: post.reviewTextEn,
        reviewTextAr: post.reviewTextAr,
        likesCount: 0,
        isLiked: false,
        isFollowed: false,
        showTranslation: false,
        isSponsored: Boolean(post.isSponsored),
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (post.beforeImage) cleanPayload.beforeImage = post.beforeImage;
      if (post.afterImage) cleanPayload.afterImage = post.afterImage;
      if (post.benefitTag) cleanPayload.benefitTag = post.benefitTag;
      if (typeof post.rating === 'number') cleanPayload.rating = post.rating;
      if (typeof post.samplePriceEgp === 'number') cleanPayload.samplePriceEgp = post.samplePriceEgp;
      if (post.usageDuration) cleanPayload.usageDuration = post.usageDuration;
      if (post.reviewerSkinType) cleanPayload.reviewerSkinType = post.reviewerSkinType;
      if (Array.isArray(post.reviewerTasteTags)) cleanPayload.reviewerTasteTags = post.reviewerTasteTags;
      if (post.acquisitionType) cleanPayload.acquisitionType = post.acquisitionType;

      await setDoc(postRef, cleanPayload);
      seededCount += 1;
    }
    return { ok: true, seededCount, skippedCount };
  } catch (err) {
    return {
      ok: false,
      seededCount,
      skippedCount,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function sortFeedPostsChronologically(posts: FeedPost[]): FeedPost[] {
  const resolveOrderMs = (post: FeedPost): number => {
    if (typeof post.createdAtMs === 'number' && Number.isFinite(post.createdAtMs) && post.createdAtMs > 0) {
      return post.createdAtMs;
    }
    const idMatch = /^post-(\d{10,})$/.exec(post.id);
    if (idMatch) {
      const parsed = Number(idMatch[1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return 0;
  };

  return posts
    .map((post, index) => ({ post, index, orderMs: resolveOrderMs(post) }))
    .sort((a, b) => {
      if (a.orderMs !== b.orderMs) return b.orderMs - a.orderMs;
      return a.index - b.index;
    })
    .map((entry) => entry.post);
}

/**
 * Subscribes in real-time to community feed posts from Firestore (read-only).
 * Never auto-seeds missing data on client load.
 */
export function subscribeToFeedPosts(
  onUpdate: (posts: FeedPost[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const unsub = onSnapshot(
    collection(db, COLLECTION_NAME),
    (snapshot: QuerySnapshot<DocumentData>) => {
      firestoreBackedPostIds.clear();
      if (snapshot.empty) {
        onUpdate(INITIAL_FEED_POSTS.map((p) => ({ ...p, isFirestoreBacked: false })));
        return;
      }
      const fetched: FeedPost[] = [];
      snapshot.forEach((docSnap) => {
        if (isValidFirestoreDocId(docSnap.id)) {
          firestoreBackedPostIds.add(docSnap.id);
        }
        fetched.push(mapDocToFeedPost(docSnap.id, docSnap.data()));
      });
      onUpdate(sortFeedPostsChronologically(fetched));
    },
    (err) => {
      console.warn('Feed posts onSnapshot error:', err);
      firestoreBackedPostIds.clear();
      if (onError) onError(err);
      onUpdate(INITIAL_FEED_POSTS.map((p) => ({ ...p, isFirestoreBacked: false })));
    }
  );

  return unsub;
}

/**
 * Subscribes in real-time to /feed_posts/{postId}/likes/{uid}
 */
export function subscribeToPostLikes(
  postId: string,
  currentUid: string | null | undefined,
  onUpdate: (data: { subcollectionLikesCount: number; isLiked: boolean }) => void
): () => void {
  if (!isValidFirestoreDocId(postId)) {
    return () => {};
  }
  return onSnapshot(
    collection(db, COLLECTION_NAME, postId, 'likes'),
    (snapshot) => {
      let isLiked = false;
      if (currentUid) {
        snapshot.forEach((docSnap) => {
          if (docSnap.id === currentUid) {
            isLiked = true;
          }
        });
      }
      onUpdate({
        subcollectionLikesCount: snapshot.size,
        isLiked,
      });
    },
    (err) => {
      console.warn(`Post likes listener note (${postId}):`, err);
    }
  );
}

/**
 * Organizes flat subcollection comments into nested 2-level reply trees
 */
export function buildCommentTree(flatComments: FeedComment[]): FeedComment[] {
  const roots: FeedComment[] = [];
  const rootMap = new Map<string, FeedComment>();

  const sorted = [...flatComments].sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));

  for (const item of sorted) {
    if (!item.parentId && !item.rootParentId) {
      const rootNode: FeedComment = { ...item, replies: [] };
      roots.push(rootNode);
      rootMap.set(rootNode.id, rootNode);
    }
  }

  for (const item of sorted) {
    if (item.parentId || item.rootParentId) {
      const targetRootId = item.rootParentId || item.parentId || '';
      const rootNode = rootMap.get(targetRootId);
      if (rootNode) {
        rootNode.replies = [...(rootNode.replies || []), { ...item, replies: [] }];
      } else {
        // Parent deleted or missing: keep reply visible at root level so conversation stays intact
        roots.push({ ...item, replies: [] });
      }
    }
  }

  return roots;
}

/**
 * Subscribes in real-time to /feed_posts/{postId}/comments/{commentId}
 */
export function subscribeToPostComments(
  postId: string,
  onUpdate: (comments: FeedComment[]) => void,
  postAuthorUid?: string
): () => void {
  if (!isValidFirestoreDocId(postId)) {
    return () => {};
  }
  return onSnapshot(
    collection(db, COLLECTION_NAME, postId, 'comments'),
    (snapshot) => {
      const flat: FeedComment[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const createdMs = toEpochMs(data.createdAt);
        const updatedMs = toEpochMs(data.updatedAt);
        const commentAuthorUid = typeof data.authorUid === 'string' ? data.authorUid : undefined;
        flat.push({
          id: docSnap.id,
          postId,
          authorUid: commentAuthorUid,
          userName: typeof data.userName === 'string' ? data.userName : 'Member',
          userAvatar:
            typeof data.userAvatar === 'string' && data.userAvatar
              ? sanitizeImageUrl(data.userAvatar) || 'https://placehold.co/120x120/0A1128/D4AF37?text=Z'
              : 'https://placehold.co/120x120/0A1128/D4AF37?text=Z',
          text: typeof data.text === 'string' ? data.text : '',
          timestamp: formatRelativeTimestamp(data.createdAt, 'Just now'),
          createdAtMs: createdMs,
          isEdited: Boolean(updatedMs && createdMs && updatedMs - createdMs > 2000),
          isAuthor: deriveCommentIsAuthor(postAuthorUid, commentAuthorUid),
          parentId: typeof data.parentId === 'string' ? data.parentId : null,
          rootParentId: typeof data.rootParentId === 'string' ? data.rootParentId : null,
          replyToUserName: typeof data.replyToUserName === 'string' ? data.replyToUserName : null,
          likesCount: 0,
          isLiked: false,
          isPersistedSubcollection: true,
          replies: [],
        });
      });
      onUpdate(buildCommentTree(flat));
    },
    (err) => {
      console.warn(`Post comments listener note (${postId}):`, err);
    }
  );
}

/**
 * Subscribes in real-time to /feed_posts/{postId}/comments/{commentId}/likes/{uid}
 */
export function subscribeToCommentLikes(
  postId: string,
  commentId: string,
  currentUid: string | null | undefined,
  onUpdate: (data: { likesCount: number; isLiked: boolean }) => void
): () => void {
  if (!isValidFirestoreDocId(postId) || !isValidFirestoreDocId(commentId)) {
    return () => {};
  }
  return onSnapshot(
    collection(db, COLLECTION_NAME, postId, 'comments', commentId, 'likes'),
    (snapshot) => {
      let isLiked = false;
      if (currentUid) {
        snapshot.forEach((docSnap) => {
          if (docSnap.id === currentUid) {
            isLiked = true;
          }
        });
      }
      onUpdate({
        likesCount: snapshot.size,
        isLiked,
      });
    },
    (err) => {
      console.warn(`Comment likes listener note (${postId}/${commentId}):`, err);
    }
  );
}

/**
 * Creates or deletes the current verified user's own like doc at /feed_posts/{postId}/likes/{uid}.
 * Never touches /feed_posts/{postId}.likesCount or another user's like document.
 */
export async function togglePostLikeInFirestore(
  postId: string,
  shouldLike: boolean
): Promise<{ ok: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    return { ok: false, error: 'auth-required' };
  }
  if (!currentUser.emailVerified) {
    return { ok: false, error: 'email-not-verified' };
  }
  if (!isFirestoreBackedPost(postId)) {
    return { ok: false, error: 'local-fallback-post' };
  }

  try {
    const likeRef = doc(db, COLLECTION_NAME, postId, 'likes', currentUser.uid);
    if (shouldLike) {
      await setDoc(likeRef, {
        uid: currentUser.uid,
        postId,
        createdAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(likeRef);
    }
    return { ok: true };
  } catch (error) {
    console.warn('Could not sync post like subcollection doc:', error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Count all comments including all nested replies
 */
export function countAllComments(comments: FeedComment[] = []): number {
  if (!Array.isArray(comments)) return 0;
  let count = 0;
  for (const c of comments) {
    count += 1;
    if (c.replies && Array.isArray(c.replies)) {
      count += countAllComments(c.replies);
    }
  }
  return count;
}

/**
 * Creates a verified user's own comment document under /feed_posts/{postId}/comments/{commentId}.
 * Never overwrites the shared post document or other users' comments.
 */
export async function createFeedCommentInFirestore(
  postId: string,
  params: {
    id: string;
    userName: string;
    userAvatar?: string;
    text: string;
    parentId?: string | null;
    rootParentId?: string | null;
    replyToUserName?: string | null;
  }
): Promise<{ ok: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    return { ok: false, error: 'auth-required' };
  }
  if (!currentUser.emailVerified) {
    return { ok: false, error: 'email-not-verified' };
  }
  if (!isValidFirestoreDocId(params.id) || !isFirestoreBackedPost(postId)) {
    return { ok: false, error: 'local-fallback-post' };
  }

  const trimmedText = params.text.trim();
  if (!trimmedText || trimmedText.length > 1000) {
    return { ok: false, error: 'invalid-comment-length' };
  }

  try {
    const commentRef = doc(db, COLLECTION_NAME, postId, 'comments', params.id);
    const payload: Record<string, unknown> = {
      id: params.id,
      postId,
      authorUid: currentUser.uid,
      userName: (params.userName || 'Zawq Member').trim().slice(0, 80),
      text: trimmedText,
      isAuthor: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const safeAvatar = params.userAvatar ? sanitizeImageUrl(params.userAvatar) : '';
    if (safeAvatar) {
      payload.userAvatar = safeAvatar.slice(0, 500);
    }
    if (params.parentId && isValidFirestoreDocId(params.parentId)) {
      payload.parentId = params.parentId;
    } else {
      payload.parentId = null;
    }
    if (params.rootParentId && isValidFirestoreDocId(params.rootParentId)) {
      payload.rootParentId = params.rootParentId;
    } else {
      payload.rootParentId = null;
    }
    if (params.replyToUserName && typeof params.replyToUserName === 'string') {
      payload.replyToUserName = params.replyToUserName.trim().slice(0, 80);
    } else {
      payload.replyToUserName = null;
    }

    await setDoc(commentRef, payload);
    return { ok: true };
  } catch (error) {
    console.warn('Could not create comment subcollection doc:', error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Updates only the owning user's (or admin's) comment text in /feed_posts/{postId}/comments/{commentId}
 */
export async function updateFeedCommentInFirestore(
  postId: string,
  commentId: string,
  newText: string
): Promise<{ ok: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    return { ok: false, error: 'auth-required' };
  }
  if (!currentUser.emailVerified) {
    return { ok: false, error: 'email-not-verified' };
  }
  if (!isFirestoreBackedPost(postId) || !isValidFirestoreDocId(commentId)) {
    return { ok: false, error: 'local-fallback-post' };
  }
  const trimmed = newText.trim();
  if (!trimmed || trimmed.length > 1000) {
    return { ok: false, error: 'invalid-comment-length' };
  }

  try {
    await updateDoc(doc(db, COLLECTION_NAME, postId, 'comments', commentId), {
      text: trimmed,
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (error) {
    console.warn('Could not update comment doc:', error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Deletes only the owning user's (or admin's) comment in /feed_posts/{postId}/comments/{commentId}
 */
export async function deleteFeedCommentInFirestore(
  postId: string,
  commentId: string
): Promise<{ ok: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    return { ok: false, error: 'auth-required' };
  }
  if (!currentUser.emailVerified) {
    return { ok: false, error: 'email-not-verified' };
  }
  if (!isFirestoreBackedPost(postId) || !isValidFirestoreDocId(commentId)) {
    return { ok: false, error: 'local-fallback-post' };
  }

  try {
    await deleteDoc(doc(db, COLLECTION_NAME, postId, 'comments', commentId));
    return { ok: true };
  } catch (error) {
    console.warn('Could not delete comment doc:', error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Creates or deletes the current verified user's own comment-like doc at
 * /feed_posts/{postId}/comments/{commentId}/likes/{uid}
 */
export async function toggleCommentLikeInFirestore(
  postId: string,
  commentId: string,
  shouldLike: boolean
): Promise<{ ok: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    return { ok: false, error: 'auth-required' };
  }
  if (!currentUser.emailVerified) {
    return { ok: false, error: 'email-not-verified' };
  }
  if (!isFirestoreBackedPost(postId) || !isValidFirestoreDocId(commentId)) {
    return { ok: false, error: 'local-fallback-post' };
  }

  try {
    const likeRef = doc(db, COLLECTION_NAME, postId, 'comments', commentId, 'likes', currentUser.uid);
    if (shouldLike) {
      await setDoc(likeRef, {
        uid: currentUser.uid,
        postId,
        commentId,
        createdAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(likeRef);
    }
    return { ok: true };
  } catch (error) {
    console.warn('Could not sync comment like subcollection doc:', error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Creates new feed post in Firestore with strict zeroed initial counters and empty comments array.
 */
export async function syncNewPostToFirestore(post: FeedPost): Promise<{ ok: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    return { ok: false, error: 'auth-required' };
  }
  if (!currentUser.emailVerified) {
    return { ok: false, error: 'email-not-verified' };
  }
  if (!isValidFirestoreDocId(post.id)) {
    return { ok: false, error: 'invalid-post-id' };
  }

  try {
    const cleanPayload: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(post)) {
      if (
        v !== undefined &&
        k !== 'baseLikesCount' &&
        k !== 'legacyComments' &&
        k !== 'isFirestoreBacked' &&
        k !== 'isVerified' &&
        k !== 'userAvatar' &&
        k !== 'productImage' &&
        k !== 'beforeImage' &&
        k !== 'afterImage'
      ) {
        cleanPayload[k] = v;
      }
    }
    const cleanAvatar = sanitizeImageUrl(post.userAvatar);
    if (cleanAvatar) cleanPayload.userAvatar = cleanAvatar.slice(0, 500);
    const cleanProductImage = sanitizeImageUrl(post.productImage);
    if (cleanProductImage && cleanProductImage.length <= 1000) cleanPayload.productImage = cleanProductImage;
    const cleanBeforeImage = sanitizeImageUrl(post.beforeImage);
    if (cleanBeforeImage && cleanBeforeImage.length <= 1000) cleanPayload.beforeImage = cleanBeforeImage;
    const cleanAfterImage = sanitizeImageUrl(post.afterImage);
    if (cleanAfterImage && cleanAfterImage.length <= 1000) cleanPayload.afterImage = cleanAfterImage;

    await setDoc(doc(db, COLLECTION_NAME, post.id), {
      ...cleanPayload,
      authorUid: currentUser.uid,
      isVerified: false,
      likesCount: 0,
      isLiked: false,
      comments: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    firestoreBackedPostIds.add(post.id);
    return { ok: true };
  } catch (error) {
    console.warn('Could not create new post in Firestore:', error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Allows only the verified post author or admin to update allowed post content fields.
 */
export async function updateFeedPostInFirestore(
  postId: string,
  updates: {
    reviewTextEn?: string;
    reviewTextAr?: string;
    tier?: FeedPost['tier'];
    benefitTag?: string;
    likedAspects?: string;
    dislikedAspects?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous || !currentUser.emailVerified) {
    return { ok: false, error: 'verified-auth-required' };
  }
  if (!isFirestoreBackedPost(postId)) {
    return { ok: false, error: 'local-fallback-post' };
  }

  try {
    const cleanUpdates: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.reviewTextEn === 'string') cleanUpdates.reviewTextEn = updates.reviewTextEn.slice(0, 2000);
    if (typeof updates.reviewTextAr === 'string') cleanUpdates.reviewTextAr = updates.reviewTextAr.slice(0, 2000);
    if (updates.tier) cleanUpdates.tier = updates.tier;
    if (typeof updates.benefitTag === 'string') cleanUpdates.benefitTag = updates.benefitTag.slice(0, 120);
    if (typeof updates.likedAspects === 'string') cleanUpdates.likedAspects = updates.likedAspects.slice(0, 500);
    if (typeof updates.dislikedAspects === 'string') cleanUpdates.dislikedAspects = updates.dislikedAspects.slice(0, 500);

    await updateDoc(doc(db, COLLECTION_NAME, postId), cleanUpdates);
    return { ok: true };
  } catch (error) {
    console.warn('Could not update feed post:', error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Allows only the verified post author or admin to delete their post.
 */
export async function deleteFeedPostInFirestore(postId: string): Promise<{ ok: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous || !currentUser.emailVerified) {
    return { ok: false, error: 'verified-auth-required' };
  }
  if (!isFirestoreBackedPost(postId)) {
    return { ok: false, error: 'local-fallback-post' };
  }

  try {
    await deleteDoc(doc(db, COLLECTION_NAME, postId));
    firestoreBackedPostIds.delete(postId);
    return { ok: true };
  } catch (error) {
    console.warn('Could not delete feed post:', error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export interface BeautyTwinMatch {
  score: number;
  labelEn: string;
  labelAr: string;
}

/**
 * Deterministic Beauty Twin compatibility score between current user's Taste DNA / ranked items and a community reviewer.
 * Returns null if insufficient profile/post overlap signals exist rather than fabricating a fake match.
 */
export function computeBeautyTwinScore(
  post: FeedPost,
  tasteDna: TasteDNAProfile | undefined,
  products: Product[],
  userRanks: Record<string, ProductStatus>
): BeautyTwinMatch | null {
  if (!tasteDna) return null;
  let score = 0;
  const reasonsEn: string[] = [];
  const reasonsAr: string[] = [];

  if (tasteDna.skinType && tasteDna.skinType !== 'All' && post.reviewerSkinType) {
    if (post.reviewerSkinType === tasteDna.skinType) {
      score += 45;
      reasonsEn.push(`Same skin type (${tasteDna.skinType})`);
      reasonsAr.push('نفس نوع البشرة');
    } else if (post.reviewerSkinType === 'All') {
      score += 18;
    }
  }

  const concernKeywords = [
    ...tasteDna.skinConcerns,
    ...tasteDna.fragrancePrefs,
  ].map((s) => s.toLowerCase());
  const postKeywords = [
    ...(post.reviewerTasteTags || []),
    post.benefitTag || '',
    post.userTag || '',
  ]
    .join(' ')
    .toLowerCase();

  let tagOverlap = 0;
  for (const kw of concernKeywords) {
    const token = kw.split(/\s+/)[0];
    if (token.length >= 3 && postKeywords.includes(token)) {
      tagOverlap += 1;
    }
  }
  if (tagOverlap > 0) {
    score += Math.min(35, tagOverlap * 20);
    reasonsEn.push('Shared beauty goals');
    reasonsAr.push('نفس الأهداف الجمالية');
  }

  const matchedProd = findProductByIdOrAlias(products, post.productId);
  const rankForPost = findRankByIdOrAlias(userRanks, post.productId) ??
    (matchedProd ? findRankByIdOrAlias(userRanks, matchedProd.id) : undefined);
  const userFavProd =
    matchedProd && (rankForPost === 'favorite' || rankForPost === 'recommend') ? matchedProd : undefined;
  if (userFavProd) {
    score += 25;
    reasonsEn.push('Shared favorite');
    reasonsAr.push('منتج مفضل مشترك');
  }

  if (score < 40) return null;

  return {
    score: Math.min(96, score),
    labelEn: reasonsEn[0] || 'Similar Taste',
    labelAr: reasonsAr[0] || 'ذوق مشابه',
  };
}

const MODERATION_STORAGE_KEY = USER_SCOPED_KEYS.MODERATED_POSTS;

export interface ModeratedPostsState {
  hiddenIds: string[];
  reportedIds: Record<string, string>;
}

export function loadModerationState(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): ModeratedPostsState {
  try {
    const parsed = readScopedJson<Partial<ModeratedPostsState> | null>(
      scope,
      MODERATION_STORAGE_KEY,
      null,
      storage
    );
    if (!parsed || typeof parsed !== 'object') return { hiddenIds: [], reportedIds: {} };
    return {
      hiddenIds: Array.isArray(parsed.hiddenIds) ? parsed.hiddenIds : [],
      reportedIds: parsed.reportedIds && typeof parsed.reportedIds === 'object' ? parsed.reportedIds : {},
    };
  } catch {
    return { hiddenIds: [], reportedIds: {} };
  }
}

export function hidePostLocally(
  postId: string,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): ModeratedPostsState {
  const curr = loadModerationState(scope, storage);
  const next: ModeratedPostsState = {
    ...curr,
    hiddenIds: Array.from(new Set([...curr.hiddenIds, postId])),
  };
  writeScopedJson(scope, MODERATION_STORAGE_KEY, next, storage);
  return next;
}

export function reportPostLocally(
  postId: string,
  reason: string,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): ModeratedPostsState {
  const curr = loadModerationState(scope, storage);
  const next: ModeratedPostsState = {
    hiddenIds: Array.from(new Set([...curr.hiddenIds, postId])),
    reportedIds: { ...curr.reportedIds, [postId]: reason || 'reported' },
  };
  writeScopedJson(scope, MODERATION_STORAGE_KEY, next, storage);
  return next;
}

export function saveModerationStateLocally(
  state: ModeratedPostsState,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): ModeratedPostsState {
  const normalized: ModeratedPostsState = {
    hiddenIds: Array.from(new Set((state.hiddenIds || []).filter((id) => typeof id === 'string' && id.trim()))),
    reportedIds: state.reportedIds && typeof state.reportedIds === 'object' ? { ...state.reportedIds } : {},
  };
  writeScopedJson(scope, MODERATION_STORAGE_KEY, normalized, storage);
  return normalized;
}

export function mergeModerationStates(
  local: ModeratedPostsState,
  cloud: ModeratedPostsState
): ModeratedPostsState {
  return {
    hiddenIds: Array.from(new Set([...(local.hiddenIds || []), ...(cloud.hiddenIds || [])])),
    reportedIds: {
      ...(local.reportedIds || {}),
      ...(cloud.reportedIds || {}),
    },
  };
}

export function buildModeratedPostDocPayload(params: {
  postId: string;
  hidden: boolean;
  reported: boolean;
  reason?: string;
}): {
  postId: string;
  hidden: boolean;
  reported: boolean;
  reason: string;
} {
  const cleanPostId = String(params.postId || '').trim().slice(0, 128);
  const cleanReason = String(params.reason || '').trim().slice(0, 200);
  return {
    postId: cleanPostId,
    hidden: Boolean(params.hidden),
    reported: Boolean(params.reported),
    reason: cleanReason,
  };
}

export async function hidePostInFirestore(
  postId: string,
  uidOverride?: string
): Promise<{ ok: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  const uid = (uidOverride || currentUser?.uid || '').trim();
  if (!uid || !currentUser || currentUser.isAnonymous || currentUser.uid !== uid) {
    return { ok: false, error: 'auth-required' };
  }
  if (!isValidFirestoreDocId(postId)) {
    return { ok: false, error: 'invalid-post-id' };
  }
  try {
    const payload = buildModeratedPostDocPayload({
      postId,
      hidden: true,
      reported: false,
      reason: '',
    });
    await setDoc(doc(db, 'users', uid, 'moderated_posts', postId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (error) {
    console.warn('Could not persist hidden post state:', error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function reportPostInFirestore(
  postId: string,
  reason: string = 'inappropriate_or_untrusted',
  uidOverride?: string
): Promise<{ ok: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  const uid = (uidOverride || currentUser?.uid || '').trim();
  if (!uid || !currentUser || currentUser.isAnonymous || currentUser.uid !== uid) {
    return { ok: false, error: 'auth-required' };
  }
  if (!currentUser.emailVerified) {
    return { ok: false, error: 'email-not-verified' };
  }
  const cleanPostId = postId.trim();
  if (!isValidFirestoreDocId(cleanPostId)) {
    return { ok: false, error: 'invalid-post-id' };
  }
  const cleanReason = (reason || 'inappropriate_or_untrusted').trim().slice(0, 200) || 'inappropriate_or_untrusted';
  const reportId = `${cleanPostId}__${uid}`.slice(0, 128);
  if (!isValidFirestoreDocId(reportId)) {
    return { ok: false, error: 'invalid-report-id' };
  }

  try {
    await setDoc(doc(db, 'feed_reports', reportId), {
      id: reportId,
      postId: cleanPostId,
      reporterUid: uid,
      reason: cleanReason,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const moderatedPayload = buildModeratedPostDocPayload({
      postId: cleanPostId,
      hidden: true,
      reported: true,
      reason: cleanReason,
    });
    await setDoc(doc(db, 'users', uid, 'moderated_posts', cleanPostId), {
      ...moderatedPayload,
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (error) {
    console.warn('Could not persist post report:', error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function fetchUserModeratedPostsFromFirestore(
  uid: string
): Promise<ModeratedPostsState> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid) return { hiddenIds: [], reportedIds: {} };
  try {
    const snap = await getDocs(collection(db, 'users', cleanUid, 'moderated_posts'));
    const hiddenIds: string[] = [];
    const reportedIds: Record<string, string> = {};
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const postId = typeof data?.postId === 'string' && data.postId.trim() ? data.postId.trim() : docSnap.id;
      if (data?.hidden === true) {
        hiddenIds.push(postId);
      }
      if (data?.reported === true) {
        reportedIds[postId] = typeof data?.reason === 'string' && data.reason.trim() ? data.reason.trim() : 'reported';
        if (!hiddenIds.includes(postId)) {
          hiddenIds.push(postId);
        }
      }
    });
    return { hiddenIds, reportedIds };
  } catch (error) {
    console.warn('Could not load moderated_posts from Firestore:', error);
    return { hiddenIds: [], reportedIds: {} };
  }
}
