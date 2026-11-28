import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { INITIAL_PRODUCTS } from '../src/data/products';
import {
  INITIAL_FEED_POSTS,
  FeedPost,
  deriveCommentIsAuthor,
  mapDocToFeedPost,
} from '../src/services/feedService';
import { SocialPostCard } from '../src/components/social/SocialPostCard';
import { SocialMemberProfileView } from '../src/components/social/SocialMemberProfileView';
import {
  SocialDiscoverCommunities,
  SocialClubRoom,
  CommunityChatRoom,
  SocialMyClubsView,
} from '../src/components/social/SocialCommunitiesView';
import {
  CreatePostModal,
  CreateClubModal,
  AddShelfProductModal,
  CommentsModal,
} from '../src/components/social/SocialModals';
import { SocialNotificationsModal } from '../src/components/SocialNotificationsModal';
import {
  CURATED_SOCIAL_MEMBERS,
  CURATED_SOCIAL_MEMBERS_BY_UID,
  FRIENDS_STRIP_LIST,
  INITIAL_CLUBS,
  loadSocialUserState,
  saveSocialUserState,
  resolveMemberProfile,
  normalizeAuthorKey,
} from '../src/components/social/socialTypes';
import { AuthProvider } from '../src/contexts/AuthContext';
import { CommunityFeed } from '../src/components/CommunityFeed';

test('Social 1: Curated member profiles, author normalization, and fallback resolution work without fake data', () => {
  assert.ok(Object.keys(CURATED_SOCIAL_MEMBERS).length >= 6);
  assert.equal(FRIENDS_STRIP_LIST.length, 5);

  const mona = resolveMemberProfile('Mona Ahmed');
  assert.equal(mona.handle, '@mona_barrier');
  assert.equal(mona.publicLibrarySlug, 'dina');

  const unknown = resolveMemberProfile('Nadia Custom Reviewer', '', 'Alexandria', 'Dry Skin', true);
  assert.equal(unknown.name, 'Nadia Custom Reviewer');
  assert.equal(unknown.cityEn, 'Alexandria');
  assert.equal(unknown.skinTypeEn, 'Dry Skin');
  assert.equal(unknown.isVerified, true);
  assert.equal(normalizeAuthorKey('  Mona   Ahmed '), 'mona ahmed');
});

test('Social 2: Scoped social persistence stores follows, clubs, messages, shelves, and bio safely per user scope', () => {
  const storageMap = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => storageMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storageMap.set(k, v);
    },
    removeItem: (k: string) => {
      storageMap.delete(k);
    },
    clear: () => {
      storageMap.clear();
    },
    key: (i: number) => Array.from(storageMap.keys())[i] ?? null,
    get length() {
      return storageMap.size;
    },
  };

  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: mockStorage },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });

  const guestInitial = loadSocialUserState('guest');
  assert.deepEqual(guestInitial.followedAuthors, ['sama karim']);
  assert.ok(guestInitial.joinedClubIds.length >= 2);

  saveSocialUserState(
    {
      ...guestInitial,
      followedAuthors: ['mona ahmed'],
      customBio: 'Sensitive skin tester in Cairo',
    },
    'guest'
  );

  const userInitial = loadSocialUserState('uid:user-123');
  assert.deepEqual(userInitial.followedAuthors, ['sama karim']);
  assert.equal(userInitial.customBio, '');

  const guestReloaded = loadSocialUserState('guest');
  assert.deepEqual(guestReloaded.followedAuthors, ['mona ahmed']);
  assert.equal(guestReloaded.customBio, 'Sensitive skin tester in Cairo');
});

test('Social 3: SocialPostCard renders crisp white editorial card, real category, estimated price label, and no fake fallback comments', () => {
  const commentlessPost: FeedPost = {
    ...INITIAL_FEED_POSTS[0],
    id: 'post-no-comments',
    comments: [],
    isLiked: false,
  };

  const enHtml = renderToStaticMarkup(
    React.createElement(SocialPostCard, {
      post: commentlessPost,
      products: INITIAL_PRODUCTS,
      userRanks: {},
      language: 'en',
      theme: 'dark',
      isAuthorFollowed: false,
      isMenuOpen: false,
      inlineCommentValue: '',
      onToggleMenu: () => {},
      onCloseMenu: () => {},
      onOpenMemberProfile: () => {},
      onOpenPostDetail: () => {},
      onToggleFollowAuthor: () => {},
      onToggleTranslation: () => {},
      onToggleLike: () => {},
      onOpenCommentsModal: () => {},
      onSharePost: () => {},
      onToggleWishlist: () => {},
      onOpenProductDetail: () => {},
      onInlineCommentChange: () => {},
      onInlineCommentSubmit: () => {},
      onHidePost: () => {},
      onReportPost: () => {},
      onDeletePost: () => {},
    })
  );

  // White editorial paper card even when outer theme is dark
  assert.ok(enHtml.includes('bg-[#FFFFFF]'));
  assert.ok(enHtml.includes('text-[#0A1128]'));
  // Must show honest empty comment prompt and NEVER fake Rana Salah fallback comment
  assert.ok(enHtml.includes('No comments yet'));
  assert.equal(enHtml.includes('Rana Salah'), false);
  // Estimated price suffix when product has catalog price
  if (enHtml.includes('EGP')) {
    assert.ok(enHtml.includes('(est.)'));
  }

  // Arabic RTL rendering + (تقديري)
  const arHtml = renderToStaticMarkup(
    React.createElement(SocialPostCard, {
      post: commentlessPost,
      products: INITIAL_PRODUCTS,
      userRanks: {},
      language: 'ar',
      theme: 'dark',
      isAuthorFollowed: true,
      isMenuOpen: false,
      inlineCommentValue: '',
      onToggleMenu: () => {},
      onCloseMenu: () => {},
      onOpenMemberProfile: () => {},
      onOpenPostDetail: () => {},
      onToggleFollowAuthor: () => {},
      onToggleTranslation: () => {},
      onToggleLike: () => {},
      onOpenCommentsModal: () => {},
      onSharePost: () => {},
      onToggleWishlist: () => {},
      onOpenProductDetail: () => {},
      onInlineCommentChange: () => {},
      onInlineCommentSubmit: () => {},
      onHidePost: () => {},
      onReportPost: () => {},
      onDeletePost: () => {},
    })
  );
  assert.ok(arHtml.includes('متابَع ✓'));
  assert.ok(arHtml.includes('لا توجد تعليقات بعد'));
  if (arHtml.includes('EGP')) {
    assert.ok(arHtml.includes('(تقديري)'));
  }
});

test('Social 4: Member Profile, Discover Communities, Club Room (Chat/Shelf/Info), and Modals render cleanly in EN and AR', () => {
  const mona = resolveMemberProfile('Mona Ahmed');

  const memberHtml = renderToStaticMarkup(
    React.createElement(SocialMemberProfileView, {
      mode: 'member',
      member: mona,
      allPosts: INITIAL_FEED_POSTS,
      products: INITIAL_PRODUCTS,
      userRanks: {},
      isFollowing: false,
      followedCount: 0,
      ownSavedBio: '',
      isAuthenticated: false,
      language: 'en',
      isOuterDark: true,
      onBack: () => {},
      onToggleFollow: () => {},
      onOpenPostDetail: () => {},
      onOpenProductDetail: () => {},
      onOpenCreatePost: () => {},
      onSaveBio: () => {},
      onOpenPublicLibrary: () => {},
    })
  );
  assert.ok(memberHtml.includes('Mona Ahmed'));
  assert.ok(memberHtml.includes('Public Library'));

  const discoverClubsHtml = renderToStaticMarkup(
    React.createElement(SocialDiscoverCommunities, {
      clubs: INITIAL_CLUBS,
      searchQuery: '',
      selectedCategory: 'All',
      language: 'en',
      isOuterDark: true,
      onSearchChange: () => {},
      onSelectCategory: () => {},
      onOpenClub: () => {},
      onToggleJoin: () => {},
      onOpenCreateClub: () => {},
    })
  );
  assert.ok(discoverClubsHtml.includes('Discover Beauty Communities'));
  assert.ok(discoverClubsHtml.includes('Create Community'));

  const clubChatHtml = renderToStaticMarkup(
    React.createElement(SocialClubRoom, {
      club: INITIAL_CLUBS[0],
      mode: 'detail',
      clubDetailTab: 'chat',
      clubChatInput: '',
      products: INITIAL_PRODUCTS,
      userRanks: {},
      isConfirmLeaveOpen: false,
      language: 'en',
      isOuterDark: true,
      onBack: () => {},
      onSwitchMode: () => {},
      onSelectDetailTab: () => {},
      onChatInputChange: () => {},
      onSendChatMessage: () => {},
      onToggleJoin: () => {},
      onRequestLeave: () => {},
      onCancelLeave: () => {},
      onConfirmLeave: () => {},
      onOpenAddShelfModal: () => {},
      onRemoveFromShelf: () => {},
      onBookmarkProduct: () => {},
      onOpenProductDetail: () => {},
      onOpenMemberProfile: () => {},
    })
  );
  assert.ok(clubChatHtml.includes('Shared Shelf'));
  assert.ok(clubChatHtml.includes('Info &amp; Members'));

  const clubShelfHtml = renderToStaticMarkup(
    React.createElement(SocialClubRoom, {
      club: INITIAL_CLUBS[0],
      mode: 'detail',
      clubDetailTab: 'shelf',
      clubChatInput: '',
      products: INITIAL_PRODUCTS,
      userRanks: {},
      isConfirmLeaveOpen: false,
      language: 'ar',
      isOuterDark: true,
      onBack: () => {},
      onSwitchMode: () => {},
      onSelectDetailTab: () => {},
      onChatInputChange: () => {},
      onSendChatMessage: () => {},
      onToggleJoin: () => {},
      onRequestLeave: () => {},
      onCancelLeave: () => {},
      onConfirmLeave: () => {},
      onOpenAddShelfModal: () => {},
      onRemoveFromShelf: () => {},
      onBookmarkProduct: () => {},
      onOpenProductDetail: () => {},
      onOpenMemberProfile: () => {},
    })
  );
  assert.ok(clubShelfHtml.includes('الرف المشترك لأعضاء النادي'));
  if (clubShelfHtml.includes('EGP')) {
    assert.ok(clubShelfHtml.includes('(تقديري)'));
  }

  const myClubsHtml = renderToStaticMarkup(
    React.createElement(SocialMyClubsView, {
      clubs: INITIAL_CLUBS,
      myClubsTab: 'joined',
      language: 'en',
      isOuterDark: true,
      onBack: () => {},
      onSelectTab: () => {},
      onOpenClub: () => {},
      onOpenCreateClub: () => {},
      onCopyInvite: () => {},
    })
  );
  assert.ok(myClubsHtml.includes('Copy Invite Link'));

  const createPostHtml = renderToStaticMarkup(
    React.createElement(CreatePostModal, {
      isOpen: true,
      products: INITIAL_PRODUCTS,
      selectedProductId: INITIAL_PRODUCTS[0].id,
      tier: 'favorite',
      benefit: 'Barrier Repair & Redness Relief',
      duration: '1-4 weeks',
      skinType: 'Sensitive',
      acquisition: 'self_purchased',
      likedAspects: '',
      dislikedAspects: '',
      reviewText: '',
      previewImage: null,
      isSponsored: false,
      isSubmitting: false,
      errorMessage: null,
      needsAuth: true,
      onOpenAuth: () => {},
      language: 'en',
      onClose: () => {},
      onChangeProductId: () => {},
      onChangeTier: () => {},
      onChangeBenefit: () => {},
      onChangeDuration: () => {},
      onChangeSkinType: () => {},
      onChangeAcquisition: () => {},
      onChangeLikedAspects: () => {},
      onChangeDislikedAspects: () => {},
      onChangeReviewText: () => {},
      onChangePreviewImage: () => {},
      onChangeIsSponsored: () => {},
      onSubmit: () => {},
    })
  );
  assert.ok(createPostHtml.includes('Share Experience'));
  assert.ok(createPostHtml.includes('Sign In'));

  const createClubHtml = renderToStaticMarkup(
    React.createElement(CreateClubModal, {
      isOpen: true,
      name: '',
      desc: '',
      category: 'Skincare',
      language: 'en',
      onClose: () => {},
      onChangeName: () => {},
      onChangeDesc: () => {},
      onChangeCategory: () => {},
      onSubmit: () => {},
    })
  );
  assert.ok(createClubHtml.includes('Create a Community'));

  const addShelfHtml = renderToStaticMarkup(
    React.createElement(AddShelfProductModal, {
      isOpen: true,
      products: INITIAL_PRODUCTS,
      existingProductIds: [INITIAL_PRODUCTS[0].id],
      language: 'en',
      onClose: () => {},
      onAddProduct: () => {},
    })
  );
  assert.ok(addShelfHtml.includes('Add Product to Shared Shelf'));
  assert.ok(addShelfHtml.includes('Added'));

  const commentsModalHtml = renderToStaticMarkup(
    React.createElement(CommentsModal, {
      isOpen: true,
      post: INITIAL_FEED_POSTS[0],
      sortedComments: INITIAL_FEED_POSTS[0].comments,
      commentSortBy: 'newest',
      commentInput: '',
      isSubmitting: false,
      replyingTo: null,
      editingCommentId: null,
      editingCommentText: '',
      collapsedThreads: {},
      activeAuthorName: 'Guest',
      activeAuthorAvatar: '',
      language: 'en',
      onClose: () => {},
      onChangeSort: () => {},
      onChangeInput: () => {},
      onSubmitComment: () => {},
      onTogglePostLike: () => {},
      onToggleCommentLike: () => {},
      onStartReply: () => {},
      onCancelReply: () => {},
      onToggleThreadCollapse: () => {},
      onStartEditComment: () => {},
      onChangeEditText: () => {},
      onSaveEditComment: () => {},
      onCancelEditComment: () => {},
      onDeleteComment: () => {},
      onOpenMemberProfile: () => {},
    })
  );
  assert.ok(commentsModalHtml.includes('Comments &amp; Discussion'));

  const notifModalHtml = renderToStaticMarkup(
    React.createElement(SocialNotificationsModal, {
      isOpen: true,
      onClose: () => {},
      language: 'en',
      theme: 'dark',
    })
  );
  assert.ok(notifModalHtml.includes('Social Notifications'));
  // Ensure dark stripes were completely removed from the white modal
  assert.equal(notifModalHtml.includes('bg-[#070D1E]'), false);
  assert.equal(notifModalHtml.includes('bg-[#090F24]'), false);
  assert.equal(notifModalHtml.includes('bg-[#10192d]'), false);

  const feedHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(CommunityFeed, {
        products: INITIAL_PRODUCTS,
        userRanks: {},
        onToggleWishlist: () => {},
        onOpenProductDetail: () => {},
        comparingProductIds: ['p1', 'p2'],
        language: 'en',
        theme: 'dark',
      })
    )
  );
  assert.ok(feedHtml.includes('Zawq Social'));
  assert.ok(feedHtml.includes('Friends Feed'));
  assert.ok(feedHtml.includes('Communities'));
  assert.ok(feedHtml.includes('pb-36 md:pb-28'));
});

test('Social 5: All modified social files contain zero window.alert, zero window.open, and zero console.log', () => {
  const files = [
    'src/components/CommunityFeed.tsx',
    'src/components/SocialNotificationsModal.tsx',
    'src/components/CompareFloatingBar.tsx',
    'src/components/social/AvatarWithFallback.tsx',
    'src/components/social/socialTypes.ts',
    'src/components/social/SocialPostCard.tsx',
    'src/components/social/SocialMemberProfileView.tsx',
    'src/components/social/SocialCommunitiesView.tsx',
    'src/components/social/SocialModals.tsx',
  ];

  for (const relPath of files) {
    const raw = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
    const codeOnly = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.equal(codeOnly.includes('window.alert('), false, `${relPath} must not call window.alert`);
    assert.equal(codeOnly.includes('window.open('), false, `${relPath} must not call window.open`);
    assert.equal(codeOnly.includes('console.log('), false, `${relPath} must not leave console.log`);
  }
});

test('Social 6: CommunityChatRoom bubbles/timestamps, SocialPostCard 4-tier hierarchy, and Friends Feed editorial grid', () => {
  // 1. CommunityChatRoom direct rendering: sender distinction, timestamp readability, uniform vertical spacing
  const chatRoomEn = renderToStaticMarkup(
    React.createElement(CommunityChatRoom, {
      club: INITIAL_CLUBS[0],
      clubChatInput: '',
      language: 'en',
      onChatInputChange: () => {},
      onSendChatMessage: () => {},
      onToggleJoin: () => {},
      onOpenAddShelfModal: () => {},
      onOpenMemberProfile: () => {},
    })
  );

  assert.ok(chatRoomEn.includes('data-section="community-chat-room"'));
  assert.ok(chatRoomEn.includes('data-testid="chat-messages-list"'));
  assert.ok(chatRoomEn.includes('flex flex-col gap-5'));
  assert.ok(chatRoomEn.includes('data-sender="current-user"'));
  assert.ok(chatRoomEn.includes('data-sender="other-user"'));
  assert.ok(chatRoomEn.includes('bg-[#0A1128] text-[#FFFFFF]'));
  assert.ok(chatRoomEn.includes('bg-[#FFFFFF] text-[#0A1128]'));
  assert.ok(chatRoomEn.includes('justify-end'));
  assert.ok(chatRoomEn.includes('justify-start'));
  assert.ok(chatRoomEn.includes('You'));
  assert.ok(chatRoomEn.includes('Sent'));
  assert.ok(chatRoomEn.includes('<time class="text-xs font-medium text-[#475569] font-mono tabular-nums whitespace-nowrap">'));
  assert.equal(chatRoomEn.includes('placehold.co'), false);

  // Also ensure SocialClubRoom embeds CommunityChatRoom cleanly in detail chat view
  const clubChatEn = renderToStaticMarkup(
    React.createElement(SocialClubRoom, {
      club: INITIAL_CLUBS[0],
      mode: 'detail',
      clubDetailTab: 'chat',
      clubChatInput: '',
      products: INITIAL_PRODUCTS,
      userRanks: {},
      isConfirmLeaveOpen: false,
      language: 'en',
      isOuterDark: true,
      onBack: () => {},
      onSwitchMode: () => {},
      onSelectDetailTab: () => {},
      onChatInputChange: () => {},
      onSendChatMessage: () => {},
      onToggleJoin: () => {},
      onRequestLeave: () => {},
      onCancelLeave: () => {},
      onConfirmLeave: () => {},
      onOpenAddShelfModal: () => {},
      onRemoveFromShelf: () => {},
      onBookmarkProduct: () => {},
      onOpenProductDetail: () => {},
      onOpenMemberProfile: () => {},
    })
  );
  assert.ok(clubChatEn.includes('data-section="community-chat-room"'));
  assert.ok(clubChatEn.includes('data-sender="current-user"'));

  // 2. SocialPostCard 4-tier hierarchy in strict top-to-bottom order and uniform full width
  const postCardHtml = renderToStaticMarkup(
    React.createElement(SocialPostCard, {
      post: INITIAL_FEED_POSTS[0],
      products: INITIAL_PRODUCTS,
      userRanks: {},
      language: 'en',
      theme: 'dark',
      isAuthorFollowed: false,
      isMenuOpen: false,
      inlineCommentValue: '',
      onToggleMenu: () => {},
      onCloseMenu: () => {},
      onOpenMemberProfile: () => {},
      onOpenPostDetail: () => {},
      onToggleFollowAuthor: () => {},
      onToggleTranslation: () => {},
      onToggleLike: () => {},
      onOpenCommentsModal: () => {},
      onSharePost: () => {},
      onToggleWishlist: () => {},
      onOpenProductDetail: () => {},
      onInlineCommentChange: () => {},
      onInlineCommentSubmit: () => {},
      onHidePost: () => {},
      onReportPost: () => {},
      onDeletePost: () => {},
    })
  );

  const authorIdx = postCardHtml.indexOf('data-section="post-author"');
  const contentIdx = postCardHtml.indexOf('data-section="post-content"');
  const productIdx = postCardHtml.indexOf('data-section="post-product"');
  const actionsIdx = postCardHtml.indexOf('data-section="post-actions"');
  assert.ok(authorIdx !== -1 && contentIdx > authorIdx && productIdx > contentIdx && actionsIdx > productIdx);
  assert.ok(postCardHtml.includes('w-full rounded-2xl'));
  assert.ok(postCardHtml.includes('p-3.5 sm:p-6'));

  // 3. Friends Feed balanced editorial container, desktop 2-col layout, and uniform card stream spacing
  const feedHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(CommunityFeed, {
        products: INITIAL_PRODUCTS,
        userRanks: {},
        onToggleWishlist: () => {},
        onOpenProductDetail: () => {},
        comparingProductIds: [],
        language: 'en',
        theme: 'dark',
      })
    )
  );
  assert.ok(feedHtml.includes('max-w-6xl mx-auto'));
  assert.ok(feedHtml.includes('lg:grid-cols-[minmax(0,1fr)_320px]'));
  assert.ok(feedHtml.includes('data-testid="friends-feed-stream"'));
  assert.ok(feedHtml.includes('flex flex-col gap-5 w-full'));
});

test('Social 7: mapDocToFeedPost never defaults isVerified to true, sanitizes URLs & legacy comments, and syncNewPostToFirestore forces isVerified: false', () => {
  const unverified = mapDocToFeedPost('post-unverified', {
    userName: 'New Reviewer',
    productName: 'Barrier Balm',
    productBrand: 'Zawq',
    userAvatar: 'javascript:alert(1)',
    productImage: 'http://insecure.example.com/pic.jpg',
    comments: [
      null,
      { id: '', text: 'missing id' },
      { id: 'c-valid', text: 'Helpful post!', userName: 'Friend' },
    ],
  });
  assert.equal(unverified.isVerified, false);
  assert.equal(unverified.userAvatar.startsWith('https://'), true);
  assert.equal(unverified.productImage.startsWith('https://'), true);
  assert.equal(unverified.comments.length, 1);
  assert.equal(unverified.comments[0].id, 'c-valid');

  const stringTruthy = mapDocToFeedPost('post-spoofed', {
    isVerified: 'true',
  });
  assert.equal(stringTruthy.isVerified, false);

  const verifiedAdminSeed = mapDocToFeedPost('post-verified', {
    isVerified: true,
  });
  assert.equal(verifiedAdminSeed.isVerified, true);

  const feedServiceSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/feedService.ts'),
    'utf8'
  );
  assert.match(feedServiceSource, /syncNewPostToFirestore[\s\S]*isVerified:\s*false,/);
});

test('Social 8: emailVerified does not confer curator isVerified badge and curated name collision cannot spoof isVerified=false', () => {
  // Unverified Firestore post sharing a curated member name must NOT inherit curated isVerified: true
  const spoofedMona = resolveMemberProfile('Mona Ahmed', '', '', '', false);
  assert.equal(spoofedMona.isVerified, false);
  assert.equal(spoofedMona.handle, '@mona_ahmed');
  assert.notEqual(spoofedMona.handle, '@mona_barrier');

  // Explicit true still yields verified badge for verified post / curated fallback
  const verifiedMona = resolveMemberProfile('Mona Ahmed', '', '', '', true);
  assert.equal(verifiedMona.isVerified, true);
  assert.equal(verifiedMona.handle, '@mona_barrier');

  // CommunityFeed ownMemberModel must not equate userProfile.emailVerified with curator isVerified
  const communityFeedSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/CommunityFeed.tsx'),
    'utf8'
  );
  assert.equal(communityFeedSource.includes('isVerified: Boolean(userProfile.emailVerified)'), false);
  assert.ok(communityFeedSource.includes('p.authorUid === userProfile.uid && p.isVerified === true'));

  // CommentsModal and CommunityChatRoom must pass explicit verification context to resolveMemberProfile
  const socialModalsSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/social/SocialModals.tsx'),
    'utf8'
  );
  assert.ok(socialModalsSource.includes('comment.authorUid === post.authorUid'));

  const chatViewSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/social/SocialCommunitiesView.tsx'),
    'utf8'
  );
  assert.ok(chatViewSource.includes('msg.curatedMemberId'));
  assert.equal(chatViewSource.includes('fm.name === msg.userName && fm.avatar === msg.userAvatar'), false);
});

test('Social 9: comment Author badge & curated verification cannot be spoofed via client flags or display-name collision', () => {
  // 1. Author badge is strictly derived from matching post/comment UIDs
  assert.equal(deriveCommentIsAuthor('uid-author', 'uid-author'), true);
  assert.equal(deriveCommentIsAuthor('uid-author', 'uid-other'), false);
  assert.equal(deriveCommentIsAuthor('uid-author', undefined), false);
  assert.equal(deriveCommentIsAuthor(undefined, 'uid-other'), false);

  // 2. mapDocToFeedPost ignores client-spoofed isAuthor: true on legacy comments without matching post authorUid
  const mappedPost = mapDocToFeedPost('post-spoof-comment', {
    authorUid: 'real-post-author',
    userName: 'Real Author',
    comments: [
      { id: 'c1', authorUid: 'attacker-uid', userName: 'Attacker', text: 'Fake author badge', isAuthor: true },
      { id: 'c2', authorUid: undefined, userName: 'MissingUid', text: 'No UID', isAuthor: true },
      { id: 'c3', authorUid: 'real-post-author', userName: 'Real Author', text: 'Own follow-up', isAuthor: false },
    ],
  });
  assert.equal(mappedPost.comments[0].isAuthor, false);
  assert.equal(mappedPost.comments[1].isAuthor, false);
  assert.equal(mappedPost.comments[2].isAuthor, true);

  // 3. Curated profile lookup with non-curated authorUid blocks display-name collision spoofing
  const impersonatorMona = resolveMemberProfile('Mona Ahmed', '', '', '', false, 'attacker-uid-123');
  assert.equal(impersonatorMona.isVerified, false);
  assert.equal(impersonatorMona.isCurated, false);
  assert.notEqual(impersonatorMona.handle, '@mona_barrier');
  assert.equal(impersonatorMona.publicLibrarySlug, undefined);

  // Genuine curated UID resolves to Mona's curated profile
  const realMona = resolveMemberProfile('Mona Ahmed', '', '', '', undefined, 'curated-mona-ahmed');
  assert.equal(realMona.isVerified, true);
  assert.equal(realMona.isCurated, true);
  assert.equal(realMona.handle, '@mona_barrier');
  assert.equal(realMona.publicLibrarySlug, 'dina');
  assert.ok(CURATED_SOCIAL_MEMBERS_BY_UID['curated-mona-ahmed']);

  // 4. CommentsModal never grants verified badge or Author pill to commenters using post.isVerified / client comment.isAuthor
  const verifiedPostWithAttackerComment: FeedPost = {
    ...INITIAL_FEED_POSTS[0],
    authorUid: 'curated-mona-ahmed',
    isVerified: true,
    comments: [
      {
        id: 'c-attacker',
        authorUid: 'attacker-uid',
        userName: 'Attacker Commenter',
        userAvatar: 'https://cdn.example.com/a.jpg',
        text: 'Spoof attempt on verified post',
        timestamp: 'now',
        isAuthor: true,
      },
    ],
  };
  const commentsHtml = renderToStaticMarkup(
    React.createElement(CommentsModal, {
      isOpen: true,
      post: verifiedPostWithAttackerComment,
      sortedComments: verifiedPostWithAttackerComment.comments,
      commentSortBy: 'newest',
      commentInput: '',
      isSubmitting: false,
      replyingTo: null,
      editingCommentId: null,
      editingCommentText: '',
      collapsedThreads: {},
      activeAuthorName: 'Viewer',
      activeAuthorAvatar: '',
      currentUid: 'viewer-uid',
      language: 'en',
      onClose: () => {},
      onChangeSort: () => {},
      onChangeInput: () => {},
      onSubmitComment: () => {},
      onTogglePostLike: () => {},
      onToggleCommentLike: () => {},
      onStartReply: () => {},
      onCancelReply: () => {},
      onToggleThreadCollapse: () => {},
      onStartEditComment: () => {},
      onChangeEditText: () => {},
      onSaveEditComment: () => {},
      onCancelEditComment: () => {},
      onDeleteComment: () => {},
      onOpenMemberProfile: () => {},
    })
  );
  assert.ok(commentsHtml.includes('Attacker Commenter'));
  assert.equal(commentsHtml.includes('>Author<'), false);

  // 5. SocialMemberProfileView filters posts by authoritative UID when member.uid is set
  const curatedMonaProfile = resolveMemberProfile('Mona Ahmed', '', '', '', true, 'curated-mona-ahmed');
  const impersonatedPost: FeedPost = {
    ...INITIAL_FEED_POSTS[0],
    id: 'impersonated-firestore-post',
    authorUid: 'attacker-uid-999',
    userName: 'Mona Ahmed',
    reviewTextEn: 'IMPERSONATOR_UNIQUE_REVIEW_MARKER',
    isVerified: false,
  };
  const realMonaPost: FeedPost = {
    ...INITIAL_FEED_POSTS[0],
    id: 'real-mona-firestore-post',
    authorUid: 'curated-mona-ahmed',
    userName: 'Mona Ahmed',
    reviewTextEn: 'REAL_CURATED_MONA_REVIEW_MARKER',
    isVerified: true,
  };
  const monaProfileHtml = renderToStaticMarkup(
    React.createElement(SocialMemberProfileView, {
      mode: 'member',
      member: curatedMonaProfile,
      allPosts: [impersonatedPost, realMonaPost],
      products: INITIAL_PRODUCTS,
      userRanks: {},
      isFollowing: false,
      followedCount: 1,
      ownSavedBio: '',
      isAuthenticated: false,
      language: 'en',
      isOuterDark: true,
      onBack: () => {},
      onToggleFollow: () => {},
      onOpenPostDetail: () => {},
      onOpenProductDetail: () => {},
      onOpenCreatePost: () => {},
      onSaveBio: () => {},
    })
  );
  assert.ok(monaProfileHtml.includes('REAL_CURATED_MONA_REVIEW_MARKER'));
  assert.equal(monaProfileHtml.includes('IMPERSONATOR_UNIQUE_REVIEW_MARKER'), false);
});


