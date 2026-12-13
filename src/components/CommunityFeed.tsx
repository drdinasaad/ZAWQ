import React, { useState, useEffect, useMemo } from 'react';
import {
  Heart,
  MessageCircle,
  Share2,
  Users,
  Sparkles,
  Send,
  Plus,
  Bookmark,
  CheckCircle2,
  Search,
  ArrowLeft,
  ArrowRight,
  Bell,
  SlidersHorizontal,
  CornerDownRight,
  Clock,
  Flame,
  ArrowDownUp,
  BookOpen,
  AlertCircle,
  X,
  Check,
  Pencil,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, ProductStatus } from '../types';
import {
  findProductByIdOrAlias,
  findRankByIdOrAlias,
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
  deriveCommentIsAuthor,
  syncNewPostToFirestore,
  loadModerationState,
  hidePostLocally,
  reportPostLocally,
  saveModerationStateLocally,
  mergeModerationStates,
  hidePostInFirestore,
  reportPostInFirestore,
  fetchUserModeratedPostsFromFirestore,
  FeedPost,
  FeedComment,
  INITIAL_FEED_POSTS,
} from '../services/feedService';
import {
  validatePostImageFile,
  uploadPostImageToStorage,
  deletePostImageFromStorageByUrl,
  deletePostImageFromStorageByPath,
} from '../services/postImageUploadService';
import type { TasteDNAProfile } from '../services/tasteDnaService';
import { useAuth } from '../contexts/AuthContext';
import { resolveUserScope } from '../services/userStorage';
import { AvatarWithFallback, MediaWithFallback } from './social/AvatarWithFallback';
import {
  MainView,
  BeautyClub,
  ClubShelfProduct,
  ClubChatMessage,
  ClubNotification,
  SocialMemberProfile,
  INITIAL_CLUBS,
  INITIAL_NOTIFICATIONS,
  FRIENDS_STRIP_LIST,
  loadSocialUserState,
  saveSocialUserState,
  normalizeAuthorKey,
  resolveMemberProfile,
} from './social/socialTypes';
import { SocialPostCard } from './social/SocialPostCard';
import { SocialMemberProfileView } from './social/SocialMemberProfileView';
import {
  SocialDiscoverCommunities,
  SocialClubRoom,
  SocialMyClubsView,
} from './social/SocialCommunitiesView';
import {
  CreatePostModal,
  CreateClubModal,
  AddShelfProductModal,
  CommentsModal,
} from './social/SocialModals';

interface CommunityFeedProps {
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  tasteDna?: TasteDNAProfile;
  onOpenEducation?: () => void;
  onOpenAuth?: () => void;
  onToggleWishlist: (productId: string) => void;
  onOpenProductDetail: (product: Product) => void;
  onToggleCompare?: (product: Product, e?: React.MouseEvent) => void;
  onOpenPublicLibrary?: (username: string) => void;
  comparingProductIds?: string[];
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const CommunityFeed: React.FC<CommunityFeedProps> = ({
  products,
  userRanks,
  tasteDna,
  onOpenEducation,
  onOpenAuth,
  onToggleWishlist,
  onOpenProductDetail,
  onToggleCompare,
  onOpenPublicLibrary,
  comparingProductIds = [],
  language,
  theme,
}) => {
  const isOuterDark = theme === 'dark';
  const isAr = language === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  const { userProfile, isAuthenticated, isEmailVerified, firebaseUser, resendVerificationEmail } = useAuth();
  const activeScope = resolveUserScope(firebaseUser?.uid);
  const activeAuthorName = isAuthenticated ? userProfile.name || 'Zawq Member' : isAr ? 'زائرة ذوق' : 'Guest Visitor';
  const activeAuthorAvatar =
    (isAuthenticated && userProfile.avatarUrl) || '';

  // Navigation
  const [currentView, setCurrentView] = useState<MainView>('discover');
  const [previousView, setPreviousView] = useState<MainView>('discover');
  const [socialToggle, setSocialToggle] = useState<'friends' | 'communities'>('friends');
  const [selectedMemberProfile, setSelectedMemberProfile] = useState<SocialMemberProfile | null>(null);

  // Scoped Social Persistence (follows, joined clubs, custom clubs, chat, shelf, read notifs, bio)
  const [socialUserState, setSocialUserState] = useState(() => loadSocialUserState(activeScope));
  useEffect(() => {
    setSocialUserState(loadSocialUserState(activeScope));
    const localModeration = loadModerationState(activeScope);
    setModerationState(localModeration);
    setPostMenuOpenId(null);

    if (!firebaseUser?.uid || firebaseUser.isAnonymous) return;
    let cancelled = false;
    fetchUserModeratedPostsFromFirestore(firebaseUser.uid)
      .then((cloudModeration) => {
        if (cancelled) return;
        const merged = mergeModerationStates(localModeration, cloudModeration);
        saveModerationStateLocally(merged, activeScope);
        setModerationState(merged);
      })
      .catch(() => {
        // Non-fatal; local moderation state remains active
      });
    return () => {
      cancelled = true;
    };
  }, [activeScope, firebaseUser?.uid, firebaseUser?.isAnonymous]);

  const updateSocialUserState = (updater: (prev: typeof socialUserState) => typeof socialUserState) => {
    setSocialUserState((prev) => {
      const next = updater(prev);
      saveSocialUserState(next, activeScope);
      return next;
    });
  };

  // Feed Data & Firestore Subscriptions
  const [rawPosts, setRawPosts] = useState<FeedPost[]>(INITIAL_FEED_POSTS);
  const [postLikesMap, setPostLikesMap] = useState<
    Record<string, { subcollectionLikesCount: number; isLiked: boolean }>
  >({});
  const [postSubCommentsMap, setPostSubCommentsMap] = useState<Record<string, FeedComment[]>>({});
  const [commentLikesMap, setCommentLikesMap] = useState<
    Record<string, { likesCount: number; isLiked: boolean }>
  >({});
  const [moderationState, setModerationState] = useState(() => loadModerationState(activeScope));

  // Feedback Banners / Toasts
  const [feedActionNotice, setFeedActionNotice] = useState<string | null>(null);
  const [socialToast, setSocialToast] = useState<string | null>(null);
  const showSocialToast = (msg: string) => {
    setSocialToast(msg);
    setTimeout(() => {
      setSocialToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  // Club State hydrated with user persistence
  const clubs: BeautyClub[] = useMemo(() => {
    const joinedSet = new Set(socialUserState.joinedClubIds);
    const mergedBase = INITIAL_CLUBS.map((c) => {
      const customMsgs = socialUserState.clubMessagesMap[c.id] || [];
      const customShelf = socialUserState.clubShelvesMap[c.id];
      return {
        ...c,
        isJoined: joinedSet.has(c.id),
        chatMessages: [...c.chatMessages, ...customMsgs],
        shelfProducts: customShelf ? customShelf : c.shelfProducts,
      };
    });
    const customList = socialUserState.customClubs.map((c) => {
      const customMsgs = socialUserState.clubMessagesMap[c.id] || [];
      const customShelf = socialUserState.clubShelvesMap[c.id];
      return {
        ...c,
        isJoined: joinedSet.has(c.id),
        chatMessages: [...c.chatMessages, ...customMsgs],
        shelfProducts: customShelf ? customShelf : c.shelfProducts,
      };
    });
    return [...customList, ...mergedBase];
  }, [socialUserState]);

  const [activeClubId, setActiveClubId] = useState<string>(INITIAL_CLUBS[0].id);
  const activeClub = useMemo(
    () => clubs.find((c) => c.id === activeClubId) || clubs[0],
    [clubs, activeClubId]
  );

  const notifications: ClubNotification[] = useMemo(() => {
    const readSet = new Set(socialUserState.readNotificationIds);
    return INITIAL_NOTIFICATIONS.map((n) => ({
      ...n,
      unread: !readSet.has(n.id),
    }));
  }, [socialUserState.readNotificationIds]);
  const unreadNotifCount = notifications.filter((n) => n.unread).length;

  // Filters & Search
  const [selectedClubCategory, setSelectedClubCategory] = useState<string>('All');
  const [clubSearchQuery, setClubSearchQuery] = useState('');
  const [myClubsTab, setMyClubsTab] = useState<'joined' | 'created'>('joined');
  const [notifTab, setNotifTab] = useState<'all' | 'clubs' | 'activity'>('all');
  const [clubDetailTab, setClubDetailTab] = useState<'chat' | 'shelf' | 'info'>('chat');
  const [clubChatInput, setClubChatInput] = useState('');

  // Feed filter & search
  const [feedFilterTab, setFeedFilterTab] = useState<'for-you' | 'following' | 'twins'>('for-you');
  const [feedSearchQuery, setFeedSearchQuery] = useState('');
  const [isFeedSearchOpen, setIsFeedSearchOpen] = useState(false);
  const [postMenuOpenId, setPostMenuOpenId] = useState<string | null>(null);
  const [inlineCommentInputs, setInlineCommentInputs] = useState<Record<string, string>>({});

  // Post Detail & Comments Modal States
  const [activePostId, setActivePostId] = useState<string>(INITIAL_FEED_POSTS[0].id);
  const [postDetailCommentInput, setPostDetailCommentInput] = useState('');
  const [isCommentsModalOpen, setIsCommentsModalOpen] = useState(false);
  const [commentModalPostId, setCommentModalPostId] = useState<string | null>(null);
  const [commentModalInput, setCommentModalInput] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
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

  // Modals
  const [isConfirmLeaveClubOpen, setIsConfirmLeaveClubOpen] = useState(false);
  const [isCreateClubOpen, setIsCreateClubOpen] = useState(false);
  const [isAddProductShelfOpen, setIsAddProductShelfOpen] = useState(false);
  const [newClubName, setNewClubName] = useState('');
  const [newClubDesc, setNewClubDesc] = useState('');
  const [newClubCategory, setNewClubCategory] = useState<'Skincare' | 'Perfume' | 'Makeup' | 'Body'>('Skincare');

  const [isCreatePostOpen, setIsCreatePostOpen] = useState(false);
  const [isPublishingPost, setIsPublishingPost] = useState(false);
  const [createPostError, setCreatePostError] = useState<string | null>(null);
  const [newPostSelectedProductId, setNewPostSelectedProductId] = useState<string>(
    products[0]?.id || ''
  );
  const [newPostTier, setNewPostTier] = useState<'favorite' | 'recommend' | 'maybe' | 'skip'>('favorite');
  const [newPostBenefit, setNewPostBenefit] = useState('Barrier Repair & Redness Relief');
  const [newPostDuration, setNewPostDuration] = useState<'< 1 week' | '1-4 weeks' | '1-3 months' | '3+ months'>('1-4 weeks');
  const [newPostSkinType, setNewPostSkinType] = useState<'Oily' | 'Dry' | 'Sensitive' | 'Combination' | 'All'>('All');
  const [newPostAcquisition, setNewPostAcquisition] = useState<'self_purchased' | 'sample' | 'gifted'>('self_purchased');
  const [newPostLikedAspects, setNewPostLikedAspects] = useState('');
  const [newPostDislikedAspects, setNewPostDislikedAspects] = useState('');
  const [newPostText, setNewPostText] = useState('');
  const [newPostPreviewImage, setNewPostPreviewImage] = useState<string | null>(null);
  const [newPostImageFile, setNewPostImageFile] = useState<File | null>(null);
  const [newPostUploadProgress, setNewPostUploadProgress] = useState<number | null>(null);
  const [newPostImageError, setNewPostImageError] = useState<string | null>(null);
  const [newPostIsSponsored, setNewPostIsSponsored] = useState(false);

  const revokePreviewBlobUrl = (url: string | null) => {
    if (url && url.startsWith('blob:') && typeof URL !== 'undefined') {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore cleanup errors
      }
    }
  };

  useEffect(() => {
    return () => {
      revokePreviewBlobUrl(newPostPreviewImage);
    };
  }, [newPostPreviewImage]);

  const handleSelectPostImageFile = (file: File | null) => {
    setNewPostImageError(null);
    setNewPostUploadProgress(null);
    if (!file) {
      revokePreviewBlobUrl(newPostPreviewImage);
      setNewPostImageFile(null);
      setNewPostPreviewImage(null);
      return;
    }
    const check = validatePostImageFile(file);
    if (!check.ok) {
      revokePreviewBlobUrl(newPostPreviewImage);
      setNewPostImageFile(null);
      setNewPostPreviewImage(null);
      setNewPostImageError(isAr ? check.errorAr || check.errorEn || null : check.errorEn || null);
      return;
    }
    revokePreviewBlobUrl(newPostPreviewImage);
    setNewPostImageFile(file);
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      setNewPostPreviewImage(URL.createObjectURL(file));
    }
  };

  useEffect(() => {
    if (!newPostSelectedProductId && products[0]?.id) {
      setNewPostSelectedProductId(products[0].id);
    }
  }, [products, newPostSelectedProductId]);

  // Close menus on outside click
  useEffect(() => {
    if (!postMenuOpenId) return;
    const handleDocClick = () => setPostMenuOpenId(null);
    window.addEventListener('click', handleDocClick);
    return () => window.removeEventListener('click', handleDocClick);
  }, [postMenuOpenId]);

  // Hydrated Posts
  const posts: FeedPost[] = useMemo(() => {
    const hydrateCommentTree = (
      postId: string,
      postAuthorUid: string | undefined,
      list: FeedComment[]
    ): FeedComment[] =>
      list.map((c) => {
        const stats = commentLikesMap[`${postId}::${c.id}`];
        return {
          ...c,
          isAuthor: deriveCommentIsAuthor(postAuthorUid, c.authorUid),
          likesCount: stats ? stats.likesCount : c.likesCount || 0,
          isLiked: stats ? stats.isLiked : Boolean(c.isLiked),
          replies: c.replies ? hydrateCommentTree(postId, postAuthorUid, c.replies) : [],
        };
      });

    return rawPosts.map((post) => {
      if (!post.isFirestoreBacked) {
        return {
          ...post,
          comments: hydrateCommentTree(post.id, post.authorUid, post.comments || []),
        };
      }
      const likesEntry = postLikesMap[post.id];
      const baseLikes = typeof post.baseLikesCount === 'number' ? post.baseLikesCount : post.likesCount || 0;
      const mergedLikesCount = baseLikes + (likesEntry ? likesEntry.subcollectionLikesCount : 0);
      const isLiked = likesEntry ? likesEntry.isLiked : false;

      const subComments = hydrateCommentTree(post.id, post.authorUid, postSubCommentsMap[post.id] || []);
      const legacy = hydrateCommentTree(
        post.id,
        post.authorUid,
        Array.isArray(post.legacyComments) ? post.legacyComments : post.comments || []
      );
      const seenIds = new Set(subComments.map((c) => c.id));
      const mergedComments = [...legacy.filter((c) => !seenIds.has(c.id)), ...subComments];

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

  // Firestore Feed Listeners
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

  // Comment sorting helpers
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

  const getSortedComments = (comments: FeedComment[] = []): FeedComment[] => {
    if (!comments || comments.length <= 1) return comments || [];
    const list = [...comments];
    if (commentSortBy === 'most-liked') {
      return list.sort((a, b) => {
        const aLikes = (a.likesCount || 0) + (a.isLiked ? 1 : 0);
        const bLikes = (b.likesCount || 0) + (b.isLiked ? 1 : 0);
        if (bLikes !== aLikes) return bLikes - aLikes;
        return parseCommentTime(a.timestamp) - parseCommentTime(b.timestamp);
      });
    }
    if (commentSortBy === 'oldest') {
      return list.sort((a, b) => parseCommentTime(b.timestamp) - parseCommentTime(a.timestamp));
    }
    return list.sort((a, b) => parseCommentTime(a.timestamp) - parseCommentTime(b.timestamp));
  };

  // Auth / Verification Gate
  const ensureVerifiedSocialActor = (): boolean => {
    if (!isAuthenticated || !firebaseUser) {
      onOpenAuth?.();
      return false;
    }
    if (!isEmailVerified) {
      setFeedActionNotice(
        isAr
          ? 'يرجى تأكيد بريدكِ الإلكتروني أولاً للمشاركة بالإعجابات والتعليقات والمنشورات.'
          : 'Please verify your email address before liking, commenting, or posting.'
      );
      return false;
    }
    setFeedActionNotice(null);
    return true;
  };

  // Persistent Author Follow Toggle
  const isAuthorFollowed = (authorName?: string | null) => {
    const key = normalizeAuthorKey(authorName);
    return Boolean(key && socialUserState.followedAuthors.includes(key));
  };

  const handleToggleFollowAuthor = (authorName: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const key = normalizeAuthorKey(authorName);
    if (!key) return;
    const currentlyFollowed = socialUserState.followedAuthors.includes(key);
    updateSocialUserState((prev) => ({
      ...prev,
      followedAuthors: currentlyFollowed
        ? prev.followedAuthors.filter((item) => item !== key)
        : [...prev.followedAuthors, key],
    }));
    showSocialToast(
      currentlyFollowed
        ? isAr
          ? `تم إلغاء متابعة ${authorName}`
          : `Unfollowed ${authorName}`
        : isAr
        ? `تتابعين الآن ${authorName}`
        : `Now following ${authorName}`
    );
  };

  // Open Member Profile
  const handleOpenMemberProfile = (member: SocialMemberProfile) => {
    setPreviousView(currentView);
    setSelectedMemberProfile(member);
    setCurrentView('member-profile');
  };

  const handleOpenPostDetail = (post: FeedPost) => {
    setPreviousView(currentView);
    setActivePostId(post.id);
    setDetailReplyingTo(null);
    setCurrentView('post-detail');
  };

  // Toggle translation
  const handleToggleTranslation = (postId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setRawPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, showTranslation: !p.showTranslation } : p))
    );
  };

  // Share Post
  const handleSharePost = async (post: FeedPost, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const shareData = {
      title: `${post.productName} — ${post.productBrand} | Zawq`,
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
        showSocialToast(isAr ? 'تمت مشاركة التجربة بنجاح' : 'Review shared successfully');
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(`${shareData.title}\n${shareData.text}\n${shareData.url}`);
      showSocialToast(isAr ? 'تم نسخ رابط التجربة للحافظة' : 'Review link copied to clipboard');
    } catch {
      showSocialToast(isAr ? 'تعذر نسخ الرابط تلقائياً' : 'Could not copy link automatically');
    }
  };

  // Post Like
  const handleToggleLike = async (post: FeedPost, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!ensureVerifiedSocialActor()) return;

    const nextLiked = !post.isLiked;
    if (post.isFirestoreBacked) {
      const res = await togglePostLikeInFirestore(post.id, nextLiked);
      if (!res.ok) {
        setFeedActionNotice(res.error || (isAr ? 'تعذر تحديث الإعجاب.' : 'Could not update like.'));
      }
      return;
    }

    const nextCount = nextLiked ? post.likesCount + 1 : Math.max(0, post.likesCount - 1);
    setRawPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, isLiked: nextLiked, likesCount: nextCount } : p))
    );
  };

  // Inline Quick Comment
  const handleInlineCommentSubmit = async (postId: string, e: React.FormEvent) => {
    e.preventDefault();
    const text = (inlineCommentInputs[postId] || '').trim();
    if (!text) return;
    if (!ensureVerifiedSocialActor()) return;

    const targetPost = posts.find((p) => p.id === postId);
    if (!targetPost) return;

    const commentId = `c-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const isPostAuthor = Boolean(
      targetPost.authorUid && firebaseUser?.uid && targetPost.authorUid === firebaseUser.uid
    );

    if (targetPost.isFirestoreBacked) {
      setInlineCommentInputs((prev) => ({ ...prev, [postId]: '' }));
      const res = await createFeedCommentInFirestore(postId, {
        id: commentId,
        userName: activeAuthorName,
        userAvatar: activeAuthorAvatar,
        text,
      });
      if (!res.ok) {
        setFeedActionNotice(res.error || (isAr ? 'تعذر نشر التعليق.' : 'Could not post comment.'));
        return;
      }
    } else {
      const newComment: FeedComment = {
        id: commentId,
        authorUid: firebaseUser?.uid,
        userName: activeAuthorName,
        userAvatar: activeAuthorAvatar,
        text,
        timestamp: isAr ? 'الآن' : 'Just now',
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

    showSocialToast(isAr ? 'تمت إضافة تعليقكِ' : 'Comment added');
  };

  // Comments Modal Submit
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
        parentId: replyingTo ? replyingTo.commentId : null,
        rootParentId: replyingTo ? replyingTo.rootParentId : null,
        replyToUserName: replyingTo ? replyingTo.userName : null,
      });
      setIsSubmittingComment(false);
      if (!res.ok) {
        setFeedActionNotice(res.error || (isAr ? 'تعذر إرسال التعليق.' : 'Could not submit comment.'));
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
          timestamp: isAr ? 'الآن' : 'Just now',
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
          timestamp: isAr ? 'الآن' : 'Just now',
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

    showSocialToast(isAr ? 'تم نشر تعليقكِ' : 'Comment posted');
  };

  // Post Detail Comment Submit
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
        parentId: detailReplyingTo ? detailReplyingTo.commentId : null,
        rootParentId: detailReplyingTo ? detailReplyingTo.rootParentId : null,
        replyToUserName: detailReplyingTo ? detailReplyingTo.userName : null,
      });
      if (!res.ok) {
        setFeedActionNotice(res.error || (isAr ? 'تعذر إرسال التعليق.' : 'Could not submit comment.'));
        return;
      }
      if (detailReplyingTo) {
        setCollapsedThreads((prev) => ({ ...prev, [detailReplyingTo.rootParentId]: false }));
        setDetailReplyingTo(null);
      }
      setPostDetailCommentInput('');
      showSocialToast(isAr ? 'تم نشر تعليقكِ' : 'Comment posted');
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
        timestamp: isAr ? 'الآن' : 'Just now',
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
        timestamp: isAr ? 'الآن' : 'Just now',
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
    showSocialToast(isAr ? 'تم نشر تعليقكِ' : 'Comment posted');
  };

  // Comment Like / Edit / Delete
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

    const toggleRecursive = (list: FeedComment[]): FeedComment[] =>
      list.map((c) => {
        if (c.id === comment.id) {
          const count = nextLiked ? (c.likesCount || 0) + 1 : Math.max(0, (c.likesCount || 1) - 1);
          return { ...c, isLiked: nextLiked, likesCount: count };
        }
        return c.replies?.length ? { ...c, replies: toggleRecursive(c.replies) } : c;
      });

    setRawPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, comments: toggleRecursive(p.comments) } : p))
    );
  };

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
    showSocialToast(isAr ? 'تم تحديث التعليق' : 'Comment updated');
  };

  const handleDeleteOwnComment = async (postId: string, commentId: string) => {
    if (!ensureVerifiedSocialActor()) return;
    const res = await deleteFeedCommentInFirestore(postId, commentId);
    if (!res.ok) {
      setFeedActionNotice(res.error || 'Could not delete comment.');
      return;
    }
    showSocialToast(isAr ? 'تم حذف التعليق' : 'Comment deleted');
  };

  const handleDeleteOwnPost = async (post: FeedPost) => {
    if (!ensureVerifiedSocialActor()) return;
    if (post.authorUid !== firebaseUser?.uid) return;
    if (post.isFirestoreBacked) {
      const res = await deleteFeedPostInFirestore(post.id);
      if (!res.ok) {
        setFeedActionNotice(res.error || 'Could not delete post.');
        return;
      }
      void deletePostImageFromStorageByUrl(post.afterImage);
      void deletePostImageFromStorageByUrl(post.beforeImage);
    } else {
      setRawPosts((prev) => prev.filter((p) => p.id !== post.id));
    }
    setPostMenuOpenId(null);
    showSocialToast(isAr ? 'تم حذف المنشور' : 'Post deleted');
  };

  // Publish New Post
  const handleCreateNewPost = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatePostError(null);
    setNewPostImageError(null);
    if (!newPostText.trim()) {
      setCreatePostError(isAr ? 'يرجى كتابة تجربتكِ قبل النشر.' : 'Please write your review before publishing.');
      return;
    }
    if (!isAuthenticated || !firebaseUser) {
      setIsCreatePostOpen(false);
      onOpenAuth?.();
      return;
    }
    if (!ensureVerifiedSocialActor()) {
      setCreatePostError(
        isAr
          ? 'يرجى تأكيد بريدكِ الإلكتروني أولاً لتتمكني من النشر.'
          : 'Please verify your email first before publishing.'
      );
      return;
    }

    setIsPublishingPost(true);
    const postId = `post-${Date.now()}`;
    let uploadedAfterImageUrl: string | undefined;
    let uploadedAfterImagePath: string | undefined;

    if (newPostImageFile) {
      setNewPostUploadProgress(5);
      const uploadRes = await uploadPostImageToStorage({
        uid: firebaseUser.uid,
        postId,
        file: newPostImageFile,
        onProgress: (pct) => setNewPostUploadProgress(pct),
      });
      if (!uploadRes.ok || !uploadRes.url) {
        setIsPublishingPost(false);
        setNewPostUploadProgress(null);
        setCreatePostError(
          uploadRes.error || (isAr ? 'تعذر رفع الصورة. حاولي مرة أخرى.' : 'Could not upload photo. Please try again.')
        );
        return;
      }
      uploadedAfterImageUrl = uploadRes.url;
      uploadedAfterImagePath = uploadRes.storagePath;
    }

    const matchedProd =
      findProductByIdOrAlias(products, newPostSelectedProductId) || products[0];

    const newPost: FeedPost = {
      id: postId,
      authorUid: firebaseUser.uid,
      userName: activeAuthorName,
      userAvatar: activeAuthorAvatar,
      userCity: 'Cairo, Egypt',
      userTag: `${newPostSkinType} Skin`,
      // Server rules enforce isVerified == false on client post creation (admin-only badge).
      isVerified: false,
      timestamp: isAr ? 'الآن' : 'Just now',
      createdAtMs: Date.now(),
      productId: matchedProd.id,
      productName: matchedProd.name,
      productBrand: matchedProd.brand,
      productImage: matchedProd.imageUrl,
      afterImage: uploadedAfterImageUrl,
      benefitTag: `✦ ${newPostBenefit}`,
      rating: newPostTier === 'favorite' ? 5.0 : newPostTier === 'recommend' ? 4.5 : newPostTier === 'maybe' ? 3.5 : 2.0,
      samplePriceEgp: 0,
      tier: newPostTier,
      reviewTextEn: newPostText.trim(),
      reviewTextAr: newPostText.trim(),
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
    setIsPublishingPost(false);
    setNewPostUploadProgress(null);
    if (!res.ok) {
      if (uploadedAfterImagePath) {
        void deletePostImageFromStorageByPath(uploadedAfterImagePath);
      } else if (uploadedAfterImageUrl) {
        void deletePostImageFromStorageByUrl(uploadedAfterImageUrl);
      }
      setCreatePostError(
        res.error || (isAr ? 'تعذر نشر التجربة الآن. حاولي مرة أخرى.' : 'Could not publish review. Please try again.')
      );
      return;
    }

    setRawPosts((prev) => [newPost, ...prev.filter((p) => p.id !== newPost.id)]);
    setNewPostText('');
    setNewPostLikedAspects('');
    setNewPostDislikedAspects('');
    revokePreviewBlobUrl(newPostPreviewImage);
    setNewPostImageFile(null);
    setNewPostPreviewImage(null);
    setNewPostImageError(null);
    setNewPostIsSponsored(false);
    setIsCreatePostOpen(false);
    setSocialToggle('friends');
    setCurrentView('discover');

    confetti({
      particleCount: 45,
      spread: 55,
      origin: { y: 0.65 },
      colors: ['#D4AF37', '#F3E5AB'],
    });
    showSocialToast(isAr ? 'تم نشر تجربتكِ في مجتمع ذوق بنجاح' : 'Your review is now live on the Friends Feed');
  };

  // Clubs Handlers
  const handleToggleJoin = (clubId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const targetClub = clubs.find((c) => c.id === clubId);
    const alreadyJoined = socialUserState.joinedClubIds.includes(clubId);

    updateSocialUserState((prev) => ({
      ...prev,
      joinedClubIds: alreadyJoined
        ? prev.joinedClubIds.filter((id) => id !== clubId)
        : [...prev.joinedClubIds, clubId],
    }));

    if (!alreadyJoined) {
      confetti({
        particleCount: 40,
        spread: 55,
        origin: { y: 0.6 },
        colors: ['#D4AF37', '#F3E5AB'],
      });
    }

    if (targetClub) {
      const cName = isAr ? targetClub.nameAr : targetClub.nameEn;
      showSocialToast(
        alreadyJoined
          ? isAr
            ? `غادرتِ نادي ${cName}`
            : `Left ${cName}`
          : isAr
          ? `تم الانضمام إلى ${cName}`
          : `Joined ${cName}`
      );
    }
  };

  const handleOpenClub = (club: BeautyClub) => {
    setActiveClubId(club.id);
    if (club.isJoined) {
      setClubDetailTab('chat');
      setCurrentView('club-detail');
    } else {
      setCurrentView('club-preview');
    }
  };

  const handleConfirmLeaveClub = () => {
    if (!activeClub) return;
    updateSocialUserState((prev) => ({
      ...prev,
      joinedClubIds: prev.joinedClubIds.filter((id) => id !== activeClub.id),
    }));
    setIsConfirmLeaveClubOpen(false);
    setCurrentView('discover');
    setSocialToggle('communities');
    showSocialToast(
      isAr
        ? `تمت مغادرة ${activeClub.nameAr}`
        : `Left ${activeClub.nameEn}`
    );
  };

  const handleSendChatMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clubChatInput.trim() || !activeClub) return;

    const newMsg: ClubChatMessage = {
      id: `msg-${Date.now()}`,
      userName: activeAuthorName,
      userAvatar: activeAuthorAvatar,
      isCurrentUser: true,
      text: clubChatInput.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    updateSocialUserState((prev) => ({
      ...prev,
      clubMessagesMap: {
        ...prev.clubMessagesMap,
        [activeClub.id]: [...(prev.clubMessagesMap[activeClub.id] || []), newMsg],
      },
    }));
    setClubChatInput('');
  };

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

    updateSocialUserState((prev) => ({
      ...prev,
      clubShelvesMap: {
        ...prev.clubShelvesMap,
        [activeClub.id]: [shelfItem, ...activeClub.shelfProducts],
      },
    }));
    setIsAddProductShelfOpen(false);
    showSocialToast(isAr ? 'تمت إضافة المنتج للرف المشترك' : 'Added product to shared shelf');
  };

  const handleRemoveProductFromShelf = (shelfItemId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeClub) return;
    updateSocialUserState((prev) => ({
      ...prev,
      clubShelvesMap: {
        ...prev.clubShelvesMap,
        [activeClub.id]: activeClub.shelfProducts.filter((item) => item.id !== shelfItemId),
      },
    }));
    showSocialToast(isAr ? 'تمت إزالة المنتج من الرف' : 'Removed from shared shelf');
  };

  const handleCreateClub = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClubName.trim()) return;

    const clubId = `club-${Date.now()}`;
    const newClub: BeautyClub = {
      id: clubId,
      nameEn: newClubName.trim(),
      nameAr: newClubName.trim(),
      category: newClubCategory,
      descEn: newClubDesc.trim() || 'A beauty community on Zawq for honest product discussions.',
      descAr: newClubDesc.trim() || 'مجتمع جمال على منصة ذوق لتبادل التجارب والآراء الصادقة.',
      coverImage: INITIAL_CLUBS[newClubCategory === 'Perfume' ? 0 : newClubCategory === 'Makeup' ? 2 : newClubCategory === 'Body' ? 3 : 1].coverImage,
      avatarImage: '',
      membersCount: '1',
      membersNumeric: 1,
      isJoined: true,
      isCreatedByMe: true,
      featuredMembers: [],
      chatMessages: [
        {
          id: `welcome-${Date.now()}`,
          userName: 'Zawq Community',
          userAvatar: '',
          text: isAr
            ? 'أهلاً بكِ في ناديكِ الجديد! شاركي أول رسالة أو أضيفي منتجاتكِ المفضلة إلى الرف المشترك.'
            : 'Welcome to your new community! Start a chat or add favorites to the shared shelf.',
          timestamp: isAr ? 'الآن' : 'Just now',
        },
      ],
      shelfProducts: [],
    };

    updateSocialUserState((prev) => ({
      ...prev,
      customClubs: [newClub, ...prev.customClubs],
      joinedClubIds: Array.from(new Set([...prev.joinedClubIds, clubId])),
    }));
    setIsCreateClubOpen(false);
    setNewClubName('');
    setNewClubDesc('');
    setActiveClubId(clubId);
    setClubDetailTab('chat');
    setCurrentView('club-detail');
    showSocialToast(isAr ? 'تم إنشاء المجتمع بنجاح' : 'Community created successfully');
  };

  // Filtered Feed Posts
  const visibleFeedPosts = useMemo(() => {
    return posts.filter((p) => {
      if (moderationState.hiddenIds.includes(p.id)) return false;
      if (feedFilterTab === 'following' && !isAuthorFollowed(p.userName)) return false;
      if (feedFilterTab === 'twins') {
        const isSkinMatch =
          tasteDna?.skinType && tasteDna.skinType !== 'All' && p.reviewerSkinType === tasteDna.skinType;
        if (!isSkinMatch && !p.reviewerTasteTags?.length) return false;
      }
      if (feedSearchQuery.trim()) {
        const q = feedSearchQuery.toLowerCase();
        return (
          p.productName.toLowerCase().includes(q) ||
          p.productBrand.toLowerCase().includes(q) ||
          p.reviewTextEn.toLowerCase().includes(q) ||
          p.reviewTextAr.toLowerCase().includes(q) ||
          p.userName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [posts, moderationState.hiddenIds, feedFilterTab, socialUserState.followedAuthors, tasteDna, feedSearchQuery]);

  // Own Social Profile model
  const ownMemberModel: SocialMemberProfile = useMemo(
    () => ({
      uid: userProfile.uid,
      isCurated: false,
      key: userProfile.uid || normalizeAuthorKey(activeAuthorName),
      name: activeAuthorName,
      nameAr: activeAuthorName,
      handle: isAuthenticated ? `@${userProfile.username || 'member'}` : '@guest',
      avatar: activeAuthorAvatar,
      cityEn: 'Cairo, Egypt',
      cityAr: 'القاهرة، مصر',
      skinTypeEn: tasteDna?.skinType ? `${tasteDna.skinType} Skin` : 'Zawq Member',
      skinTypeAr: tasteDna?.skinType ? `بشرة ${tasteDna.skinType}` : 'عضوة ذوق',
      bioEn: userProfile.bio || 'Member of the Zawq beauty community.',
      bioAr: userProfile.bio || 'عضوة في مجتمع ذوق لمشاركة التجارب الصادقة.',
      isVerified: Boolean(
        isAuthenticated &&
          userProfile.uid &&
          posts.some((p) => p.authorUid === userProfile.uid && p.isVerified === true)
      ),
      followersBase: 0,
      followingBase: socialUserState.followedAuthors.length,
      publicLibrarySlug: userProfile.isLibraryPublic && userProfile.username ? userProfile.username : undefined,
    }),
    [activeAuthorName, activeAuthorAvatar, isAuthenticated, userProfile, posts, tasteDna, socialUserState.followedAuthors.length]
  );

  // Bottom spacing so CompareFloatingBar & MobileBottomNav never overlap feed/composers
  const bottomClearanceClass = comparingProductIds.length > 0 ? 'pb-36 md:pb-28' : 'pb-24 md:pb-12';

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className={`w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 animate-in fade-in duration-300 relative min-h-[82vh] text-start ${bottomClearanceClass}`}
    >
      {/* Inline Action Toast (Zero window.alert) */}
      {socialToast && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-[#0A1128] border border-[#D4AF37] text-[#F5F5F0] text-xs font-bold flex items-center justify-between gap-2 shadow-lg animate-in fade-in duration-150 font-arabic">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span>{socialToast}</span>
          </div>
          <button type="button" onClick={() => setSocialToast(null)} className="text-slate-300 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Email Verification / Permission Banner */}
      {feedActionNotice && (
        <div className="mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-[#0A1128] text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-arabic">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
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
                      ? isAr
                        ? 'تم إرسال رابط التفعيل لبريدكِ الإلكتروني.'
                        : 'Verification email sent. Check your inbox.'
                      : res.error || 'Could not resend verification email.'
                  );
                }}
                className="px-2.5 py-1 rounded-lg bg-[#D4AF37] text-[#0A1128] font-bold text-[11px] cursor-pointer font-arabic"
              >
                {isAr ? 'إعادة إرسال' : 'Resend'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedActionNotice(null)}
              className="p-1 text-[#475569] hover:text-[#0A1128] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ========================================================
          MAIN DISCOVER VIEW: FRIENDS FEED | COMMUNITIES
         ======================================================== */}
      {currentView === 'discover' && (
        <div className="space-y-6">
          {/* Editorial Social Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1
                  className={`font-serif-brand text-2xl sm:text-3xl font-bold tracking-tight ${
                    isOuterDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                  }`}
                >
                  {isAr ? 'مجتمع ذوق' : 'Zawq Social'}
                </h1>
                <span className="text-xs font-semibold text-[#D4AF37] font-arabic">
                  · {isAr ? 'تجارب وأندية الجمال' : 'Community & Clubs'}
                </span>
              </div>
              <p
                className={`text-xs sm:text-[13px] font-arabic mt-1 ${
                  isOuterDark ? 'text-slate-300' : 'text-[#475569]'
                }`}
              >
                {isAr
                  ? 'تابعي تجارب الصديقات، تصفحي تقييمات المنتجات الصادقة، وانضمي لأندية ذوق.'
                  : 'Real reviews from trusted peers, shared shelves, and beauty discussions.'}
              </p>
            </div>

            {/* Clean Toolbar Actions */}
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPreviousView('discover');
                  setCurrentView('my-feed');
                }}
                className={`min-h-[38px] px-3 py-1 rounded-full border flex items-center gap-2 text-xs font-bold cursor-pointer transition-colors font-arabic whitespace-nowrap ${
                  isOuterDark
                    ? 'bg-[#121C38] border-[#1C2541] text-[#F5F5F0] hover:border-[#D4AF37]'
                    : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#0A1128] hover:border-[#D4AF37]'
                }`}
                title={isAr ? 'ملفي الاجتماعي' : 'My Social Profile'}
              >
                <AvatarWithFallback src={activeAuthorAvatar} name={activeAuthorName} sizeClass="w-6 h-6" />
                <span className="hidden xs:inline">{isAr ? 'ملفي' : 'My Profile'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCurrentView('my-clubs')}
                className={`min-h-[38px] px-3 py-1.5 rounded-full border flex items-center gap-1.5 text-xs font-bold cursor-pointer transition-colors font-arabic whitespace-nowrap ${
                  isOuterDark
                    ? 'bg-[#121C38] border-[#1C2541] text-[#F5F5F0] hover:border-[#D4AF37]'
                    : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#0A1128] hover:border-[#D4AF37]'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span className="tabular-nums">
                  {isAr ? 'نواديي' : 'My Clubs'} ({socialUserState.joinedClubIds.length})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCurrentView('notifications')}
                className={`relative min-w-[38px] min-h-[38px] px-2.5 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                  isOuterDark
                    ? 'bg-[#121C38] border-[#1C2541] text-[#F5F5F0] hover:border-[#D4AF37]'
                    : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#0A1128] hover:border-[#D4AF37]'
                }`}
                aria-label={isAr ? 'إشعارات المجتمع' : 'Social notifications'}
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -end-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#D4AF37] text-[#0A1128] text-[10px] font-black flex items-center justify-center tabular-nums">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              {socialToggle === 'friends' && (
                <button
                  type="button"
                  onClick={() => {
                    setCreatePostError(null);
                    setIsCreatePostOpen(true);
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#D4AF37] text-[#0A1128] font-bold text-xs inline-flex items-center gap-1.5 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic shadow-sm whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>{isAr ? 'مشاركة تجربة' : 'Share Experience'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Primary Switch: Aligned Full-Column Segmented Control */}
          <div className="w-full grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#FFFFFF] border border-[#E5DFD3] shadow-sm">
            <button
              type="button"
              onClick={() => setSocialToggle('friends')}
              className={`min-h-[40px] py-2 px-4 text-xs sm:text-sm font-bold rounded-lg transition-all cursor-pointer text-center font-arabic ${
                socialToggle === 'friends'
                  ? 'bg-[#0A1128] text-[#D4AF37] shadow-sm'
                  : 'text-[#475569] hover:text-[#0A1128]'
              }`}
            >
              {isAr ? 'تحديثات الأصدقاء' : 'Friends Feed'}
            </button>
            <button
              type="button"
              onClick={() => setSocialToggle('communities')}
              className={`min-h-[40px] py-2 px-4 text-xs sm:text-sm font-bold rounded-lg transition-all cursor-pointer text-center font-arabic ${
                socialToggle === 'communities'
                  ? 'bg-[#0A1128] text-[#D4AF37] shadow-sm'
                  : 'text-[#475569] hover:text-[#0A1128]'
              }`}
            >
              {isAr ? 'المجتمعات والنوادي' : 'Communities'}
            </button>
          </div>

          {/* ========================================================
              TAB A: FRIENDS FEED
             ======================================================== */}
          {socialToggle === 'friends' && (
            <div
              data-section="friends-feed"
              className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start animate-in fade-in duration-200"
            >
              {/* Right Rail on Desktop / Top Strip on Mobile: Friends & Active Clubs */}
              <aside className="order-1 lg:order-2 lg:sticky lg:top-24 space-y-5 min-w-0">
                {/* Unified Friends Strip + Latest Activity Highlight */}
                <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-4 sm:p-5 shadow-[0_2px_12px_rgba(10,17,40,0.05)] space-y-4 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs sm:text-sm font-bold text-[#0A1128] font-arabic">
                      {isAr ? 'أصدقاء ومُراجِعات نشطات' : 'Friends & Active Reviewers'}
                    </h2>
                    <span className="text-xs text-[#64748B] font-arabic lg:hidden">
                      {isAr ? 'اضغطي لفتح الملف' : 'Tap profile'}
                    </span>
                  </div>

                  <div className="flex items-start gap-4 max-w-full overflow-x-auto no-scrollbar py-0.5 lg:grid lg:grid-cols-3 lg:gap-x-3 lg:gap-y-4 lg:overflow-visible">
                    {/* Add Experience Circle */}
                    <button
                      type="button"
                      onClick={() => {
                        setCreatePostError(null);
                        setIsCreatePostOpen(true);
                      }}
                      className="flex flex-col items-center gap-1.5 shrink-0 w-14 lg:w-full cursor-pointer group"
                    >
                      <div className="w-12 h-12 rounded-full border-2 border-dashed border-[#D4AF37] bg-[#FAF8F4] group-hover:bg-[#D4AF37]/15 flex items-center justify-center text-[#8C6D1F] transition-colors">
                        <Plus className="w-5 h-5 stroke-[2.5]" />
                      </div>
                      <span className="text-[11px] font-bold text-[#8C6D1F] font-arabic truncate max-w-full">
                        {isAr ? 'تجربتي' : 'Share'}
                      </span>
                    </button>

                    {FRIENDS_STRIP_LIST.map((friend) => {
                      const followed = isAuthorFollowed(friend.fullName);
                      return (
                        <button
                          key={friend.id}
                          type="button"
                          onClick={() =>
                            handleOpenMemberProfile(
                              resolveMemberProfile(
                                friend.fullName,
                                friend.avatar,
                                undefined,
                                undefined,
                                undefined,
                                friend.curatedMemberId
                              )
                            )
                          }
                          className="flex flex-col items-center gap-1.5 shrink-0 w-14 lg:w-full cursor-pointer group"
                        >
                          <div
                            className={`relative p-0.5 rounded-full transition-transform group-hover:scale-105 ${
                              friend.hasRecentPost
                                ? 'ring-2 ring-[#D4AF37]'
                                : 'ring-1 ring-[#E5DFD3]'
                            }`}
                          >
                            <AvatarWithFallback
                              src={friend.avatar}
                              name={isAr ? friend.shortNameAr : friend.shortNameEn}
                              sizeClass="w-12 h-12"
                            />
                            {followed && (
                              <span
                                title={isAr ? 'تتابعينها' : 'Following'}
                                className="absolute -bottom-0.5 -end-0.5 w-4 h-4 rounded-full bg-[#0A1128] text-[#D4AF37] border border-[#FFFFFF] flex items-center justify-center"
                              >
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-semibold text-[#0A1128] group-hover:text-[#8C6D1F] font-arabic truncate max-w-full">
                            {isAr ? friend.shortNameAr : friend.shortNameEn}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Integrated Concise Activity Highlight */}
                  {posts[0] && (
                    <div className="pt-3.5 border-t border-[#EFECE4] flex flex-col sm:flex-row sm:items-center justify-between lg:flex-col lg:items-start gap-2">
                      <div className="flex items-start gap-2 min-w-0 w-full">
                        <Sparkles className="w-3.5 h-3.5 text-[#8C6D1F] shrink-0 mt-0.5" />
                        <p className="text-xs text-[#475569] font-arabic line-clamp-2 leading-snug">
                          <strong className="font-bold text-[#0A1128]">
                            {isAr ? 'أحدث النشاطات:' : 'Latest:'}
                          </strong>{' '}
                          {isAr
                            ? `شاركت ${posts[0].userName} تجربة عن ${posts[0].productName}`
                            : `${posts[0].userName} reviewed ${posts[0].productName}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenPostDetail(posts[0])}
                        className="text-xs font-bold text-[#8C6D1F] hover:underline shrink-0 cursor-pointer font-arabic self-start sm:self-auto lg:self-start whitespace-nowrap"
                      >
                        {isAr ? 'قراءة المراجعة' : 'Read review'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Desktop Communities Snapshot Card */}
                {clubs.length > 0 && (
                  <div className="hidden lg:block rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-5 shadow-[0_2px_12px_rgba(10,17,40,0.05)] space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-bold text-[#0A1128] font-arabic">
                        {isAr ? 'الأندية النشطة' : 'Active Communities'}
                      </h2>
                      <button
                        type="button"
                        onClick={() => setSocialToggle('communities')}
                        className="text-xs font-bold text-[#8C6D1F] hover:underline cursor-pointer font-arabic whitespace-nowrap"
                      >
                        {isAr ? 'عرض الكل' : 'View all'}
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {(clubs.some((c) => c.isJoined)
                        ? clubs.filter((c) => c.isJoined)
                        : clubs
                      )
                        .slice(0, 3)
                        .map((club) => (
                          <button
                            key={club.id}
                            type="button"
                            onClick={() => handleOpenClub(club)}
                            className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] hover:border-[#D4AF37] transition-colors text-start cursor-pointer group"
                          >
                            <div className="w-10 h-10 rounded-lg overflow-hidden border border-[#E5DFD3] shrink-0 bg-[#FFFFFF]">
                              <MediaWithFallback
                                src={club.coverImage}
                                alt={isAr ? club.nameAr : club.nameEn}
                                className="w-full h-full"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-[#0A1128] group-hover:text-[#8C6D1F] truncate font-arabic">
                                {isAr ? club.nameAr : club.nameEn}
                              </p>
                              <p className="text-[11px] text-[#64748B] font-mono tabular-nums mt-0.5">
                                {club.membersCount} {isAr ? 'عضوة' : 'members'}
                              </p>
                            </div>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </aside>

              {/* Main Feed Stream Column */}
              <div className="order-2 lg:order-1 space-y-5 min-w-0">
                {/* Feed Filter & Search Controls */}
                <div className="space-y-3">
                  <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-3.5 sm:px-4 shadow-[0_2px_10px_rgba(10,17,40,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      {(
                        [
                          { id: 'for-you', labelEn: 'All Activity', labelAr: 'أحدث التجارب' },
                          {
                            id: 'following',
                            labelEn: `Following (${socialUserState.followedAuthors.length})`,
                            labelAr: `المتابعون (${socialUserState.followedAuthors.length})`,
                          },
                          { id: 'twins', labelEn: 'Similar Taste', labelAr: 'توأم الذوق' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFeedFilterTab(tab.id)}
                          className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0 font-arabic whitespace-nowrap tabular-nums ${
                            feedFilterTab === tab.id
                              ? 'bg-[#0A1128] text-[#D4AF37]'
                              : 'bg-[#FAF8F4] text-[#475569] hover:text-[#0A1128]'
                          }`}
                        >
                          {isAr ? tab.labelAr : tab.labelEn}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsFeedSearchOpen((prev) => !prev)}
                        className={`min-h-[36px] px-3.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer font-arabic whitespace-nowrap transition-colors ${
                          isFeedSearchOpen || feedSearchQuery
                            ? 'bg-[#0A1128] text-[#D4AF37] border-[#0A1128]'
                            : 'bg-[#FAF8F4] border-[#E5DFD3] text-[#475569] hover:text-[#0A1128]'
                        }`}
                      >
                        <Search className="w-3.5 h-3.5" />
                        <span>{isAr ? 'بحث' : 'Search'}</span>
                      </button>

                      {onOpenEducation && (
                        <button
                          type="button"
                          onClick={onOpenEducation}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] text-[#8C6D1F] hover:border-[#D4AF37] text-xs font-bold flex items-center gap-1.5 cursor-pointer font-arabic shrink-0 whitespace-nowrap transition-colors"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>{isAr ? 'الدليل العلمي' : 'Beauty Guide'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isFeedSearchOpen && (
                    <div className="relative animate-in fade-in duration-150">
                      <Search className="w-4 h-4 text-[#64748B] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        autoFocus
                        value={feedSearchQuery}
                        onChange={(e) => setFeedSearchQuery(e.target.value)}
                        placeholder={
                          isAr
                            ? 'ابحثي في التجارب، أسماء المنتجات، أو العضوات...'
                            : 'Search reviews, products, brands, or members...'
                        }
                        className="w-full min-h-[44px] py-2.5 ps-10 pe-10 bg-[#FFFFFF] border border-[#D4AF37] rounded-xl text-xs sm:text-sm text-[#0A1128] placeholder:text-[#64748B] focus:outline-none font-arabic shadow-sm"
                      />
                      {feedSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setFeedSearchQuery('')}
                          className="absolute end-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0A1128] cursor-pointer"
                          aria-label={isAr ? 'مسح البحث' : 'Clear search'}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Feed Posts Stream */}
                {visibleFeedPosts.length === 0 ? (
                  <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-8 text-center space-y-3">
                    <Users className="w-7 h-7 text-[#D4AF37] mx-auto" />
                    <h3 className="text-sm sm:text-base font-bold font-arabic">
                      {feedFilterTab === 'following'
                        ? isAr
                          ? 'لا توجد منشورات من المتابَعين حالياً'
                          : 'No reviews from people you follow yet'
                        : isAr
                        ? 'لا توجد تجارب مطابقة لبحثكِ'
                        : 'No matching reviews found'}
                    </h3>
                    <p className="text-xs text-[#64748B] font-arabic max-w-sm mx-auto leading-relaxed">
                      {feedFilterTab === 'following'
                        ? isAr
                          ? 'تابعي عضوات يشاركنكِ نفس نوع البشرة أو الذوق لتظهر تجاربهن هنا.'
                          : 'Follow reviewers from the feed to build your personalized Friends stream.'
                        : isAr
                        ? 'جربي كلمات بحث أخرى أو استكشفي جميع التجارب.'
                        : 'Try clearing your search or switching back to All Activity.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setFeedFilterTab('for-you');
                        setFeedSearchQuery('');
                      }}
                      className="min-h-[38px] px-5 py-2 rounded-full bg-[#0A1128] text-[#D4AF37] text-xs font-bold cursor-pointer font-arabic"
                    >
                      {isAr ? 'عرض أحدث التجارب' : 'Browse All Activity'}
                    </button>
                  </div>
                ) : (
                  <div data-testid="friends-feed-stream" className="flex flex-col gap-5 w-full">
                    {visibleFeedPosts.map((post) => (
                      <SocialPostCard
                        key={post.id}
                        post={post}
                        products={products}
                        userRanks={userRanks}
                        tasteDna={tasteDna}
                        language={language}
                        theme={theme}
                        isAuthorFollowed={isAuthorFollowed(post.userName)}
                        currentUid={firebaseUser?.uid}
                        isMenuOpen={postMenuOpenId === post.id}
                        inlineCommentValue={inlineCommentInputs[post.id] || ''}
                        comparingProductIds={comparingProductIds}
                        onToggleMenu={(id, e) => {
                          e.stopPropagation();
                          setPostMenuOpenId((prev) => (prev === id ? null : id));
                        }}
                        onCloseMenu={() => setPostMenuOpenId(null)}
                        onOpenMemberProfile={(p) =>
                          handleOpenMemberProfile(
                            resolveMemberProfile(
                              p.userName,
                              p.userAvatar,
                              p.userCity,
                              p.userTag,
                              p.isVerified,
                              p.authorUid
                            )
                          )
                        }
                        onOpenPostDetail={handleOpenPostDetail}
                        onToggleFollowAuthor={handleToggleFollowAuthor}
                        onToggleTranslation={handleToggleTranslation}
                        onToggleLike={handleToggleLike}
                        onOpenCommentsModal={(p, e) => {
                          if (e) e.stopPropagation();
                          setCommentModalPostId(p.id);
                          setIsCommentsModalOpen(true);
                          setCommentModalInput('');
                          setEditingCommentId(null);
                          setEditingCommentText('');
                        }}
                        onSharePost={handleSharePost}
                        onToggleWishlist={onToggleWishlist}
                        onOpenProductDetail={onOpenProductDetail}
                        onToggleCompare={onToggleCompare}
                        onInlineCommentChange={(id, val) =>
                          setInlineCommentInputs((prev) => ({ ...prev, [id]: val }))
                        }
                        onInlineCommentSubmit={handleInlineCommentSubmit}
                        onHidePost={(id) => {
                          setModerationState(hidePostLocally(id, activeScope));
                          setPostMenuOpenId(null);
                          if (firebaseUser?.uid && !firebaseUser.isAnonymous) {
                            void hidePostInFirestore(id, firebaseUser.uid);
                          }
                          showSocialToast(isAr ? 'تم إخفاء المنشور' : 'Post hidden');
                        }}
                        onReportPost={async (id) => {
                          setModerationState(reportPostLocally(id, 'inappropriate_or_untrusted', activeScope));
                          setPostMenuOpenId(null);
                          if (firebaseUser?.uid && !firebaseUser.isAnonymous && isEmailVerified) {
                            const repRes = await reportPostInFirestore(id, 'inappropriate_or_untrusted', firebaseUser.uid);
                            if (!repRes.ok) {
                              setFeedActionNotice(
                                isAr ? 'تم إخفاء المنشور محلياً وتعذر مزامنة البلاغ.' : 'Post hidden locally; could not sync report.'
                              );
                            }
                          }
                          showSocialToast(isAr ? 'شكراً لكِ — تم استلام البلاغ' : 'Report recorded — post hidden');
                        }}
                        onDeletePost={handleDeleteOwnPost}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================
              TAB B: DISCOVER COMMUNITIES
             ======================================================== */}
          {socialToggle === 'communities' && (
            <SocialDiscoverCommunities
              clubs={clubs}
              searchQuery={clubSearchQuery}
              selectedCategory={selectedClubCategory}
              language={language}
              isOuterDark={isOuterDark}
              onSearchChange={setClubSearchQuery}
              onSelectCategory={setSelectedClubCategory}
              onOpenClub={handleOpenClub}
              onToggleJoin={handleToggleJoin}
              onOpenCreateClub={() => setIsCreateClubOpen(true)}
            />
          )}
        </div>
      )}

      {/* ========================================================
          COMMUNITY PREVIEW / COMMUNITY CHAT & SHARED SHELF ROOM
         ======================================================== */}
      {(currentView === 'club-preview' || currentView === 'club-detail') && activeClub && (
        <SocialClubRoom
          club={activeClub}
          mode={currentView === 'club-preview' ? 'preview' : 'detail'}
          clubDetailTab={clubDetailTab}
          clubChatInput={clubChatInput}
          products={products}
          userRanks={userRanks}
          isConfirmLeaveOpen={isConfirmLeaveClubOpen}
          language={language}
          isOuterDark={isOuterDark}
          onBack={() => {
            setSocialToggle('communities');
            setCurrentView('discover');
          }}
          onSwitchMode={(m) => setCurrentView(m === 'preview' ? 'club-preview' : 'club-detail')}
          onSelectDetailTab={setClubDetailTab}
          onChatInputChange={setClubChatInput}
          onSendChatMessage={handleSendChatMessage}
          onToggleJoin={handleToggleJoin}
          onRequestLeave={() => setIsConfirmLeaveClubOpen(true)}
          onCancelLeave={() => setIsConfirmLeaveClubOpen(false)}
          onConfirmLeave={handleConfirmLeaveClub}
          onOpenAddShelfModal={() => setIsAddProductShelfOpen(true)}
          onRemoveFromShelf={handleRemoveProductFromShelf}
          onBookmarkProduct={(item, e) => {
            e.stopPropagation();
            onToggleWishlist(item.productId || item.id);
          }}
          onOpenProductDetail={onOpenProductDetail}
          onOpenMemberProfile={handleOpenMemberProfile}
        />
      )}

      {/* ========================================================
          MY CLUBS VIEW
         ======================================================== */}
      {currentView === 'my-clubs' && (
        <SocialMyClubsView
          clubs={clubs}
          myClubsTab={myClubsTab}
          language={language}
          isOuterDark={isOuterDark}
          onBack={() => setCurrentView('discover')}
          onSelectTab={setMyClubsTab}
          onOpenClub={handleOpenClub}
          onOpenCreateClub={() => setIsCreateClubOpen(true)}
          onCopyInvite={async () => {
            try {
              await navigator.clipboard.writeText(window.location.href);
              showSocialToast(isAr ? 'تم نسخ رابط دعوة النادي بنجاح' : 'Invite link copied to clipboard');
            } catch {
              showSocialToast(isAr ? 'تعذر النسخ التلقائي' : 'Could not copy link');
            }
          }}
        />
      )}

      {/* ========================================================
          NOTIFICATIONS VIEW
         ======================================================== */}
      {currentView === 'notifications' && (
        <div className="max-w-4xl mx-auto w-full space-y-5 animate-in fade-in duration-200 text-start">
          <div className="flex items-center justify-between pb-2">
            <button
              type="button"
              onClick={() => setCurrentView('discover')}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer font-arabic ${
                isOuterDark
                  ? 'bg-[#121C38] border-[#1C2541] text-[#F5F5F0] hover:border-[#D4AF37]'
                  : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#0A1128] hover:border-[#D4AF37]'
              }`}
            >
              <BackIcon className="w-4 h-4 text-[#D4AF37]" />
              <span>{isAr ? 'الإشعارات' : 'Notifications'}</span>
            </button>

            {unreadNotifCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  updateSocialUserState((prev) => ({
                    ...prev,
                    readNotificationIds: INITIAL_NOTIFICATIONS.map((n) => n.id),
                  }));
                  showSocialToast(isAr ? 'تم تحديد جميع الإشعارات كمقروءة' : 'All notifications marked as read');
                }}
                className="text-xs font-bold text-[#D4AF37] hover:underline cursor-pointer font-arabic"
              >
                {isAr ? 'تحديد الكل كمقروء' : 'Mark all as read'}
              </button>
            )}
          </div>

          <div className="flex items-center p-1 rounded-xl bg-[#FFFFFF] border border-[#E5DFD3] text-xs font-bold">
            {(
              [
                { id: 'all', labelEn: 'All', labelAr: 'الكل' },
                { id: 'clubs', labelEn: 'Communities', labelAr: 'المجتمعات' },
                { id: 'activity', labelEn: 'Activity', labelAr: 'التفاعل' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setNotifTab(t.id)}
                className={`flex-1 py-2 text-center rounded-lg transition-all cursor-pointer font-arabic ${
                  notifTab === t.id
                    ? 'bg-[#0A1128] text-[#D4AF37]'
                    : 'text-[#475569] hover:text-[#0A1128]'
                }`}
              >
                {isAr ? t.labelAr : t.labelEn}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            {notifications
              .filter((n) => notifTab === 'all' || n.category === notifTab)
              .map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    updateSocialUserState((prev) => ({
                      ...prev,
                      readNotificationIds: Array.from(new Set([...prev.readNotificationIds, item.id])),
                    }));
                    if (item.clubId) {
                      const target = clubs.find((c) => c.id === item.clubId);
                      if (target) {
                        handleOpenClub(target);
                        return;
                      }
                    }
                    if (item.postId) {
                      const targetPost = posts.find((p) => p.id === item.postId);
                      if (targetPost) {
                        handleOpenPostDetail(targetPost);
                        return;
                      }
                    }
                    setCurrentView('discover');
                  }}
                  className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border transition-all cursor-pointer ${
                    item.unread
                      ? 'bg-[#FFFFFF] border-[#D4AF37] shadow-sm'
                      : 'bg-[#FAF8F4] border-[#E5DFD3] hover:border-[#D4AF37]/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarWithFallback
                      src={item.userAvatar}
                      name={item.userName}
                      sizeClass="w-10 h-10"
                      className="border border-[#D4AF37]/40"
                    />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[#0A1128] truncate font-arabic">
                        {isAr ? item.titleAr : item.titleEn}
                      </p>
                      <p className="text-xs text-[#475569] truncate mt-0.5 font-arabic">
                        {isAr ? item.subtextAr : item.subtextEn}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.unread && (
                      <span className="text-xs font-bold text-[#8C6D1F] font-arabic">
                        {isAr ? 'جديد' : 'New'}
                      </span>
                    )}
                    <time className="text-xs font-medium text-[#475569] font-mono tabular-nums whitespace-nowrap">
                      {isAr ? item.timestampAr : item.timestamp}
                    </time>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ========================================================
          MEMBER PROFILE OR OWN PROFILE VIEW
         ======================================================== */}
      {(currentView === 'member-profile' || currentView === 'my-feed') && (
        <SocialMemberProfileView
          mode={currentView === 'my-feed' ? 'own' : 'member'}
          member={
            currentView === 'my-feed' || !selectedMemberProfile
              ? ownMemberModel
              : selectedMemberProfile
          }
          allPosts={posts}
          products={products}
          userRanks={userRanks}
          isFollowing={
            selectedMemberProfile ? isAuthorFollowed(selectedMemberProfile.name) : false
          }
          followedCount={socialUserState.followedAuthors.length}
          ownSavedBio={socialUserState.customBio || ''}
          isAuthenticated={isAuthenticated}
          language={language}
          isOuterDark={isOuterDark}
          onBack={() =>
            setCurrentView(
              previousView && previousView !== 'member-profile' && previousView !== 'my-feed'
                ? previousView
                : 'discover'
            )
          }
          onToggleFollow={(name) => handleToggleFollowAuthor(name)}
          onOpenPostDetail={handleOpenPostDetail}
          onOpenProductDetail={onOpenProductDetail}
          onOpenCreatePost={() => {
            setCreatePostError(null);
            setIsCreatePostOpen(true);
          }}
          onSaveBio={(bio) => {
            updateSocialUserState((prev) => ({ ...prev, customBio: bio }));
            showSocialToast(isAr ? 'تم حفظ النبذة الشخصية' : 'Profile bio updated');
          }}
          onOpenPublicLibrary={onOpenPublicLibrary}
        />
      )}

      {/* ========================================================
          FULL POST DETAIL VIEW
         ======================================================== */}
      {currentView === 'post-detail' && activePost && (() => {
        const matchedProd = findProductByIdOrAlias(products, activePost.productId) || products[0];
        const isWishlisted = findRankByIdOrAlias(userRanks, activePost.productId) === 'wishlist';
        const authorFollowed = isAuthorFollowed(activePost.userName);

        return (
          <div className="max-w-4xl mx-auto w-full space-y-5 animate-in fade-in duration-200 text-start">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  setCurrentView(previousView && previousView !== 'post-detail' ? previousView : 'discover')
                }
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer font-arabic ${
                  isOuterDark
                    ? 'bg-[#121C38] border-[#1C2541] text-[#F5F5F0] hover:border-[#D4AF37]'
                    : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#0A1128] hover:border-[#D4AF37]'
                }`}
              >
                <BackIcon className="w-4 h-4 text-[#D4AF37]" />
                <span>{isAr ? 'العودة' : 'Back'}</span>
              </button>

              <button
                type="button"
                onClick={(e) => handleSharePost(activePost, e)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer font-arabic ${
                  isOuterDark
                    ? 'bg-[#121C38] border-[#1C2541] text-[#F5F5F0] hover:border-[#D4AF37]'
                    : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#0A1128] hover:border-[#D4AF37]'
                }`}
              >
                <Share2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{isAr ? 'مشاركة' : 'Share'}</span>
              </button>
            </div>

            {/* White Editorial Review Card */}
            <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-5 space-y-4 shadow-[0_2px_14px_rgba(10,17,40,0.06)]">
              {/* Author */}
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() =>
                    handleOpenMemberProfile(
                      resolveMemberProfile(
                        activePost.userName,
                        activePost.userAvatar,
                        activePost.userCity,
                        activePost.userTag,
                        activePost.isVerified,
                        activePost.authorUid
                      )
                    )
                  }
                  className="flex items-center gap-3 text-start cursor-pointer group"
                >
                  <AvatarWithFallback
                    src={activePost.userAvatar}
                    name={activePost.userName}
                    sizeClass="w-11 h-11"
                    className="border-2 border-[#D4AF37]"
                  />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-bold text-[#0A1128] group-hover:text-[#8C6D1F] font-arabic">
                        {activePost.userName}
                      </h3>
                      {activePost.isVerified && <CheckCircle2 className="w-3.5 h-3.5 text-[#D4AF37]" />}
                    </div>
                    <p className="text-xs text-[#64748B] font-arabic">
                      {activePost.timestamp} · {activePost.userCity}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={(e) => handleToggleFollowAuthor(activePost.userName, e)}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold cursor-pointer font-arabic ${
                    authorFollowed
                      ? 'bg-[#0A1128] text-[#D4AF37]'
                      : 'border border-[#D4AF37] text-[#8C6D1F] hover:bg-[#D4AF37] hover:text-[#0A1128]'
                  }`}
                >
                  {authorFollowed
                    ? isAr
                      ? 'متابَع ✓'
                      : 'Following ✓'
                    : isAr
                    ? 'متابعة'
                    : 'Follow'}
                </button>
              </div>

              {/* Text */}
              <div className="space-y-2">
                <p className="text-sm sm:text-base text-[#0A1128] font-arabic leading-relaxed">
                  {isAr
                    ? activePost.reviewTextAr || activePost.reviewTextEn
                    : activePost.reviewTextEn || activePost.reviewTextAr}
                </p>
                {activePost.reviewTextAr &&
                  activePost.reviewTextEn &&
                  activePost.reviewTextAr.trim() !== activePost.reviewTextEn.trim() && (
                    <p className="text-xs text-[#475569] font-arabic pt-2 border-t border-[#E5DFD3] leading-relaxed">
                      {isAr ? activePost.reviewTextEn : activePost.reviewTextAr}
                    </p>
                  )}
              </div>

              {/* Optional Transformation / Experience Images */}
              {activePost.beforeImage &&
              activePost.afterImage &&
              activePost.beforeImage !== activePost.productImage &&
              activePost.afterImage !== activePost.productImage ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="relative h-44 rounded-xl overflow-hidden border border-[#E5DFD3]">
                    <MediaWithFallback src={activePost.beforeImage} alt="Before" className="w-full h-full" />
                    <span className="absolute top-2 start-2 px-2 py-0.5 rounded bg-[#0A1128]/85 text-white text-[10px] font-bold">
                      {isAr ? 'قبل' : 'Before'}
                    </span>
                  </div>
                  <div className="relative h-44 rounded-xl overflow-hidden border border-[#D4AF37]">
                    <MediaWithFallback src={activePost.afterImage} alt="After" className="w-full h-full" />
                    <span className="absolute top-2 start-2 px-2 py-0.5 rounded bg-[#D4AF37] text-[#0A1128] text-[10px] font-bold">
                      {isAr ? 'بعد' : 'After'}
                    </span>
                  </div>
                </div>
              ) : ((activePost.afterImage && activePost.afterImage !== activePost.productImage) ||
                  (activePost.beforeImage && activePost.beforeImage !== activePost.productImage)) && (
                <div className="relative h-64 sm:h-72 rounded-xl overflow-hidden border border-[#E5DFD3] bg-[#FAF8F4]">
                  <MediaWithFallback
                    src={
                      activePost.afterImage && activePost.afterImage !== activePost.productImage
                        ? activePost.afterImage
                        : activePost.beforeImage
                    }
                    alt={isAr ? `صورة تجربة ${activePost.productName}` : `${activePost.productName} experience photo`}
                    className="w-full h-full"
                  />
                </div>
              )}

              {/* Linked Product */}
              <div
                onClick={() => onOpenProductDetail(matchedProd)}
                className="p-3.5 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] hover:border-[#D4AF37] flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-14 h-14 rounded-lg bg-[#FFFFFF] border border-[#E5DFD3] p-1.5 shrink-0 flex items-center justify-center">
                    <MediaWithFallback src={activePost.productImage} alt={activePost.productName} objectFit="contain" className="w-full h-full" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-[#8C6D1F] uppercase block truncate">
                      {activePost.productBrand} · {matchedProd?.category}
                    </span>
                    <h4 className="text-sm font-bold text-[#0A1128] truncate">{activePost.productName}</h4>
                    {typeof matchedProd?.priceEgp === 'number' && matchedProd.priceEgp > 0 && (
                      <span className="text-xs text-[#64748B] font-mono">
                        {matchedProd.priceEgp.toLocaleString()} EGP{' '}
                        {matchedProd.priceVerified ? '' : isAr ? '(تقديري)' : '(est.)'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(activePost.productId)}
                    className={`p-2 rounded-lg border cursor-pointer ${
                      isWishlisted
                        ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#8C6D1F]'
                        : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#64748B]'
                    }`}
                    aria-label="Wishlist"
                  >
                    <Bookmark className={`w-4 h-4 ${isWishlisted ? 'fill-[#8C6D1F]' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenProductDetail(matchedProd)}
                    className="px-3 py-2 rounded-lg bg-[#0A1128] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1 cursor-pointer font-arabic"
                  >
                    <span>{isAr ? 'المنتج' : 'Product'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between pt-2 border-t border-[#E5DFD3]">
                <button
                  type="button"
                  onClick={(e) => handleToggleLike(activePost, e)}
                  className={`flex items-center gap-1.5 text-xs font-bold cursor-pointer ${
                    activePost.isLiked ? 'text-rose-600' : 'text-[#475569] hover:text-rose-600'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${activePost.isLiked ? 'fill-rose-600' : ''}`} />
                  <span className="font-mono">{activePost.likesCount}</span>
                </button>
                <span className="text-xs text-[#64748B] font-arabic">
                  {countAllComments(activePost.comments)} {isAr ? 'تعليق' : 'comments'}
                </span>
              </div>
            </div>

            {/* Discussion Thread */}
            <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] p-4 sm:p-5 space-y-3.5 shadow-sm">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h4 className="text-sm font-bold font-arabic flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-[#8C6D1F]" />
                  <span>
                    {isAr ? 'المناقشة والتعليقات' : 'Discussion'} ({countAllComments(activePost.comments)})
                  </span>
                </h4>

                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  {(
                    [
                      { id: 'newest', labelEn: 'Newest', labelAr: 'الأحدث', Icon: Clock },
                      { id: 'most-liked', labelEn: 'Top', labelAr: 'الأكثر إعجاباً', Icon: Flame },
                      { id: 'oldest', labelEn: 'Oldest', labelAr: 'الأقدم', Icon: ArrowDownUp },
                    ] as const
                  ).map(({ id, labelEn, labelAr, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCommentSortBy(id)}
                      className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 cursor-pointer font-arabic ${
                        commentSortBy === id
                          ? 'bg-[#0A1128] text-[#D4AF37]'
                          : 'text-[#64748B] hover:text-[#0A1128]'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{isAr ? labelAr : labelEn}</span>
                    </button>
                  ))}
                </div>
              </div>

              {activePost.comments.length === 0 ? (
                <p className="text-xs text-[#64748B] font-arabic py-4 text-center">
                  {isAr ? 'لا توجد تعليقات بعد — ابدئي الحوار أدناه.' : 'No comments yet — start the conversation below.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {getSortedComments(activePost.comments).map((comment) => (
                    <div key={comment.id} className="p-3 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenMemberProfile(
                              resolveMemberProfile(
                                comment.userName,
                                comment.userAvatar,
                                undefined,
                                undefined,
                                false,
                                comment.authorUid
                              )
                            )
                          }
                          className="flex items-center gap-2 cursor-pointer group"
                        >
                          <AvatarWithFallback src={comment.userAvatar} name={comment.userName} sizeClass="w-7 h-7" />
                          <span className="font-bold text-[#0A1128] group-hover:text-[#8C6D1F] font-arabic">
                            {comment.userName}
                          </span>
                        </button>
                        <time className="text-xs font-medium text-[#475569] font-mono tabular-nums whitespace-nowrap">
                          {comment.timestamp}
                        </time>
                      </div>

                      <p className="text-[#0A1128] font-arabic ps-9 leading-relaxed">{comment.text}</p>

                      <div className="ps-9 flex items-center justify-between text-[11px] text-[#64748B]">
                        <div className="flex items-center gap-4">
                          <button
                            type="button"
                            onClick={() => handleToggleCommentLike(comment, activePost)}
                            className={`flex items-center gap-1 cursor-pointer ${
                              comment.isLiked ? 'text-rose-600 font-bold' : 'hover:text-[#0A1128]'
                            }`}
                          >
                            <Heart className={`w-3.5 h-3.5 ${comment.isLiked ? 'fill-rose-600' : ''}`} />
                            <span>{comment.likesCount || 0}</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailReplyingTo({
                                commentId: comment.id,
                                rootParentId: comment.id,
                                userName: comment.userName,
                                textPreview: comment.text.slice(0, 40),
                              });
                            }}
                            className="flex items-center gap-1 hover:text-[#8C6D1F] font-semibold cursor-pointer font-arabic"
                          >
                            <CornerDownRight className="w-3.5 h-3.5 text-[#8C6D1F]" />
                            <span>{isAr ? 'رد' : 'Reply'}</span>
                          </button>
                        </div>

                        {comment.replies && comment.replies.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedThreads((prev) => ({
                                ...prev,
                                [comment.id]: !prev[comment.id],
                              }))
                            }
                            className="text-[11px] text-[#8C6D1F] font-bold hover:underline cursor-pointer font-arabic"
                          >
                            {collapsedThreads[comment.id]
                              ? isAr
                                ? `عرض الردود (${comment.replies.length})`
                                : `Show ${comment.replies.length} replies`
                              : isAr
                              ? 'إخفاء الردود'
                              : 'Hide replies'}
                          </button>
                        )}
                      </div>

                      {comment.replies && comment.replies.length > 0 && !collapsedThreads[comment.id] && (
                        <div className="ms-5 ps-3 border-s-2 border-[#D4AF37]/40 space-y-2">
                          {comment.replies.map((reply) => (
                            <div key={reply.id} className="p-2.5 rounded-lg bg-[#FFFFFF] border border-[#E5DFD3] space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[#0A1128] text-[11px] font-arabic">
                                  {reply.userName}
                                </span>
                                <time className="text-xs font-medium text-[#475569] font-mono tabular-nums whitespace-nowrap">
                                  {reply.timestamp}
                                </time>
                              </div>
                              <p className="text-xs text-[#0A1128] font-arabic">{reply.text}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {detailReplyingTo && (
                <div className="p-2.5 rounded-xl bg-[#FAF8F4] border border-[#D4AF37] flex items-center justify-between text-xs">
                  <span className="font-arabic">
                    {isAr ? 'الرد على' : 'Replying to'}{' '}
                    <strong className="text-[#8C6D1F]">@{detailReplyingTo.userName}</strong>
                  </span>
                  <button type="button" onClick={() => setDetailReplyingTo(null)} className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <form onSubmit={handleAddPostComment} className="flex items-center gap-2 pt-2 border-t border-[#E5DFD3]">
                <input
                  type="text"
                  value={postDetailCommentInput}
                  onChange={(e) => setPostDetailCommentInput(e.target.value)}
                  placeholder={
                    detailReplyingTo
                      ? isAr
                        ? `رد على @${detailReplyingTo.userName}...`
                        : `Reply to @${detailReplyingTo.userName}...`
                      : isAr
                      ? 'أضيفي تعليقاً أو استفساراً...'
                      : 'Add a comment or ask a question...'
                  }
                  className="flex-1 min-w-0 min-h-[42px] py-2 px-4 rounded-full bg-[#FAF8F4] border border-[#E5DFD3] text-xs text-[#0A1128] placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37] font-arabic"
                />
                <button
                  type="submit"
                  disabled={!postDetailCommentInput.trim()}
                  className="min-h-[42px] px-4 rounded-full bg-[#D4AF37] text-[#0A1128] font-bold text-xs disabled:opacity-40 cursor-pointer flex items-center gap-1.5 font-arabic shrink-0"
                >
                  <span>{isAr ? 'إرسال' : 'Send'}</span>
                  <Send className={`w-3.5 h-3.5 ${isAr ? 'rotate-180' : ''}`} />
                </button>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ========================================================
          MODALS
         ======================================================== */}
      <CreatePostModal
        isOpen={isCreatePostOpen}
        products={products}
        selectedProductId={newPostSelectedProductId}
        tier={newPostTier}
        benefit={newPostBenefit}
        duration={newPostDuration}
        skinType={newPostSkinType}
        acquisition={newPostAcquisition}
        likedAspects={newPostLikedAspects}
        dislikedAspects={newPostDislikedAspects}
        reviewText={newPostText}
        previewImage={newPostPreviewImage}
        uploadProgress={newPostUploadProgress}
        imageError={newPostImageError}
        isSponsored={newPostIsSponsored}
        isSubmitting={isPublishingPost}
        errorMessage={createPostError}
        needsAuth={!isAuthenticated || !isEmailVerified}
        onOpenAuth={onOpenAuth}
        language={language}
        onClose={() => {
          if (!isPublishingPost) {
            setCreatePostError(null);
            setNewPostImageError(null);
            setIsCreatePostOpen(false);
          }
        }}
        onChangeProductId={setNewPostSelectedProductId}
        onChangeTier={setNewPostTier}
        onChangeBenefit={setNewPostBenefit}
        onChangeDuration={setNewPostDuration}
        onChangeSkinType={setNewPostSkinType}
        onChangeAcquisition={setNewPostAcquisition}
        onChangeLikedAspects={setNewPostLikedAspects}
        onChangeDislikedAspects={setNewPostDislikedAspects}
        onChangeReviewText={setNewPostText}
        onChangePreviewImage={setNewPostPreviewImage}
        onSelectImageFile={handleSelectPostImageFile}
        onChangeIsSponsored={setNewPostIsSponsored}
        onSubmit={handleCreateNewPost}
      />

      <CreateClubModal
        isOpen={isCreateClubOpen}
        name={newClubName}
        desc={newClubDesc}
        category={newClubCategory}
        language={language}
        onClose={() => setIsCreateClubOpen(false)}
        onChangeName={setNewClubName}
        onChangeDesc={setNewClubDesc}
        onChangeCategory={setNewClubCategory}
        onSubmit={handleCreateClub}
      />

      <AddShelfProductModal
        isOpen={isAddProductShelfOpen}
        products={products}
        existingProductIds={
          activeClub ? activeClub.shelfProducts.map((sp) => sp.productId || sp.id) : []
        }
        language={language}
        onClose={() => setIsAddProductShelfOpen(false)}
        onAddProduct={handleAddProductToClubShelf}
      />

      <CommentsModal
        isOpen={isCommentsModalOpen}
        post={commentModalPost}
        sortedComments={getSortedComments(commentModalPost?.comments || [])}
        commentSortBy={commentSortBy}
        commentInput={commentModalInput}
        isSubmitting={isSubmittingComment}
        replyingTo={replyingTo}
        editingCommentId={editingCommentId}
        editingCommentText={editingCommentText}
        collapsedThreads={collapsedThreads}
        activeAuthorName={activeAuthorName}
        activeAuthorAvatar={activeAuthorAvatar}
        currentUid={firebaseUser?.uid}
        language={language}
        onClose={() => {
          setIsCommentsModalOpen(false);
          setReplyingTo(null);
        }}
        onChangeSort={setCommentSortBy}
        onChangeInput={setCommentModalInput}
        onSubmitComment={handleSubmitModalComment}
        onTogglePostLike={handleToggleLike}
        onToggleCommentLike={handleToggleCommentLike}
        onStartReply={(comment, rootId, e) => {
          e.stopPropagation();
          setReplyingTo({
            commentId: comment.id,
            rootParentId: rootId,
            userName: comment.userName,
            textPreview: comment.text.slice(0, 40),
          });
        }}
        onCancelReply={() => setReplyingTo(null)}
        onToggleThreadCollapse={(rootId, e) => {
          e.stopPropagation();
          setCollapsedThreads((prev) => ({ ...prev, [rootId]: !prev[rootId] }));
        }}
        onStartEditComment={(id, text) => {
          setEditingCommentId(id);
          setEditingCommentText(text);
        }}
        onChangeEditText={setEditingCommentText}
        onSaveEditComment={handleSaveEditedComment}
        onCancelEditComment={() => {
          setEditingCommentId(null);
          setEditingCommentText('');
        }}
        onDeleteComment={handleDeleteOwnComment}
        onOpenMemberProfile={handleOpenMemberProfile}
      />
    </div>
  );
};
