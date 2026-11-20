import React, { useState, useEffect, useMemo } from 'react';
import {
  Heart,
  MessageCircle,
  Share2,
  Users,
  Sparkles,
  Send,
  Plus,
  Check,
  Bookmark,
  Award,
  Flame,
  ArrowRight,
  TrendingUp,
  ShoppingBag,
  ExternalLink,
  CheckCircle2,
  ThumbsUp,
  X,
  Search,
  ArrowLeft,
  Paperclip,
  MoreVertical,
  Shield,
  Smile,
  LogOut,
  Camera,
  Bell,
  Settings,
  Trash2,
  SlidersHorizontal,
  ChevronRight,
  Compass,
  Star,
  CornerDownRight,
  Clock,
  ArrowDownUp,
  ArrowRightLeft,
  Flag,
  EyeOff,
  BookOpen,
  Pencil,
  AlertCircle,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, ProductStatus } from '../types';
import { ExpertTipPulse } from './ExpertTipPulse';
import {
  findProductByIdOrAlias,
  findRankByIdOrAlias,
  isProductIdInListOrAlias,
} from '../services/productIdentity';
import {
  subscribeToFeedPosts,
  subscribeToPostLikes,
  subscribeToPostComments,
  subscribeToCommentLikes,
  togglePostLikeInFirestore,
  createFeedCommentInFirestore,
  updateFeedCommentInFirestore,
  deleteFeedCommentInFirestore,
  toggleCommentLikeInFirestore,
  deleteFeedPostInFirestore,
  countAllComments,
  syncNewPostToFirestore,
  computeBeautyTwinScore,
  loadModerationState,
  hidePostLocally,
  reportPostLocally,
  FeedPost,
  FeedComment,
  INITIAL_FEED_POSTS,
} from '../services/feedService';
import type { TasteDNAProfile } from '../services/tasteDnaService';
import { useAuth } from '../contexts/AuthContext';
import { resolveUserScope } from '../services/userStorage';

interface CommunityFeedProps {
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  tasteDna?: TasteDNAProfile;
  onOpenEducation?: () => void;
  onOpenAuth?: () => void;
  onToggleWishlist: (productId: string) => void;
  onOpenProductDetail: (product: Product) => void;
  onToggleCompare?: (product: Product, e?: React.MouseEvent) => void;
  comparingProductIds?: string[];
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

type MainView =
  | 'discover'
  | 'search'
  | 'my-clubs'
  | 'notifications'
  | 'club-preview'
  | 'club-detail'
  | 'feed'
  | 'post-detail'
  | 'my-feed';



interface BeautyClub {
  id: string;
  nameEn: string;
  nameAr: string;
  category: 'Skincare' | 'Perfume' | 'Makeup' | 'Body';
  descEn: string;
  descAr: string;
  coverImage: string;
  avatarImage: string;
  membersCount: string;
  isJoined?: boolean;
  isCreatedByMe?: boolean;
  chatMessages: ClubChatMessage[];
  shelfProducts: ClubShelfProduct[];
}

interface ClubShelfProduct {
  id: string;
  productId?: string;
  name: string;
  brand: string;
  image: string;
  rating: number | null;
  reviewsCount: number | null;
  category: string;
  priceEgp: number | null;
}

interface ClubChatMessage {
  id: string;
  userName: string;
  userAvatar: string;
  isCurrentUser?: boolean;
  text: string;
  timestamp: string;
}

interface ClubNotification {
  id: string;
  userAvatar: string;
  title: string;
  subtext: string;
  category: 'clubs' | 'activity';
  timestamp: string;
  clubName?: string;
}

const INITIAL_CLUBS: BeautyClub[] = [
  {
    id: 'club-perfume',
    nameEn: 'Eastern Perfume Lovers',
    nameAr: 'عشاق العطور الشرقية',
    category: 'Perfume',
    descEn: 'A community for everyone who loves perfumes. Share your favorites, get honest reviews, and discover new scents together. ✨',
    descAr: 'مجتمع لكل محبي العطور الشرقية والنيش في مصر. شارك عطورك المفضلة وتجاربكِ واكتشف روائح جديدة سوياً. ✨',
    coverImage: 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=900&auto=format&fit=crop&q=80',
    avatarImage: 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=200&auto=format&fit=crop&q=80',
    membersCount: '4.8K members',
    isJoined: true,
    isCreatedByMe: false,
    chatMessages: [
      {
        id: 'cm1',
        userName: 'Rana.S',
        userAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
        text: 'مبسوطة إني لقيت الكروب ده! حد جرب عطر Libre من YSL؟',
        timestamp: '10:24 AM',
      },
      {
        id: 'cm2',
        userName: 'You',
        userAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80',
        isCurrentUser: true,
        text: 'أيوة حلو جداً! 😍 ثباته ممتاز وأنا بحبه في الصيف.',
        timestamp: '10:28 AM',
      },
      {
        id: 'cm3',
        userName: 'Mona.K',
        userAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=120&auto=format&fit=crop&q=80',
        text: 'وفيه بديل قريب من نفس الرائحة بسعر أقل؟',
        timestamp: '10:32 AM',
      },
      {
        id: 'cm4',
        userName: 'You',
        userAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80',
        isCurrentUser: true,
        text: 'جربت Zara Golden مش نفس الضبط بس قريب جداً.',
        timestamp: '10:36 AM',
      },
    ],
    shelfProducts: [
      {
        id: 'sp1',
        productId: 'lattafa-khamrah',
        name: 'YSL Libre Eau de Parfum',
        brand: 'Yves Saint Laurent',
        image: 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=500&auto=format&fit=crop&q=80',
        rating: 4.8,
        reviewsCount: 320,
        category: 'Perfume',
        priceEgp: 4200,
      },
      {
        id: 'sp2',
        productId: 'dior-blooming',
        name: 'Miss Dior Blooming Bouquet',
        brand: 'Dior',
        image: 'https://images.unsplash.com/photo-1588405748480-1c404f8e3360?w=500&auto=format&fit=crop&q=80',
        rating: 4.7,
        reviewsCount: 246,
        category: 'Perfume',
        priceEgp: 3800,
      },
      {
        id: 'sp3',
        productId: 'lattafa-yara',
        name: 'Lattafa Yara Candy',
        brand: 'Lattafa',
        image: 'https://images.unsplash.com/photo-1547887537-6158d64c35b3?w=500&auto=format&fit=crop&q=80',
        rating: 4.6,
        reviewsCount: 196,
        category: 'Perfume',
        priceEgp: 950,
      },
      {
        id: 'sp4',
        productId: 'alhambra-kismet',
        name: 'Maison Alhambra Kismet',
        brand: 'Maison Alhambra',
        image: 'https://images.unsplash.com/photo-1523293182086-7651a899d37f?w=500&auto=format&fit=crop&q=80',
        rating: 4.5,
        reviewsCount: 173,
        category: 'Perfume',
        priceEgp: 1100,
      },
    ],
  },
  {
    id: 'club-skincare',
    nameEn: 'Skincare Routine Club',
    nameAr: 'نادي روتين العناية بالبشرة',
    category: 'Skincare',
    descEn: 'Dermatologist tips, ingredient deep-dives, and real Egyptian weather routines.',
    descAr: 'نصائح أطباء الجلد وتحليل المواد الفعالة وروتينات تناسب أجواء وطقس مصر.',
    coverImage: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=900&auto=format&fit=crop&q=80',
    avatarImage: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=200&auto=format&fit=crop&q=80',
    membersCount: '6.2K members',
    isJoined: true,
    isCreatedByMe: false,
    chatMessages: [
      {
        id: 'sc1',
        userName: 'Dr. Salma',
        userAvatar: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=120&auto=format&fit=crop&q=80',
        text: 'دائماً ابدأوا باختبار التحسس على مساحة صغيرة قبل إدخال مكونات نشطة جديدة في الروتين.',
        timestamp: '11:00 AM',
      },
    ],
    shelfProducts: [
      {
        id: 'sp5',
        productId: 'ord-niacinamide',
        name: 'Niacinamide 10% + Zinc 1%',
        brand: 'The Ordinary',
        image: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=500&auto=format&fit=crop&q=80',
        rating: 4.8,
        reviewsCount: 412,
        category: 'Skincare',
        priceEgp: 480,
      },
      {
        id: 'sp6',
        productId: 'cosrx-snail',
        name: 'Advanced Snail 96 Mucin Power Essence',
        brand: 'COSRX',
        image: 'https://images.unsplash.com/photo-1608248597359-0a149a37704b?w=500&auto=format&fit=crop&q=80',
        rating: 4.9,
        reviewsCount: 520,
        category: 'Skincare',
        priceEgp: 950,
      },
    ],
  },
  {
    id: 'club-makeup',
    nameEn: 'Makeup Addicts',
    nameAr: 'عاشقات الماكياج والإطلالات',
    category: 'Makeup',
    descEn: 'Swatches, dupes, foundation matching, and Egyptian summer-proof glam.',
    descAr: 'سواتشات، بدائل اقتصادية للبراندات العالمية، وماكياج مقاوم للحرارة والرطوبة.',
    coverImage: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=900&auto=format&fit=crop&q=80',
    avatarImage: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=200&auto=format&fit=crop&q=80',
    membersCount: '3.9K members',
    isJoined: true,
    isCreatedByMe: false,
    chatMessages: [
      {
        id: 'mc1',
        userName: 'Farida',
        userAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
        text: 'مين جربت بلاشر فنتي الجديد؟ الدرجة الوردي خرافية مع تان الصيف!',
        timestamp: '09:15 AM',
      },
    ],
    shelfProducts: [],
  },
  {
    id: 'club-body',
    nameEn: 'Body Care & Glow',
    nameAr: 'العناية بالجسم والنعومة',
    category: 'Body',
    descEn: 'Body scrubs, gourmand body mists, post-shower oils, and glowing skin secrets.',
    descAr: 'مقشرات الجسم، معطرات الفانيلا والمسك، وزيوت النعومة بعد الشاور.',
    coverImage: 'https://images.unsplash.com/photo-1608248597359-0a149a37704b?w=900&auto=format&fit=crop&q=80',
    avatarImage: 'https://images.unsplash.com/photo-1608248597359-0a149a37704b?w=200&auto=format&fit=crop&q=80',
    membersCount: '2.7K members',
    isJoined: false,
    isCreatedByMe: false,
    chatMessages: [],
    shelfProducts: [],
  },
  {
    id: 'club-antiaging',
    nameEn: 'Anti-Aging Journey',
    nameAr: 'رحلة مقاومة التجاعيد والنضارة',
    category: 'Skincare',
    descEn: 'Peptides, gentle retinal formulas, collagen stimulators and clinical anti-aging advice.',
    descAr: 'الببتيدات، تركيبات الريتينال اللطيفة، ومحفزات الكولاجين للبشرة الحيوية.',
    coverImage: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=900&auto=format&fit=crop&q=80',
    avatarImage: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=200&auto=format&fit=crop&q=80',
    membersCount: '2.1K members',
    isJoined: false,
    isCreatedByMe: false,
    chatMessages: [],
    shelfProducts: [],
  },
  {
    id: 'club-sensitiveskin',
    nameEn: 'Sensitive Skin Support',
    nameAr: 'مجتمع البشرة الحساسة والوردية',
    category: 'Skincare',
    descEn: 'Barrier rescue, redness relief, fragrance-free gentle routines.',
    descAr: 'ترميم الحاجز المتهتك، تهدئة الاحمرار، ومستحضرات لطيفة خالية من العطور.',
    coverImage: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=900&auto=format&fit=crop&q=80',
    avatarImage: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=200&auto=format&fit=crop&q=80',
    membersCount: '1.8K members',
    isJoined: false,
    isCreatedByMe: false,
    chatMessages: [],
    shelfProducts: [],
  },
];

const INITIAL_NOTIFICATIONS: ClubNotification[] = [
  {
    id: 'notif-1',
    userAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
    title: 'A new member joined your club',
    subtext: 'Skincare Routine Club',
    category: 'clubs',
    timestamp: '2h ago',
    clubName: 'Skincare Routine Club',
  },
  {
    id: 'notif-2',
    userAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=120&auto=format&fit=crop&q=80',
    title: 'Mona.K commented on your post',
    subtext: '"This product is amazing!"',
    category: 'activity',
    timestamp: '3h ago',
  },
  {
    id: 'notif-3',
    userAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80',
    title: 'Heba.S added a product to the shelf',
    subtext: 'The Ordinary Niacinamide 10%',
    category: 'clubs',
    timestamp: '5h ago',
    clubName: 'Skincare Routine Club',
  },
  {
    id: 'notif-4',
    userAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
    title: 'Your post got 12 new likes',
    subtext: '"My night routine ✨"',
    category: 'activity',
    timestamp: '8h ago',
  },
  {
    id: 'notif-5',
    userAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
    title: 'Rana.S mentioned you',
    subtext: '"Check this out!"',
    category: 'activity',
    timestamp: '12h ago',
  },
  {
    id: 'notif-6',
    userAvatar: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=120&auto=format&fit=crop&q=80',
    title: 'A new member joined your club',
    subtext: 'Eastern Perfume Lovers',
    category: 'clubs',
    timestamp: '1d ago',
    clubName: 'Eastern Perfume Lovers',
  },
  {
    id: 'notif-7',
    userAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=120&auto=format&fit=crop&q=80',
    title: 'Sara.M shared a product',
    subtext: 'CeraVe Moisturizing Cream',
    category: 'clubs',
    timestamp: '1d ago',
  },
];

export const CommunityFeed: React.FC<CommunityFeedProps> = ({
  products,
  userRanks,
  tasteDna,
  onOpenEducation,
  onOpenAuth,
  onToggleWishlist,
  onOpenProductDetail,
  onToggleCompare,
  comparingProductIds = [],
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const { userProfile, isAuthenticated, isEmailVerified, firebaseUser, resendVerificationEmail } = useAuth();
  const activeAuthorName = isAuthenticated ? userProfile.name || 'Zawq Member' : 'Guest';
  const activeAuthorAvatar =
    (isAuthenticated && userProfile.avatarUrl) ||
    'https://placehold.co/120x120/0A1128/D4AF37?text=Z';

  // Navigation flow states matching the 8 screens in showcase
  const [currentView, setCurrentView] = useState<MainView>('discover');
  const [rawPosts, setRawPosts] = useState<FeedPost[]>(INITIAL_FEED_POSTS);
  const [postLikesMap, setPostLikesMap] = useState<Record<string, { subcollectionLikesCount: number; isLiked: boolean }>>({});
  const [postSubCommentsMap, setPostSubCommentsMap] = useState<Record<string, FeedComment[]>>({});
  const [commentLikesMap, setCommentLikesMap] = useState<Record<string, { likesCount: number; isLiked: boolean }>>({});
  const [feedActionNotice, setFeedActionNotice] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState<string>('');
  const [clubs, setClubs] = useState<BeautyClub[]>(INITIAL_CLUBS);
  const [notifications, setNotifications] = useState<ClubNotification[]>(INITIAL_NOTIFICATIONS);

  // Filter and selection states
  const [selectedClubCategory, setSelectedClubCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [myClubsTab, setMyClubsTab] = useState<'joined' | 'created'>('joined');
  const [notifTab, setNotifTab] = useState<'all' | 'clubs' | 'activity'>('all');

  // Active Club States
  const [activeClub, setActiveClub] = useState<BeautyClub>(INITIAL_CLUBS[0]);
  const [clubDetailTab, setClubDetailTab] = useState<'chat' | 'shelf'>('chat');
  const [clubChatInput, setClubChatInput] = useState('');

  // Modals & Confirmation States
  const [isConfirmLeaveClubOpen, setIsConfirmLeaveClubOpen] = useState(false);
  const [isCreateClubOpen, setIsCreateClubOpen] = useState(false);
  const [isAddProductShelfOpen, setIsAddProductShelfOpen] = useState(false);
  const [newClubName, setNewClubName] = useState('');
  const [newClubDesc, setNewClubDesc] = useState('');
  const [newClubCategory, setNewClubCategory] = useState<'Skincare' | 'Perfume' | 'Makeup' | 'Body'>('Skincare');

  // Friends Feed specific states (Matching Luxury_Skincare_Friends_Feed_UI_b7af1ea9.png)
  const [activePostId, setActivePostId] = useState<string>(INITIAL_FEED_POSTS[0].id);
  const [postDetailCommentInput, setPostDetailCommentInput] = useState('');
  const [feedFilterTab, setFeedFilterTab] = useState<'for-you' | 'following' | 'twins' | 'all'>('for-you');
  const [activeStoryUser, setActiveStoryUser] = useState<string | null>(null);
  const [isCreatePostOpen, setIsCreatePostOpen] = useState(false);
  const [myFeedTab, setMyFeedTab] = useState<'posts' | 'saved' | 'liked'>('posts');
  const [feedSearchQuery, setFeedSearchQuery] = useState('');
  const [isFeedSearchOpen, setIsFeedSearchOpen] = useState(false);
  const [newPostText, setNewPostText] = useState('');
  const [newPostSelectedProductId, setNewPostSelectedProductId] = useState<string>('');
  const [newPostBenefit, setNewPostBenefit] = useState('Brightening');
  const [newPostDuration, setNewPostDuration] = useState<'< 1 week' | '1-4 weeks' | '1-3 months' | '3+ months'>('1-4 weeks');
  const [newPostSkinType, setNewPostSkinType] = useState<'Oily' | 'Dry' | 'Sensitive' | 'Combination' | 'All'>('All');
  const [newPostAcquisition, setNewPostAcquisition] = useState<'self_purchased' | 'sample' | 'gifted'>('self_purchased');
  const [newPostIsSponsored, setNewPostIsSponsored] = useState(false);
  const [newPostLikedAspects, setNewPostLikedAspects] = useState('');
  const [newPostDislikedAspects, setNewPostDislikedAspects] = useState('');
  const activeScope = resolveUserScope(firebaseUser?.uid);
  const [moderationState, setModerationState] = useState(() => loadModerationState(activeScope));
  useEffect(() => {
    setModerationState(loadModerationState(activeScope));
    setPostMenuOpenId(null);
  }, [activeScope]);
  const [postMenuOpenId, setPostMenuOpenId] = useState<string | null>(null);
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const [shareToastPostId, setShareToastPostId] = useState<string | null>(null);
  const [socialToggle, setSocialToggle] = useState<'friends' | 'communities'>('friends');
  const [inlineCommentInputs, setInlineCommentInputs] = useState<Record<string, string>>({});

  // Dedicated Comments Modal States & Nested Threading
  const [isCommentsModalOpen, setIsCommentsModalOpen] = useState(false);
  const [commentModalPostId, setCommentModalPostId] = useState<string | null>(null);
  const [commentModalInput, setCommentModalInput] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{
    commentId: string;
    rootParentId: string;
    userName: string;
    textPreview?: string;
  } | null>(null);
  const [detailReplyingTo, setDetailReplyingTo] = useState<{
    commentId: string;
    rootParentId: string;
    userName: string;
    textPreview?: string;
  } | null>(null);
  const [collapsedThreads, setCollapsedThreads] = useState<Record<string, boolean>>({});
  const [commentSortBy, setCommentSortBy] = useState<'newest' | 'oldest' | 'most-liked'>('newest');

  const posts: FeedPost[] = useMemo(() => {
    const hydrateCommentLikes = (postId: string, list: FeedComment[]): FeedComment[] =>
      list.map((c) => {
        const stats = commentLikesMap[`${postId}::${c.id}`];
        return {
          ...c,
          likesCount: stats ? stats.likesCount : c.likesCount || 0,
          isLiked: stats ? stats.isLiked : Boolean(c.isLiked),
          replies: c.replies ? hydrateCommentLikes(postId, c.replies) : [],
        };
      });

    return rawPosts.map((post) => {
      if (!post.isFirestoreBacked) {
        return post;
      }
      const likesEntry = postLikesMap[post.id];
      const baseLikes = typeof post.baseLikesCount === 'number' ? post.baseLikesCount : post.likesCount || 0;
      const mergedLikesCount = baseLikes + (likesEntry ? likesEntry.subcollectionLikesCount : 0);
      const isLiked = likesEntry ? likesEntry.isLiked : false;

      const subComments = hydrateCommentLikes(post.id, postSubCommentsMap[post.id] || []);
      const legacy = Array.isArray(post.legacyComments) ? post.legacyComments : post.comments || [];
      const seenIds = new Set(subComments.map((c) => c.id));
      const mergedComments = [
        ...legacy.filter((c) => !seenIds.has(c.id)),
        ...subComments,
      ];

      return {
        ...post,
        likesCount: mergedLikesCount,
        isLiked,
        comments: mergedComments,
      };
    });
  }, [rawPosts, postLikesMap, postSubCommentsMap, commentLikesMap]);

  const activePost = useMemo(
    () => posts.find((p) => p.id === activePostId) || posts[0] || null,
    [posts, activePostId]
  );

  const commentModalPost = useMemo(
    () => (commentModalPostId ? posts.find((p) => p.id === commentModalPostId) || null : null),
    [posts, commentModalPostId]
  );

  // Helper: parse relative time string into elapsed minutes for sorting
  const parseCommentTime = (ts: string): number => {
    if (!ts) return 999999;
    const s = ts.toLowerCase().trim();
    if (s.includes('just now') || s.includes('الآن') || s === 'now') return 0;
    const match = s.match(/(\d+)\s*(m|h|d|w|min|hour|day)/);
    if (match) {
      const val = parseInt(match[1], 10);
      const unit = match[2];
      if (unit.startsWith('m')) return val;
      if (unit.startsWith('h')) return val * 60;
      if (unit.startsWith('d')) return val * 1440;
      if (unit.startsWith('w')) return val * 10080;
    }
    return 999999;
  };

  // Helper: Sort comments by Newest, Oldest, or Most Liked
  const getSortedComments = (comments: FeedComment[] = []): FeedComment[] => {
    if (!comments || comments.length <= 1) return comments || [];
    const list = [...comments];

    if (commentSortBy === 'most-liked') {
      return list.sort((a, b) => {
        const aLikes = (a.likesCount || 0) + (a.isLiked ? 1 : 0);
        const bLikes = (b.likesCount || 0) + (b.isLiked ? 1 : 0);
        if (bLikes !== aLikes) {
          return bLikes - aLikes;
        }
        return parseCommentTime(a.timestamp) - parseCommentTime(b.timestamp);
      });
    }

    if (commentSortBy === 'oldest') {
      return list.sort((a, b) => {
        const aTime = parseCommentTime(a.timestamp);
        const bTime = parseCommentTime(b.timestamp);
        if (aTime !== bTime) {
          return bTime - aTime; // Larger time ago = older comment first
        }
        return (a.id || '').localeCompare(b.id || '');
      });
    }

    // Default: 'newest'
    return list.sort((a, b) => {
      const aTime = parseCommentTime(a.timestamp);
      const bTime = parseCommentTime(b.timestamp);
      if (aTime !== bTime) {
        return aTime - bTime; // Smaller time ago = newest comment first
      }
      return (b.id || '').localeCompare(a.id || '');
    });
  };

  // Real-time synchronization with Firestore backend (posts + per-user likes & comments subcollections)
  useEffect(() => {
    const unsub = subscribeToFeedPosts(
      (remotePosts) => {
        if (remotePosts && remotePosts.length > 0) {
          setRawPosts(remotePosts);
        }
      },
      (error) => {
        console.warn('Firestore feed posts subscription note:', error);
      }
    );
    return () => unsub();
  }, []);

  const firestorePostIdsKey = useMemo(
    () =>
      rawPosts
        .filter((p) => p.isFirestoreBacked)
        .map((p) => p.id)
        .sort()
        .join(','),
    [rawPosts]
  );

  useEffect(() => {
    if (!firestorePostIdsKey) return;
    const postIds = firestorePostIdsKey.split(',').filter(Boolean);
    const currentUid = firebaseUser?.uid || null;
    const unsubs: Array<() => void> = [];

    for (const postId of postIds) {
      unsubs.push(
        subscribeToPostLikes(postId, currentUid, (data) => {
          setPostLikesMap((prev) => ({ ...prev, [postId]: data }));
        })
      );
      unsubs.push(
        subscribeToPostComments(postId, (comments) => {
          setPostSubCommentsMap((prev) => ({ ...prev, [postId]: comments }));
        })
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firestorePostIdsKey, firebaseUser?.uid]);

  const activeSubCommentPairsKey = useMemo(() => {
    const pairs: string[] = [];
    const collectIds = (postId: string, list: FeedComment[]) => {
      for (const c of list) {
        if (c.isPersistedSubcollection) {
          pairs.push(`${postId}::${c.id}`);
        }
        if (c.replies && c.replies.length > 0) {
          collectIds(postId, c.replies);
        }
      }
    };

    const targetPosts = [commentModalPost, activePost].filter(
      (p): p is FeedPost => Boolean(p && p.isFirestoreBacked)
    );
    const seenPost = new Set<string>();
    for (const p of targetPosts) {
      if (seenPost.has(p.id)) continue;
      seenPost.add(p.id);
      collectIds(p.id, postSubCommentsMap[p.id] || []);
    }
    for (const postId of Object.keys(postSubCommentsMap)) {
      if (seenPost.has(postId)) continue;
      const first = (postSubCommentsMap[postId] || [])[0];
      if (first && first.isPersistedSubcollection) {
        pairs.push(`${postId}::${first.id}`);
      }
    }
    return Array.from(new Set(pairs)).sort().join(',');
  }, [commentModalPost?.id, activePost?.id, postSubCommentsMap]);

  useEffect(() => {
    if (!activeSubCommentPairsKey) return;
    const pairs = activeSubCommentPairsKey.split(',').filter(Boolean);
    const currentUid = firebaseUser?.uid || null;
    const unsubs: Array<() => void> = [];

    for (const pair of pairs) {
      const [postId, commentId] = pair.split('::');
      if (!postId || !commentId) continue;
      unsubs.push(
        subscribeToCommentLikes(postId, commentId, currentUid, (data) => {
          setCommentLikesMap((prev) => ({ ...prev, [pair]: data }));
        })
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [activeSubCommentPairsKey, firebaseUser?.uid]);

  // Filtered lists
  const filteredClubs =
    selectedClubCategory === 'All'
      ? clubs
      : clubs.filter((c) => c.category === selectedClubCategory);

  const searchedClubs = clubs.filter((c) => {
    const matchesSearch =
      c.nameEn.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.nameAr.includes(searchQuery) ||
      c.descEn.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCat = selectedClubCategory === 'All' || c.category === selectedClubCategory;
    return matchesSearch && matchesCat;
  });

  const joinedClubs = clubs.filter((c) => c.isJoined);
  const createdClubs = clubs.filter((c) => c.isCreatedByMe);

  const filteredNotifs =
    notifTab === 'all'
      ? notifications
      : notifications.filter((n) => n.category === notifTab);

  // Toggle join state
  const handleToggleJoin = (clubId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setClubs((prev) =>
      prev.map((c) => {
        if (c.id === clubId) {
          const next = !c.isJoined;
          if (next) {
            confetti({
              particleCount: 50,
              spread: 60,
              origin: { y: 0.6 },
              colors: ['#D4AF37', '#F3E5AB'],
            });
          }
          const updated = { ...c, isJoined: next };
          if (activeClub && activeClub.id === clubId) {
            setActiveClub(updated);
          }
          return updated;
        }
        return c;
      })
    );
  };

  // Leave club handler after user confirmation
  const handleConfirmLeaveClub = () => {
    if (!activeClub) return;
    const updatedClub = { ...activeClub, isJoined: false };
    setActiveClub(updatedClub);
    setClubs((prev) => prev.map((c) => (c.id === activeClub.id ? updatedClub : c)));
    setIsConfirmLeaveClubOpen(false);
  };

  // Toggle Follow author (client preference)
  const handleToggleFollow = (postId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setRawPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, isFollowed: !p.isFollowed } : p))
    );
  };

  // Toggle translation
  const handleToggleTranslation = (postId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setRawPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, showTranslation: !p.showTranslation } : p))
    );
  };

  // Share post handler using the Web Share API (navigator.share) with clipboard fallback
  const handleSharePost = async (post: FeedPost, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const shareData = {
      title: `${post.productName} by ${post.productBrand} on Zawq`,
      text: `${post.userName}: "${post.reviewTextAr || post.reviewTextEn}"`,
      url: window.location.href,
    };

    if (
      typeof navigator !== 'undefined' &&
      navigator.share &&
      navigator.canShare &&
      navigator.canShare(shareData)
    ) {
      try {
        await navigator.share(shareData);
        setShareToastPostId(post.id);
        setTimeout(() => setShareToastPostId(null), 3000);
        return;
      } catch (err: any) {
        if (err.name === 'AbortError') return;
      }
    }

    // Fallback: Copy to clipboard
    try {
      const copyText = `✨ ${shareData.title}\n"${shareData.text}"\n${shareData.url}`;
      await navigator.clipboard.writeText(copyText);
      setCopiedPostId(post.id);
      setShareToastPostId(post.id);
      setTimeout(() => {
        setCopiedPostId(null);
        setShareToastPostId(null);
      }, 3000);
    } catch (err) {
      console.warn('Share clipboard error:', err);
    }
  };

  const ensureVerifiedSocialActor = (): boolean => {
    if (!isAuthenticated || !firebaseUser) {
      onOpenAuth?.();
      return false;
    }
    if (!isEmailVerified) {
      setFeedActionNotice(
        language === 'ar'
          ? 'يرجى تأكيد بريدكِ الإلكتروني أولاً للمشاركة بالإعجابات والتعليقات والمنشورات.'
          : 'Please verify your email address before liking, commenting, or posting.'
      );
      return false;
    }
    setFeedActionNotice(null);
    return true;
  };

  // Submit inline quick comment from feed card
  const handleInlineCommentSubmit = async (postId: string, e: React.FormEvent) => {
    e.preventDefault();
    const text = (inlineCommentInputs[postId] || '').trim();
    if (!text) return;
    if (!ensureVerifiedSocialActor()) return;

    const targetPost = posts.find((p) => p.id === postId);
    if (!targetPost) return;

    const commentId = `c-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const isPostAuthor = Boolean(targetPost.authorUid && firebaseUser?.uid && targetPost.authorUid === firebaseUser.uid);

    if (targetPost.isFirestoreBacked) {
      setInlineCommentInputs((prev) => ({ ...prev, [postId]: '' }));
      const res = await createFeedCommentInFirestore(postId, {
        id: commentId,
        userName: activeAuthorName,
        userAvatar: activeAuthorAvatar,
        text,
        isAuthor: isPostAuthor,
      });
      if (!res.ok) {
        setFeedActionNotice(res.error || 'Could not post comment.');
        return;
      }
    } else {
      const newComment: FeedComment = {
        id: commentId,
        authorUid: firebaseUser?.uid,
        userName: activeAuthorName,
        userAvatar: activeAuthorAvatar,
        text,
        timestamp: 'Just now',
        isAuthor: isPostAuthor,
        likesCount: 0,
        isLiked: false,
        replies: [],
      };
      setRawPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, comments: [...(p.comments || []), newComment] } : p))
      );
      setInlineCommentInputs((prev) => ({ ...prev, [postId]: '' }));
    }

    confetti({
      particleCount: 25,
      spread: 45,
      origin: { y: 0.8 },
      colors: ['#D4AF37', '#F3E5AB'],
    });
  };

  // Handle toggling like on a post via per-UID subcollection doc (/feed_posts/{postId}/likes/{uid})
  const handleToggleLike = async (post: FeedPost, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!ensureVerifiedSocialActor()) return;

    const nextLiked = !post.isLiked;

    if (post.isFirestoreBacked) {
      const res = await togglePostLikeInFirestore(post.id, nextLiked);
      if (!res.ok) {
        setFeedActionNotice(res.error || 'Could not update like.');
      }
      return;
    }

    const nextCount = nextLiked ? post.likesCount + 1 : Math.max(0, post.likesCount - 1);
    setRawPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, isLiked: nextLiked, likesCount: nextCount } : p))
    );
  };

  // Open dedicated comments modal for a post
  const handleOpenCommentsModal = (post: FeedPost, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setCommentModalPostId(post.id);
    setIsCommentsModalOpen(true);
    setCommentModalInput('');
    setEditingCommentId(null);
    setEditingCommentText('');
  };

  // Start replying to a comment or nested reply in modal
  const handleStartReply = (comment: FeedComment, rootParentId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setReplyingTo({
      commentId: comment.id,
      rootParentId,
      userName: comment.userName,
      textPreview: comment.text.slice(0, 45),
    });
  };

  // Cancel modal reply mode
  const handleCancelReply = () => {
    setReplyingTo(null);
  };

  // Start replying in post detail view
  const handleStartDetailReply = (comment: FeedComment, rootParentId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setDetailReplyingTo({
      commentId: comment.id,
      rootParentId,
      userName: comment.userName,
      textPreview: comment.text.slice(0, 45),
    });
  };

  const handleCancelDetailReply = () => {
    setDetailReplyingTo(null);
  };

  // Toggle collapsing of a comment thread
  const toggleThreadCollapse = (rootCommentId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setCollapsedThreads((prev) => ({
      ...prev,
      [rootCommentId]: !prev[rootCommentId],
    }));
  };

  // Toggle like on an individual comment via /feed_posts/{postId}/comments/{commentId}/likes/{uid}
  const handleToggleCommentLike = async (comment: FeedComment, targetPost?: FeedPost | null) => {
    const post = targetPost || commentModalPost || activePost;
    if (!post) return;
    if (!ensureVerifiedSocialActor()) return;

    const nextLiked = !comment.isLiked;

    if (post.isFirestoreBacked && comment.isPersistedSubcollection) {
      const res = await toggleCommentLikeInFirestore(post.id, comment.id, nextLiked);
      if (!res.ok) {
        setFeedActionNotice(res.error || 'Could not update comment like.');
      }
      return;
    }

    const toggleLikeRecursive = (list: FeedComment[]): FeedComment[] =>
      list.map((c) => {
        if (c.id === comment.id) {
          const count = nextLiked ? (c.likesCount || 0) + 1 : Math.max(0, (c.likesCount || 1) - 1);
          return { ...c, isLiked: nextLiked, likesCount: count };
        }
        if (c.replies && c.replies.length > 0) {
          return { ...c, replies: toggleLikeRecursive(c.replies) };
        }
        return c;
      });

    setRawPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, comments: toggleLikeRecursive(p.comments) } : p))
    );
  };

  // Edit own comment (only for comment owner)
  const handleSaveEditedComment = async (postId: string, commentId: string) => {
    const trimmed = editingCommentText.trim();
    if (!trimmed) return;
    if (!ensureVerifiedSocialActor()) return;

    const res = await updateFeedCommentInFirestore(postId, commentId, trimmed);
    if (!res.ok) {
      setFeedActionNotice(res.error || 'Could not update comment.');
      return;
    }
    setEditingCommentId(null);
    setEditingCommentText('');
  };

  // Delete own comment (only for comment owner)
  const handleDeleteOwnComment = async (postId: string, commentId: string) => {
    if (!ensureVerifiedSocialActor()) return;
    const res = await deleteFeedCommentInFirestore(postId, commentId);
    if (!res.ok) {
      setFeedActionNotice(res.error || 'Could not delete comment.');
    }
  };

  // Delete own post (only for post owner)
  const handleDeleteOwnPost = async (post: FeedPost) => {
    if (!ensureVerifiedSocialActor()) return;
    if (post.authorUid !== firebaseUser?.uid) return;
    if (post.isFirestoreBacked) {
      const res = await deleteFeedPostInFirestore(post.id);
      if (!res.ok) {
        setFeedActionNotice(res.error || 'Could not delete post.');
        return;
      }
    } else {
      setRawPosts((prev) => prev.filter((p) => p.id !== post.id));
    }
    setPostMenuOpenId(null);
  };

  // Submit new text response or direct reply from comments modal
  const handleSubmitModalComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentModalInput.trim() || !commentModalPost) return;
    if (!ensureVerifiedSocialActor()) return;

    setIsSubmittingComment(true);
    const trimmed = commentModalInput.trim();
    const isPostAuthor = Boolean(
      commentModalPost.authorUid && firebaseUser?.uid && commentModalPost.authorUid === firebaseUser.uid
    );
    const commentId = replyingTo
      ? `reply-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
      : `c-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    if (commentModalPost.isFirestoreBacked) {
      const res = await createFeedCommentInFirestore(commentModalPost.id, {
        id: commentId,
        userName: activeAuthorName,
        userAvatar: activeAuthorAvatar,
        text: trimmed,
        isAuthor: isPostAuthor,
        parentId: replyingTo ? replyingTo.commentId : null,
        rootParentId: replyingTo ? replyingTo.rootParentId : null,
        replyToUserName: replyingTo ? replyingTo.userName : null,
      });
      setIsSubmittingComment(false);
      if (!res.ok) {
        setFeedActionNotice(res.error || 'Could not submit comment.');
        return;
      }
      if (replyingTo) {
        setCollapsedThreads((prev) => ({ ...prev, [replyingTo.rootParentId]: false }));
        setReplyingTo(null);
      }
      setCommentModalInput('');
    } else {
      let updatedComments: FeedComment[];
      if (replyingTo) {
        const newReply: FeedComment = {
          id: commentId,
          authorUid: firebaseUser?.uid,
          userName: activeAuthorName,
          userAvatar: activeAuthorAvatar,
          text: trimmed,
          timestamp: 'Just now',
          isAuthor: isPostAuthor,
          parentId: replyingTo.commentId,
          rootParentId: replyingTo.rootParentId,
          replyToUserName: replyingTo.userName,
          likesCount: 0,
          isLiked: false,
          replies: [],
        };
        updatedComments = commentModalPost.comments.map((rootComment) =>
          rootComment.id === replyingTo.rootParentId
            ? { ...rootComment, replies: [...(rootComment.replies || []), newReply] }
            : rootComment
        );
        setCollapsedThreads((prev) => ({ ...prev, [replyingTo.rootParentId]: false }));
        setReplyingTo(null);
      } else {
        const newComment: FeedComment = {
          id: commentId,
          authorUid: firebaseUser?.uid,
          userName: activeAuthorName,
          userAvatar: activeAuthorAvatar,
          text: trimmed,
          timestamp: 'Just now',
          isAuthor: isPostAuthor,
          likesCount: 0,
          isLiked: false,
          replies: [],
        };
        updatedComments = [...commentModalPost.comments, newComment];
      }
      setRawPosts((prev) =>
        prev.map((p) => (p.id === commentModalPost.id ? { ...p, comments: updatedComments } : p))
      );
      setCommentModalInput('');
      setIsSubmittingComment(false);
    }

    confetti({
      particleCount: 30,
      spread: 50,
      origin: { y: 0.7 },
      colors: ['#D4AF37', '#F3E5AB'],
    });
  };

  // Add comment or direct reply to post detail
  const handleAddPostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postDetailCommentInput.trim() || !activePost) return;
    if (!ensureVerifiedSocialActor()) return;

    const trimmed = postDetailCommentInput.trim();
    const isPostAuthor = Boolean(
      activePost.authorUid && firebaseUser?.uid && activePost.authorUid === firebaseUser.uid
    );
    const commentId = detailReplyingTo
      ? `reply-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
      : `c-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    if (activePost.isFirestoreBacked) {
      const res = await createFeedCommentInFirestore(activePost.id, {
        id: commentId,
        userName: activeAuthorName,
        userAvatar: activeAuthorAvatar,
        text: trimmed,
        isAuthor: isPostAuthor,
        parentId: detailReplyingTo ? detailReplyingTo.commentId : null,
        rootParentId: detailReplyingTo ? detailReplyingTo.rootParentId : null,
        replyToUserName: detailReplyingTo ? detailReplyingTo.userName : null,
      });
      if (!res.ok) {
        setFeedActionNotice(res.error || 'Could not submit comment.');
        return;
      }
      if (detailReplyingTo) {
        setCollapsedThreads((prev) => ({ ...prev, [detailReplyingTo.rootParentId]: false }));
        setDetailReplyingTo(null);
      }
      setPostDetailCommentInput('');
      return;
    }

    let updatedComments: FeedComment[];
    if (detailReplyingTo) {
      const newReply: FeedComment = {
        id: commentId,
        authorUid: firebaseUser?.uid,
        userName: activeAuthorName,
        userAvatar: activeAuthorAvatar,
        text: trimmed,
        timestamp: 'Just now',
        isAuthor: isPostAuthor,
        parentId: detailReplyingTo.commentId,
        rootParentId: detailReplyingTo.rootParentId,
        replyToUserName: detailReplyingTo.userName,
        likesCount: 0,
        isLiked: false,
        replies: [],
      };
      updatedComments = activePost.comments.map((rootComment) =>
        rootComment.id === detailReplyingTo.rootParentId
          ? { ...rootComment, replies: [...(rootComment.replies || []), newReply] }
          : rootComment
      );
      setCollapsedThreads((prev) => ({ ...prev, [detailReplyingTo.rootParentId]: false }));
      setDetailReplyingTo(null);
    } else {
      const newComment: FeedComment = {
        id: commentId,
        authorUid: firebaseUser?.uid,
        userName: activeAuthorName,
        userAvatar: activeAuthorAvatar,
        text: trimmed,
        timestamp: 'Just now',
        isAuthor: isPostAuthor,
        likesCount: 0,
        isLiked: false,
        replies: [],
      };
      updatedComments = [...activePost.comments, newComment];
    }

    setRawPosts((prev) =>
      prev.map((p) => (p.id === activePost.id ? { ...p, comments: updatedComments } : p))
    );
    setPostDetailCommentInput('');
  };

  // Create new post handler
  const handleCreateNewPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPostText.trim()) return;
    if (!ensureVerifiedSocialActor()) return;

    const matchedProd =
      findProductByIdOrAlias(products, newPostSelectedProductId) || products[0];

    const newPost: FeedPost = {
      id: `post-${Date.now()}`,
      authorUid: firebaseUser?.uid,
      userName: activeAuthorName,
      userAvatar: activeAuthorAvatar,
      userCity: 'Cairo, Egypt',
      userTag: `${newPostSkinType} Skin`,
      isVerified: Boolean(userProfile.emailVerified),
      timestamp: 'Just now',
      productId: matchedProd.id,
      productName: matchedProd.name,
      productBrand: matchedProd.brand,
      productImage: matchedProd.imageUrl,
      benefitTag: `✦ ${newPostBenefit}`,
      rating: 5.0,
      samplePriceEgp: 0,
      tier: 'favorite',
      reviewTextEn: newPostText,
      reviewTextAr: newPostText,
      usageDuration: newPostDuration,
      reviewerSkinType: newPostSkinType,
      reviewerTasteTags: [newPostSkinType, newPostBenefit],
      acquisitionType: newPostAcquisition,
      isSponsored: newPostIsSponsored,
      likedAspects: newPostLikedAspects.trim() || undefined,
      dislikedAspects: newPostDislikedAspects.trim() || undefined,
      likesCount: 0,
      baseLikesCount: 0,
      isLiked: false,
      isFollowed: false,
      showTranslation: false,
      comments: [],
      isFirestoreBacked: true,
    };

    const res = await syncNewPostToFirestore(newPost);
    if (!res.ok) {
      setFeedActionNotice(res.error || 'Could not publish review to Firestore.');
      return;
    }

    setRawPosts((prev) => [newPost, ...prev]);
    setNewPostText('');
    setNewPostLikedAspects('');
    setNewPostDislikedAspects('');
    setNewPostIsSponsored(false);
    setIsCreatePostOpen(false);
    confetti({
      particleCount: 50,
      spread: 60,
      origin: { y: 0.6 },
      colors: ['#D4AF37', '#F3E5AB'],
    });
  };

  // Open club preview / description
  const handleOpenClub = (club: BeautyClub) => {
    setActiveClub(club);
    setCurrentView('club-preview');
  };

  // Remove product from club shared shelf
  const handleRemoveProductFromShelf = (shelfProductId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updatedShelf = activeClub.shelfProducts.filter((p) => p.id !== shelfProductId);
    const updatedClub = { ...activeClub, shelfProducts: updatedShelf };
    setActiveClub(updatedClub);
    setClubs((prev) => prev.map((c) => (c.id === activeClub.id ? updatedClub : c)));
  };

  // Add to wishlist when clicking bookmark on shared shelf
  const handleBookmarkProduct = (item: ClubShelfProduct, e: React.MouseEvent) => {
    e.stopPropagation();
    // Resolve productId
    const pId = item.productId || item.id;
    onToggleWishlist(pId);
  };

  // Send chat message in club
  const handleSendChatMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clubChatInput.trim() || !activeClub) return;

    const newMsg: ClubChatMessage = {
      id: `msg-${Date.now()}`,
      userName: 'You',
      userAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80',
      isCurrentUser: true,
      text: clubChatInput,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const updatedClub = {
      ...activeClub,
      chatMessages: [...activeClub.chatMessages, newMsg],
    };

    setActiveClub(updatedClub);
    setClubs((prev) => prev.map((c) => (c.id === activeClub.id ? updatedClub : c)));
    setClubChatInput('');
  };

  // Add product to club shelf
  const handleAddProductToClubShelf = (product: Product) => {
    if (!activeClub) return;
    const shelfItem: ClubShelfProduct = {
      id: `cs-${Date.now()}`,
      productId: product.id,
      name: product.name,
      brand: product.brand,
      image: product.imageUrl,
      rating: typeof product.rating === 'number' ? product.rating : null,
      reviewsCount: typeof product.reviewsCount === 'number' ? product.reviewsCount : null,
      category: product.category,
      priceEgp: typeof product.priceEgp === 'number' ? product.priceEgp : null,
    };

    const updated = {
      ...activeClub,
      shelfProducts: [shelfItem, ...activeClub.shelfProducts],
    };

    setActiveClub(updated);
    setClubs((prev) => prev.map((c) => (c.id === activeClub.id ? updated : c)));
    setIsAddProductShelfOpen(false);
  };

  // Create club
  const handleCreateClub = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClubName.trim()) return;

    const newClub: BeautyClub = {
      id: `club-${Date.now()}`,
      nameEn: newClubName,
      nameAr: newClubName,
      category: newClubCategory,
      descEn: newClubDesc || 'A passionate beauty club on Zawq.',
      descAr: newClubDesc || 'نادي جمال متخصص في منصة ذوق.',
      coverImage: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=900&auto=format&fit=crop&q=80',
      avatarImage: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=200&auto=format&fit=crop&q=80',
      membersCount: '1 member',
      isJoined: true,
      isCreatedByMe: true,
      chatMessages: [
        {
          id: `welcome-${Date.now()}`,
          userName: 'Zawq Concierge',
          userAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
          text: 'Welcome to your new club! Invite friends and add your favorite holy-grail products.',
          timestamp: 'Just now',
        },
      ],
      shelfProducts: [],
    };

    setClubs((prev) => [newClub, ...prev]);
    setIsCreateClubOpen(false);
    setNewClubName('');
    setNewClubDesc('');
    setActiveClub(newClub);
    setCurrentView('club-detail');

    confetti({
      particleCount: 70,
      spread: 70,
      origin: { y: 0.5 },
      colors: ['#D4AF37', '#FFFFFF'],
    });
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 py-4 animate-in fade-in duration-300 relative min-h-[85vh]">
      {/* ========================================================
          SCREEN 1: SOCIAL VIEW WITH FRIENDS VS COMMUNITIES TOGGLE
          (INSPIRED BY Zawq_Social_Community_App_togglepng_6cd671c4.png)
         ======================================================== */}
      {currentView === 'discover' && (
        <div className="space-y-4 text-left">
          {/* Top Bar: Serif Title "Social" & Search / Action Icons */}
          <div className="flex items-center justify-between pb-2">
            <div className="flex items-center gap-2">
              <h1 className="font-serif-brand text-2xl sm:text-3xl font-bold text-white tracking-wide">
                Social
              </h1>
              <span className="text-[11px] font-arabic text-[#D4AF37] font-semibold">
                {language === 'ar' ? 'مجتمع ذوق' : 'Community'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (socialToggle === 'communities') {
                    setCurrentView('search');
                  } else {
                    setIsFeedSearchOpen(!isFeedSearchOpen);
                  }
                }}
                className="p-2 rounded-xl text-slate-300 hover:text-[#D4AF37] hover:bg-slate-900 transition-all cursor-pointer"
                title="Search"
              >
                <Search className="w-5 h-5" />
              </button>

              <button
                onClick={() => setCurrentView('notifications')}
                className="relative p-2 rounded-xl text-slate-300 hover:text-[#D4AF37] hover:bg-slate-900 transition-all cursor-pointer"
                title="Notifications"
              >
                <Bell className="w-5 h-5" />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D4AF37]" />
              </button>

              <button
                onClick={() => setCurrentView('my-clubs')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#090E20] border border-slate-800 text-xs font-bold text-slate-300 hover:text-[#D4AF37] hover:border-[#D4AF37]/50 transition-all cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span className="hidden xs:inline">{language === 'ar' ? 'نواديي' : 'My Clubs'}</span>
              </button>
            </div>
          </div>

          {/* Primary Segmented Toggle: [ Friends ]   [ Communities ] */}
          <div className="flex items-center p-1 rounded-full bg-[#080E21] border border-slate-800/90 shadow-inner max-w-md mx-auto">
            <button
              onClick={() => setSocialToggle('friends')}
              className={`flex-1 py-2 px-5 text-xs sm:text-sm font-bold rounded-full transition-all cursor-pointer text-center ${
                socialToggle === 'friends'
                  ? 'bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 shadow-md font-extrabold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {language === 'ar' ? 'الأصدقاء' : 'Friends'}
            </button>
            <button
              onClick={() => setSocialToggle('communities')}
              className={`flex-1 py-2 px-5 text-xs sm:text-sm font-bold rounded-full transition-all cursor-pointer text-center ${
                socialToggle === 'communities'
                  ? 'bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 shadow-md font-extrabold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {language === 'ar' ? 'المجتمعات' : 'Communities'}
            </button>
          </div>

          {/* Web Share / Clipboard Toast Notification */}
          {shareToastPostId && (
            <div className="p-2.5 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/70 text-[#D4AF37] text-xs font-bold text-center animate-in fade-in flex items-center justify-center gap-2">
              <Share2 className="w-4 h-4" />
              <span>
                {language === 'ar'
                  ? 'تمت مشاركة المنشور / نسخ الرابط بنجاح! 🔗'
                  : 'Post shared / link copied successfully! 🔗'}
              </span>
            </div>
          )}

          {/* Email Verification / Action Notice Banner */}
          {feedActionNotice && (
            <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{feedActionNotice}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isAuthenticated && !isEmailVerified && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await resendVerificationEmail();
                      setFeedActionNotice(
                        res.ok
                          ? 'Verification email sent. Check your inbox and reload.'
                          : res.error || 'Could not resend verification email.'
                      );
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold text-[11px] cursor-pointer"
                  >
                    {language === 'ar' ? 'إعادة إرسال' : 'Resend'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFeedActionNotice(null)}
                  className="p-1 text-amber-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* ========================================================
              TAB A: FRIENDS SOCIAL FEED (MATCHING LEFT TOGGLE SCREEN)
             ======================================================== */}
          {socialToggle === 'friends' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {/* Sub-tabs: For You | Similar Taste (Beauty Twin) | Following */}
              <div className={`flex items-center justify-between border-b px-2 pt-1 pb-2 gap-3 ${isDark ? 'border-slate-800/80' : 'border-[#E5E5DF]'}`}>
                <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
                  <button
                    onClick={() => setFeedFilterTab('for-you')}
                    className={`relative text-xs sm:text-sm font-bold transition-all cursor-pointer pb-1 whitespace-nowrap ${
                      feedFilterTab === 'for-you'
                        ? isDark ? 'text-white' : 'text-[#0A1128]'
                        : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-black'
                    }`}
                  >
                    {language === 'ar' ? 'لكِ أنتِ' : 'For You'}
                    {feedFilterTab === 'for-you' && (
                      <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37] rounded-full shadow-sm" />
                    )}
                  </button>

                  <button
                    onClick={() => setFeedFilterTab('twins')}
                    className={`relative text-xs sm:text-sm font-bold transition-all cursor-pointer pb-1 whitespace-nowrap ${
                      feedFilterTab === 'twins'
                        ? isDark ? 'text-white' : 'text-[#0A1128]'
                        : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-black'
                    }`}
                  >
                    {language === 'ar' ? 'توأم الذوق' : 'Similar Taste'}
                    {feedFilterTab === 'twins' && (
                      <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37] rounded-full shadow-sm" />
                    )}
                  </button>

                  <button
                    onClick={() => setFeedFilterTab('following')}
                    className={`relative text-xs sm:text-sm font-bold transition-all cursor-pointer pb-1 whitespace-nowrap ${
                      feedFilterTab === 'following'
                        ? isDark ? 'text-white' : 'text-[#0A1128]'
                        : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-black'
                    }`}
                  >
                    {language === 'ar' ? 'المتابعون' : 'Following'}
                    {feedFilterTab === 'following' && (
                      <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37] rounded-full shadow-sm" />
                    )}
                  </button>
                </div>

                {onOpenEducation && (
                  <button
                    type="button"
                    onClick={onOpenEducation}
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 ${
                      isDark
                        ? 'bg-[#0E162E] border-slate-700 text-[#D4AF37] hover:border-[#D4AF37]'
                        : 'bg-white border-[#E5E5DF] text-[#8C6D1F] hover:border-[#8C6D1F]'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'الدليل العلمي' : 'Beauty Guide'}</span>
                  </button>
                )}
              </div>

              {/* Horizontal Stories / Friends Avatar Row */}
              <div className="flex items-center gap-3 overflow-x-auto no-scrollbar py-1">
                {/* + Add Post Story Circle */}
                <div
                  onClick={() => setIsCreatePostOpen(true)}
                  className="flex flex-col items-center gap-1 shrink-0 cursor-pointer group"
                >
                  <div className="w-13 h-13 rounded-full border-2 border-dashed border-[#D4AF37] bg-[#0E1736] group-hover:bg-[#D4AF37]/15 flex items-center justify-center text-[#D4AF37] transition-all">
                    <Plus className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <span className="text-[10px] font-bold text-slate-300 group-hover:text-[#D4AF37] font-arabic">
                    {language === 'ar' ? '+ إضافة' : '+ Add'}
                  </span>
                </div>

                {/* Friend Story Avatars */}
                {[
                  {
                    id: 'mona',
                    name: 'Mona Ahmed',
                    nameAr: 'منى أحمد',
                    avatar:
                      'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
                  },
                  {
                    id: 'sama',
                    name: 'Sama',
                    nameAr: 'سما',
                    avatar:
                      'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=120&auto=format&fit=crop&q=80',
                  },
                  {
                    id: 'nour',
                    name: 'Nour',
                    nameAr: 'نور',
                    avatar:
                      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
                  },
                  {
                    id: 'heba',
                    name: 'Heba',
                    nameAr: 'هبة',
                    avatar:
                      'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80',
                  },
                  {
                    id: 'rana',
                    name: 'Rana Salah',
                    nameAr: 'رنا صلاح',
                    avatar:
                      'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80',
                  },
                ].map((friend) => (
                  <div
                    key={friend.id}
                    onClick={() => {
                      setActiveStoryUser(activeStoryUser === friend.id ? null : friend.id);
                    }}
                    className="flex flex-col items-center gap-1 shrink-0 cursor-pointer group"
                  >
                    <div
                      className={`relative p-0.5 rounded-full transition-all ${
                        activeStoryUser === friend.id
                          ? 'ring-2 ring-[#D4AF37] scale-105'
                          : 'border-2 border-[#D4AF37]/60 group-hover:border-[#D4AF37]'
                      }`}
                    >
                      <img
                        src={friend.avatar}
                        alt={friend.name}
                        className="w-12 h-12 rounded-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-[#0B1226]" />
                    </div>
                    <span className="text-[10px] font-medium text-slate-300 font-arabic truncate max-w-[60px]">
                      {language === 'ar' ? friend.nameAr : friend.name}
                    </span>
                  </div>
                ))}
              </div>

              {/* Feed Search Bar if opened */}
              {isFeedSearchOpen && (
                <div className="relative animate-in fade-in duration-150">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoFocus
                    value={feedSearchQuery}
                    onChange={(e) => setFeedSearchQuery(e.target.value)}
                    placeholder="Search reviews, ingredients, or creators..."
                    className="w-full py-2.5 pl-10 pr-4 bg-[#0B1226] border border-[#D4AF37]/50 rounded-2xl text-xs text-white placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
              )}

              {/* Posts Feed matching left screen of toggle screenshot */}
              <div className="space-y-4">
                {posts
                  .filter((p) => {
                    if (moderationState.hiddenIds.includes(p.id)) return false;
                    if (feedFilterTab === 'following') return p.isFollowed;
                    if (feedFilterTab === 'twins') {
                      return Boolean(computeBeautyTwinScore(p, tasteDna, products, userRanks));
                    }
                    if (activeStoryUser) {
                      return p.userName.toLowerCase().includes(activeStoryUser.toLowerCase());
                    }
                    if (feedSearchQuery.trim()) {
                      const q = feedSearchQuery.toLowerCase();
                      return (
                        p.productName.toLowerCase().includes(q) ||
                        p.productBrand.toLowerCase().includes(q) ||
                        p.reviewTextEn.toLowerCase().includes(q) ||
                        p.userName.toLowerCase().includes(q)
                      );
                    }
                    return true;
                  })
                  .map((post) => {
                    const isWishlisted = findRankByIdOrAlias(userRanks, post.productId) === 'wishlist';
                    const commentsCount = countAllComments(post.comments);
                    const firstComment = post.comments && post.comments.length > 0 ? post.comments[0] : null;
                    const twinMatch = computeBeautyTwinScore(post, tasteDna, products, userRanks);

                    return (
                      <div
                        key={post.id}
                        className={`rounded-3xl border p-4 sm:p-5 shadow-2xl space-y-3.5 relative overflow-hidden ${
                          isDark ? 'border-slate-800/90 bg-[#070D1E] text-white' : 'border-[#E5E5DF] bg-white text-[#0A1128]'
                        }`}
                      >
                        {/* Post Header: Avatar, Name, Role, Follow button, Moderation Menu */}
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="relative">
                              <img
                                src={post.userAvatar}
                                alt={post.userName}
                                className="w-10 h-10 rounded-full object-cover border-2 border-[#D4AF37]"
                                referrerPolicy="no-referrer"
                              />
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h4 className="text-sm font-bold hover:text-[#D4AF37] cursor-pointer transition-colors">
                                  {post.userName}
                                </h4>
                                {post.isVerified && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#D4AF37] fill-[#D4AF37]/20" />
                                )}
                                {twinMatch && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 font-bold">
                                    {twinMatch.score}% {language === 'ar' ? twinMatch.labelAr : twinMatch.labelEn}
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-400">
                                {post.timestamp} · {post.userTag || 'Skincare Enthusiast'}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 relative">
                            <button
                              onClick={(e) => handleToggleFollow(post.id, e)}
                              className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                                post.isFollowed
                                  ? 'bg-slate-800 text-[#D4AF37] border border-[#D4AF37]/50'
                                  : 'border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950'
                              }`}
                            >
                              {post.isFollowed ? 'Following ✓' : 'Follow'}
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPostMenuOpenId((prev) => (prev === post.id ? null : post.id));
                              }}
                              aria-label="Post moderation menu"
                              className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                                isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-black'
                              }`}
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {postMenuOpenId === post.id && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className={`absolute right-0 top-9 z-30 w-44 rounded-xl border shadow-xl p-1 text-xs ${
                                  isDark ? 'bg-[#10192d] border-slate-700 text-slate-200' : 'bg-white border-[#E5E5DF] text-[#0A1128]'
                                }`}
                              >
                                {firebaseUser && post.authorUid === firebaseUser.uid && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteOwnPost(post)}
                                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>{language === 'ar' ? 'حذف منشوري' : 'Delete my post'}</span>
                                  </button>
                                )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModerationState(hidePostLocally(post.id, activeScope));
                                      setPostMenuOpenId(null);
                                    }}
                                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left cursor-pointer ${
                                      isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                                    }`}
                                  >
                                    <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{language === 'ar' ? 'إخفاء المنشور' : 'Hide post'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModerationState(reportPostLocally(post.id, 'inappropriate_or_untrusted', activeScope));
                                      setPostMenuOpenId(null);
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                  >
                                  <Flag className="w-3.5 h-3.5" />
                                  <span>{language === 'ar' ? 'إبلاغ عن المحتوى' : 'Report content'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Product Kicker Line matching screenshot: ↳ {Product Name} */}
                        <div
                          onClick={() => {
                            const matched = findProductByIdOrAlias(products, post.productId) || products[0];
                            onOpenProductDetail(matched);
                          }}
                          className={`flex items-center gap-1.5 text-xs font-semibold hover:text-[#D4AF37] transition-colors cursor-pointer ${
                            isDark ? 'text-slate-300' : 'text-slate-700'
                          }`}
                        >
                          <span className="text-[#D4AF37]">↳</span>
                          <span>{post.productBrand} {post.productName}</span>
                        </div>

                        {/* Structured Trust Badges: Usage Duration, Skin Type, Acquisition & Sponsorship */}
                        {(post.usageDuration || post.reviewerSkinType || post.acquisitionType || post.isSponsored) && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            {post.reviewerSkinType && (
                              <span className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-400 border border-sky-500/20 font-medium">
                                {post.reviewerSkinType} Skin
                              </span>
                            )}
                            {post.usageDuration && (
                              <span className="px-2 py-0.5 rounded-md bg-[#D4AF37]/10 text-[#D4AF37] border border-[#D4AF37]/25 font-medium">
                                Used: {post.usageDuration}
                              </span>
                            )}
                            {post.acquisitionType && (
                              <span className={`px-2 py-0.5 rounded-md border font-medium ${
                                isDark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-[#F5F5F0] border-[#E5E5DF] text-slate-700'
                              }`}>
                                {post.acquisitionType === 'sample'
                                  ? 'Mini / Travel Size'
                                  : post.acquisitionType === 'gifted'
                                  ? 'Gifted'
                                  : 'Self-Purchased'}
                              </span>
                            )}
                            {post.isSponsored && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-500 border border-amber-500/30 font-bold">
                                Sponsored / PR
                              </span>
                            )}
                          </div>
                        )}

                        {/* Review Text Quote (Arabic or English) */}
                        <div>
                          <p className={`text-xs sm:text-sm font-arabic leading-relaxed ${isDark ? 'text-slate-100' : 'text-[#0A1128]'}`}>
                            {post.reviewTextAr || post.reviewTextEn}
                          </p>
                          {(post.likedAspects || post.dislikedAspects) && (
                            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] font-arabic">
                              {post.likedAspects && (
                                <div className="text-emerald-500">+ {post.likedAspects}</div>
                              )}
                              {post.dislikedAspects && (
                                <div className="text-rose-400">− {post.dislikedAspects}</div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Main Center Product Presentation Showcase */}
                        <div
                          onClick={() => {
                            const matched = findProductByIdOrAlias(products, post.productId) || products[0];
                            onOpenProductDetail(matched);
                          }}
                          className="relative rounded-2xl overflow-hidden border border-slate-800 bg-[#0B1226] group cursor-pointer hover:border-[#D4AF37]/50 transition-all"
                        >
                          <div className="w-full h-48 sm:h-56 bg-gradient-to-b from-white/5 via-transparent to-transparent flex items-center justify-center p-4">
                            <img
                              src={post.productImage}
                              alt={post.productName}
                              className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-300"
                              referrerPolicy="no-referrer"
                            />
                          </div>

                          {/* Dermatologist Expert Tip pulse icon on product card */}
                          <div className="absolute top-3 left-3 z-20">
                            {(() => {
                              const matched = findProductByIdOrAlias(products, post.productId) || products[0];
                              return (
                                <ExpertTipPulse
                                  product={matched}
                                  language={language}
                                  theme={theme}
                                  size="sm"
                                />
                              );
                            })()}
                          </div>

                          {typeof post.rating === 'number' && post.rating > 0 && (
                            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-slate-950/80 backdrop-blur-md text-[#D4AF37] text-xs font-bold border border-slate-700/60 flex items-center gap-1">
                              <span>★</span>
                              <span>{post.rating.toFixed(1)}</span>
                            </div>
                          )}
                        </div>

                        {/* Category & Ingredient Chips */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-300 text-[11px] font-medium">
                            Skincare
                          </span>
                          <span className="px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-300 text-[11px] font-medium">
                            {post.productBrand}
                          </span>
                          <span className="px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-300 text-[11px] font-medium">
                            {post.benefitTag ? post.benefitTag.replace('✦ ', '') : 'Niacinamide'}
                          </span>
                        </div>

                        {/* Action Row: Heart, Comment, Share (Web Share API), Wishlist Bookmark, Compare */}
                        <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                          <div className="flex items-center gap-5">
                            {/* Like Heart */}
                            <button
                              onClick={(e) => handleToggleLike(post, e)}
                              className={`flex items-center gap-1.5 text-xs font-semibold transition-all cursor-pointer ${
                                post.isLiked ? 'text-rose-500 font-bold' : 'text-slate-400 hover:text-rose-400'
                              }`}
                              title={post.isLiked ? 'Unlike' : 'Like'}
                            >
                              <Heart
                                className={`w-4 h-4 transition-transform ${
                                  post.isLiked
                                    ? 'fill-rose-500 text-rose-500 scale-110 drop-shadow-[0_0_8px_rgba(244,63,94,0.4)]'
                                    : 'text-slate-400'
                                }`}
                              />
                              <span className="font-mono tabular-nums">{post.likesCount}</span>
                            </button>

                            {/* Comment Bubble (opens comments modal with nested threading & sort) */}
                            <button
                              onClick={(e) => handleOpenCommentsModal(post, e)}
                              className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-[#D4AF37] transition-all cursor-pointer"
                              title="Comments"
                            >
                              <MessageCircle className="w-4 h-4" />
                              <span className="font-mono tabular-nums">{commentsCount}</span>
                            </button>

                            {/* Share button with Web Share API (navigator.share) */}
                            <button
                              onClick={(e) => handleSharePost(post, e)}
                              className="text-slate-400 hover:text-[#D4AF37] transition-all cursor-pointer p-1"
                              title="Share review via Web Share API"
                            >
                              <Share2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            {/* Compare Button */}
                            {onToggleCompare && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const matched = findProductByIdOrAlias(products, post.productId) || products[0];
                                  onToggleCompare(matched, e);
                                }}
                                className={`px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer border ${
                                  isProductIdInListOrAlias(comparingProductIds, post.productId)
                                    ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37] font-bold shadow-md'
                                    : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:text-[#D4AF37] hover:border-[#D4AF37]/50'
                                }`}
                                title="Compare this product with another"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                                <span className="font-arabic">{language === 'ar' ? 'مقارنة' : 'Compare'}</span>
                              </button>
                            )}

                            {/* Wishlist Bookmark Button: adds product to user's wishlist */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleWishlist(post.productId);
                              }}
                              className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                                isWishlisted
                                  ? 'text-[#D4AF37]'
                                  : 'text-slate-400 hover:text-[#D4AF37]'
                              }`}
                              title={isWishlisted ? 'Saved to Wishlist' : 'Add to Wishlist'}
                            >
                              <Bookmark
                                className={`w-4 h-4 ${isWishlisted ? 'fill-[#D4AF37] text-[#D4AF37]' : ''}`}
                              />
                            </button>
                          </div>
                        </div>

                        {/* Inline Comment Preview (matching the screenshot) */}
                        <div
                          onClick={(e) => handleOpenCommentsModal(post, e)}
                          className="p-3 rounded-2xl bg-[#0B1226] border border-slate-800/90 hover:border-slate-700 transition-all cursor-pointer flex items-start gap-2.5"
                        >
                          <img
                            src={
                              firstComment?.userAvatar ||
                              'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&auto=format&fit=crop&q=80'
                            }
                            alt=""
                            className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-700"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-white">
                                {firstComment?.userName || 'Rana Salah'}
                              </span>
                              <span className="text-[10px] text-slate-500 font-mono">
                                {firstComment?.timestamp || '3h ago'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-300 font-arabic mt-0.5 line-clamp-2">
                              "{firstComment?.text || 'ممتاز! أنا كمان استخدمته ونتيجته حلوة جدا بخصوص الحبوب.'}"
                            </p>
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1 font-mono shrink-0 pt-0.5">
                            <span>{firstComment?.likesCount || 5}</span>
                            <Heart className="w-3 h-3 text-slate-400" />
                          </div>
                        </div>

                        {/* Bottom Inline Comment Bar with Paperclip & Gold Send Button */}
                        <form
                          onSubmit={(e) => handleInlineCommentSubmit(post.id, e)}
                          className="flex items-center gap-2 pt-1"
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenCommentsModal(post)}
                            className="p-2 text-slate-400 hover:text-white transition-colors"
                            title="Attach"
                          >
                            <Paperclip className="w-4 h-4" />
                          </button>

                          <input
                            type="text"
                            value={inlineCommentInputs[post.id] || ''}
                            onChange={(e) =>
                              setInlineCommentInputs((prev) => ({
                                ...prev,
                                [post.id]: e.target.value,
                              }))
                            }
                            placeholder={language === 'ar' ? 'أضيفي تعليقاً...' : 'Add a comment...'}
                            className="flex-1 py-2 px-3 bg-[#0B1226] border border-slate-800 rounded-full text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
                          />

                          <button
                            type="submit"
                            className="w-8 h-8 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 flex items-center justify-center font-bold hover:brightness-105 active:scale-95 transition-all shadow-md shrink-0 cursor-pointer"
                            title="Send"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      </div>
                    );
                  })}
              </div>

              {/* Floating Gold Plus Action Button */}
              <div className="fixed bottom-20 md:bottom-8 right-6 z-30">
                <button
                  onClick={() => {
                    if (!ensureVerifiedSocialActor()) return;
                    setIsCreatePostOpen(true);
                  }}
                  className="w-14 h-14 rounded-full bg-gradient-to-tr from-[#D4AF37] via-[#E2C366] to-[#D4AF37] text-slate-950 flex items-center justify-center shadow-2xl shadow-[#D4AF37]/40 hover:scale-105 active:scale-95 transition-all cursor-pointer font-bold"
                  title="Add New Post"
                >
                  <Plus className="w-6 h-6 stroke-[3]" />
                </button>
              </div>
            </div>
          )}

          {/* ========================================================
              TAB B: DISCOVER COMMUNITIES (MATCHING RIGHT TOGGLE SCREEN)
             ======================================================== */}
          {socialToggle === 'communities' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {/* Search Bar with Filter Icon */}
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    language === 'ar' ? 'ابحثي عن المجتمعات...' : 'Search for communities...'
                  }
                  className="w-full py-2.5 pl-10 pr-10 bg-[#070D1E] border border-slate-800 rounded-2xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  onClick={() => setCurrentView('search')}
                  className="absolute right-3 p-1 text-slate-400 hover:text-white"
                  title="Filters"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              </div>

              {/* Category Chips: All | Skincare | Perfume | Makeup | Body */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {['All', 'Skincare', 'Perfume', 'Makeup', 'Body'].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedClubCategory(cat)}
                    className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                      selectedClubCategory === cat
                        ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-md'
                        : 'bg-[#0E1736] text-slate-300 border border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {cat === 'All'
                      ? language === 'ar'
                        ? 'الكل'
                        : 'All'
                      : cat === 'Skincare'
                      ? language === 'ar'
                        ? 'العناية بالبشرة'
                        : 'Skincare'
                      : cat === 'Perfume'
                      ? language === 'ar'
                        ? 'العطور'
                        : 'Perfume'
                      : cat === 'Makeup'
                      ? language === 'ar'
                        ? 'المكياج'
                        : 'Makeup'
                      : language === 'ar'
                      ? 'الجسم'
                      : 'Body'}
                  </button>
                ))}
              </div>

              {/* Section Header: Discover Communities with "See all" */}
              <div className="flex items-center justify-between pt-1">
                <h3 className="text-base sm:text-lg font-bold text-white font-arabic">
                  {language === 'ar' ? 'استكشفي المجتمعات' : 'Discover Communities'}
                </h3>
                <button
                  onClick={() => setSelectedClubCategory('All')}
                  className="text-xs text-[#D4AF37] hover:underline cursor-pointer font-arabic"
                >
                  {language === 'ar' ? 'عرض الكل' : 'See all'}
                </button>
              </div>

              {/* Vertically Stacked Community Cards matching right screen of toggle screenshot */}
              <div className="space-y-3">
                {searchedClubs.map((club) => (
                  <div
                    key={club.id}
                    onClick={() => handleOpenClub(club)}
                    className="group rounded-3xl border border-slate-800 bg-[#070D1E] p-3.5 sm:p-4 hover:border-[#D4AF37]/60 transition-all cursor-pointer flex items-center justify-between gap-3 shadow-xl"
                  >
                    {/* Left: Square Cover Photo */}
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="relative w-18 h-18 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 shrink-0">
                        <img
                          src={club.coverImage}
                          alt={club.nameEn}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          referrerPolicy="no-referrer"
                        />
                      </div>

                      {/* Middle: Name, Members & Category, Description */}
                      <div className="min-w-0">
                        <h4 className="text-sm sm:text-base font-bold text-white font-arabic truncate group-hover:text-[#D4AF37] transition-colors">
                          {language === 'ar' ? club.nameAr : club.nameEn}
                        </h4>
                        <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 font-mono">
                          <Users className="w-3 h-3 text-slate-400" />
                          <span>{club.membersCount}</span>
                          <span>•</span>
                          <span>{club.category}</span>
                        </p>
                        <p className="text-xs text-slate-400 font-arabic mt-1 line-clamp-2 leading-relaxed">
                          {language === 'ar' ? club.descAr : club.descEn}
                        </p>
                      </div>
                    </div>

                    {/* Right: Gold Join / View Button */}
                    <div className="shrink-0 pl-1">
                      <button
                        onClick={(e) => handleToggleJoin(club.id, e)}
                        className={`px-4 sm:px-5 py-1.5 sm:py-2 rounded-full text-xs font-bold transition-all cursor-pointer shadow-md ${
                          club.isJoined
                            ? 'bg-slate-800 text-[#D4AF37] border border-[#D4AF37]/50 hover:bg-slate-700'
                            : 'bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 hover:brightness-105 active:scale-95'
                        }`}
                      >
                        {club.isJoined
                          ? language === 'ar'
                            ? 'أنتِ عضوة ✓'
                            : 'Joined ✓'
                          : language === 'ar'
                          ? 'انضمي'
                          : 'Join'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Floating Gold Plus Action Button: Create Club */}
              <div className="fixed bottom-20 md:bottom-8 right-6 z-30">
                <button
                  onClick={() => setIsCreateClubOpen(true)}
                  className="w-14 h-14 rounded-full bg-gradient-to-tr from-[#D4AF37] via-[#E2C366] to-[#D4AF37] text-slate-950 flex items-center justify-center shadow-2xl shadow-[#D4AF37]/40 hover:scale-105 active:scale-95 transition-all cursor-pointer font-bold"
                  title="Create Club"
                >
                  <Plus className="w-6 h-6 stroke-[3]" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          SCREEN 4: GROUP DESCRIPTION BEFORE JOINING (SHOWCASE SCREEN 4)
         ======================================================== */}
      {currentView === 'club-preview' && (
        <div className="space-y-5 animate-in fade-in duration-200 text-left">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <button
              onClick={() => setCurrentView('discover')}
              className="p-2 rounded-xl bg-[#090E20] border border-slate-800 text-white hover:text-[#D4AF37] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h3 className="font-bold text-sm text-white font-arabic">
              {language === 'ar' ? 'عن النادي قبل الانضمام' : 'Club Details'}
            </h3>
            <div className="w-8" />
          </div>

          {/* Cover Hero & Avatar Badge */}
          <div className="relative rounded-3xl overflow-hidden border border-[#D4AF37]/40 bg-slate-950">
            <div className="relative w-full h-44 sm:h-52">
              <img
                src={activeClub.coverImage}
                alt={activeClub.nameEn}
                className="w-full h-full object-cover filter brightness-70"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
            </div>

            <div className="p-5 relative -mt-12 z-10 flex flex-col items-center text-center">
              {/* Club Avatar Badge */}
              <div className="w-20 h-20 rounded-full border-4 border-slate-950 bg-slate-900 overflow-hidden shadow-2xl mb-3">
                <img
                  src={activeClub.avatarImage}
                  alt={activeClub.nameEn}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>

              <h3 className="text-xl sm:text-2xl font-bold font-serif-brand text-white flex items-center gap-1.5 font-arabic">
                <span>{language === 'ar' ? activeClub.nameAr : activeClub.nameEn}</span>
                <CheckCircle2 className="w-4 h-4 text-[#D4AF37] fill-[#D4AF37]/20" />
              </h3>

              <div className="flex items-center gap-2 text-xs text-slate-300 font-mono mt-1">
                <span>{activeClub.membersCount}</span>
                <span>•</span>
                <span className="text-[#D4AF37]">Public Club</span>
              </div>

              {/* Group Description Paragraph */}
              <p className="text-xs sm:text-sm text-slate-300 font-arabic max-w-lg mt-3 leading-relaxed">
                {language === 'ar' ? activeClub.descAr : activeClub.descEn}
              </p>

              {/* Member Avatars Row */}
              <div className="flex -space-x-2 overflow-hidden items-center mt-3">
                <img
                  className="inline-block h-8 w-8 rounded-full ring-2 ring-slate-950"
                  src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=80&auto=format&fit=crop&q=80"
                  alt=""
                />
                <img
                  className="inline-block h-8 w-8 rounded-full ring-2 ring-slate-950"
                  src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=80&auto=format&fit=crop&q=80"
                  alt=""
                />
                <img
                  className="inline-block h-8 w-8 rounded-full ring-2 ring-slate-950"
                  src="https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=80&auto=format&fit=crop&q=80"
                  alt=""
                />
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-white ring-2 ring-slate-950">
                  +4.7K
                </span>
              </div>

              {/* 3 Action Features */}
              <div className="grid grid-cols-3 gap-2 w-full max-w-md mt-5">
                <div className="p-2.5 rounded-2xl bg-[#0E1736] border border-slate-800 text-center">
                  <MessageCircle className="w-4 h-4 text-[#D4AF37] mx-auto mb-1" />
                  <span className="text-[10px] font-bold text-slate-200 block">Share Reviews</span>
                </div>
                <div className="p-2.5 rounded-2xl bg-[#0E1736] border border-slate-800 text-center">
                  <Star className="w-4 h-4 text-[#D4AF37] mx-auto mb-1" />
                  <span className="text-[10px] font-bold text-slate-200 block">Get Recommendations</span>
                </div>
                <div className="p-2.5 rounded-2xl bg-[#0E1736] border border-slate-800 text-center">
                  <Sparkles className="w-4 h-4 text-[#D4AF37] mx-auto mb-1" />
                  <span className="text-[10px] font-bold text-slate-200 block">Discover New Scents</span>
                </div>
              </div>
            </div>
          </div>

          {/* Club Rules Section */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B1226] p-5">
            <h4 className="text-sm font-bold text-white font-arabic mb-3 flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#D4AF37]" />
              <span>{language === 'ar' ? 'قوانين وإرشادات النادي' : 'Club Rules'}</span>
            </h4>
            <div className="space-y-2 text-xs text-slate-300 font-arabic">
              <p className="flex items-center gap-2">
                <span className="text-[#D4AF37] font-bold">1.</span>
                <span>Be respectful and kind to all beauty enthusiasts.</span>
              </p>
              <p className="flex items-center gap-2">
                <span className="text-[#D4AF37] font-bold">2.</span>
                <span>No spam, fake product promotions, or affiliate spam.</span>
              </p>
              <p className="flex items-center gap-2">
                <span className="text-[#D4AF37] font-bold">3.</span>
                <span>Keep discussions relevant to the club theme.</span>
              </p>
              <p className="flex items-center gap-2">
                <span className="text-[#D4AF37] font-bold">4.</span>
                <span>Share real experiences and honest product reviews only.</span>
              </p>
            </div>
          </div>

          {/* Membership Actions based on user's membership status */}
          <div className="pt-2">
            {!activeClub.isJoined ? (
              /* If NOT a member: Gold 'Join Club' button */
              <button
                onClick={() => handleToggleJoin(activeClub.id)}
                className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#D4AF37] via-[#E2C366] to-[#C79448] text-slate-950 font-bold text-sm shadow-xl shadow-[#D4AF37]/30 hover:brightness-110 active:scale-95 transition-all cursor-pointer font-arabic flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4 text-slate-950 fill-current" />
                <span>{language === 'ar' ? 'الانضمام للنادي (مجاناً)' : 'Join Club'}</span>
              </button>
            ) : (
              /* If ALREADY a member: 'Leave Club' button (Red/Outlined) + 'Enter Club Chat' button */
              <div className="space-y-2.5">
                <button
                  onClick={() => setCurrentView('club-detail')}
                  className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#D4AF37] via-[#E2C366] to-[#C79448] text-slate-950 font-bold text-sm shadow-xl shadow-[#D4AF37]/25 hover:brightness-110 active:scale-95 transition-all cursor-pointer font-arabic flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4 text-slate-950 fill-current" />
                  <span>{language === 'ar' ? 'دخول محادثات النادي' : 'Enter Club Chat'}</span>
                </button>

                <button
                  onClick={() => setIsConfirmLeaveClubOpen(true)}
                  className="w-full py-3 rounded-full border-2 border-rose-500/80 text-rose-400 hover:bg-rose-950/40 hover:border-rose-400 font-bold text-xs sm:text-sm transition-all cursor-pointer font-arabic flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4 text-rose-400" />
                  <span>{language === 'ar' ? 'مغادرة النادي' : 'Leave Club'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Leave Club Confirmation Dialog */}
          {isConfirmLeaveClubOpen && (
            <div
              onClick={() => setIsConfirmLeaveClubOpen(false)}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-sm rounded-3xl border border-rose-500/40 bg-[#070D1E] p-6 shadow-2xl text-center space-y-4"
              >
                <div className="w-12 h-12 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center mx-auto shadow-lg shadow-rose-950/50">
                  <LogOut className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white font-arabic">
                    {language === 'ar' ? 'هل أنتِ متأكدة من رغبتكِ في مغادرة النادي؟' : 'Are you sure you want to leave this club?'}
                  </h4>
                  <p className="text-xs text-slate-400 font-arabic mt-1.5 leading-relaxed">
                    {language === 'ar'
                      ? 'ستفقدين إمكانية الوصول إلى المحادثات الجماعية والرف المشترك وتوصيات الأعضاء.'
                      : 'You will lose access to member discussions, the shared shelf, and live recommendations.'}
                  </p>
                </div>
                <div className="flex items-center gap-3 pt-2">
                  <button
                    onClick={() => setIsConfirmLeaveClubOpen(false)}
                    className="flex-1 py-2.5 rounded-full bg-slate-800 text-slate-300 font-bold text-xs hover:bg-slate-700 transition-all cursor-pointer font-arabic"
                  >
                    {language === 'ar' ? 'البقاء في النادي' : 'Cancel'}
                  </button>
                  <button
                    onClick={handleConfirmLeaveClub}
                    className="flex-1 py-2.5 rounded-full bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 shadow-lg shadow-rose-950/60 transition-all cursor-pointer font-arabic"
                  >
                    {language === 'ar' ? 'نعم، مغادرة' : 'Leave Club'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          SCREEN 2 & 3: CLUB DETAIL (CHAT & SHARED SHELF TABS)
         ======================================================== */}
      {currentView === 'club-detail' && activeClub && (
        <div className="space-y-4 animate-in fade-in duration-200 text-left">
          {/* Header Banner */}
          <div className="relative rounded-3xl overflow-hidden border border-[#D4AF37]/40 shadow-2xl bg-slate-950">
            <div className="relative w-full h-36 sm:h-44">
              <img
                src={activeClub.coverImage}
                alt={activeClub.nameEn}
                className="w-full h-full object-cover filter brightness-60"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />

              {/* Controls */}
              <div className="absolute top-3 left-3 right-3 flex items-center justify-between z-10">
                <button
                  onClick={() => setCurrentView('discover')}
                  className="p-2 rounded-full bg-slate-950/70 border border-slate-700/80 text-white hover:text-[#D4AF37] cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCurrentView('club-preview')}
                    className="p-2 rounded-full bg-slate-950/70 border border-slate-700/80 text-white hover:text-[#D4AF37] cursor-pointer"
                    title="Club Rules & Info"
                  >
                    <Shield className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Title & Members Bar */}
              <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between">
                <div>
                  <h3 className="text-xl sm:text-2xl font-bold font-serif-brand text-white flex items-center gap-1.5 font-arabic">
                    <span>{language === 'ar' ? activeClub.nameAr : activeClub.nameEn}</span>
                    <CheckCircle2 className="w-4 h-4 text-[#D4AF37] fill-[#D4AF37]/20" />
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-slate-300 font-mono mt-0.5">
                    <span>{activeClub.membersCount}</span>
                    <span>•</span>
                    <span className="text-[#D4AF37]">Public Club</span>
                  </div>
                </div>

                <div className="flex -space-x-2 overflow-hidden items-center">
                  <img
                    className="inline-block h-7 w-7 rounded-full ring-2 ring-slate-950"
                    src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=80&auto=format&fit=crop&q=80"
                    alt=""
                  />
                  <img
                    className="inline-block h-7 w-7 rounded-full ring-2 ring-slate-950"
                    src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=80&auto=format&fit=crop&q=80"
                    alt=""
                  />
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-white ring-2 ring-slate-950">
                    +4K
                  </span>
                </div>
              </div>
            </div>

            {/* Club Tabs: Chat | Shared Shelf */}
            <div className="flex items-center border-t border-slate-800 bg-[#0B1226] text-xs font-bold">
              <button
                onClick={() => setClubDetailTab('chat')}
                className={`flex-1 py-3 text-center transition-all cursor-pointer relative ${
                  clubDetailTab === 'chat' ? 'text-[#D4AF37]' : 'text-slate-400 hover:text-white'
                }`}
              >
                <span>{language === 'ar' ? 'المحادثة والدردشة' : 'Chat'}</span>
                {clubDetailTab === 'chat' && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37]" />
                )}
              </button>
              <button
                onClick={() => setClubDetailTab('shelf')}
                className={`flex-1 py-3 text-center transition-all cursor-pointer relative ${
                  clubDetailTab === 'shelf' ? 'text-[#D4AF37]' : 'text-slate-400 hover:text-white'
                }`}
              >
                <span>{language === 'ar' ? 'الرف المشترك' : 'Shared Shelf'}</span>
                {clubDetailTab === 'shelf' && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37]" />
                )}
              </button>
            </div>
          </div>

          {/* CHAT TAB */}
          {clubDetailTab === 'chat' && (
            <div className="rounded-3xl border border-slate-800 bg-[#0B1226] p-4 flex flex-col justify-between min-h-[440px] shadow-2xl">
              <div className="space-y-3 overflow-y-auto max-h-[360px] pr-1">
                {activeClub.chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex items-end gap-2 ${
                      msg.isCurrentUser ? 'justify-end' : 'justify-start'
                    } animate-in fade-in duration-200`}
                  >
                    {!msg.isCurrentUser && (
                      <img
                        src={msg.userAvatar}
                        alt={msg.userName}
                        className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-700"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div className="max-w-[75%] sm:max-w-[65%]">
                      {!msg.isCurrentUser && (
                        <span className="text-[10px] text-slate-400 block mb-0.5 font-bold">
                          {msg.userName}
                        </span>
                      )}
                      <div
                        className={`p-3 rounded-2xl text-xs font-arabic leading-relaxed ${
                          msg.isCurrentUser
                            ? 'bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 rounded-br-none font-semibold shadow-md'
                            : 'bg-[#141F3C] text-slate-200 rounded-bl-none border border-slate-800'
                        }`}
                      >
                        <p>{msg.text}</p>
                        <div
                          className={`flex items-center justify-end gap-1 text-[9px] mt-1 font-mono ${
                            msg.isCurrentUser ? 'text-slate-900/80 font-bold' : 'text-slate-400'
                          }`}
                        >
                          <span>{msg.timestamp}</span>
                          {msg.isCurrentUser && <span>✓✓</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Chat Composer */}
              <form onSubmit={handleSendChatMessage} className="flex items-center gap-2 pt-3 border-t border-slate-800/80 mt-2">
                <input
                  type="text"
                  value={clubChatInput}
                  onChange={(e) => setClubChatInput(e.target.value)}
                  placeholder={
                    language === 'ar' ? 'اكتبي رسالة للمجموعة...' : 'Type a message...'
                  }
                  className="flex-1 py-3 px-4 bg-slate-950 border border-slate-800 rounded-full text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="button"
                  onClick={() => setIsAddProductShelfOpen(true)}
                  className="p-2.5 rounded-full bg-slate-900 border border-slate-800 text-[#D4AF37] hover:bg-slate-800 cursor-pointer"
                  title="Share product to shelf"
                >
                  <ShoppingBag className="w-4 h-4" />
                </button>
                <button
                  type="submit"
                  className="p-3 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold hover:brightness-105 active:scale-95 transition-all cursor-pointer shadow-md"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}

          {/* SHARED SHELF TAB WITH WISHLIST BOOKMARK & REMOVE FROM SHELF */}
          {clubDetailTab === 'shelf' && (
            <div className="space-y-4">
              <div className="text-left">
                <h4 className="text-base font-bold text-white font-arabic">
                  {language === 'ar' ? 'مختارات أعضاء النادي المفضلة' : 'Top picks from our members'}
                </h4>
                <p className="text-xs text-slate-400 font-arabic mt-0.5">
                  {language === 'ar'
                    ? 'تقييمات وتجارب حقيقية من أشخاص حقيقيين بدون إعلانات.'
                    : 'Real reviews. Real people. Real favorites.'}
                </p>
              </div>

              {/* 2-Column Product Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-2 gap-3.5">
                {activeClub.shelfProducts.map((item) => {
                  const pId = item.productId || item.id;
                  const isWishlisted = findRankByIdOrAlias(userRanks, pId) === 'wishlist';

                  return (
                    <div
                      key={item.id}
                      className="group rounded-3xl border border-slate-800 bg-[#0B1226] p-3 hover:border-[#D4AF37]/60 transition-all flex flex-col justify-between shadow-xl relative"
                    >
                      <div>
                        {/* Product Image + Top Controls (Wishlist Bookmark & Remove from Shelf) */}
                        <div className="relative w-full h-32 rounded-2xl bg-gradient-to-b from-slate-900 to-[#070D1E] overflow-hidden flex items-center justify-center p-2 mb-2 border border-slate-800/80">
                          <img
                            src={item.image}
                            alt={item.name}
                            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-500"
                            referrerPolicy="no-referrer"
                          />

                          {/* Requirement: When clicked on bookmark, product is added to wishlist */}
                          <button
                            onClick={(e) => handleBookmarkProduct(item, e)}
                            className={`absolute top-2 right-2 p-1.5 rounded-lg backdrop-blur-md transition-all cursor-pointer ${
                              isWishlisted
                                ? 'bg-[#D4AF37] text-slate-950 shadow-md scale-105'
                                : 'bg-slate-950/70 text-slate-300 hover:text-[#D4AF37]'
                            }`}
                            title={isWishlisted ? 'Saved to Wishlist' : 'Add to Wishlist'}
                          >
                            <Bookmark
                              className={`w-3.5 h-3.5 ${isWishlisted ? 'fill-slate-950 text-slate-950' : ''}`}
                            />
                          </button>

                          {/* Requirement: Remove products from shared shelf */}
                          <button
                            onClick={(e) => handleRemoveProductFromShelf(item.id, e)}
                            className="absolute top-2 left-2 p-1.5 rounded-lg bg-slate-950/70 text-slate-400 hover:text-rose-400 hover:bg-rose-950/60 transition-all cursor-pointer opacity-70 group-hover:opacity-100"
                            title="Remove from shared shelf"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <h5 className="text-xs sm:text-sm font-bold text-white truncate line-clamp-1">
                          {item.name}
                        </h5>
                        <div className="flex items-center gap-1.5 text-[11px] mt-1 font-mono font-bold">
                          {typeof item.rating === 'number' && item.rating > 0 ? (
                            <>
                              <span className="text-[#D4AF37]">★ {item.rating.toFixed(1)}</span>
                              {typeof item.reviewsCount === 'number' && item.reviewsCount > 0 && (
                                <span className="text-slate-400 text-[10px]">({item.reviewsCount})</span>
                              )}
                            </>
                          ) : (
                            <span className="text-slate-400 font-sans font-normal">
                              {language === 'ar' ? 'بدون تقييم' : 'Unrated'}
                            </span>
                          )}
                        </div>
                        <span className="inline-block text-[9px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono mt-1">
                          {item.category}
                        </span>
                      </div>

                    </div>
                  );
                })}
              </div>

              {/* Bottom Gold Action Button: '+ Add a Product to the Shelf' */}
              <button
                onClick={() => setIsAddProductShelfOpen(true)}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs sm:text-sm shadow-xl shadow-[#D4AF37]/20 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic flex items-center justify-center gap-2"
              >
                <Bookmark className="w-4 h-4 fill-slate-950" />
                <span>{language === 'ar' ? '+ أضيفي منتجاً للرف المشترك' : '+ Add a Product to the Shelf'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          SCREEN 7: SEARCH CLUBS (MATCHING SHOWCASE SCREEN 7)
         ======================================================== */}
      {currentView === 'search' && (
        <div className="space-y-4 animate-in fade-in duration-200 text-left">
          {/* Header */}
          <div className="flex items-center gap-3 pb-3 border-b border-slate-800">
            <button
              onClick={() => setCurrentView('discover')}
              className="p-2 rounded-xl bg-[#090E20] border border-slate-800 text-white hover:text-[#D4AF37] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h3 className="font-bold text-base text-white font-arabic">
              {language === 'ar' ? 'البحث عن النوادي' : 'Search Clubs'}
            </h3>
          </div>

          {/* Search Input Box */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search for clubs..."
              className="w-full py-3 pl-10 pr-4 bg-[#0B1226] border border-slate-800 rounded-2xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          {/* Category Chips */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {['All', 'Skincare', 'Perfume', 'Makeup', 'Body'].map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedClubCategory(cat)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                  selectedClubCategory === cat
                    ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-md'
                    : 'bg-[#0E1736] text-slate-300 border border-slate-800 hover:border-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Results List */}
          <div className="space-y-2.5">
            {searchedClubs.map((club) => (
              <div
                key={club.id}
                onClick={() => handleOpenClub(club)}
                className="flex items-center justify-between p-3 rounded-2xl bg-[#0B1226] border border-slate-800 hover:border-[#D4AF37]/50 transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={club.coverImage}
                    alt={club.nameEn}
                    className="w-12 h-12 rounded-xl object-cover border border-slate-800 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0">
                    <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                      {language === 'ar' ? club.nameAr : club.nameEn}
                    </h5>
                    <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                      {club.membersCount}
                    </p>
                  </div>
                </div>

                <button
                  onClick={(e) => handleToggleJoin(club.id, e)}
                  className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ml-2 ${
                    club.isJoined
                      ? 'bg-slate-800 text-[#D4AF37] border border-[#D4AF37]/40'
                      : 'bg-[#D4AF37] text-slate-950 shadow-md'
                  }`}
                >
                  {club.isJoined ? 'Joined ✓' : 'Join'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================
          SCREEN 8: MY CLUBS (JOINED / CREATED - SHOWCASE SCREEN 8)
         ======================================================== */}
      {currentView === 'my-clubs' && (
        <div className="space-y-4 animate-in fade-in duration-200 text-left">
          {/* Header */}
          <div className="flex items-center gap-3 pb-3 border-b border-slate-800">
            <button
              onClick={() => setCurrentView('discover')}
              className="p-2 rounded-xl bg-[#090E20] border border-slate-800 text-white hover:text-[#D4AF37] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h3 className="font-bold text-base text-white font-arabic">
              {language === 'ar' ? 'نواديي ومجموعاتي' : 'My Clubs'}
            </h3>
          </div>

          {/* Sub-tabs: Joined | Created */}
          <div className="flex items-center p-1 rounded-2xl bg-[#090E20] border border-slate-800 text-xs font-bold">
            <button
              onClick={() => setMyClubsTab('joined')}
              className={`flex-1 py-2 text-center rounded-xl transition-all cursor-pointer ${
                myClubsTab === 'joined' ? 'bg-[#D4AF37] text-slate-950 shadow-md' : 'text-slate-400'
              }`}
            >
              {language === 'ar' ? 'المشتركة بها' : 'Joined'} ({joinedClubs.length})
            </button>
            <button
              onClick={() => setMyClubsTab('created')}
              className={`flex-1 py-2 text-center rounded-xl transition-all cursor-pointer ${
                myClubsTab === 'created' ? 'bg-[#D4AF37] text-slate-950 shadow-md' : 'text-slate-400'
              }`}
            >
              {language === 'ar' ? 'أنشأتها أنا' : 'Created'} ({createdClubs.length})
            </button>
          </div>

          {/* Clubs List */}
          <div className="space-y-2.5">
            {(myClubsTab === 'joined' ? joinedClubs : createdClubs).map((club) => (
              <div
                key={club.id}
                onClick={() => handleOpenClub(club)}
                className="flex items-center justify-between p-3.5 rounded-2xl bg-[#0B1226] border border-slate-800 hover:border-[#D4AF37]/50 transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={club.coverImage}
                    alt={club.nameEn}
                    className="w-12 h-12 rounded-xl object-cover border border-slate-800 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0">
                    <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                      {language === 'ar' ? club.nameAr : club.nameEn}
                    </h5>
                    <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                      {club.membersCount}
                    </p>
                    <span className="text-[9px] text-[#D4AF37] font-semibold">
                      You're a member ✓
                    </span>
                  </div>
                </div>

                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
              </div>
            ))}
          </div>

          {/* Found a club you love? Share invite card matching Showcase Screen 8 */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B1226] p-5 text-center mt-6">
            <div className="w-10 h-10 rounded-full bg-[#D4AF37]/10 text-[#D4AF37] flex items-center justify-center mx-auto mb-2">
              <Users className="w-5 h-5" />
            </div>
            <h4 className="text-sm font-bold text-white font-arabic">
              {language === 'ar' ? 'لقيتي نادي بتحبيه؟' : 'Found a club you love?'}
            </h4>
            <p className="text-xs text-slate-400 font-arabic mt-0.5">
              {language === 'ar'
                ? 'ادعي صديقاتكِ للانضمام ومشاركة تجاربكن سوياً!'
                : 'Invite your friends to join and share discoveries together!'}
            </p>
            <button
              onClick={() => {
                navigator.clipboard.writeText(window.location.href);
                alert('Invite link copied to clipboard!');
              }}
              className="mt-3.5 px-6 py-2 rounded-full border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs transition-all cursor-pointer font-arabic"
            >
              Share Invite
            </button>
          </div>
        </div>
      )}

      {/* ========================================================
          SCREEN 6: NOTIFICATIONS (MATCHING SHOWCASE SCREEN 6)
         ======================================================== */}
      {currentView === 'notifications' && (
        <div className="space-y-4 animate-in fade-in duration-200 text-left">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setCurrentView('discover')}
                className="p-2 rounded-xl bg-[#090E20] border border-slate-800 text-white hover:text-[#D4AF37] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h3 className="font-bold text-base text-white font-arabic">
                {language === 'ar' ? 'الإشعارات' : 'Notifications'}
              </h3>
            </div>
            <button className="p-2 text-slate-400 hover:text-white">
              <Settings className="w-4 h-4" />
            </button>
          </div>

          {/* Sub-tabs: All | Clubs | Activity */}
          <div className="flex items-center p-1 rounded-2xl bg-[#090E20] border border-slate-800 text-xs font-bold">
            <button
              onClick={() => setNotifTab('all')}
              className={`flex-1 py-2 text-center rounded-xl transition-all cursor-pointer ${
                notifTab === 'all' ? 'bg-[#D4AF37] text-slate-950 shadow-md' : 'text-slate-400'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setNotifTab('clubs')}
              className={`flex-1 py-2 text-center rounded-xl transition-all cursor-pointer ${
                notifTab === 'clubs' ? 'bg-[#D4AF37] text-slate-950 shadow-md' : 'text-slate-400'
              }`}
            >
              Clubs
            </button>
            <button
              onClick={() => setNotifTab('activity')}
              className={`flex-1 py-2 text-center rounded-xl transition-all cursor-pointer ${
                notifTab === 'activity' ? 'bg-[#D4AF37] text-slate-950 shadow-md' : 'text-slate-400'
              }`}
            >
              Activity
            </button>
          </div>

          {/* Notifications List */}
          <div className="space-y-2.5">
            {filteredNotifs.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between p-3.5 rounded-2xl bg-[#0B1226] border border-slate-800 hover:border-slate-700 transition-all text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={item.userAvatar}
                    alt=""
                    className="w-10 h-10 rounded-full object-cover border border-[#D4AF37]/40 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0">
                    <p className="text-slate-200 font-bold truncate">{item.title}</p>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">{item.subtext}</p>
                  </div>
                </div>
                <span className="text-[10px] text-slate-500 font-mono shrink-0 ml-2">
                  {item.timestamp}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================
          SCREEN 1: FRIENDS SOCIAL FEED (MATCHING Luxury_Skincare_Friends_Feed_UI_b7af1ea9.png)
         ======================================================== */}
      {currentView === 'feed' && (
        <div className="space-y-4 animate-in fade-in duration-200 text-left">
          {/* Top Bar: Zawq. brand logo + Search + Notifications + Profile Avatar */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <span className="text-xl sm:text-2xl font-serif-brand font-bold text-white tracking-wide">
                Zawq<span className="text-[#D4AF37]">.</span>
              </span>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30 font-bold">
                Social
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsFeedSearchOpen(!isFeedSearchOpen)}
                className={`p-2 rounded-xl border transition-all cursor-pointer ${
                  isFeedSearchOpen
                    ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37]'
                    : 'bg-[#090E20] border-slate-800 text-slate-300 hover:text-white'
                }`}
                title="Search Feed"
              >
                <Search className="w-4 h-4" />
              </button>

              <button
                onClick={() => setCurrentView('notifications')}
                className="relative p-2 rounded-xl bg-[#090E20] border border-slate-800 text-slate-300 hover:text-[#D4AF37] transition-all cursor-pointer"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D4AF37]" />
              </button>

              <button
                onClick={() => setCurrentView('my-feed')}
                className="flex items-center gap-1.5 p-1 rounded-xl bg-[#090E20] border border-[#D4AF37]/40 hover:border-[#D4AF37] transition-all cursor-pointer"
                title="My Feed"
              >
                <img
                  src="https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&auto=format&fit=crop&q=80"
                  alt="My Profile"
                  className="w-7 h-7 rounded-lg object-cover"
                />
              </button>

              <button
                onClick={() => setCurrentView('discover')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#090E20] border border-slate-800 text-xs font-bold text-slate-300 hover:text-[#D4AF37] hover:border-[#D4AF37]/50 transition-all cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span className="hidden xs:inline">{language === 'ar' ? 'النوادي' : 'Clubs'}</span>
              </button>
            </div>
          </div>

          {/* Feed Title & Subtitle */}
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold font-serif-brand text-white font-arabic">
              {language === 'ar' ? 'تحديثات الأصدقاء' : 'Friends Feed'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 font-arabic mt-1">
              {language === 'ar'
                ? 'أشخاص حقيقيون. تجارب حقيقية. اختيارات أفضل.'
                : 'Real people. Real experiences. Better choices.'}
            </p>
          </div>

          {/* Filter Tabs: For You | Following | All */}
          <div className="flex items-center gap-2 pb-1">
            {(['for-you', 'following', 'all'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setFeedFilterTab(tab)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  feedFilterTab === tab
                    ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-md shadow-[#D4AF37]/20'
                    : 'bg-[#0E1736] text-slate-300 border border-slate-800 hover:border-slate-700'
                }`}
              >
                {tab === 'for-you'
                  ? language === 'ar'
                    ? 'لكِ أنتِ'
                    : 'For You'
                  : tab === 'following'
                  ? language === 'ar'
                    ? 'المتابعون'
                    : 'Following'
                  : language === 'ar'
                  ? 'الكل'
                  : 'All'}
              </button>
            ))}
          </div>

          {/* Horizontal Stories / Friends Avatar Row (Matching Luxury_Skincare_Friends_Feed_UI_b7af1ea9.png) */}
          <div className="flex items-center gap-3 overflow-x-auto no-scrollbar py-2">
            {/* + Add Post Story Circle */}
            <div
              onClick={() => setIsCreatePostOpen(true)}
              className="flex flex-col items-center gap-1 shrink-0 cursor-pointer group"
            >
              <div className="w-14 h-14 rounded-full border-2 border-dashed border-[#D4AF37] bg-[#0E1736] group-hover:bg-[#D4AF37]/15 flex items-center justify-center text-[#D4AF37] transition-all">
                <Plus className="w-6 h-6 stroke-[2.5]" />
              </div>
              <span className="text-[11px] font-bold text-slate-300 group-hover:text-[#D4AF37] font-arabic">
                {language === 'ar' ? 'إضافة تجربة' : '+ Add Post'}
              </span>
            </div>

            {/* Friend Story Avatars with luxury rings */}
            {[
              { id: 'mona', name: 'Mona', nameAr: 'منى', avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80' },
              { id: 'sama', name: 'Sama', nameAr: 'سما', avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=120&auto=format&fit=crop&q=80' },
              { id: 'nour', name: 'Nour', nameAr: 'نور', avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80' },
              { id: 'heba', name: 'Heba', nameAr: 'هبة', avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80' },
              { id: 'rana', name: 'Rana', nameAr: 'رنا', avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80' },
            ].map((friend) => (
              <div
                key={friend.id}
                onClick={() => {
                  setActiveStoryUser(activeStoryUser === friend.id ? null : friend.id);
                }}
                className="flex flex-col items-center gap-1 shrink-0 cursor-pointer group"
              >
                <div
                  className={`relative p-0.5 rounded-full transition-all ${
                    activeStoryUser === friend.id
                      ? 'ring-2 ring-[#D4AF37] scale-105'
                      : 'border-2 border-[#D4AF37]/60 group-hover:border-[#D4AF37]'
                  }`}
                >
                  <img
                    src={friend.avatar}
                    alt={friend.name}
                    className="w-13 h-13 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[#0B1226]" />
                </div>
                <span className="text-[11px] font-medium text-slate-300 font-arabic">
                  {language === 'ar' ? friend.nameAr : friend.name}
                </span>
              </div>
            ))}
          </div>

          {/* Quick Search Bar when toggled */}
          {isFeedSearchOpen && (
            <div className="relative animate-in fade-in duration-150">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={feedSearchQuery}
                onChange={(e) => setFeedSearchQuery(e.target.value)}
                placeholder="Search reviews, ingredients, or creators..."
                className="w-full py-2.5 pl-10 pr-4 bg-[#0B1226] border border-[#D4AF37]/50 rounded-2xl text-xs text-white placeholder:text-slate-500 focus:outline-none"
              />
            </div>
          )}

          {/* Copied Link Toast */}
          {copiedPostId && (
            <div className="p-2.5 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/60 text-[#D4AF37] text-xs font-bold text-center animate-in fade-in">
              {language === 'ar' ? 'تم نسخ رابط المنشور! 🔗' : 'Post link copied to clipboard! 🔗'}
            </div>
          )}

          {/* Posts List */}
          <div className="space-y-4">
            {posts
              .filter((p) => {
                if (feedFilterTab === 'following') return p.isFollowed;
                if (activeStoryUser) {
                  return p.userName.toLowerCase().includes(activeStoryUser.toLowerCase());
                }
                if (feedSearchQuery.trim()) {
                  const q = feedSearchQuery.toLowerCase();
                  return (
                    p.productName.toLowerCase().includes(q) ||
                    p.productBrand.toLowerCase().includes(q) ||
                    p.reviewTextEn.toLowerCase().includes(q) ||
                    p.userName.toLowerCase().includes(q)
                  );
                }
                return true;
              })
              .map((post) => (
                <div
                  key={post.id}
                  className="rounded-3xl border border-slate-800 bg-[#0B1226] p-4 sm:p-5 shadow-2xl hover:border-[#D4AF37]/60 transition-all text-left space-y-3.5"
                >
                  {/* Post Header: Avatar, Name, Verified, Time, Follow Button, Menu */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <img
                          src={post.userAvatar}
                          alt={post.userName}
                          className="w-10 h-10 rounded-full object-cover border-2 border-[#D4AF37]"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm font-bold text-white hover:text-[#D4AF37] cursor-pointer transition-colors">
                            {post.userName}
                          </h4>
                          {post.isVerified && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#D4AF37] fill-[#D4AF37]/20" />
                          )}
                        </div>
                        <p className="text-[10px] text-slate-400">
                          {post.timestamp} · {post.userCity}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={(e) => handleToggleFollow(post.id, e)}
                        className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                          post.isFollowed
                            ? 'bg-slate-800 text-[#D4AF37] border border-[#D4AF37]/50'
                            : 'border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950'
                        }`}
                      >
                        {post.isFollowed ? 'Following ✓' : 'Follow'}
                      </button>

                      <button className="p-1 text-slate-400 hover:text-white">
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Review Text + See Translation Toggle + Personal Opinion Distinction */}
                  <div className="space-y-2">
                    {/* Personal Opinion vs Verified Product Distinction */}
                    <div className="flex items-center justify-between py-1 px-2.5 rounded-xl bg-slate-900/60 border border-slate-800 text-[11px]">
                      <div className="flex items-center gap-1.5 font-arabic">
                        <span className="text-slate-400">{language === 'ar' ? 'تصنيف العضو الشخصي:' : 'Member Tier:'}</span>
                        <span className="font-bold text-[#D4AF37]">
                          {post.tier === 'favorite' ? (language === 'ar' ? 'مفضل ❤️' : 'Favorite ❤️') :
                           post.tier === 'recommend' ? (language === 'ar' ? 'أوصي به 👍' : 'Recommend 👍') :
                           post.tier === 'maybe' ? (language === 'ar' ? 'ممكن 🤔' : 'Maybe 🤔') :
                           (language === 'ar' ? 'تخطي ❌' : 'Skip ❌')}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500 font-arabic">
                        {language === 'ar' ? 'تجربة ورأي شخصي' : 'Personal Review'}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-200 font-arabic leading-relaxed">
                      "{post.showTranslation ? post.reviewTextAr : post.reviewTextEn}"
                    </p>
                    <button
                      onClick={(e) => handleToggleTranslation(post.id, e)}
                      className="text-[11px] font-bold text-[#D4AF37] hover:underline mt-1 cursor-pointer block font-arabic"
                    >
                      {post.showTranslation ? 'Show Original' : 'See Translation / عرض الترجمة'}
                    </button>
                  </div>

                  {/* Side-by-Side Product Presentation & Transformation Photos */}
                  <div className="grid grid-cols-2 gap-2.5">
                    {/* Left: Product Bottle Showcase */}
                    <div
                      onClick={() => {
                        const matched = findProductByIdOrAlias(products, post.productId) || products[0];
                        onOpenProductDetail(matched);
                      }}
                      className="relative rounded-2xl border border-slate-800 bg-[#070D1E] p-3 flex flex-col justify-between cursor-pointer group hover:border-[#D4AF37]/50 transition-all overflow-hidden"
                    >
                      <div className="w-full h-32 sm:h-36 bg-gradient-to-b from-white/5 to-transparent rounded-xl flex items-center justify-center p-2 mb-2">
                        <img
                          src={post.productImage}
                          alt={post.productName}
                          className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <div>
                        <span className="text-[9px] font-bold text-[#D4AF37] uppercase tracking-wider block">
                          {post.productBrand}
                        </span>
                        <h5 className="text-xs font-bold text-white truncate">{post.productName}</h5>
                        <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {(() => {
                            const catalogMatch = findProductByIdOrAlias(products, post.productId);
                            return typeof catalogMatch?.priceEgp === 'number' && catalogMatch.priceEgp > 0
                              ? `${catalogMatch.priceEgp.toLocaleString()} EGP${catalogMatch.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                              : post.productBrand;
                          })()}
                        </p>
                      </div>
                    </div>

                    {/* Right: Before / After Skin Comparison (Matching Luxury_Skincare_Friends_Feed_UI_b7af1ea9.png) */}
                    <div className="grid grid-cols-2 gap-1.5 h-full">
                      {/* Before Photo */}
                      <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-slate-900">
                        <img
                          src={post.beforeImage || post.productImage}
                          alt="Before"
                          className="w-full h-full object-cover filter brightness-95"
                          referrerPolicy="no-referrer"
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-slate-950/85 backdrop-blur-sm text-slate-300 text-[10px] font-bold border border-slate-700/60">
                          Before
                        </span>
                      </div>

                      {/* After Photo */}
                      <div className="relative rounded-2xl overflow-hidden border border-[#D4AF37]/40 bg-slate-900">
                        <img
                          src={post.afterImage || post.productImage}
                          alt="After"
                          className="w-full h-full object-cover filter brightness-105"
                          referrerPolicy="no-referrer"
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 text-[10px] font-bold shadow-md">
                          After
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Benefit / Category Tag */}
                  {post.benefitTag && (
                    <div>
                      <span className="inline-block px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#D4AF37] text-[11px] font-bold">
                        {post.benefitTag}
                      </span>
                    </div>
                  )}

                  {/* Action Row: Heart, Comment (opens Post Detail), Share, Wishlist Bookmark */}
                  <div className="flex items-center justify-between pt-2.5 border-t border-slate-800/80">
                    <div className="flex items-center gap-4">
                      {/* Like Heart Button: Toggles heart icon state and syncs to backend */}
                      <button
                        onClick={(e) => handleToggleLike(post, e)}
                        className={`group/like flex items-center gap-1.5 text-xs font-semibold transition-all cursor-pointer ${
                          post.isLiked
                            ? 'text-rose-500 font-bold'
                            : 'text-slate-400 hover:text-rose-400'
                        }`}
                        title={post.isLiked ? 'Unlike' : 'Like'}
                      >
                        <Heart
                          className={`w-4 h-4 transition-transform duration-200 ${
                            post.isLiked
                              ? 'fill-rose-500 text-rose-500 scale-110 drop-shadow-[0_0_8px_rgba(244,63,94,0.4)]'
                              : 'text-slate-400 group-hover/like:scale-115'
                          }`}
                        />
                        <span className="font-mono tabular-nums">{post.likesCount}</span>
                      </button>

                      {/* Comment Bubble Button: opens modal to view or add text responses */}
                      <button
                        onClick={(e) => handleOpenCommentsModal(post, e)}
                        className="group/comment flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-[#D4AF37] transition-all cursor-pointer"
                        title={language === 'ar' ? 'عرض أو إضافة تعليق' : 'View or add comment'}
                      >
                        <MessageCircle className="w-4 h-4 transition-transform duration-200 group-hover/comment:scale-115 text-slate-400 group-hover/comment:text-[#D4AF37]" />
                        <span className="font-mono tabular-nums">{countAllComments(post.comments)}</span>
                      </button>

                      {/* Share Button */}
                      <button
                        onClick={(e) => handleSharePost(post, e)}
                        className="text-slate-400 hover:text-white transition-all cursor-pointer"
                        title="Share post"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Wishlist Bookmark Button: user request "when i click on bookmark , the product is added to my wishlist" */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWishlist(post.productId);
                        }}
                        className={`p-2 rounded-xl border transition-all cursor-pointer ${
                          findRankByIdOrAlias(userRanks, post.productId) === 'wishlist'
                            ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37] shadow-md'
                            : 'bg-[#0E1736] text-slate-400 border-slate-800 hover:text-[#D4AF37] hover:border-[#D4AF37]/50'
                        }`}
                        title="Add to Wishlist"
                      >
                        <Bookmark
                          className={`w-4 h-4 ${
                            findRankByIdOrAlias(userRanks, post.productId) === 'wishlist' ? 'fill-current' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
          </div>

          {/* Floating Gold Plus Action Button: Add Post */}
          <div className="fixed bottom-20 md:bottom-8 right-6 z-30">
            <button
              onClick={() => {
                if (!ensureVerifiedSocialActor()) return;
                setIsCreatePostOpen(true);
              }}
              className="w-14 h-14 rounded-full bg-gradient-to-tr from-[#D4AF37] via-[#E2C366] to-[#D4AF37] text-slate-950 flex items-center justify-center shadow-2xl shadow-[#D4AF37]/40 hover:scale-105 active:scale-95 transition-all cursor-pointer font-bold"
              title="Add New Post"
            >
              <Plus className="w-6 h-6 stroke-[3]" />
            </button>
          </div>
        </div>
      )}

      {/* ========================================================
          SCREEN 2: POST DETAIL VIEW (MATCHING Luxury_Skincare_Friends_Feed_UI_b7af1ea9.png SCREEN 2)
         ======================================================== */}
      {currentView === 'post-detail' && activePost && (
        <div className="space-y-4 animate-in fade-in duration-200 text-left">
          {/* Header Bar: Back to feed + More options */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <button
              onClick={() => setCurrentView('feed')}
              className="flex items-center gap-1.5 p-2 rounded-xl bg-[#090E20] border border-slate-800 text-white hover:text-[#D4AF37] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="text-xs font-bold font-arabic">{language === 'ar' ? 'المنشور' : 'Post'}</span>
            </button>
            <div className="flex items-center gap-2">
              <button className="p-2 text-slate-400 hover:text-white">
                <MoreVertical className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Carousel / Hero Media Area (Matching Screen 2 in showcase) */}
          <div className="relative rounded-3xl overflow-hidden border border-[#D4AF37]/40 bg-slate-950">
            <div className="relative w-full h-64 sm:h-72">
              <img
                src={activePost.afterImage || activePost.productImage}
                alt="Post Media"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent" />

              {/* 1/3 Indicator badge */}
              <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-slate-950/80 backdrop-blur-md text-white text-xs font-mono font-bold border border-slate-700/60">
                1/3
              </span>

              {/* Rating / comment summary on bottom left */}
              {(typeof activePost.rating === 'number' && activePost.rating > 0) || activePost.comments.length > 0 ? (
                <div className="absolute bottom-3 left-3 px-3 py-1 rounded-full bg-slate-950/90 backdrop-blur-md border border-[#D4AF37]/50 text-[#D4AF37] text-xs font-bold flex items-center gap-1.5">
                  {typeof activePost.rating === 'number' && activePost.rating > 0 && (
                    <>
                      <span>★</span>
                      <span className="font-mono">{activePost.rating.toFixed(1)}</span>
                    </>
                  )}
                  <span className="text-slate-400 text-[10px] font-normal">
                    ({activePost.comments.length} {language === 'ar' ? 'تعليق' : activePost.comments.length === 1 ? 'comment' : 'comments'})
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          {/* Author Header */}
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#0B1226] border border-slate-800">
            <div className="flex items-center gap-3">
              <img
                src={activePost.userAvatar}
                alt={activePost.userName}
                className="w-11 h-11 rounded-full object-cover border-2 border-[#D4AF37]"
                referrerPolicy="no-referrer"
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <h4 className="text-sm font-bold text-white">{activePost.userName}</h4>
                  {activePost.isVerified && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#D4AF37] fill-[#D4AF37]/20" />
                  )}
                </div>
                <p className="text-[10px] text-slate-400 font-mono">
                  {activePost.timestamp} · {activePost.userCity}
                </p>
              </div>
            </div>

            <button
              onClick={(e) => handleToggleFollow(activePost.id, e)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activePost.isFollowed
                  ? 'bg-slate-800 text-[#D4AF37] border border-[#D4AF37]/50'
                  : 'border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950'
              }`}
            >
              {activePost.isFollowed ? 'Following ✓' : 'Follow'}
            </button>
          </div>

          {/* Full Review Text & Personal Experience Distinction */}
          <div className="p-4 rounded-2xl bg-[#0B1226] border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs">
              <div className="flex items-center gap-1.5 font-arabic">
                <span className="text-slate-400">{language === 'ar' ? 'تصنيف العضو:' : 'Member Tier:'}</span>
                <span className="font-bold text-[#D4AF37]">
                  {activePost.tier === 'favorite' ? (language === 'ar' ? 'مفضل ❤️' : 'Favorite ❤️') :
                   activePost.tier === 'recommend' ? (language === 'ar' ? 'أوصي به 👍' : 'Recommend 👍') :
                   activePost.tier === 'maybe' ? (language === 'ar' ? 'ممكن 🤔' : 'Maybe 🤔') :
                   (language === 'ar' ? 'تخطي ❌' : 'Skip ❌')}
                </span>
              </div>
              <span className="text-[10px] text-slate-500 font-arabic">
                {language === 'ar' ? 'تجربة ورأي شخصي للمُراجِعة' : 'Reviewer Personal Experience'}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-arabic">
              {activePost.reviewTextEn}
            </p>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed font-arabic pt-1 border-t border-slate-800/60">
              {activePost.reviewTextAr}
            </p>
            {activePost.benefitTag && (
              <span className="inline-block mt-2 px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#D4AF37] text-[11px] font-bold">
                {activePost.benefitTag}
              </span>
            )}
          </div>

          {/* Product Link Card */}
          <div className="p-3.5 rounded-2xl bg-[#070D1E] border border-[#D4AF37]/40 flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={activePost.productImage}
                alt={activePost.productName}
                className="w-12 h-12 rounded-xl object-contain bg-white/5 border border-slate-800 p-1"
                referrerPolicy="no-referrer"
              />
              <div className="min-w-0">
                <span className="text-[9px] font-bold text-[#D4AF37] uppercase tracking-wider block">
                  {activePost.productBrand}
                </span>
                <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                  {activePost.productName}
                </h5>
                <span className="text-[10px] text-slate-400 font-mono">
                  {(() => {
                    const catalogMatch = findProductByIdOrAlias(products, activePost.productId);
                    return typeof catalogMatch?.priceEgp === 'number' && catalogMatch.priceEgp > 0
                      ? `${catalogMatch.priceEgp.toLocaleString()} EGP${catalogMatch.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                      : activePost.productBrand;
                  })()}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 ml-2">
              <button
                onClick={() => onToggleWishlist(activePost.productId)}
                className={`p-1.5 rounded-xl border cursor-pointer ${
                  findRankByIdOrAlias(userRanks, activePost.productId) === 'wishlist'
                    ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37]'
                    : 'bg-slate-900 text-slate-400 border-slate-800'
                }`}
              >
                <Bookmark className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Comment Thread with Nested Replies & Direct Reply Action */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-white font-arabic">
                  {language === 'ar' ? 'التعليقات والمناقشة' : 'Comments & Discussion'}
                </h4>
                <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#D4AF37] text-[10px] font-bold font-mono">
                  {countAllComments(activePost.comments)}
                </span>
              </div>

              {/* Sort Option Buttons: Newest, Most Liked, Oldest */}
              <div className="flex items-center p-0.5 rounded-xl bg-slate-900 border border-slate-800 text-[10px]">
                <button
                  type="button"
                  onClick={() => setCommentSortBy('newest')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 font-arabic ${
                    commentSortBy === 'newest'
                      ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title={language === 'ar' ? 'ترتيب حسب الأحدث' : 'Sort by Newest'}
                >
                  <Clock className="w-3 h-3" />
                  <span>{language === 'ar' ? 'الأحدث' : 'Newest'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCommentSortBy('most-liked')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 font-arabic ${
                    commentSortBy === 'most-liked'
                      ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title={language === 'ar' ? 'ترتيب حسب الأكثر إعجاباً' : 'Sort by Most Liked'}
                >
                  <Flame className="w-3 h-3" />
                  <span>{language === 'ar' ? 'الأكثر إعجاباً' : 'Most Liked'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCommentSortBy('oldest')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 font-arabic ${
                    commentSortBy === 'oldest'
                      ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title={language === 'ar' ? 'ترتيب حسب الأقدم' : 'Sort by Oldest'}
                >
                  <ArrowDownUp className="w-3 h-3" />
                  <span>{language === 'ar' ? 'الأقدم' : 'Oldest'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {getSortedComments(activePost.comments).map((comment) => (
                <div
                  key={comment.id}
                  className="p-3.5 rounded-2xl bg-[#0B1226] border border-slate-800 hover:border-slate-700 transition-all text-xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <img
                        src={comment.userAvatar}
                        alt={comment.userName}
                        className="w-7 h-7 rounded-full object-cover border border-[#D4AF37]/50"
                        referrerPolicy="no-referrer"
                      />
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-white">{comment.userName}</span>
                        {comment.isAuthor && (
                          <span className="px-2 py-0.5 rounded-full bg-[#D4AF37] text-slate-950 text-[9px] font-bold">
                            Author
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-500 font-mono">{comment.timestamp}</span>
                  </div>

                  <p className="text-slate-300 font-arabic pl-9 leading-relaxed">{comment.text}</p>

                  {/* Actions Row: Reply button & thread collapse */}
                  <div className="pl-9 pt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <button
                      onClick={(e) => handleStartDetailReply(comment, comment.id, e)}
                      className="flex items-center gap-1 text-slate-400 hover:text-[#D4AF37] font-semibold transition-colors cursor-pointer group"
                      title={language === 'ar' ? 'الرد مباشرة' : 'Reply directly'}
                    >
                      <CornerDownRight className="w-3.5 h-3.5 text-[#D4AF37] group-hover:translate-x-0.5 transition-transform" />
                      <span>{language === 'ar' ? 'رد' : 'Reply'}</span>
                    </button>

                    {comment.replies && comment.replies.length > 0 && (
                      <button
                        onClick={(e) => toggleThreadCollapse(comment.id, e)}
                        className="flex items-center gap-1 text-[10px] text-[#D4AF37] hover:underline font-semibold cursor-pointer"
                      >
                        <span>
                          {collapsedThreads[comment.id]
                            ? (language === 'ar'
                                ? `عرض الردود (${comment.replies.length})`
                                : `View ${comment.replies.length} replies`)
                            : (language === 'ar' ? 'إخفاء الردود' : 'Hide replies')}
                        </span>
                        <ChevronRight
                          className={`w-3 h-3 transition-transform duration-200 ${
                            collapsedThreads[comment.id] ? '' : 'rotate-90'
                          }`}
                        />
                      </button>
                    )}
                  </div>

                  {/* Nested Replies Thread Tree in Post Detail */}
                  {comment.replies && comment.replies.length > 0 && !collapsedThreads[comment.id] && (
                    <div className="mt-2.5 ml-4 sm:ml-5 pl-3 sm:pl-3.5 border-l-2 border-[#D4AF37]/35 space-y-2 pt-1">
                      {comment.replies.map((reply) => (
                        <div
                          key={reply.id}
                          className="p-2.5 sm:p-3 rounded-xl bg-slate-900/80 border border-slate-800/90 hover:border-slate-700/80 transition-all text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <img
                                src={reply.userAvatar}
                                alt={reply.userName}
                                className="w-6 h-6 rounded-full object-cover border border-[#D4AF37]/40"
                                referrerPolicy="no-referrer"
                              />
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-white text-[11px]">{reply.userName}</span>
                                {reply.isAuthor && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-[#D4AF37] text-slate-950 text-[8px] font-bold">
                                    Author
                                  </span>
                                )}
                                {reply.replyToUserName && (
                                  <span className="text-[10px] text-slate-400 font-arabic flex items-center gap-1">
                                    <span className="text-slate-500">↳</span>
                                    <span className="text-[#D4AF37] font-medium">@{reply.replyToUserName}</span>
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="text-[9px] text-slate-500 font-mono">{reply.timestamp}</span>
                          </div>

                          <p className="text-slate-300 font-arabic pl-8 leading-relaxed text-xs">
                            {reply.text}
                          </p>

                          <div className="pl-8 pt-0.5 flex items-center gap-3.5 text-[10px] text-slate-400">
                            <button
                              onClick={(e) => handleStartDetailReply(reply, comment.id, e)}
                              className="flex items-center gap-1 text-slate-400 hover:text-[#D4AF37] font-semibold transition-colors cursor-pointer"
                              title={language === 'ar' ? 'الرد على هذا التعليق' : 'Reply to this comment'}
                            >
                              <CornerDownRight className="w-3 h-3 text-[#D4AF37]" />
                              <span>{language === 'ar' ? 'رد' : 'Reply'}</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Replying Banner in Post Detail */}
          {detailReplyingTo && (
            <div className="p-2.5 bg-[#090F24] border border-[#D4AF37]/40 rounded-2xl flex items-center justify-between animate-in fade-in duration-150">
              <div className="flex items-center gap-2 text-xs min-w-0">
                <CornerDownRight className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                <span className="text-slate-300 font-arabic truncate">
                  {language === 'ar' ? 'الرد على' : 'Replying to'}{' '}
                  <strong className="text-[#D4AF37]">@{detailReplyingTo.userName}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={handleCancelDetailReply}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Sticky Bottom Comment Composer */}
          <form
            onSubmit={handleAddPostComment}
            className="sticky bottom-4 z-20 flex items-center gap-2 p-2 rounded-2xl bg-[#0B1226]/95 border border-[#D4AF37]/50 backdrop-blur-md shadow-2xl"
          >
            <Smile className="w-5 h-5 text-slate-400 shrink-0 ml-2" />
            <input
              type="text"
              value={postDetailCommentInput}
              onChange={(e) => setPostDetailCommentInput(e.target.value)}
              placeholder={
                detailReplyingTo
                  ? (language === 'ar'
                      ? `الرد مباشرة على @${detailReplyingTo.userName}...`
                      : `Reply directly to @${detailReplyingTo.userName}...`)
                  : (language === 'ar'
                      ? 'أضيفي تعليقاً أو استفساراً...'
                      : 'Add a comment or ask about formula...')
              }
              className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!postDetailCommentInput.trim()}
              className="p-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 disabled:opacity-40 transition-all cursor-pointer font-bold shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* ========================================================
          SCREEN 3: MY FEED / CREATOR PROFILE (MATCHING Luxury_Skincare_Friends_Feed_UI_b7af1ea9.png SCREEN 3)
         ======================================================== */}
      {currentView === 'my-feed' && (
        <div className="space-y-4 animate-in fade-in duration-200 text-left">
          {/* Header Bar */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <button
              onClick={() => setCurrentView('feed')}
              className="flex items-center gap-1.5 p-2 rounded-xl bg-[#090E20] border border-slate-800 text-white hover:text-[#D4AF37] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="text-xs font-bold font-arabic">{language === 'ar' ? 'تحديثاتي' : 'My Feed'}</span>
            </button>
            <button className="p-2 text-slate-400 hover:text-white">
              <Settings className="w-4 h-4" />
            </button>
          </div>

          {/* Profile Card (Authenticated User or Guest Prompt) */}
          <div className="rounded-3xl border border-[#D4AF37]/40 bg-[#0B1226] p-5 shadow-2xl text-center space-y-4">
            <div className="relative inline-block">
              <img
                src={activeAuthorAvatar}
                alt={activeAuthorName}
                className="w-20 h-20 rounded-full object-cover border-2 border-[#D4AF37] shadow-xl mx-auto"
                referrerPolicy="no-referrer"
              />
              <span className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-[#D4AF37] border-2 border-[#0B1226]" />
            </div>

            <div>
              <h3 className="text-lg font-bold text-white flex items-center justify-center gap-1.5">
                <span>{isAuthenticated ? activeAuthorName : (language === 'ar' ? 'زائرة ذوق' : 'Guest Visitor')}</span>
                {isAuthenticated && userProfile.emailVerified && (
                  <CheckCircle2 className="w-4 h-4 text-[#D4AF37] fill-[#D4AF37]/20" />
                )}
              </h3>
              <p className="text-xs text-[#D4AF37] font-mono mt-0.5">
                {isAuthenticated
                  ? `@${userProfile.username || 'member'}`
                  : (language === 'ar' ? 'تصفح بدون حساب' : 'Browsing as guest')}
              </p>
              <p className="text-xs text-slate-300 font-arabic max-w-sm mx-auto mt-2 leading-relaxed">
                {isAuthenticated
                  ? userProfile.bio || (language === 'ar' ? 'عضوة في مجتمع ذوق للجمال' : 'Member of the Zawq beauty community')
                  : (language === 'ar' ? 'سجلي الدخول لمشاركة تجاربكِ وتقييماتكِ مع المجتمع.' : 'Sign in to publish experiences and join beauty discussions.')}
              </p>
            </div>

            {/* 3 Stats Bar (24 Posts | 3.2K Followers | 412 Following) */}
            <div className="grid grid-cols-3 gap-2 py-3 border-y border-slate-800/80 max-w-xs mx-auto text-center font-mono">
              <div>
                <span className="block text-base font-bold text-white">24</span>
                <span className="text-[10px] text-slate-400 uppercase">Posts</span>
              </div>
              <div>
                <span className="block text-base font-bold text-white">3.2K</span>
                <span className="text-[10px] text-slate-400 uppercase">Followers</span>
              </div>
              <div>
                <span className="block text-base font-bold text-white">412</span>
                <span className="text-[10px] text-slate-400 uppercase">Following</span>
              </div>
            </div>

            {/* Profile Action Buttons */}
            <div className="flex items-center gap-2 justify-center max-w-xs mx-auto">
              <button
                onClick={() => setIsCreatePostOpen(true)}
                className="flex-1 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs shadow-md"
              >
                + New Post
              </button>
              <button className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 border border-slate-700 font-bold text-xs">
                Edit Bio
              </button>
            </div>
          </div>

          {/* Sub-tabs: Posts | Saved | Liked */}
          <div className="flex items-center p-1 rounded-2xl bg-[#090E20] border border-slate-800 text-xs font-bold">
            {(['posts', 'saved', 'liked'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setMyFeedTab(tab)}
                className={`flex-1 py-2 text-center rounded-xl transition-all cursor-pointer ${
                  myFeedTab === tab ? 'bg-[#D4AF37] text-slate-950 shadow-md' : 'text-slate-400'
                }`}
              >
                {tab === 'posts' ? 'Posts (24)' : tab === 'saved' ? 'Saved' : 'Liked'}
              </button>
            ))}
          </div>

          {/* Grid of User's Posts */}
          <div className="grid grid-cols-2 gap-3">
            {posts.map((post) => (
              <div
                key={post.id}
                onClick={() => {
                  setActivePostId(post.id);
                  setCurrentView('post-detail');
                }}
                className="group relative rounded-2xl overflow-hidden border border-slate-800 bg-[#0B1226] p-2 hover:border-[#D4AF37] transition-all cursor-pointer"
              >
                <div className="relative w-full h-32 rounded-xl overflow-hidden bg-slate-900 mb-2">
                  <img
                    src={post.afterImage || post.productImage}
                    alt={post.productName}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    referrerPolicy="no-referrer"
                  />
                  <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-slate-950/80 text-[10px] text-white flex items-center gap-1 font-mono">
                    <Heart className="w-3 h-3 text-rose-500 fill-current" />
                    <span>{post.likesCount}</span>
                  </span>
                </div>
                <h5 className="text-xs font-bold text-white truncate">{post.productName}</h5>
                <p className="text-[10px] text-slate-400 truncate">{post.productBrand}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: CREATE POST / SHARE EXPERIENCE (MATCHING SHOWCASE)
         ======================================================== */}
      {isCreatePostOpen && (
        <div
          onClick={() => setIsCreatePostOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-3xl border border-[#D4AF37]/50 bg-[#070D1E] p-6 shadow-2xl text-left my-auto space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h4 className="text-base font-bold text-white font-arabic">
                {language === 'ar' ? 'شاركي تجربتكِ مع الأصدقاء' : 'Share Experience'}
              </h4>
              <button
                onClick={() => setIsCreatePostOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateNewPost} className="space-y-3.5 text-xs">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  {language === 'ar' ? 'المنتج الذي جربتيه' : 'Product Tested'}
                </label>
                <select
                  value={newPostSelectedProductId}
                  onChange={(e) => setNewPostSelectedProductId(e.target.value)}
                  className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#D4AF37]"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brand} - {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  {language === 'ar' ? 'النتيجة أو الفائدة' : 'Target Benefit'}
                </label>
                <select
                  value={newPostBenefit}
                  onChange={(e) => setNewPostBenefit(e.target.value)}
                  className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="Barrier Repair & Redness Relief">Barrier Repair & Redness Relief</option>
                  <option value="Brightening & Dark Spots">Brightening & Dark Spots</option>
                  <option value="Acne & Oil Control">Acne & Oil Control</option>
                  <option value="Warm Gourmand & Long Lasting Scent">Warm Gourmand & Long Lasting Scent</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    {language === 'ar' ? 'مدة الاستخدام' : 'Usage Duration'}
                  </label>
                  <select
                    value={newPostDuration}
                    onChange={(e) => setNewPostDuration(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs"
                  >
                    <option value="< 1 week">{'< 1 week'}</option>
                    <option value="1-4 weeks">1-4 weeks</option>
                    <option value="1-3 months">1-3 months</option>
                    <option value="3+ months">3+ months</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    {language === 'ar' ? 'نوع بشرتكِ' : 'Skin Type'}
                  </label>
                  <select
                    value={newPostSkinType}
                    onChange={(e) => setNewPostSkinType(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs"
                  >
                    <option value="All">All</option>
                    <option value="Oily">Oily</option>
                    <option value="Dry">Dry</option>
                    <option value="Sensitive">Sensitive</option>
                    <option value="Combination">Combination</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    {language === 'ar' ? 'طريقة الحصول' : 'Obtained Via'}
                  </label>
                  <select
                    value={newPostAcquisition}
                    onChange={(e) => setNewPostAcquisition(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs"
                  >
                    <option value="sample">Mini / Travel Size</option>
                    <option value="self_purchased">Self-Purchased</option>
                    <option value="gifted">Gifted</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newPostLikedAspects}
                  onChange={(e) => setNewPostLikedAspects(e.target.value)}
                  placeholder={language === 'ar' ? 'ما أعجبكِ (اختياري)' : 'What worked (optional)'}
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder:text-slate-600 text-xs"
                />
                <input
                  type="text"
                  value={newPostDislikedAspects}
                  onChange={(e) => setNewPostDislikedAspects(e.target.value)}
                  placeholder={language === 'ar' ? 'ملاحظة أو عيب (اختياري)' : 'Caution / dislike (optional)'}
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder:text-slate-600 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  {language === 'ar' ? 'مراجعتكِ وتجربتكِ الواقعية' : 'Your Review / Experience'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={newPostText}
                  onChange={(e) => setNewPostText(e.target.value)}
                  placeholder="Tell your friends how the formula felt, how you used it in your routine, and skin results..."
                  className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder:text-slate-600 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPostIsSponsored}
                  onChange={(e) => setNewPostIsSponsored(e.target.checked)}
                  className="rounded border-slate-700"
                />
                <span>
                  {language === 'ar' ? 'مراجعة برعاية / هدية ترويجية من العلامة' : 'Sponsored / Brand PR disclosure'}
                </span>
              </label>

              <button
                type="submit"
                className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-sm shadow-xl shadow-[#D4AF37]/25 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic"
              >
                {language === 'ar' ? 'نشر التجربة ✦' : 'Post to Friends Feed ✦'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: CREATE CLUB (MATCHING SHOWCASE SCREEN 5)
         ======================================================== */}
      {isCreateClubOpen && (
        <div
          onClick={() => setIsCreateClubOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-3xl border border-[#D4AF37]/40 bg-[#070D1E] p-6 shadow-2xl text-left my-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <button
                onClick={() => setIsCreateClubOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h3 className="font-bold text-sm text-white">Create Club</h3>
              <div className="w-5" />
            </div>

            <div className="text-center mb-5">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#D4AF37]/20 to-[#F3E5AB]/20 border border-[#D4AF37]/50 flex items-center justify-center text-[#D4AF37] mx-auto mb-2 shadow-lg">
                <Sparkles className="w-7 h-7" />
              </div>
              <h4 className="text-lg font-bold text-white font-serif-brand">
                Start Your Own Community
              </h4>
              <p className="text-xs text-slate-400 font-arabic mt-1">
                Create a space for people who share your interests and passions.
              </p>
            </div>

            <form onSubmit={handleCreateClub} className="space-y-3.5 text-xs">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">Club Name</label>
                <input
                  type="text"
                  required
                  value={newClubName}
                  onChange={(e) => setNewClubName(e.target.value)}
                  placeholder="e.g. Cairo Amber & Oud Connoisseurs"
                  className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder:text-slate-600 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">Description</label>
                <textarea
                  rows={3}
                  value={newClubDesc}
                  onChange={(e) => setNewClubDesc(e.target.value)}
                  placeholder="Tell us what your club is about..."
                  className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder:text-slate-600 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">Club Category</label>
                <select
                  value={newClubCategory}
                  onChange={(e) => setNewClubCategory(e.target.value as any)}
                  className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="Skincare">Skincare</option>
                  <option value="Perfume">Perfume</option>
                  <option value="Makeup">Makeup</option>
                  <option value="Body">Body</option>
                </select>
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-sm shadow-xl shadow-[#D4AF37]/25 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic mt-2"
              >
                Create Club
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: ADD PRODUCT TO CLUB SHARED SHELF
         ======================================================== */}
      {isAddProductShelfOpen && activeClub && (
        <div
          onClick={() => setIsAddProductShelfOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-3xl border border-[#D4AF37]/50 bg-[#070D1E] p-6 shadow-2xl text-left max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-3">
              <div>
                <h4 className="font-bold text-white text-base font-arabic">
                  {language === 'ar' ? 'اختاري منتجاً لإضافته للرف المشترك' : 'Add to Club Shelf'}
                </h4>
                <p className="text-xs text-slate-400">Select any holy-grail from our database</p>
              </div>
              <button
                onClick={() => setIsAddProductShelfOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {products.slice(0, 10).map((prod) => (
                <div
                  key={prod.id}
                  onClick={() => handleAddProductToClubShelf(prod)}
                  className="flex items-center justify-between p-2.5 rounded-2xl bg-slate-900/60 border border-slate-800 hover:border-[#D4AF37] transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      className="w-10 h-10 rounded-xl object-contain bg-white/5 p-1 border border-slate-800"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <span className="text-[9px] text-[#D4AF37] uppercase font-bold block truncate">
                        {prod.brand}
                      </span>
                      <h6 className="text-xs font-bold text-white truncate">{prod.name}</h6>
                    </div>
                  </div>
                  <button className="px-3 py-1.5 rounded-xl bg-[#D4AF37] text-slate-950 text-xs font-bold shrink-0">
                    + Add
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: COMMENTS & TEXT RESPONSES (MATCHING USER REQUEST)
         ======================================================== */}
      {isCommentsModalOpen && commentModalPost && (
        <div
          onClick={() => setIsCommentsModalOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full sm:max-w-lg max-h-[90vh] h-[85vh] sm:h-auto rounded-t-3xl sm:rounded-3xl border border-[#D4AF37]/40 bg-[#070D1E] shadow-2xl flex flex-col overflow-hidden text-left"
          >
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-800 bg-[#090F24]/90 flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={commentModalPost.productImage}
                  alt={commentModalPost.productName}
                  className="w-11 h-11 rounded-xl object-contain bg-white/5 border border-slate-800 p-1 shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-white font-arabic">
                      {language === 'ar' ? 'التعليقات والمناقشات' : 'Comments & Discussion'}
                    </h4>
                    <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#D4AF37] text-[10px] font-bold font-mono">
                      {countAllComments(commentModalPost.comments)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate mt-0.5">
                    {commentModalPost.productBrand} · {commentModalPost.productName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 ml-2">
                {/* Like Button inside Modal header */}
                <button
                  onClick={(e) => handleToggleLike(commentModalPost, e)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-all cursor-pointer ${
                    commentModalPost.isLiked
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-400 font-bold'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                  title={commentModalPost.isLiked ? 'Unlike' : 'Like'}
                >
                  <Heart className={`w-3.5 h-3.5 ${commentModalPost.isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
                  <span className="text-xs font-mono">{commentModalPost.likesCount}</span>
                </button>

                <button
                  onClick={() => {
                    setIsCommentsModalOpen(false);
                    setReplyingTo(null);
                  }}
                  className="p-2 rounded-xl bg-slate-900/80 border border-slate-800 text-slate-400 hover:text-white transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Original Post Preview Snippet */}
            <div className="px-4 py-2.5 bg-slate-950/60 border-b border-slate-800/80 flex items-center justify-between text-xs text-slate-300">
              <div className="flex items-center gap-2 truncate">
                <img
                  src={commentModalPost.userAvatar}
                  alt={commentModalPost.userName}
                  className="w-5 h-5 rounded-full object-cover border border-[#D4AF37]"
                />
                <span className="font-semibold text-white truncate">{commentModalPost.userName}:</span>
                <span className="text-slate-400 truncate italic font-arabic">"{commentModalPost.reviewTextEn || commentModalPost.reviewTextAr}"</span>
              </div>
              <span className="text-[10px] text-slate-500 shrink-0 ml-2">{commentModalPost.timestamp}</span>
            </div>

            {/* Comment Sorting Bar (Newest, Most Liked, Oldest) */}
            <div className="px-4 py-2 border-b border-slate-800/80 bg-[#090F24]/80 flex items-center justify-between text-xs">
              <span className="text-[11px] font-bold text-slate-400 font-arabic flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{language === 'ar' ? 'الترتيب حسب:' : 'Sort by:'}</span>
              </span>

              <div className="flex items-center p-0.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => setCommentSortBy('newest')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 font-arabic ${
                    commentSortBy === 'newest'
                      ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title={language === 'ar' ? 'ترتيب حسب الأحدث' : 'Sort by Newest'}
                >
                  <Clock className="w-3 h-3" />
                  <span>{language === 'ar' ? 'الأحدث' : 'Newest'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCommentSortBy('most-liked')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 font-arabic ${
                    commentSortBy === 'most-liked'
                      ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title={language === 'ar' ? 'ترتيب حسب الأكثر إعجاباً' : 'Sort by Most Liked'}
                >
                  <Flame className="w-3 h-3" />
                  <span>{language === 'ar' ? 'الأكثر إعجاباً' : 'Most Liked'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCommentSortBy('oldest')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 font-arabic ${
                    commentSortBy === 'oldest'
                      ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title={language === 'ar' ? 'ترتيب حسب الأقدم' : 'Sort by Oldest'}
                >
                  <ArrowDownUp className="w-3 h-3" />
                  <span>{language === 'ar' ? 'الأقدم' : 'Oldest'}</span>
                </button>
              </div>
            </div>

            {/* Scrollable Nested Comments Thread */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 pr-2">
              {!commentModalPost.comments || commentModalPost.comments.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-[#D4AF37]/10 text-[#D4AF37] flex items-center justify-center mx-auto border border-[#D4AF37]/30">
                    <MessageCircle className="w-6 h-6" />
                  </div>
                  <h5 className="text-sm font-bold text-white font-arabic">
                    {language === 'ar' ? 'لا توجد تعليقات بعد' : 'No comments yet'}
                  </h5>
                  <p className="text-xs text-slate-400 font-arabic max-w-xs mx-auto">
                    {language === 'ar'
                      ? 'كوني أول من يشارك تجربته مع هذا المنتج أو يطرح سؤالاً لصاحبة المنشور!'
                      : 'Be the first to share your experience with this product or ask the author a question!'}
                  </p>
                </div>
              ) : (
                getSortedComments(commentModalPost.comments).map((comment, index) => (
                  <div
                    key={comment.id || `c-${index}`}
                    className="p-3.5 rounded-2xl bg-[#0B1226] border border-slate-800/90 hover:border-slate-700 transition-all text-xs space-y-2"
                  >
                    {/* Top Comment Header */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <img
                          src={comment.userAvatar}
                          alt={comment.userName}
                          className="w-7 h-7 rounded-full object-cover border border-[#D4AF37]/50"
                          referrerPolicy="no-referrer"
                        />
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-white">{comment.userName}</span>
                          {comment.isAuthor && (
                            <span className="px-2 py-0.5 rounded-full bg-[#D4AF37] text-slate-950 text-[9px] font-bold">
                              {language === 'ar' ? 'صاحبة المنشور' : 'Author'}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono">{comment.timestamp}</span>
                    </div>

                    {/* Top Comment Text */}
                    {editingCommentId === comment.id ? (
                      <div className="pl-9 flex items-center gap-2">
                        <input
                          type="text"
                          value={editingCommentText}
                          onChange={(e) => setEditingCommentText(e.target.value)}
                          className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-900 border border-[#D4AF37]/60 text-xs text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEditedComment(commentModalPost.id, comment.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37] text-slate-950 font-bold text-[10px] cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCommentId(null);
                            setEditingCommentText('');
                          }}
                          className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-[10px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <p className="text-slate-200 font-arabic pl-9 leading-relaxed">
                        {comment.text}
                        {comment.isEdited && (
                          <span className="ml-1.5 text-[9px] text-slate-500">(edited)</span>
                        )}
                      </p>
                    )}

                    {/* Top Comment Action Row with Direct Reply Button */}
                    <div className="pl-9 pt-1 flex items-center justify-between text-[11px] text-slate-400">
                      <div className="flex items-center gap-4">
                        <button
                          onClick={() => handleToggleCommentLike(comment, commentModalPost)}
                          className={`flex items-center gap-1 transition-all cursor-pointer ${
                            comment.isLiked ? 'text-rose-400 font-bold' : 'hover:text-white'
                          }`}
                          title={comment.isLiked ? 'Unlike' : 'Like'}
                        >
                          <Heart className={`w-3.5 h-3.5 ${comment.isLiked ? 'fill-current text-rose-500' : ''}`} />
                          <span>{comment.likesCount || 0}</span>
                        </button>

                        {/* Direct Reply Button */}
                        <button
                          onClick={(e) => handleStartReply(comment, comment.id, e)}
                          className="flex items-center gap-1 text-slate-400 hover:text-[#D4AF37] font-semibold transition-colors cursor-pointer group"
                          title={language === 'ar' ? 'الرد مباشرة' : 'Reply directly'}
                        >
                          <CornerDownRight className="w-3.5 h-3.5 text-[#D4AF37] group-hover:translate-x-0.5 transition-transform" />
                          <span>{language === 'ar' ? 'رد' : 'Reply'}</span>
                        </button>

                        {firebaseUser &&
                          comment.authorUid === firebaseUser.uid &&
                          comment.isPersistedSubcollection && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCommentId(comment.id);
                                  setEditingCommentText(comment.text);
                                }}
                                className="flex items-center gap-1 text-slate-400 hover:text-[#D4AF37] cursor-pointer"
                                title="Edit comment"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteOwnComment(commentModalPost.id, comment.id)}
                                className="flex items-center gap-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                                title="Delete comment"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </>
                          )}
                      </div>

                      {/* Expand/Collapse Toggle if replies exist */}
                      {comment.replies && comment.replies.length > 0 && (
                        <button
                          onClick={(e) => toggleThreadCollapse(comment.id, e)}
                          className="flex items-center gap-1 text-[10px] text-[#D4AF37] hover:underline font-semibold cursor-pointer"
                        >
                          <span>
                            {collapsedThreads[comment.id]
                              ? (language === 'ar'
                                  ? `عرض الردود (${comment.replies.length})`
                                  : `View ${comment.replies.length} replies`)
                              : (language === 'ar' ? 'إخفاء الردود' : 'Hide replies')}
                          </span>
                          <ChevronRight
                            className={`w-3 h-3 transition-transform duration-200 ${
                              collapsedThreads[comment.id] ? '' : 'rotate-90'
                            }`}
                          />
                        </button>
                      )}
                    </div>

                    {/* ========================================================
                        NESTED REPLIES THREAD TREE
                       ======================================================== */}
                    {comment.replies && comment.replies.length > 0 && !collapsedThreads[comment.id] && (
                      <div className="mt-2.5 ml-4 sm:ml-5 pl-3 sm:pl-3.5 border-l-2 border-[#D4AF37]/35 space-y-2 pt-1">
                        {comment.replies.map((reply) => (
                          <div
                            key={reply.id}
                            className="p-2.5 sm:p-3 rounded-xl bg-slate-900/80 border border-slate-800/90 hover:border-slate-700/80 transition-all text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <img
                                  src={reply.userAvatar}
                                  alt={reply.userName}
                                  className="w-6 h-6 rounded-full object-cover border border-[#D4AF37]/40"
                                  referrerPolicy="no-referrer"
                                />
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-white text-[11px]">{reply.userName}</span>
                                  {reply.isAuthor && (
                                    <span className="px-1.5 py-0.2 rounded-full bg-[#D4AF37] text-slate-950 text-[8px] font-bold">
                                      Author
                                    </span>
                                  )}
                                  {reply.replyToUserName && (
                                    <span className="text-[10px] text-slate-400 font-arabic flex items-center gap-1">
                                      <span className="text-slate-500">↳</span>
                                      <span className="text-[#D4AF37] font-medium">@{reply.replyToUserName}</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span className="text-[9px] text-slate-500 font-mono">{reply.timestamp}</span>
                            </div>

                            {editingCommentId === reply.id ? (
                              <div className="pl-8 flex items-center gap-2">
                                <input
                                  type="text"
                                  value={editingCommentText}
                                  onChange={(e) => setEditingCommentText(e.target.value)}
                                  className="flex-1 py-1 px-2 rounded-lg bg-slate-950 border border-[#D4AF37]/60 text-xs text-white focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditedComment(commentModalPost.id, reply.id)}
                                  className="px-2 py-1 rounded-lg bg-[#D4AF37] text-slate-950 font-bold text-[10px] cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCommentId(null);
                                    setEditingCommentText('');
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 text-[10px] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <p className="text-slate-300 font-arabic pl-8 leading-relaxed text-xs">
                                {reply.text}
                                {reply.isEdited && (
                                  <span className="ml-1.5 text-[9px] text-slate-500">(edited)</span>
                                )}
                              </p>
                            )}

                            <div className="pl-8 pt-0.5 flex items-center gap-3.5 text-[10px] text-slate-400">
                              <button
                                onClick={() => handleToggleCommentLike(reply, commentModalPost)}
                                className={`flex items-center gap-1 transition-all cursor-pointer ${
                                  reply.isLiked ? 'text-rose-400 font-bold' : 'hover:text-white'
                                }`}
                                title={reply.isLiked ? 'Unlike' : 'Like'}
                              >
                                <Heart className={`w-3 h-3 ${reply.isLiked ? 'fill-current text-rose-500' : ''}`} />
                                <span>{reply.likesCount || 0}</span>
                              </button>

                              {/* Direct Reply to this reply */}
                              <button
                                onClick={(e) => handleStartReply(reply, comment.id, e)}
                                className="flex items-center gap-1 text-slate-400 hover:text-[#D4AF37] font-semibold transition-colors cursor-pointer"
                                title={language === 'ar' ? 'الرد على هذا التعليق' : 'Reply to this comment'}
                              >
                                <CornerDownRight className="w-3 h-3 text-[#D4AF37]" />
                                <span>{language === 'ar' ? 'رد' : 'Reply'}</span>
                              </button>

                              {firebaseUser &&
                                reply.authorUid === firebaseUser.uid &&
                                reply.isPersistedSubcollection && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingCommentId(reply.id);
                                        setEditingCommentText(reply.text);
                                      }}
                                      className="flex items-center gap-1 text-slate-400 hover:text-[#D4AF37] cursor-pointer"
                                      title="Edit reply"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteOwnComment(commentModalPost.id, reply.id)}
                                      className="flex items-center gap-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                                      title="Delete reply"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </>
                                )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Quick Prompt Suggestion Chips */}
            <div className="px-4 py-2 border-t border-slate-800/80 bg-[#090F24]/60 flex items-center gap-2 overflow-x-auto no-scrollbar">
              <span className="text-[10px] text-[#D4AF37] font-bold uppercase shrink-0 font-arabic">
                {language === 'ar' ? 'اقتراحات سريعة:' : 'Quick ask:'}
              </span>
              {[
                language === 'ar' ? 'هل سبب أي تحسس أو حبوب؟ ✨' : 'Any breakouts or tingling? ✨',
                language === 'ar' ? 'كام نقطة بتكفي في الاستخدام؟' : 'How many drops per use?',
                language === 'ar' ? 'مناسب للبشرة الحساسة؟ 🌿' : 'Safe for sensitive skin? 🌿',
                language === 'ar' ? 'هل يناسب الاستخدام اليومي؟' : 'Safe for daily use?',
              ].map((suggestion, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setCommentModalInput(suggestion)}
                  className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700/80 hover:border-[#D4AF37] text-[10px] text-slate-300 hover:text-white shrink-0 transition-all cursor-pointer font-arabic"
                >
                  {suggestion}
                </button>
              ))}
            </div>

            {/* Replying Indicator Banner if user clicked 'Reply' */}
            {replyingTo && (
              <div className="px-4 py-2 bg-[#090F24] border-t border-b border-[#D4AF37]/40 flex items-center justify-between animate-in fade-in duration-150">
                <div className="flex items-center gap-2 text-xs min-w-0">
                  <div className="w-5 h-5 rounded-full bg-[#D4AF37]/20 flex items-center justify-center shrink-0">
                    <CornerDownRight className="w-3 h-3 text-[#D4AF37]" />
                  </div>
                  <span className="text-slate-300 font-arabic truncate">
                    {language === 'ar' ? 'الرد مباشرة على' : 'Replying directly to'}{' '}
                    <strong className="text-[#D4AF37]">@{replyingTo.userName}</strong>
                    {replyingTo.textPreview && (
                      <span className="text-slate-400 text-[11px] ml-1.5 hidden sm:inline">
                        "{replyingTo.textPreview}..."
                      </span>
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCancelReply}
                  className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
                  title={language === 'ar' ? 'إلغاء الرد' : 'Cancel reply'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Bottom Sticky Composer */}
            <form
              onSubmit={handleSubmitModalComment}
              className="p-3.5 sm:p-4 border-t border-slate-800 bg-[#070D1E] flex items-center gap-2"
            >
              <img
                src={activeAuthorAvatar}
                alt={activeAuthorName}
                className="w-8 h-8 rounded-full object-cover border border-[#D4AF37]/50 shrink-0"
              />
              <div className="flex-1 relative">
                <input
                  type="text"
                  required
                  value={commentModalInput}
                  onChange={(e) => setCommentModalInput(e.target.value)}
                  placeholder={
                    replyingTo
                      ? (language === 'ar'
                          ? `اكتبي ردكِ على @${replyingTo.userName}...`
                          : `Reply directly to @${replyingTo.userName}...`)
                      : (language === 'ar'
                          ? 'شاركي رأيكِ أو اسألي عن التركيبة...'
                          : 'Write a response or ask about formula...')
                  }
                  className="w-full py-2.5 pl-3 pr-9 bg-[#0B1226] border border-slate-700 focus:border-[#D4AF37] rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none transition-all font-arabic"
                />
                <button
                  type="button"
                  onClick={() => setCommentModalInput((prev) => prev + ' ✨')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#D4AF37]"
                >
                  <Smile className="w-4 h-4" />
                </button>
              </div>
              <button
                type="submit"
                disabled={!commentModalInput.trim() || isSubmittingComment}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs shadow-md shadow-[#D4AF37]/20 hover:brightness-105 active:scale-95 disabled:opacity-40 transition-all cursor-pointer shrink-0 flex items-center gap-1.5 font-arabic"
              >
                <span>{replyingTo ? (language === 'ar' ? 'إرسال الرد' : 'Reply') : (language === 'ar' ? 'إرسال' : 'Send')}</span>
                <Send className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
