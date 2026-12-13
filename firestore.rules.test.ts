import { describe, it, before, after, beforeEach } from 'node:test';
import {
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import {
  initializeApp as initializeAdminApp,
  deleteApp as deleteAdminApp,
} from 'firebase-admin/app';
import {
  FieldValue,
  getFirestore as getAdminFirestore,
} from 'firebase-admin/firestore';
import {
  AdminCleanupBackend,
  deleteAccountServerSide,
} from './server/services/accountAndPostCleanupService';
import {
  createIsolatedEmulatorEnv,
  IsolatedEmulatorEnv,
} from './tests/helpers/firestoreEmulatorHelper';

/**
 * Dedicated local emulator demo project ID.
 * Note: These unit tests validate the Firestore Security Rules locally
 * against the Firestore Emulator configured named database under `demo-zawq-rules-test`.
 * They do NOT connect to or directly test the live production project.
 */
const PROJECT_ID = 'demo-zawq-rules-test';

let testEnv: IsolatedEmulatorEnv;

describe('ZAWQ Firestore Security Rules - Phase 1.5 Local Emulator Test Suite', () => {
  before(async () => {
    testEnv = await createIsolatedEmulatorEnv({
      projectId: PROJECT_ID,
      rulesPath: 'firestore.rules',
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = new Date();
      await setDoc(doc(db, 'test', 'connection'), { status: 'ok' });
      await setDoc(doc(db, 'users', 'user_1'), {
        uid: 'user_1',
        displayName: 'Nourhan',
        email: 'user1@example.com',
        photoURL: '',
        emailVerified: true,
        username: 'nourhan',
        bio: '',
        isLibraryPublic: false,
        shareWishlist: false,
        shareShelves: false,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'users', 'victim_uid'), {
        uid: 'victim_uid',
        displayName: 'Victim',
        email: 'victim@example.com',
        photoURL: '',
        emailVerified: true,
        username: 'victim',
        bio: '',
        isLibraryPublic: false,
        shareWishlist: false,
        shareShelves: false,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'users', 'victim_uid', 'library', 'p1'), {
        productId: 'p1',
        category: 'favorite',
        updatedAt: now,
      });
      await setDoc(doc(db, 'products', 'p1'), {
        id: 'p1',
        name: 'Effaclar Duo+',
        brand: 'La Roche-Posay',
        category: 'Skincare',
      });
      await setDoc(doc(db, 'shared_libraries', 'sarah_a'), {
        username: 'sarah_a',
        displayName: 'Sarah A.',
        isPublic: true,
        shareWishlist: true,
        shareShelves: true,
        ranks: {},
        shelves: [],
        updatedAt: now.toISOString(),
      });
      await setDoc(doc(db, 'shared_libraries', 'victim_public'), {
        ownerUid: 'victim_uid',
        username: 'victim_public',
        displayName: 'Victim Public',
        isPublic: true,
        shareWishlist: true,
        shareShelves: true,
        ranks: {},
        shelves: [],
        updatedAt: now,
      });
      await setDoc(doc(db, 'shared_libraries', 'private_user'), {
        ownerUid: 'victim_uid',
        username: 'private_user',
        displayName: 'Private User',
        isPublic: false,
        shareWishlist: false,
        shareShelves: false,
        ranks: {},
        shelves: [],
        updatedAt: now,
      });
      await setDoc(doc(db, 'feed_posts', 'post_abc'), {
        id: 'post_abc',
        authorUid: 'victim_uid',
        userName: 'Victim',
        productId: 'p1',
        tier: 'favorite',
        reviewTextEn: 'Original review',
        likesCount: 0,
        comments: [],
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'feed_posts', 'post_abc', 'likes', 'victim_uid'), {
        uid: 'victim_uid',
        postId: 'post_abc',
        createdAt: now,
      });
      await setDoc(doc(db, 'feed_posts', 'post_abc', 'comments', 'comment_victim'), {
        id: 'comment_victim',
        postId: 'post_abc',
        authorUid: 'victim_uid',
        userName: 'Victim',
        text: 'Victim original comment',
        parentId: null,
        rootParentId: null,
        replyToUserName: null,
        isAuthor: true,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'feed_posts', 'post_abc', 'comments', 'comment_victim', 'likes', 'victim_uid'), {
        uid: 'victim_uid',
        postId: 'post_abc',
        commentId: 'comment_victim',
        createdAt: now,
      });
    });
  });

  // =========================================================================
  // 1. Positive Baseline & Public Catalog Reads
  // =========================================================================
  it('Positive: unauthenticated visitor can read products, feed posts, comments, likes, and test/connection', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(anonDb, 'test', 'connection')));
    await assertSucceeds(getDoc(doc(anonDb, 'products', 'p1')));
    await assertSucceeds(getDoc(doc(anonDb, 'feed_posts', 'post_abc')));
    await assertSucceeds(getDocs(collection(anonDb, 'feed_posts', 'post_abc', 'comments')));
    await assertSucceeds(getDocs(collection(anonDb, 'feed_posts', 'post_abc', 'likes')));
  });

  it('Positive: authenticated owner can create profile and matching personal library item', async () => {
    const ownerDb = testEnv
      .authenticatedContext('new_user', { email: 'new@example.com', email_verified: true })
      .firestore();

    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', 'new_user'), {
        uid: 'new_user',
        displayName: 'Salma',
        email: 'new@example.com',
        photoURL: '',
        emailVerified: true,
        username: '',
        bio: '',
        isLibraryPublic: false,
        shareWishlist: false,
        shareShelves: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', 'new_user', 'library', 'p1'), {
        productId: 'p1',
        category: 'favorite',
        updatedAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 2. Unauthenticated Writes
  // =========================================================================
  it('Security #1: blocks all unauthenticated writes across catalog, library, feed, likes, comments, and shared libraries', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(doc(anonDb, 'users', 'user_1', 'library', 'p1'), {
        productId: 'p1',
        category: 'favorite',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(anonDb, 'products', 'p_anon'), {
        id: 'p_anon',
        name: 'Anon Product',
        brand: 'Fake',
        category: 'Skincare',
      })
    );
    await assertFails(
      setDoc(doc(anonDb, 'feed_posts', 'post_anon'), {
        id: 'post_anon',
        authorUid: 'anon',
        userName: 'Anon',
        productId: 'p1',
        tier: 'favorite',
        likesCount: 0,
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(anonDb, 'feed_posts', 'post_abc', 'likes', 'anon'), {
        uid: 'anon',
        postId: 'post_abc',
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(anonDb, 'feed_posts', 'post_abc', 'comments', 'c_anon'), {
        id: 'c_anon',
        postId: 'post_abc',
        authorUid: 'anon',
        userName: 'Anon',
        text: 'Anon spam',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 3. Cross-User Private Data & Library Access (+ productId consistency)
  // =========================================================================
  it('Security #2: blocks cross-user reads, writes, and deletes on /users/{uid} and /users/{uid}/library', async () => {
    const attackerDb = testEnv
      .authenticatedContext('attacker_uid', { email: 'attacker@example.com', email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(attackerDb, 'users', 'victim_uid')));
    await assertFails(getDocs(collection(attackerDb, 'users')));
    await assertFails(getDoc(doc(attackerDb, 'users', 'victim_uid', 'library', 'p1')));
    await assertFails(
      setDoc(doc(attackerDb, 'users', 'victim_uid', 'library', 'p2'), {
        productId: 'p2',
        category: 'favorite',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(deleteDoc(doc(attackerDb, 'users', 'victim_uid', 'library', 'p1')));
  });

  it('Security #3: blocks mismatched productId != docId and invalid ID characters on /users/{uid}/library', async () => {
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(userDb, 'users', 'user_1', 'library', 'p1'), {
        productId: 'different_id',
        category: 'favorite',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(userDb, 'users', 'user_1', 'library', 'bad$id'), {
        productId: 'bad$id',
        category: 'favorite',
        updatedAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 4. Admin Privilege Escalation & Unauthorized Product Updates
  // =========================================================================
  it('Security #4: blocks admin privilege escalation (unverified email spoofing, ghost roles, self-adding /admins/{uid})', async () => {
    const spoofAdminDb = testEnv
      .authenticatedContext('spoof_admin', { email: 'dinasaad808@gmail.com', email_verified: false })
      .firestore();
    await assertFails(
      setDoc(doc(spoofAdminDb, 'products', 'hacked_prod'), {
        id: 'hacked_prod',
        name: 'Fake',
        brand: 'Fake',
        category: 'Skincare',
      })
    );

    const userDb = testEnv
      .authenticatedContext('ghost_user', { email: 'ghost@example.com', email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(userDb, 'users', 'ghost_user'), {
        uid: 'ghost_user',
        displayName: 'Ghost',
        email: 'ghost@example.com',
        emailVerified: true,
        isLibraryPublic: false,
        shareWishlist: false,
        shareShelves: false,
        role: 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(userDb, 'admins', 'ghost_user'), {
        uid: 'ghost_user',
        email: 'ghost@example.com',
        role: 'admin',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('Security #5: blocks non-admin catalog & offer writes while allowing verified primary admin', async () => {
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(userDb, 'products', 'p1'), {
        id: 'p1',
        name: 'Poisoned',
        brand: 'Evil',
        category: 'Skincare',
      })
    );
    await assertFails(
      setDoc(doc(userDb, 'product_offers', 'offer_1'), {
        id: 'offer_1',
        productId: 'p1',
        merchant: 'EvilStore',
        country: 'EG',
        currency: 'EGP',
        price: 10,
        inStock: true,
        updatedAt: serverTimestamp(),
      })
    );

    const adminDb = testEnv
      .authenticatedContext('admin_1', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();
    await assertSucceeds(
      setDoc(doc(adminDb, 'products', 'p_admin_ok'), {
        id: 'p_admin_ok',
        name: 'Verified Serum',
        brand: 'Zawq Lab',
        category: 'Skincare',
      })
    );
    await assertFails(
      setDoc(doc(adminDb, 'products', 'p_big'), {
        id: 'p_big',
        name: 'Big Product',
        brand: 'Brand',
        category: 'Skincare',
        description: 'x'.repeat(2500),
      })
    );
  });

  // =========================================================================
  // 5. Verified vs Unverified Users
  // =========================================================================
  it('Security #6: blocks unverified signed-in users from posting, liking, commenting, or publishing shared libraries', async () => {
    const unverifiedDb = testEnv
      .authenticatedContext('unverified_uid', { email: 'unverified@example.com', email_verified: false })
      .firestore();

    await assertFails(
      setDoc(doc(unverifiedDb, 'feed_posts', 'post_unverified'), {
        id: 'post_unverified',
        authorUid: 'unverified_uid',
        userName: 'Unverified',
        productId: 'p1',
        tier: 'favorite',
        likesCount: 0,
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(unverifiedDb, 'feed_posts', 'post_abc', 'likes', 'unverified_uid'), {
        uid: 'unverified_uid',
        postId: 'post_abc',
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(unverifiedDb, 'feed_posts', 'post_abc', 'comments', 'c_unv'), {
        id: 'c_unv',
        postId: 'post_abc',
        authorUid: 'unverified_uid',
        userName: 'Unverified',
        text: 'Comment before verification',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(unverifiedDb, 'shared_libraries', 'unverified_slug'), {
        ownerUid: 'unverified_uid',
        username: 'unverified_slug',
        displayName: 'Unverified',
        isPublic: true,
        shareWishlist: false,
        shareShelves: false,
        ranks: {},
        shelves: [],
        updatedAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 6. Unauthorized Post Edits, Deletes, and Like / Array Manipulation
  // =========================================================================
  it('Security #7: blocks post impersonation, unauthorized post edits/deletes, and arbitrary likesCount or comments[] overwrites', async () => {
    const attackerDb = testEnv
      .authenticatedContext('attacker_uid', { email: 'attacker@example.com', email_verified: true })
      .firestore();

    await assertFails(
      setDoc(doc(attackerDb, 'feed_posts', 'post_fake'), {
        id: 'post_fake',
        authorUid: 'victim_uid',
        userName: 'Impersonator',
        productId: 'p1',
        tier: 'favorite',
        likesCount: 0,
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(attackerDb, 'feed_posts', 'post_inflated'), {
        id: 'post_inflated',
        authorUid: 'attacker_uid',
        userName: 'Inflator',
        productId: 'p1',
        tier: 'favorite',
        likesCount: 999,
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      updateDoc(doc(attackerDb, 'feed_posts', 'post_abc'), {
        reviewTextEn: 'Tampered review text',
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      updateDoc(doc(attackerDb, 'feed_posts', 'post_abc'), {
        likesCount: 500,
        isLiked: true,
      })
    );

    await assertFails(
      updateDoc(doc(attackerDb, 'feed_posts', 'post_abc'), {
        comments: [{ id: 'wiped', text: 'Overwrote all comments' }],
      })
    );

    await assertFails(deleteDoc(doc(attackerDb, 'feed_posts', 'post_abc')));

    const victimDb = testEnv
      .authenticatedContext('victim_uid', { email: 'victim@example.com', email_verified: true })
      .firestore();
    await assertSucceeds(
      updateDoc(doc(victimDb, 'feed_posts', 'post_abc'), {
        reviewTextEn: 'Updated by real author',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(victimDb, 'feed_posts', 'post_own_new'), {
        id: 'post_own_new',
        authorUid: 'victim_uid',
        userName: 'Victim',
        productId: 'p1',
        tier: 'recommend',
        likesCount: 0,
        isLiked: false,
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(deleteDoc(doc(victimDb, 'feed_posts', 'post_own_new')));
  });

  // =========================================================================
  // 7. Per-UID Post Likes & Comment Likes Ownership
  // =========================================================================
  it('Security #8: enforces per-UID like ownership on posts and comments (blocks tampering with another user like)', async () => {
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();

    await assertSucceeds(
      setDoc(doc(userDb, 'feed_posts', 'post_abc', 'likes', 'user_1'), {
        uid: 'user_1',
        postId: 'post_abc',
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(userDb, 'feed_posts', 'post_abc', 'likes', 'user_1'), {
        postId: 'post_abc',
      })
    );
    await assertSucceeds(deleteDoc(doc(userDb, 'feed_posts', 'post_abc', 'likes', 'user_1')));

    await assertFails(
      setDoc(doc(userDb, 'feed_posts', 'post_abc', 'likes', 'victim_uid'), {
        uid: 'victim_uid',
        postId: 'post_abc',
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(deleteDoc(doc(userDb, 'feed_posts', 'post_abc', 'likes', 'victim_uid')));

    await assertSucceeds(
      setDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'comment_victim', 'likes', 'user_1'), {
        uid: 'user_1',
        postId: 'post_abc',
        commentId: 'comment_victim',
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      deleteDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'comment_victim', 'likes', 'victim_uid'))
    );
    await assertSucceeds(
      deleteDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'comment_victim', 'likes', 'user_1'))
    );
  });

  // =========================================================================
  // 8. Comment Ownership & Isolation
  // =========================================================================
  it('Security #9: enforces comment ownership (blocks editing/deleting others comments and spoofed authorUid)', async () => {
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();

    await assertFails(
      setDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'c_spoof'), {
        id: 'c_spoof',
        postId: 'post_abc',
        authorUid: 'victim_uid',
        userName: 'Victim',
        text: 'Impersonated comment',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      updateDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'comment_victim'), {
        text: 'Hacked comment text',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      deleteDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'comment_victim'))
    );

    await assertSucceeds(
      setDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'c_user1'), {
        id: 'c_user1',
        postId: 'post_abc',
        authorUid: 'user_1',
        userName: 'Nourhan',
        text: 'Love this serum!',
        parentId: null,
        rootParentId: null,
        replyToUserName: null,
        isAuthor: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'c_user1'), {
        text: 'Love this serum even more after week 2!',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      deleteDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'c_user1'))
    );
  });

  // =========================================================================
  // 9. Private & Public Shared Libraries Ownership / Takeover
  // =========================================================================
  it('Security #10: blocks private shared_libraries reads and public shared_libraries / legacy sarah_a takeover', async () => {
    const attackerDb = testEnv
      .authenticatedContext('attacker_uid', { email: 'attacker@example.com', email_verified: true })
      .firestore();

    await assertFails(getDoc(doc(attackerDb, 'shared_libraries', 'private_user')));
    await assertFails(
      getDocs(query(collection(attackerDb, 'shared_libraries'), where('username', '==', 'private_user')))
    );

    await assertFails(
      setDoc(
        doc(attackerDb, 'shared_libraries', 'sarah_a'),
        {
          ownerUid: 'attacker_uid',
          username: 'sarah_a',
          displayName: 'Hijacked',
          isPublic: true,
          shareWishlist: false,
          shareShelves: false,
          ranks: {},
          shelves: [],
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      )
    );

    await assertFails(
      updateDoc(doc(attackerDb, 'shared_libraries', 'victim_public'), {
        displayName: 'Defaced',
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(attackerDb, 'shared_libraries', 'attacker_shelf'), {
        ownerUid: 'attacker_uid',
        username: 'attacker_shelf',
        displayName: 'Attacker Own Shelf',
        isPublic: true,
        shareWishlist: true,
        shareShelves: true,
        ranks: { p1: 'favorite' },
        shelves: [],
        updatedAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 10. Phase 1.5 Edge-Case Coverage Additions
  // =========================================================================
  it('Edge Case #1: blocks unauthenticated writes to shared_libraries, admins, product_offers, and comment likes', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();

    await assertFails(
      setDoc(doc(anonDb, 'shared_libraries', 'anon_shelf'), {
        ownerUid: 'anon_uid',
        username: 'anon_shelf',
        displayName: 'Anon Shelf',
        isPublic: true,
        shareWishlist: false,
        shareShelves: false,
        ranks: {},
        shelves: [],
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(anonDb, 'admins', 'anon_admin'), {
        uid: 'anon_admin',
        email: 'anon@example.com',
        role: 'admin',
        createdAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(anonDb, 'product_offers', 'offer_anon'), {
        id: 'offer_anon',
        productId: 'p1',
        merchant: 'AnonStore',
        country: 'EG',
        currency: 'EGP',
        price: 100,
        inStock: true,
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(anonDb, 'feed_posts', 'post_abc', 'comments', 'comment_victim', 'likes', 'anon_uid'), {
        uid: 'anon_uid',
        postId: 'post_abc',
        commentId: 'comment_victim',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('Edge Case #2: allows verified primary admin bootstrap of /admins/{uid} and blocks non-admin admin-doc access', async () => {
    const primaryAdminDb = testEnv
      .authenticatedContext('primary_admin_uid', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();

    await assertSucceeds(
      setDoc(doc(primaryAdminDb, 'admins', 'secondary_admin_uid'), {
        uid: 'secondary_admin_uid',
        email: 'curator@example.com',
        role: 'admin',
        createdAt: serverTimestamp(),
      })
    );

    const secondaryAdminDb = testEnv
      .authenticatedContext('secondary_admin_uid', { email: 'curator@example.com', email_verified: true })
      .firestore();

    await assertSucceeds(getDoc(doc(secondaryAdminDb, 'admins', 'secondary_admin_uid')));
    await assertSucceeds(
      setDoc(doc(secondaryAdminDb, 'products', 'p_by_secondary_admin'), {
        id: 'p_by_secondary_admin',
        name: 'Curated Sunscreen',
        brand: 'Zawq Select',
        category: 'Sunscreen',
      })
    );

    const nonAdminDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();

    await assertFails(getDoc(doc(nonAdminDb, 'admins', 'secondary_admin_uid')));
    await assertFails(getDocs(collection(nonAdminDb, 'admins')));
    await assertFails(
      updateDoc(doc(nonAdminDb, 'admins', 'secondary_admin_uid'), {
        email: 'hijacked@example.com',
      })
    );
    await assertFails(deleteDoc(doc(nonAdminDb, 'admins', 'secondary_admin_uid')));
  });

  it('Edge Case #3: allows verified nested reply creation and locks reply hierarchy fields from mutation', async () => {
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();

    await assertSucceeds(
      setDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'reply_user1'), {
        id: 'reply_user1',
        postId: 'post_abc',
        authorUid: 'user_1',
        userName: 'Nourhan',
        text: 'Replying to Victim comment!',
        parentId: 'comment_victim',
        rootParentId: 'comment_victim',
        replyToUserName: 'Victim',
        isAuthor: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      updateDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'reply_user1'), {
        parentId: 'different_parent',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'reply_user1'), {
        rootParentId: 'different_root',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'reply_user1'), {
        replyToUserName: 'Someone Else',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'reply_user1'), {
        authorUid: 'victim_uid',
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      updateDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'reply_user1'), {
        text: 'Edited nested reply text',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Edge Case #4: blocks cross-user nested reply updates and deletes', async () => {
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();

    await assertSucceeds(
      setDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'reply_owned'), {
        id: 'reply_owned',
        postId: 'post_abc',
        authorUid: 'user_1',
        userName: 'Nourhan',
        text: 'Owned nested reply',
        parentId: 'comment_victim',
        rootParentId: 'comment_victim',
        replyToUserName: 'Victim',
        isAuthor: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const attackerDb = testEnv
      .authenticatedContext('attacker_uid', { email: 'attacker@example.com', email_verified: true })
      .firestore();

    await assertFails(
      updateDoc(doc(attackerDb, 'feed_posts', 'post_abc', 'comments', 'reply_owned'), {
        text: 'Hijacked nested reply',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(deleteDoc(doc(attackerDb, 'feed_posts', 'post_abc', 'comments', 'reply_owned')));
  });

  it('Edge Case #5: blocks comment-like updates (immutability) and cross-UID comment-like creation', async () => {
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();

    await assertSucceeds(
      setDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'comment_victim', 'likes', 'user_1'), {
        uid: 'user_1',
        postId: 'post_abc',
        commentId: 'comment_victim',
        createdAt: serverTimestamp(),
      })
    );

    await assertFails(
      updateDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'comment_victim', 'likes', 'user_1'), {
        createdAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(userDb, 'feed_posts', 'post_abc', 'comments', 'comment_victim', 'likes', 'attacker_uid'), {
        uid: 'attacker_uid',
        postId: 'post_abc',
        commentId: 'comment_victim',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('Edge Case #6: allows owner read of private shared_libraries and blocks unauthenticated reads', async () => {
    const ownerDb = testEnv
      .authenticatedContext('victim_uid', { email: 'victim@example.com', email_verified: true })
      .firestore();

    await assertSucceeds(getDoc(doc(ownerDb, 'shared_libraries', 'private_user')));
    await assertSucceeds(
      getDocs(query(collection(ownerDb, 'shared_libraries'), where('ownerUid', '==', 'victim_uid')))
    );

    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'shared_libraries', 'private_user')));
    await assertFails(
      getDocs(query(collection(anonDb, 'shared_libraries'), where('username', '==', 'private_user')))
    );
  });

  it('Edge Case #7: blocks client isVerified spoofing on feed_posts create while allowing admin-verified posts', async () => {
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();

    await assertFails(
      setDoc(doc(userDb, 'feed_posts', 'post_spoof_verified'), {
        id: 'post_spoof_verified',
        authorUid: 'user_1',
        userName: 'Nourhan',
        productId: 'p1',
        tier: 'favorite',
        isVerified: true,
        likesCount: 0,
        isLiked: false,
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(userDb, 'feed_posts', 'post_unverified_ok'), {
        id: 'post_unverified_ok',
        authorUid: 'user_1',
        userName: 'Nourhan',
        productId: 'p1',
        tier: 'favorite',
        isVerified: false,
        likesCount: 0,
        isLiked: false,
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const adminDb = testEnv
      .authenticatedContext('admin_1', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();

    await assertSucceeds(
      setDoc(doc(adminDb, 'feed_posts', 'post_admin_verified'), {
        id: 'post_admin_verified',
        authorUid: 'admin_1',
        userName: 'Dina Admin',
        productId: 'p1',
        tier: 'favorite',
        isVerified: true,
        likesCount: 0,
        isLiked: false,
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Edge Case #8: enforces full-list validation on products.skinTypes and shared_libraries.shelves (rejects bad element [1])', async () => {
    const adminDb = testEnv
      .authenticatedContext('admin_1', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();

    await assertFails(
      setDoc(doc(adminDb, 'products', 'p_bad_skin'), {
        id: 'p_bad_skin',
        name: 'Serum',
        brand: 'Brand',
        category: 'Skincare',
        skinTypes: ['Sensitive', 42],
      })
    );

    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();

    await assertFails(
      setDoc(doc(userDb, 'shared_libraries', 'user1_bad_shelf'), {
        ownerUid: 'user_1',
        username: 'user1_bad_shelf',
        displayName: 'User One',
        isPublic: true,
        shareWishlist: false,
        shareShelves: true,
        ranks: {},
        shelves: [
          { id: 's1', name: 'Valid Shelf', productIds: ['p1'] },
          { id: 's2', productIds: ['p1'] },
        ],
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Edge Case #9: enforces two-phase deletingAt lock & write-freeze on /users/{uid} and denies admin delete', async () => {
    const adminDb = testEnv
      .authenticatedContext('admin_1', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();
    const victimDb = testEnv
      .authenticatedContext('victim_uid', { email: 'victim@example.com', email_verified: true })
      .firestore();

    // Admin and un-locked owner cannot directly delete /users/victim_uid
    await assertFails(deleteDoc(doc(adminDb, 'users', 'victim_uid')));
    await assertFails(deleteDoc(doc(victimDb, 'users', 'victim_uid')));

    // Phase 1: owner sets deletingAt -> freezes child writes under library/*
    await assertSucceeds(
      updateDoc(doc(victimDb, 'users', 'victim_uid'), {
        deletingAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(victimDb, 'users', 'victim_uid', 'library', 'p_new'), {
        productId: 'p_new',
        category: 'favorite',
        updatedAt: serverTimestamp(),
      })
    );

    // Phase 2: cleanup library/* then delete /users/victim_uid succeeds for owner
    await assertSucceeds(deleteDoc(doc(victimDb, 'users', 'victim_uid', 'library', 'p1')));
    await assertSucceeds(deleteDoc(doc(victimDb, 'users', 'victim_uid')));
  });

  it('Edge Case #10: enforces Stage 2 private subcollection owner-only rules in production firestore.rules (no isAdmin, no isVerified required, parent existence & deletingAt lock)', async () => {
    const adminDb = testEnv
      .authenticatedContext('admin_1', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();
    const unverifiedOwnerDb = testEnv
      .authenticatedContext('unv_stage2', { email: 'unv2@example.com', email_verified: false })
      .firestore();

    // Unverified authenticated user can create profile and immediately sync private Stage 2 subcollections
    await assertSucceeds(
      setDoc(doc(unverifiedOwnerDb, 'users', 'unv_stage2'), {
        uid: 'unv_stage2',
        displayName: 'Salma New',
        email: 'unv2@example.com',
        photoURL: '',
        emailVerified: false,
        username: '',
        bio: '',
        isLibraryPublic: false,
        shareWishlist: false,
        shareShelves: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(unverifiedOwnerDb, 'users', 'unv_stage2', 'shelves', 'shelf_1'), {
        id: 'shelf_1',
        name: 'PM Routine',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(unverifiedOwnerDb, 'users', 'unv_stage2', 'shelves', 'shelf_1', 'items', 'p1'), {
        shelfId: 'shelf_1',
        productId: 'p1',
        addedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(unverifiedOwnerDb, 'users', 'unv_stage2', 'library_meta', 'p1'), {
        productId: 'p1',
        personalNote: 'Very gentle',
        alreadyOwned: true,
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(unverifiedOwnerDb, 'users', 'unv_stage2', 'library_meta', 'p1', 'experience_logs', 'log_1'), {
        id: 'log_1',
        productId: 'p1',
        date: '2026-11-26',
        text: 'No redness after day 1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Admin CANNOT read, write, or delete private Stage 2 subcollections
    await assertFails(getDoc(doc(adminDb, 'users', 'unv_stage2', 'shelves', 'shelf_1')));
    await assertFails(getDoc(doc(adminDb, 'users', 'unv_stage2', 'shelves', 'shelf_1', 'items', 'p1')));
    await assertFails(getDoc(doc(adminDb, 'users', 'unv_stage2', 'library_meta', 'p1')));
    await assertFails(deleteDoc(doc(adminDb, 'users', 'unv_stage2', 'shelves', 'shelf_1')));

    // Missing immediate parent blocks child creation; direct un-locked parent delete fails
    await assertFails(
      setDoc(doc(unverifiedOwnerDb, 'users', 'unv_stage2', 'shelves', 'missing_shelf', 'items', 'p1'), {
        shelfId: 'missing_shelf',
        productId: 'p1',
        addedAt: serverTimestamp(),
      })
    );
    await assertFails(deleteDoc(doc(unverifiedOwnerDb, 'users', 'unv_stage2', 'shelves', 'shelf_1')));

    // Two-phase lock + bottom-up delete succeeds for owner
    await assertSucceeds(
      updateDoc(doc(unverifiedOwnerDb, 'users', 'unv_stage2', 'shelves', 'shelf_1'), {
        deletingAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(deleteDoc(doc(unverifiedOwnerDb, 'users', 'unv_stage2', 'shelves', 'shelf_1', 'items', 'p1')));
    await assertSucceeds(deleteDoc(doc(unverifiedOwnerDb, 'users', 'unv_stage2', 'shelves', 'shelf_1')));
  });

  it('Edge Case #11: enforces element-wise validation on ingredients[1], benefits[1], claims[1], shared productIds[12], shared ranks, and legacy comments[1]', async () => {
    const adminDb = testEnv
      .authenticatedContext('admin_1', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();

    // Product nested element-wise rejections
    await assertFails(
      setDoc(doc(adminDb, 'products', 'p_bad_ing'), {
        id: 'p_bad_ing',
        name: 'Serum',
        brand: 'Brand',
        category: 'Skincare',
        ingredients: ['Niacinamide', 123],
      })
    );
    await assertFails(
      setDoc(doc(adminDb, 'products', 'p_bad_ben'), {
        id: 'p_bad_ben',
        name: 'Serum',
        brand: 'Brand',
        category: 'Skincare',
        benefits: ['Hydrating', { title: 'Glow', unexpected: true }],
      })
    );
    await assertFails(
      setDoc(doc(adminDb, 'products', 'p_bad_claim'), {
        id: 'p_bad_claim',
        name: 'Serum',
        brand: 'Brand',
        category: 'Skincare',
        claims: ['Dermatologist tested', 'x'.repeat(301)],
      })
    );

    // Shared library invalid 13th productId (beyond index [0]) and invalid ranks value
    await assertFails(
      setDoc(doc(userDb, 'shared_libraries', 'user1_bad_pids'), {
        ownerUid: 'user_1',
        username: 'user1_bad_pids',
        displayName: 'User One',
        isPublic: true,
        shareWishlist: false,
        shareShelves: true,
        ranks: { p1: 'favorite' },
        shelves: [
          {
            id: 's1',
            name: 'Shelf',
            productIds: [
              'p1', 'p2', 'p3', 'p4', 'p5', 'p6',
              'p7', 'p8', 'p9', 'p10', 'p11', 'p12',
              'invalid$id',
            ],
          },
        ],
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(userDb, 'shared_libraries', 'user1_bad_rank'), {
        ownerUid: 'user_1',
        username: 'user1_bad_rank',
        displayName: 'User One',
        isPublic: true,
        shareWishlist: false,
        shareShelves: false,
        ranks: { p1: 'invalid_tier' },
        shelves: [],
        updatedAt: serverTimestamp(),
      })
    );

    // Feed post legacy comments[1] validation when admin preserves seeded malformed comment[1] during update
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const bypassDb = ctx.firestore();
      const now = new Date();
      await setDoc(doc(bypassDb, 'feed_posts', 'post_bad_comment_elem'), {
        id: 'post_bad_comment_elem',
        authorUid: 'victim_uid',
        userName: 'Victim',
        productId: 'p1',
        tier: 'favorite',
        likesCount: 0,
        comments: [
          { id: 'c1', text: 'Valid comment' },
          { id: 'c2', text: 999 },
        ],
        createdAt: now,
        updatedAt: now,
      });
    });
    await assertFails(
      updateDoc(doc(adminDb, 'feed_posts', 'post_bad_comment_elem'), {
        reviewTextEn: 'Trying to keep malformed comment[1]',
        updatedAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 11. Priority 1 / 2 / 4 Security Remediation Coverage
  // =========================================================================
  it('Edge Case #12: blocks comment isAuthor spoofing by non-authors while allowing true post author', async () => {
    const nonAuthorDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();
    const postOwnerDb = testEnv
      .authenticatedContext('victim_uid', { email: 'victim@example.com', email_verified: true })
      .firestore();

    // Non-author cannot set isAuthor: true on a comment under victim_uid's post
    await assertFails(
      setDoc(doc(nonAuthorDb, 'feed_posts', 'post_abc', 'comments', 'c_spoof_author'), {
        id: 'c_spoof_author',
        postId: 'post_abc',
        authorUid: 'user_1',
        userName: 'Nourhan',
        text: 'Pretending to be the post author!',
        isAuthor: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Non-author succeeds with isAuthor: false or omitted
    await assertSucceeds(
      setDoc(doc(nonAuthorDb, 'feed_posts', 'post_abc', 'comments', 'c_regular_user'), {
        id: 'c_regular_user',
        postId: 'post_abc',
        authorUid: 'user_1',
        userName: 'Nourhan',
        text: 'Genuine commenter reply',
        isAuthor: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Non-author cannot escalate isAuthor on update
    await assertFails(
      updateDoc(doc(nonAuthorDb, 'feed_posts', 'post_abc', 'comments', 'c_regular_user'), {
        isAuthor: true,
        updatedAt: serverTimestamp(),
      })
    );

    // Actual post author CAN set isAuthor: true on their comment
    await assertSucceeds(
      setDoc(doc(postOwnerDb, 'feed_posts', 'post_abc', 'comments', 'c_real_author'), {
        id: 'c_real_author',
        postId: 'post_abc',
        authorUid: 'victim_uid',
        userName: 'Victim',
        text: 'Author follow-up note',
        isAuthor: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Edge Case #13: locks userName/userAvatar mutation on verified posts and allows admin curated authorUid seeding', async () => {
    const adminDb = testEnv
      .authenticatedContext('admin_1', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();
    const victimDb = testEnv
      .authenticatedContext('victim_uid', { email: 'victim@example.com', email_verified: true })
      .firestore();

    // Non-admin cannot seed under curated authorUid
    await assertFails(
      setDoc(doc(userDb, 'feed_posts', 'post_curated_spoof'), {
        id: 'post_curated_spoof',
        authorUid: 'curated-mona-ahmed',
        userName: 'Mona Ahmed',
        productId: 'p1',
        tier: 'favorite',
        isVerified: false,
        likesCount: 0,
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Admin can seed distinct curated authorUid posts
    await assertSucceeds(
      setDoc(doc(adminDb, 'feed_posts', 'post_curated_mona'), {
        id: 'post_curated_mona',
        authorUid: 'curated-mona-ahmed',
        userName: 'Mona Ahmed',
        productId: 'p1',
        tier: 'favorite',
        isVerified: true,
        likesCount: 0,
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Verified post owner cannot mutate userName or userAvatar to impersonate someone else
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const bypassDb = ctx.firestore();
      const now = new Date();
      await setDoc(doc(bypassDb, 'feed_posts', 'post_verified_victim'), {
        id: 'post_verified_victim',
        authorUid: 'victim_uid',
        userName: 'Verified Owner',
        userAvatar: 'https://cdn.example.com/verified.jpg',
        productId: 'p1',
        tier: 'favorite',
        isVerified: true,
        likesCount: 0,
        comments: [],
        createdAt: now,
        updatedAt: now,
      });
    });

    await assertFails(
      updateDoc(doc(victimDb, 'feed_posts', 'post_verified_victim'), {
        userName: 'Mona Ahmed',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(victimDb, 'feed_posts', 'post_verified_victim'), {
        userAvatar: 'https://cdn.example.com/impersonated.jpg',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(victimDb, 'feed_posts', 'post_verified_victim'), {
        reviewTextEn: 'Verified post body edit remains allowed',
        updatedAt: serverTimestamp(),
      })
    );

    // Unverified post owner can still update their own userName
    await assertSucceeds(
      setDoc(doc(userDb, 'feed_posts', 'post_unverified_editable'), {
        id: 'post_unverified_editable',
        authorUid: 'user_1',
        userName: 'Nourhan',
        productId: 'p1',
        tier: 'recommend',
        isVerified: false,
        likesCount: 0,
        comments: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(userDb, 'feed_posts', 'post_unverified_editable'), {
        userName: 'Nourhan M.',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Edge Case #14: enforces validation on all 12 previously unvalidated FeedPost optional fields and image URLs', async () => {
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();

    const basePost = {
      authorUid: 'user_1',
      userName: 'Nourhan',
      productId: 'p1',
      tier: 'favorite',
      likesCount: 0,
      comments: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const invalidCases: Array<[string, Record<string, unknown>]> = [
      ['bad_rating_high', { rating: 6 }],
      ['bad_rating_neg', { rating: -1 }],
      ['bad_price_neg', { samplePriceEgp: -10 }],
      ['bad_price_huge', { samplePriceEgp: 100001 }],
      ['bad_duration', { usageDuration: '10 years' }],
      ['bad_skin', { reviewerSkinType: 'Alien' }],
      ['bad_acquisition', { acquisitionType: 'stolen' }],
      ['bad_product_img_js', { productImage: 'javascript:alert(1)' }],
      ['bad_before_img_data', { beforeImage: 'data:image/jpeg;base64,AAAA' }],
      ['bad_after_img_http', { afterImage: 'http://insecure.example.com/a.jpg' }],
      ['bad_avatar_js', { userAvatar: 'javascript:void(0)' }],
      ['bad_product_name_empty', { productName: '' }],
      ['bad_product_brand_empty', { productBrand: '' }],
      ['bad_benefit_len', { benefitTag: 'b'.repeat(121) }],
      ['bad_timestamp_len', { timestamp: 't'.repeat(65) }],
    ];

    for (const [suffix, override] of invalidCases) {
      const id = `post_inv_${suffix}`;
      await assertFails(
        setDoc(doc(userDb, 'feed_posts', id), {
          id,
          ...basePost,
          ...override,
        })
      );
    }

    await assertSucceeds(
      setDoc(doc(userDb, 'feed_posts', 'post_valid_all_fields'), {
        id: 'post_valid_all_fields',
        ...basePost,
        userAvatar: 'https://cdn.example.com/u.jpg',
        timestamp: 'Just now',
        productName: 'Toleriane Double Repair',
        productBrand: 'La Roche-Posay',
        productImage: 'https://cdn.example.com/p.jpg',
        beforeImage: '/assets/images/before.jpg',
        afterImage:
          'http://127.0.0.1:9199/v0/b/demo-zawq-ci-nonprod.firebasestorage.app/o/feed_posts%2Fuser_1%2Fpost_1%2Fphoto.jpg?alt=media&token=emutoken',
        benefitTag: 'Barrier Repair',
        rating: 4.5,
        samplePriceEgp: 250,
        usageDuration: '1-4 weeks',
        reviewerSkinType: 'Combination',
        acquisitionType: 'self_purchased',
      })
    );
  });

  it('Edge Case #15: restricts /account_deletions/{uid} writes/deletes to server Admin SDK only, preserves owner get, blocks /users/{uid} recreation, and executes real Admin SDK cleanup against emulator', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    const attackerDb = testEnv
      .authenticatedContext('attacker_uid', { email: 'attacker@example.com', email_verified: true })
      .firestore();
    const ownerCleanupDb = testEnv
      .authenticatedContext('tomb_cleanup_uid', { email: 'cleanup@example.com', email_verified: true })
      .firestore();
    const ownerAuthPendingDb = testEnv
      .authenticatedContext('tomb_auth_uid', { email: 'authpending@example.com', email_verified: true })
      .firestore();
    const adminDb = testEnv
      .authenticatedContext('admin_1', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const bypassDb = ctx.firestore();
      const now = new Date();
      await setDoc(doc(bypassDb, 'account_deletions', 'tomb_cleanup_uid'), {
        uid: 'tomb_cleanup_uid',
        status: 'cleanup_pending',
        reason: 'user_requested_account_deletion',
        requestedAt: now,
        updatedAt: now,
      });
      await setDoc(doc(bypassDb, 'account_deletions', 'tomb_auth_uid'), {
        uid: 'tomb_auth_uid',
        status: 'auth_pending',
        reason: 'user_requested_account_deletion',
        requestedAt: now,
        completedCleanupAt: now,
        updatedAt: now,
      });
    });

    // 1. Owner can get their own tombstone (cleanup_pending & auth_pending) for cross-device recovery, but cannot list
    await assertSucceeds(getDoc(doc(ownerCleanupDb, 'account_deletions', 'tomb_cleanup_uid')));
    await assertSucceeds(getDoc(doc(ownerAuthPendingDb, 'account_deletions', 'tomb_auth_uid')));
    await assertFails(getDocs(collection(ownerCleanupDb, 'account_deletions')));

    // 2. Other users & unauthenticated callers cannot read, list, create, update, or delete tombstones
    for (const badDb of [anonDb, attackerDb]) {
      await assertFails(getDoc(doc(badDb, 'account_deletions', 'tomb_cleanup_uid')));
      await assertFails(getDocs(collection(badDb, 'account_deletions')));
      await assertFails(
        setDoc(doc(badDb, 'account_deletions', 'attacker_uid'), {
          uid: 'attacker_uid',
          status: 'cleanup_pending',
          requestedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(badDb, 'account_deletions', 'tomb_cleanup_uid'), {
          status: 'auth_pending',
          completedCleanupAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(badDb, 'account_deletions', 'tomb_cleanup_uid')));
    }

    // 3. Owner CANNOT create, update/advance state, or delete their own tombstone via client SDK
    const freshOwnerDb = testEnv
      .authenticatedContext('fresh_tomb_owner', { email: 'fresh@example.com', email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(freshOwnerDb, 'account_deletions', 'fresh_tomb_owner'), {
        uid: 'fresh_tomb_owner',
        status: 'cleanup_pending',
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerCleanupDb, 'account_deletions', 'tomb_cleanup_uid'), {
        status: 'auth_pending',
        completedCleanupAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(
        doc(ownerCleanupDb, 'account_deletions', 'tomb_cleanup_uid'),
        { reason: 'tampered', updatedAt: serverTimestamp() },
        { merge: true }
      )
    );
    await assertFails(deleteDoc(doc(ownerCleanupDb, 'account_deletions', 'tomb_cleanup_uid')));
    await assertFails(deleteDoc(doc(ownerAuthPendingDb, 'account_deletions', 'tomb_auth_uid')));

    // 4. Even a verified Admin CANNOT create, update, or delete tombstones through the client SDK (server Admin SDK only)
    await assertSucceeds(getDoc(doc(adminDb, 'account_deletions', 'tomb_cleanup_uid')));
    await assertSucceeds(getDocs(collection(adminDb, 'account_deletions')));
    await assertFails(
      setDoc(doc(adminDb, 'account_deletions', 'admin_created_uid'), {
        uid: 'admin_created_uid',
        status: 'cleanup_pending',
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(adminDb, 'account_deletions', 'tomb_cleanup_uid'), {
        status: 'auth_pending',
        completedCleanupAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(deleteDoc(doc(adminDb, 'account_deletions', 'tomb_auth_uid')));

    // 5. /users/{uid} creation remains blocked whenever cleanup_pending or auth_pending tombstone exists
    await assertFails(
      setDoc(doc(ownerCleanupDb, 'users', 'tomb_cleanup_uid'), {
        uid: 'tomb_cleanup_uid',
        displayName: 'Cleanup Blocked',
        email: 'cleanup@example.com',
        photoURL: '',
        emailVerified: true,
        username: '',
        bio: '',
        isLibraryPublic: false,
        shareWishlist: false,
        shareShelves: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(ownerAuthPendingDb, 'users', 'tomb_auth_uid'), {
        uid: 'tomb_auth_uid',
        displayName: 'Auth Pending Blocked',
        email: 'authpending@example.com',
        photoURL: '',
        emailVerified: true,
        username: '',
        bio: '',
        isLibraryPublic: false,
        shareWishlist: false,
        shareShelves: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 6. Real Firebase Admin SDK server deletion flow succeeds against the Firestore Emulator even with client rules locked
    const serverUid = 'server_admin_del_uid';
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const bypassDb = ctx.firestore();
      const now = new Date();
      await setDoc(doc(bypassDb, 'users', serverUid), {
        uid: serverUid,
        displayName: 'Server Del',
        email: 'serverdel@example.com',
        photoURL: '',
        emailVerified: true,
        username: 'serverdel_slug',
        bio: '',
        isLibraryPublic: true,
        shareWishlist: true,
        shareShelves: true,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(bypassDb, 'users', serverUid, 'library', 'p1'), {
        productId: 'p1',
        category: 'favorite',
        updatedAt: now,
      });
      await setDoc(doc(bypassDb, 'shared_libraries', 'serverdel_slug'), {
        ownerUid: serverUid,
        username: 'serverdel_slug',
        displayName: 'Server Del',
        isPublic: true,
        shareWishlist: true,
        shareShelves: true,
        ranks: { p1: 'favorite' },
        shelves: [],
        updatedAt: now,
      });
      await setDoc(doc(bypassDb, 'feed_posts', 'post_server_del'), {
        id: 'post_server_del',
        authorUid: serverUid,
        userName: 'Server Del',
        productId: 'p1',
        tier: 'favorite',
        likesCount: 0,
        comments: [],
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(bypassDb, 'feed_posts', 'post_abc', 'comments', 'c_server_del'), {
        id: 'c_server_del',
        postId: 'post_abc',
        authorUid: serverUid,
        userName: 'Server Del',
        text: 'To be deleted by Admin SDK',
        isAuthor: false,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(bypassDb, 'feed_posts', 'post_abc', 'likes', serverUid), {
        uid: serverUid,
        postId: 'post_abc',
        createdAt: now,
      });
    });

    const adminApp = initializeAdminApp({ projectId: PROJECT_ID }, 'rules-test-admin-sdk');
    try {
      const realAdminDb = getAdminFirestore(adminApp, testEnv.databaseId);
      const deletedAuthUids: string[] = [];
      const adminBackend: AdminCleanupBackend = {
        async getDoc(segments) {
          const snap = await realAdminDb.doc(segments.join('/')).get();
          return snap.exists ? ((snap.data() || {}) as Record<string, unknown>) : null;
        },
        async setDoc(segments, data, opts) {
          const ref = realAdminDb.doc(segments.join('/'));
          if (opts?.merge) {
            await ref.set(data, { merge: true });
          } else {
            await ref.set(data);
          }
        },
        async deleteDoc(segments) {
          await realAdminDb.doc(segments.join('/')).delete();
        },
        async recursiveDeleteDoc(segments) {
          await realAdminDb.recursiveDelete(realAdminDb.doc(segments.join('/')));
        },
        async queryWhereEq(collectionPath, field, value) {
          const snap = await realAdminDb.collection(collectionPath.join('/')).where(field, '==', value).get();
          return snap.docs.map((d) => ({
            id: d.id,
            ref: { path: d.ref.path, id: d.id, rawRef: d.ref },
            data: (d.data() || {}) as Record<string, unknown>,
          }));
        },
        async listCollectionGroup(groupName, limitCount) {
          const snap = await realAdminDb.collectionGroup(groupName).limit(limitCount).get();
          return snap.docs.map((d) => ({
            id: d.id,
            ref: { path: d.ref.path, id: d.id, rawRef: d.ref },
            data: (d.data() || {}) as Record<string, unknown>,
          }));
        },
        async queryCollectionGroupWhereEq(groupName, field, value) {
          const snap = await realAdminDb.collectionGroup(groupName).where(field, '==', value).get();
          return snap.docs.map((d) => ({
            id: d.id,
            ref: { path: d.ref.path, id: d.id, rawRef: d.ref },
            data: (d.data() || {}) as Record<string, unknown>,
          }));
        },
        async deleteAuthUser(uid) {
          deletedAuthUids.push(uid);
        },
        serverTimestampValue() {
          return FieldValue.serverTimestamp();
        },
      };

      const nowMs = Date.now();
      const serverRes = await deleteAccountServerSide({
        auth: {
          uid: serverUid,
          email: 'serverdel@example.com',
          emailVerified: true,
          authTimeSeconds: Math.floor(nowMs / 1000) - 10,
        },
        backend: adminBackend,
        nowMs: () => nowMs,
      });

      if (!serverRes.ok || serverRes.status !== 200 || deletedAuthUids[0] !== serverUid) {
        throw new Error(`Expected Admin SDK server deletion to succeed: ${JSON.stringify(serverRes)}`);
      }

      const tombstoneSnap = await realAdminDb.doc(`account_deletions/${serverUid}`).get();
      if (!tombstoneSnap.exists || tombstoneSnap.data()?.status !== 'auth_pending') {
        throw new Error(`Expected server-created auth_pending tombstone, got: ${JSON.stringify(tombstoneSnap.data())}`);
      }
      const deletedUserSnap = await realAdminDb.doc(`users/${serverUid}`).get();
      const deletedSharedSnap = await realAdminDb.doc('shared_libraries/serverdel_slug').get();
      const deletedPostSnap = await realAdminDb.doc('feed_posts/post_server_del').get();
      const deletedCommentSnap = await realAdminDb.doc('feed_posts/post_abc/comments/c_server_del').get();
      const deletedLikeSnap = await realAdminDb.doc(`feed_posts/post_abc/likes/${serverUid}`).get();
      if (
        deletedUserSnap.exists ||
        deletedSharedSnap.exists ||
        deletedPostSnap.exists ||
        deletedCommentSnap.exists ||
        deletedLikeSnap.exists
      ) {
        throw new Error('Expected Admin SDK server deletion to purge private and public records cleanly.');
      }

      // Owner cannot resurrect /users/{uid} after server deletion writes auth_pending tombstone
      const serverUserClientDb = testEnv
        .authenticatedContext(serverUid, { email: 'serverdel@example.com', email_verified: true })
        .firestore();
      await assertSucceeds(getDoc(doc(serverUserClientDb, 'account_deletions', serverUid)));
      await assertFails(
        setDoc(doc(serverUserClientDb, 'users', serverUid), {
          uid: serverUid,
          displayName: 'Resurrected',
          email: 'serverdel@example.com',
          photoURL: '',
          emailVerified: true,
          username: '',
          bio: '',
          isLibraryPublic: false,
          shareWishlist: false,
          shareShelves: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } finally {
      await deleteAdminApp(adminApp).catch(() => undefined);
    }
  });

  it('Edge Case #16: locks COD orders writes & order_idempotency to server Admin SDK while isolating customer order reads and validating admin store_settings writes', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    const ownerDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();
    const attackerDb = testEnv
      .authenticatedContext('attacker_uid', { email: 'attacker@example.com', email_verified: true })
      .firestore();
    const adminDb = testEnv
      .authenticatedContext('admin_1', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const bypassDb = ctx.firestore();
      const now = new Date();
      await setDoc(doc(bypassDb, 'orders', 'order_user1_seed'), {
        id: 'order_user1_seed',
        orderNumber: 'ZWQ-20261129-AAAAAA',
        customerUid: 'user_1',
        customerType: 'authenticated',
        paymentMethod: 'cash_on_delivery',
        status: 'pending_confirmation',
        subtotalEgp: 720,
        shippingFeeEgp: 65,
        totalEgp: 785,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(bypassDb, 'orders', 'order_guest_seed'), {
        id: 'order_guest_seed',
        orderNumber: 'ZWQ-20261129-BBBBBB',
        customerUid: null,
        customerType: 'guest',
        paymentMethod: 'cash_on_delivery',
        status: 'pending_confirmation',
        subtotalEgp: 490,
        shippingFeeEgp: 65,
        totalEgp: 555,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(bypassDb, 'order_idempotency', 'hash_secret_1'), {
        keyHash: 'hash_secret_1',
        orderId: 'order_user1_seed',
        requestHash: 'req_hash_1',
        createdAt: now,
      });
      await setDoc(doc(bypassDb, 'store_settings', 'shipping'), {
        shippingFeeEgp: 65,
        codEnabled: true,
        updatedByUid: 'admin_1',
        updatedAt: now,
      });
    });

    // 1. All client writes (create/update/delete) to /orders/* fail — even for owner or admin
    for (const actorDb of [anonDb, ownerDb, attackerDb, adminDb]) {
      await assertFails(
        setDoc(doc(actorDb, 'orders', 'client_forged_order'), {
          id: 'client_forged_order',
          orderNumber: 'ZWQ-FAKE',
          customerUid: 'user_1',
          paymentMethod: 'cash_on_delivery',
          status: 'pending_confirmation',
          totalEgp: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(actorDb, 'orders', 'order_user1_seed'), {
          status: 'delivered',
          totalEgp: 1,
        })
      );
      await assertFails(deleteDoc(doc(actorDb, 'orders', 'order_user1_seed')));
    }

    // 2. Customer can read own authenticated order; cross-user & unauthenticated reads denied; admin reads all
    await assertSucceeds(getDoc(doc(ownerDb, 'orders', 'order_user1_seed')));
    await assertFails(getDoc(doc(ownerDb, 'orders', 'order_guest_seed')));
    await assertFails(getDoc(doc(attackerDb, 'orders', 'order_user1_seed')));
    await assertFails(getDoc(doc(anonDb, 'orders', 'order_user1_seed')));
    await assertFails(getDoc(doc(anonDb, 'orders', 'order_guest_seed')));
    await assertSucceeds(getDoc(doc(adminDb, 'orders', 'order_user1_seed')));
    await assertSucceeds(getDoc(doc(adminDb, 'orders', 'order_guest_seed')));
    await assertSucceeds(getDocs(collection(adminDb, 'orders')));

    // 3. /order_idempotency/* denies all client reads/writes even for admin
    for (const actorDb of [anonDb, ownerDb, adminDb]) {
      await assertFails(getDoc(doc(actorDb, 'order_idempotency', 'hash_secret_1')));
      await assertFails(
        setDoc(doc(actorDb, 'order_idempotency', 'hash_secret_2'), {
          keyHash: 'hash_secret_2',
          orderId: 'order_user1_seed',
        })
      );
    }

    // 4. /store_settings/shipping: readable, writable only by verified admin with valid schema
    await assertSucceeds(getDoc(doc(anonDb, 'store_settings', 'shipping')));
    await assertFails(
      updateDoc(doc(ownerDb, 'store_settings', 'shipping'), {
        shippingFeeEgp: 0,
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(adminDb, 'store_settings', 'shipping'), {
        shippingFeeEgp: 70,
        codEnabled: true,
        updatedByUid: 'admin_1',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(adminDb, 'store_settings', 'shipping'), {
        shippingFeeEgp: -5,
        codEnabled: true,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Edge Case #17: isolates suppliers, inventory_batches, inventory_movements, inventory_reservations, and return_inspections to verified admin reads and server Admin SDK writes only', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    const userDb = testEnv
      .authenticatedContext('user_1', { email: 'user1@example.com', email_verified: true })
      .firestore();
    const unverifiedAdminDb = testEnv
      .authenticatedContext('spoof_admin', { email: 'dinasaad808@gmail.com', email_verified: false })
      .firestore();
    const adminDb = testEnv
      .authenticatedContext('admin_1', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const bypassDb = ctx.firestore();
      const now = new Date().toISOString();
      await setDoc(doc(bypassDb, 'suppliers', 'sup_1'), {
        id: 'sup_1',
        name: 'Official Distributor EG',
        businessName: 'Official Distributor Co.',
        contactPerson: 'Mona',
        phone: '01012345678',
        email: 'supply@example.com',
        address: 'Cairo',
        supplierType: 'authorized_distributor',
        verificationStatus: 'verified',
        documents: [],
        isActive: true,
        createdAt: now,
        updatedAt: now,
        createdBy: 'admin_1',
      });
      await setDoc(doc(bypassDb, 'inventory_batches', 'batch_1'), {
        id: 'batch_1',
        productId: 'p1',
        supplierId: 'sup_1',
        supplierInvoiceReference: 'INV-100',
        batchNumber: 'LOT-2026-A',
        quantityReceived: 10,
        quantityAvailable: 10,
        quantityReserved: 0,
        quantityDispatched: 0,
        quantityQuarantined: 0,
        purchaseCostEgp: 350,
        status: 'available',
        inspectionStatus: 'approved',
        receivedAt: now,
        receivedBy: 'admin_1',
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(bypassDb, 'inventory_movements', 'mov_1'), {
        id: 'mov_1',
        batchId: 'batch_1',
        productId: 'p1',
        movementType: 'stock_received',
        quantity: 10,
        previousQuantity: 0,
        newQuantity: 10,
        reason: 'Initial shipment',
        performedBy: 'admin_1',
        createdAt: now,
      });
      await setDoc(doc(bypassDb, 'inventory_reservations', 'res_1'), {
        id: 'res_1',
        orderId: 'order_1',
        productId: 'p1',
        batchId: 'batch_1',
        quantity: 1,
        status: 'active',
        reservedAt: now,
        expiresAt: now,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(bypassDb, 'return_inspections', 'ret_1'), {
        id: 'ret_1',
        orderId: 'order_1',
        productId: 'p1',
        batchId: 'batch_1',
        quantity: 1,
        status: 'pending_inspection',
        reason: 'Customer refused parcel',
        createdBy: 'admin_1',
        createdAt: now,
        updatedAt: now,
      });
    });

    const restrictedTargets: Array<[string, string]> = [
      ['suppliers', 'sup_1'],
      ['inventory_batches', 'batch_1'],
      ['inventory_movements', 'mov_1'],
      ['inventory_reservations', 'res_1'],
      ['return_inspections', 'ret_1'],
    ];

    // Public, standard users, and unverified admin spoofs cannot read or list
    for (const badDb of [anonDb, userDb, unverifiedAdminDb]) {
      for (const [colName, docId] of restrictedTargets) {
        await assertFails(getDoc(doc(badDb, colName, docId)));
        await assertFails(getDocs(collection(badDb, colName)));
      }
    }

    // Verified admin CAN read & list private supplier/inventory records
    for (const [colName, docId] of restrictedTargets) {
      await assertSucceeds(getDoc(doc(adminDb, colName, docId)));
      await assertSucceeds(getDocs(collection(adminDb, colName)));
    }

    // Even verified admin cannot write directly from client SDK (must use server Admin SDK APIs)
    for (const actorDb of [anonDb, userDb, adminDb]) {
      for (const [colName, docId] of restrictedTargets) {
        await assertFails(
          setDoc(doc(actorDb, colName, `${docId}_forged`), { id: `${docId}_forged` })
        );
        await assertFails(updateDoc(doc(actorDb, colName, docId), { tampered: true }));
        await assertFails(deleteDoc(doc(actorDb, colName, docId)));
      }
    }

    // Product forward-compatible barcode fields allowed with strict validation for verified admin
    await assertSucceeds(
      setDoc(doc(adminDb, 'products', 'p_barcode_ok'), {
        id: 'p_barcode_ok',
        name: 'Effaclar Gel',
        brand: 'La Roche-Posay',
        category: 'Skincare',
        barcode: '3337872411991',
        gtinType: 'EAN-13',
        normalizedBarcode: '3337872411991',
        externalMetadataSource: {
          provider: 'open_beauty_facts',
          externalId: '3337872411991',
          attribution: 'Open Beauty Facts (ODbL)',
          syncedAt: '2026-11-30T00:00:00.000Z',
        },
      })
    );
    await assertFails(
      setDoc(doc(adminDb, 'products', 'p_barcode_bad'), {
        id: 'p_barcode_bad',
        name: 'Bad Barcode',
        brand: 'Brand',
        category: 'Skincare',
        normalizedBarcode: 'NOT_DIGITS',
      })
    );
  });
});

