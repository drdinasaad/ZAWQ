import {
  collection,
  doc,
  setDoc,
  getDocs,
  onSnapshot,
  updateDoc,
  arrayUnion,
  QuerySnapshot,
  DocumentData,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface FeedComment {
  id: string;
  userName: string;
  userAvatar: string;
  text: string;
  timestamp: string;
  isAuthor?: boolean;
  likesCount?: number;
  isLiked?: boolean;
  parentId?: string | null;
  replyToUserName?: string;
  replies?: FeedComment[];
}

export interface FeedPost {
  id: string;
  userName: string;
  userAvatar: string;
  userCity: string;
  userTag: string;
  isVerified: boolean;
  timestamp: string;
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
  isLiked?: boolean;
  isFollowed?: boolean;
  showTranslation?: boolean;
  comments: FeedComment[];
}

export const INITIAL_FEED_POSTS: FeedPost[] = [
  {
    id: 'post-1',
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
      'After 3 weeks of using Cicaplast with the 2ml discovery sample, the persistent flaking around my nose completely vanished! Redness calmed down in 48 hours.',
    reviewTextAr:
      'بعد 3 أسابيع من استخدام سيكابلاست بدءاً من عينة التجربة الـ 2ml، القشور حول الأنف اختفت تماماً والاحمرار هدي خلال 48 ساعة فقط! مستحيل أستغنى عنه.',
    likesCount: 142,
    isLiked: false,
    isFollowed: false,
    showTranslation: false,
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
    isLiked: true,
    isFollowed: true,
    showTranslation: false,
    comments: [
      {
        id: 'c3',
        userName: 'Heba Adel',
        userAvatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80',
        text: 'Ordered the 2ml sample to test tingling first!',
        timestamp: '2h ago',
        likesCount: 3,
        isLiked: false,
        replies: [
          {
            id: 'c3-1',
            userName: 'Sama Karim',
            userAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=120&auto=format&fit=crop&q=80',
            text: 'Smart move! Testing the 2ml sample first protects your skin barrier and saves money.',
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
      'Rich cinnamon and dates opening. Projection easily 6+ hours, sillage filled the room. The decant was worth every penny before buying 100ml.',
    reviewTextAr:
      'قرفة فاخرة وبداية دافئة بريحة البلح والفانيلا. الفوحان أكتر من 6 ساعات في الجو البارد. عينة الديكانت وفرت عليا قرار شراء الزجاجة كاملة.',
    likesCount: 187,
    isLiked: false,
    isFollowed: false,
    showTranslation: false,
    comments: [],
  },
];

const COLLECTION_NAME = 'feed_posts';

/**
 * Maps a Firestore doc to FeedPost
 */
export function mapDocToFeedPost(id: string, data: DocumentData): FeedPost {
  return {
    id: id || data.id,
    userName: data.userName || 'Beauty Lover',
    userAvatar: data.userAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
    userCity: data.userCity || 'Cairo, Egypt',
    userTag: data.userTag || 'Community Tester',
    isVerified: Boolean(data.isVerified ?? true),
    timestamp: data.timestamp || 'Recent',
    productId: data.productId || '',
    productName: data.productName || 'Featured Product',
    productBrand: data.productBrand || 'Zawq Brand',
    productImage: data.productImage || 'https://placehold.co/400x400/0A1128/D4AF37?text=Product',
    beforeImage: data.beforeImage,
    afterImage: data.afterImage,
    benefitTag: data.benefitTag,
    rating: typeof data.rating === 'number' ? data.rating : 4.8,
    samplePriceEgp: typeof data.samplePriceEgp === 'number' ? data.samplePriceEgp : 45,
    tier: data.tier || 'favorite',
    reviewTextEn: data.reviewTextEn || '',
    reviewTextAr: data.reviewTextAr || '',
    likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
    isLiked: Boolean(data.isLiked),
    isFollowed: Boolean(data.isFollowed),
    showTranslation: Boolean(data.showTranslation),
    comments: Array.isArray(data.comments) ? data.comments : [],
  };
}

/**
 * Seeds initial posts if collection is empty
 */
async function seedInitialPostsIfEmpty(): Promise<void> {
  try {
    const snap = await getDocs(collection(db, COLLECTION_NAME));
    if (snap.empty) {
      for (const post of INITIAL_FEED_POSTS) {
        await setDoc(doc(db, COLLECTION_NAME, post.id), post);
      }
    }
  } catch (err) {
    console.warn('Initial feed posts seeding note:', err);
  }
}

/**
 * Subscribes in real-time to community feed posts from Firestore
 */
export function subscribeToFeedPosts(
  onUpdate: (posts: FeedPost[]) => void,
  onError?: (error: unknown) => void
): () => void {
  // Trigger non-blocking seed check
  seedInitialPostsIfEmpty();

  const unsub = onSnapshot(
    collection(db, COLLECTION_NAME),
    (snapshot: QuerySnapshot<DocumentData>) => {
      if (snapshot.empty) {
        onUpdate(INITIAL_FEED_POSTS);
        return;
      }
      const fetched: FeedPost[] = [];
      snapshot.forEach((docSnap) => {
        fetched.push(mapDocToFeedPost(docSnap.id, docSnap.data()));
      });
      // Sort with newest or preserved order
      onUpdate(fetched);
    },
    (err) => {
      console.warn('Feed posts onSnapshot error:', err);
      if (onError) onError(err);
      onUpdate(INITIAL_FEED_POSTS);
    }
  );

  return unsub;
}

/**
 * Syncs like toggle to Firestore
 */
export async function syncLikeToFirestore(
  postId: string,
  newIsLiked: boolean,
  newLikesCount: number
): Promise<void> {
  try {
    const postRef = doc(db, COLLECTION_NAME, postId);
    await setDoc(
      postRef,
      {
        isLiked: newIsLiked,
        likesCount: newLikesCount,
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Could not sync like to Firestore, kept local:', error);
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
 * Syncs the entire updated comments tree (with nested replies) to Firestore
 */
export async function syncCommentsTreeToFirestore(
  postId: string,
  updatedComments: FeedComment[]
): Promise<void> {
  try {
    const postRef = doc(db, COLLECTION_NAME, postId);
    await setDoc(
      postRef,
      {
        comments: updatedComments,
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Could not sync comments tree to Firestore, kept local:', error);
  }
}

/**
 * Syncs new comment to Firestore
 */
export async function syncCommentToFirestore(
  postId: string,
  comment: FeedComment,
  existingComments: FeedComment[]
): Promise<void> {
  try {
    const postRef = doc(db, COLLECTION_NAME, postId);
    const updatedComments = [...existingComments, comment];
    await setDoc(
      postRef,
      {
        comments: updatedComments,
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Could not sync comment to Firestore, kept local:', error);
  }
}

/**
 * Creates new feed post in Firestore
 */
export async function syncNewPostToFirestore(post: FeedPost): Promise<void> {
  try {
    await setDoc(doc(db, COLLECTION_NAME, post.id), post);
  } catch (error) {
    console.warn('Could not create new post in Firestore, kept local:', error);
  }
}
