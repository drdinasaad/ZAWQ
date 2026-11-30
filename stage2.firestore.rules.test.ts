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
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteAdvisorSessionSafely,
  deleteShelfSafely,
  deleteUserAccountDataSafely,
} from './src/services/firestoreDeletionService';
import {
  createIsolatedEmulatorEnv,
  IsolatedEmulatorEnv,
} from './tests/helpers/firestoreEmulatorHelper';

/**
 * ZAWQ P0 Stage 2 Security Rules Emulator Test Suite
 *
 * Targets DRAFT_firestore.rules by default (overridable via FIRESTORE_RULES_PATH).
 * Uses the configured named Firestore database on the local Firestore Emulator under `demo-zawq-stage2-rules-test`.
 * Requires Java + Firebase Firestore Emulator:
 *   FIRESTORE_RULES_PATH=DRAFT_firestore.rules npx firebase emulators:exec --only firestore "npx tsx --test stage2.firestore.rules.test.ts"
 */
const PROJECT_ID = 'demo-zawq-stage2-rules-test';
const RULES_PATH = process.env.FIRESTORE_RULES_PATH || 'DRAFT_firestore.rules';

let testEnv: IsolatedEmulatorEnv;

function makeUserDoc(uid: string, email: string, emailVerified: boolean, now: Date) {
  return {
    uid,
    displayName: uid === 'owner_uid' ? 'Nourhan' : 'Other User',
    email,
    photoURL: '',
    emailVerified,
    username: '',
    bio: '',
    isLibraryPublic: false,
    shareWishlist: false,
    shareShelves: false,
    createdAt: now,
    updatedAt: now,
  };
}

function validTasteDna(overrides: Record<string, unknown> = {}) {
  return {
    prefId: 'taste_dna',
    interests: ['Skincare', 'Fragrance'],
    skinType: 'Sensitive',
    skinConcerns: ['hydration', 'barrier_repair'],
    fragrancePrefs: ['musky_amber', 'fragrance_free'],
    texturePrefs: ['gel_water', 'lightweight_serum'],
    budgetMaxEgp: 1500,
    avoidIngredients: ['Alcohol', 'Retinol'],
    onboardingCompleted: true,
    onboardingDismissed: false,
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

describe('ZAWQ P0 Stage 2 Firestore Security Rules (Private Subcollections)', () => {
  before(async () => {
    testEnv = await createIsolatedEmulatorEnv({
      projectId: PROJECT_ID,
      rulesPath: RULES_PATH,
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

      await setDoc(doc(db, 'users', 'owner_uid'), makeUserDoc('owner_uid', 'owner@example.com', true, now));
      await setDoc(
        doc(db, 'users', 'unverified_uid'),
        makeUserDoc('unverified_uid', 'unverified@example.com', false, now)
      );
      await setDoc(doc(db, 'users', 'attacker_uid'), makeUserDoc('attacker_uid', 'attacker@example.com', true, now));
      await setDoc(doc(db, 'admins', 'secondary_admin_uid'), {
        uid: 'secondary_admin_uid',
        email: 'curator@example.com',
        role: 'admin',
        createdAt: now,
      });

      // Seed complete Stage 2 hierarchy under owner_uid for read/update/delete/attack tests
      await setDoc(doc(db, 'users', 'owner_uid', 'shelves', 'shelf_am'), {
        id: 'shelf_am',
        name: 'Morning Routine',
        description: 'Hydrating AM steps',
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'users', 'owner_uid', 'shelves', 'shelf_am', 'items', 'p1'), {
        shelfId: 'shelf_am',
        productId: 'p1',
        addedAt: now,
      });

      await setDoc(doc(db, 'users', 'owner_uid', 'library_meta', 'p1'), {
        productId: 'p1',
        personalNote: 'Works well after niacinamide',
        alreadyOwned: true,
        updatedAt: now,
      });
      await setDoc(doc(db, 'users', 'owner_uid', 'library_meta', 'p1', 'experience_logs', 'log_1'), {
        id: 'log_1',
        productId: 'p1',
        date: '2026-11-01',
        text: 'Calm skin after 7 days',
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'users', 'owner_uid', 'library_meta', 'p1', 'conflicting_notes', 'conf_1'), {
        id: 'conf_1',
        productId: 'p1',
        sourceId: 'src_retinol',
        note: 'Do not layer with retinol on same night',
        recordedAt: '2026-11-01T12:00:00.000Z',
        createdAt: now,
        updatedAt: now,
      });

      await setDoc(doc(db, 'users', 'owner_uid', 'preferences', 'taste_dna'), {
        ...validTasteDna(),
        updatedAt: now,
      });
      await setDoc(doc(db, 'users', 'owner_uid', 'preferences', 'reminder_prefs'), {
        prefId: 'reminder_prefs',
        weeklyRoutineCheckIn: true,
        discoveryDigest: false,
        updatedAt: now,
      });
      await setDoc(doc(db, 'users', 'owner_uid', 'preferences', 'daily_discovery'), {
        prefId: 'daily_discovery',
        dateKey: '2026-11-23',
        updatedAt: now,
      });
      await setDoc(doc(db, 'users', 'owner_uid', 'preferences', 'analytics_opt_out'), {
        prefId: 'analytics_opt_out',
        optedOut: false,
        updatedAt: now,
      });

      await setDoc(
        doc(db, 'users', 'owner_uid', 'preferences', 'taste_dna', 'favorite_brands', 'lrp'),
        {
          brandId: 'lrp',
          brandName: 'La Roche-Posay',
          createdAt: now,
        }
      );
      await setDoc(
        doc(db, 'users', 'owner_uid', 'preferences', 'taste_dna', 'disliked_traits', 'sticky'),
        {
          id: 'sticky',
          label: 'Heavy sticky finish',
          createdAt: now,
        }
      );
      await setDoc(
        doc(db, 'users', 'owner_uid', 'preferences', 'taste_dna', 'interaction_weights', 'w_skincare'),
        {
          id: 'w_skincare',
          dimension: 'category',
          key: 'Skincare',
          weight: 5,
          updatedAt: now,
        }
      );
      await setDoc(
        doc(db, 'users', 'owner_uid', 'preferences', 'taste_dna', 'interaction_history', 'evt_1'),
        {
          id: 'evt_1',
          productId: 'p1',
          action: 'favorite',
          recordedAt: '2026-11-23T10:00:00.000Z',
          createdAt: now,
        }
      );
      await setDoc(
        doc(db, 'users', 'owner_uid', 'preferences', 'daily_discovery', 'dismissals', 'p1'),
        {
          productId: 'p1',
          dateKey: '2026-11-23',
          dismissedAt: now,
          updatedAt: now,
        }
      );

      await setDoc(doc(db, 'users', 'owner_uid', 'advisor_sessions', 'sess_1'), {
        id: 'sess_1',
        title: 'Barrier repair plan',
        messageCount: 1,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'users', 'owner_uid', 'advisor_sessions', 'sess_1', 'messages', 'msg_1'), {
        id: 'msg_1',
        sessionId: 'sess_1',
        seq: 0,
        role: 'assistant',
        text: 'Try a gentle ceramide moisturizer.',
        timestamp: '2026-11-23T10:05:00.000Z',
        topic: 'barrier_repair',
        needsClarification: false,
        pendingClarification: null,
        source: 'gemini',
        fallbackReason: null,
        redFlag: false,
        redFlagTitle: '',
        shelfScanSummary: {
          detectedCount: 3,
          itemsLabel: 'Cleanser, Serum, SPF',
          gapsCount: 1,
        },
        createdAt: now,
      });
      await setDoc(
        doc(
          db,
          'users',
          'owner_uid',
          'advisor_sessions',
          'sess_1',
          'messages',
          'msg_1',
          'recommendations',
          'p1'
        ),
        {
          messageId: 'msg_1',
          productId: 'p1',
          rationale: 'Supports sensitive skin barrier recovery.',
          createdAt: now,
        }
      );
      await setDoc(
        doc(
          db,
          'users',
          'owner_uid',
          'advisor_sessions',
          'sess_1',
          'messages',
          'msg_1',
          'conflict_notices',
          'notice_1'
        ),
        {
          id: 'notice_1',
          messageId: 'msg_1',
          severity: 'caution',
          titleEn: 'Avoid over-exfoliation',
          titleAr: 'تجنبي الإفراط في التقشير',
          detailEn: 'Separate strong acids from retinoids.',
          detailAr: 'افصلي الأحماض القوية عن الريتينويد.',
          createdAt: now,
        }
      );
    });
  });

  // =========================================================================
  // 1. Owner Access vs Cross-Account Denial
  // =========================================================================
  it('1. Allows owner get/list/create/update/delete and denies attacker cross-account access across all 4 private domains', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();
    const attackerDb = testEnv
      .authenticatedContext('attacker_uid', { email: 'attacker@example.com', email_verified: true })
      .firestore();
    const anonDb = testEnv.unauthenticatedContext().firestore();

    // Owner reads & lists
    await assertSucceeds(getDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_am')));
    await assertSucceeds(getDocs(collection(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_am', 'items')));
    await assertSucceeds(getDoc(doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'p1')));
    await assertSucceeds(getDocs(collection(ownerDb, 'users', 'owner_uid', 'library_meta', 'p1', 'experience_logs')));
    await assertSucceeds(getDocs(collection(ownerDb, 'users', 'owner_uid', 'library_meta', 'p1', 'conflicting_notes')));
    await assertSucceeds(getDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna')));
    await assertSucceeds(
      getDocs(collection(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'interaction_weights'))
    );
    await assertSucceeds(
      getDocs(collection(ownerDb, 'users', 'owner_uid', 'preferences', 'daily_discovery', 'dismissals'))
    );
    await assertSucceeds(getDoc(doc(ownerDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1')));
    await assertSucceeds(getDocs(collection(ownerDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1', 'messages')));
    await assertSucceeds(
      getDocs(
        collection(
          ownerDb,
          'users',
          'owner_uid',
          'advisor_sessions',
          'sess_1',
          'messages',
          'msg_1',
          'recommendations'
        )
      )
    );
    await assertSucceeds(
      getDocs(
        collection(
          ownerDb,
          'users',
          'owner_uid',
          'advisor_sessions',
          'sess_1',
          'messages',
          'msg_1',
          'conflict_notices'
        )
      )
    );

    // Owner creates & updates across domains
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_pm'), {
        id: 'shelf_pm',
        name: 'Evening Routine',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_pm'), {
        name: 'PM Repair Routine',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'p1'), {
        personalNote: 'Updated private note',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna'), {
        skinType: 'Combination',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1'), {
        title: 'Updated barrier plan',
        messageCount: 2,
        updatedAt: serverTimestamp(),
      })
    );

    // Cross-account attacker & unauthenticated denials across all private paths
    for (const badDb of [attackerDb, anonDb]) {
      await assertFails(getDoc(doc(badDb, 'users', 'owner_uid', 'shelves', 'shelf_am')));
      await assertFails(getDocs(collection(badDb, 'users', 'owner_uid', 'shelves')));
      await assertFails(getDoc(doc(badDb, 'users', 'owner_uid', 'shelves', 'shelf_am', 'items', 'p1')));
      await assertFails(
        setDoc(doc(badDb, 'users', 'owner_uid', 'shelves', 'shelf_hack'), {
          id: 'shelf_hack',
          name: 'Hacked',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(badDb, 'users', 'owner_uid', 'shelves', 'shelf_am')));

      await assertFails(getDoc(doc(badDb, 'users', 'owner_uid', 'library_meta', 'p1')));
      await assertFails(
        getDoc(doc(badDb, 'users', 'owner_uid', 'library_meta', 'p1', 'experience_logs', 'log_1'))
      );
      await assertFails(
        getDoc(doc(badDb, 'users', 'owner_uid', 'library_meta', 'p1', 'conflicting_notes', 'conf_1'))
      );
      await assertFails(
        updateDoc(doc(badDb, 'users', 'owner_uid', 'library_meta', 'p1'), {
          personalNote: 'Poisoned note',
          updatedAt: serverTimestamp(),
        })
      );

      await assertFails(getDoc(doc(badDb, 'users', 'owner_uid', 'preferences', 'taste_dna')));
      await assertFails(
        getDocs(collection(badDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'interaction_history'))
      );
      await assertFails(
        setDoc(doc(badDb, 'users', 'owner_uid', 'preferences', 'analytics_opt_out'), {
          prefId: 'analytics_opt_out',
          optedOut: true,
          updatedAt: serverTimestamp(),
        })
      );

      await assertFails(getDoc(doc(badDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1')));
      await assertFails(
        getDoc(doc(badDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1', 'messages', 'msg_1'))
      );
      await assertFails(
        getDoc(
          doc(
            badDb,
            'users',
            'owner_uid',
            'advisor_sessions',
            'sess_1',
            'messages',
            'msg_1',
            'recommendations',
            'p1'
          )
        )
      );
      await assertFails(
        getDoc(
          doc(
            badDb,
            'users',
            'owner_uid',
            'advisor_sessions',
            'sess_1',
            'messages',
            'msg_1',
            'conflict_notices',
            'notice_1'
          )
        )
      );
      await assertFails(deleteDoc(doc(badDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1')));
    }
  });

  // =========================================================================
  // 2. Admin Denial on Private Stage 2 Subcollections
  // =========================================================================
  it('2. Denies both primary and secondary admins from reading, listing, creating, updating, or deleting private Stage 2 data', async () => {
    const primaryAdminDb = testEnv
      .authenticatedContext('primary_admin_uid', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();
    const secondaryAdminDb = testEnv
      .authenticatedContext('secondary_admin_uid', { email: 'curator@example.com', email_verified: true })
      .firestore();

    for (const adminDb of [primaryAdminDb, secondaryAdminDb]) {
      await assertFails(getDoc(doc(adminDb, 'users', 'owner_uid', 'shelves', 'shelf_am')));
      await assertFails(getDocs(collection(adminDb, 'users', 'owner_uid', 'shelves')));
      await assertFails(getDoc(doc(adminDb, 'users', 'owner_uid', 'shelves', 'shelf_am', 'items', 'p1')));
      await assertFails(updateDoc(doc(adminDb, 'users', 'owner_uid', 'shelves', 'shelf_am'), {
        name: 'Admin Override',
        updatedAt: serverTimestamp(),
      }));
      await assertFails(deleteDoc(doc(adminDb, 'users', 'owner_uid', 'shelves', 'shelf_am')));

      await assertFails(getDoc(doc(adminDb, 'users', 'owner_uid', 'library_meta', 'p1')));
      await assertFails(getDocs(collection(adminDb, 'users', 'owner_uid', 'library_meta')));
      await assertFails(
        getDoc(doc(adminDb, 'users', 'owner_uid', 'library_meta', 'p1', 'experience_logs', 'log_1'))
      );
      await assertFails(
        getDoc(doc(adminDb, 'users', 'owner_uid', 'library_meta', 'p1', 'conflicting_notes', 'conf_1'))
      );

      await assertFails(getDoc(doc(adminDb, 'users', 'owner_uid', 'preferences', 'taste_dna')));
      await assertFails(getDocs(collection(adminDb, 'users', 'owner_uid', 'preferences')));
      await assertFails(
        getDocs(collection(adminDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'interaction_history'))
      );
      await assertFails(
        getDoc(doc(adminDb, 'users', 'owner_uid', 'preferences', 'daily_discovery', 'dismissals', 'p1'))
      );
      await assertFails(
        setDoc(doc(adminDb, 'users', 'owner_uid', 'preferences', 'reminder_prefs'), {
          prefId: 'reminder_prefs',
          weeklyRoutineCheckIn: false,
          discoveryDigest: false,
          updatedAt: serverTimestamp(),
        })
      );

      await assertFails(getDoc(doc(adminDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1')));
      await assertFails(getDocs(collection(adminDb, 'users', 'owner_uid', 'advisor_sessions')));
      await assertFails(
        getDoc(doc(adminDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1', 'messages', 'msg_1'))
      );
      await assertFails(
        getDocs(
          collection(
            adminDb,
            'users',
            'owner_uid',
            'advisor_sessions',
            'sess_1',
            'messages',
            'msg_1',
            'recommendations'
          )
        )
      );
      await assertFails(
        deleteDoc(doc(adminDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1', 'messages', 'msg_1'))
      );
    }
  });

  // =========================================================================
  // 3. Unverified Authenticated User Access
  // =========================================================================
  it('3. Allows newly registered unverified user (email_verified=false) immediate private sync across all 4 domains', async () => {
    const unvDb = testEnv
      .authenticatedContext('unverified_uid', { email: 'unverified@example.com', email_verified: false })
      .firestore();

    await assertSucceeds(
      setDoc(doc(unvDb, 'users', 'unverified_uid', 'shelves', 'shelf_1'), {
        id: 'shelf_1',
        name: 'My First Shelf',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(unvDb, 'users', 'unverified_uid', 'shelves', 'shelf_1', 'items', 'p1'), {
        shelfId: 'shelf_1',
        productId: 'p1',
        addedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(unvDb, 'users', 'unverified_uid', 'library_meta', 'p1'), {
        productId: 'p1',
        personalNote: 'Testing patch area first',
        alreadyOwned: false,
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(unvDb, 'users', 'unverified_uid', 'library_meta', 'p1', 'experience_logs', 'log_1'), {
        id: 'log_1',
        productId: 'p1',
        date: '2026-11-23',
        text: 'No stinging on first application',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(unvDb, 'users', 'unverified_uid', 'preferences', 'taste_dna'), validTasteDna())
    );
    await assertSucceeds(
      setDoc(doc(unvDb, 'users', 'unverified_uid', 'advisor_sessions', 'sess_u1'), {
        id: 'sess_u1',
        title: 'First consultation',
        messageCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(unvDb, 'users', 'unverified_uid', 'advisor_sessions', 'sess_u1', 'messages', 'm1'), {
        id: 'm1',
        sessionId: 'sess_u1',
        seq: 0,
        role: 'user',
        text: 'What cleanser fits dry skin?',
        timestamp: '2026-11-23T11:00:00.000Z',
        createdAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 4. Parent-Child Existence Enforcement (Every Nested Collection)
  // =========================================================================
  it('4. Enforces immediate parent document existence on create & update across every nested collection', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();

    // Missing /users/{uid} blocks top-level private docs
    const orphanUidDb = testEnv
      .authenticatedContext('no_user_doc_uid', { email: 'nouser@example.com', email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(orphanUidDb, 'users', 'no_user_doc_uid', 'shelves', 's1'), {
        id: 's1',
        name: 'Orphan Shelf',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(orphanUidDb, 'users', 'no_user_doc_uid', 'preferences', 'taste_dna'), validTasteDna())
    );

    // 4a. shelves/{missing_shelf}/items/{productId}
    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'missing_shelf', 'items', 'p1'), {
        shelfId: 'missing_shelf',
        productId: 'p1',
        addedAt: serverTimestamp(),
      })
    );

    // 4b. library_meta/{missing_product}/experience_logs/{logId} and conflicting_notes/{conflictId}
    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'missing_p', 'experience_logs', 'log_x'), {
        id: 'log_x',
        productId: 'missing_p',
        date: '2026-11-23',
        text: 'Orphan log',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'missing_p', 'conflicting_notes', 'conf_x'),
        {
          id: 'conf_x',
          productId: 'missing_p',
          sourceId: 'src_1',
          note: 'Orphan conflict',
          recordedAt: '2026-11-23T00:00:00.000Z',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
      )
    );

    // Seed parentless child docs via admin-disabled context to verify update ALSO fails if immediate parent is missing
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const now = new Date();
      await setDoc(
        doc(adminDb, 'users', 'owner_uid', 'library_meta', 'orphan_meta', 'experience_logs', 'log_orphan'),
        {
          id: 'log_orphan',
          productId: 'orphan_meta',
          date: '2026-11-23',
          text: 'Pre-existing orphan log',
          createdAt: now,
          updatedAt: now,
        }
      );
      await setDoc(
        doc(adminDb, 'users', 'owner_uid', 'library_meta', 'orphan_meta', 'conflicting_notes', 'conf_orphan'),
        {
          id: 'conf_orphan',
          productId: 'orphan_meta',
          sourceId: 'src_1',
          note: 'Pre-existing orphan conflict',
          recordedAt: '2026-11-23T00:00:00.000Z',
          createdAt: now,
          updatedAt: now,
        }
      );
    });
    await assertFails(
      updateDoc(
        doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'orphan_meta', 'experience_logs', 'log_orphan'),
        {
          text: 'Should fail without parent library_meta',
          updatedAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      updateDoc(
        doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'orphan_meta', 'conflicting_notes', 'conf_orphan'),
        {
          note: 'Should fail without parent library_meta',
          updatedAt: serverTimestamp(),
        }
      )
    );

    // 4c. preferences/taste_dna/* & preferences/daily_discovery/dismissals/* require their preference parent
    // Remove parents out-of-band to verify missing-parent rejection on child writes
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await deleteDoc(doc(adminDb, 'users', 'owner_uid', 'preferences', 'taste_dna'));
      await deleteDoc(doc(adminDb, 'users', 'owner_uid', 'preferences', 'daily_discovery'));
    });

    await assertFails(
      setDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'favorite_brands', 'brand_2'),
        {
          brandId: 'brand_2',
          brandName: 'CeraVe',
          createdAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'disliked_traits', 'trait_2'),
        {
          id: 'trait_2',
          label: 'Strong fragrance',
          createdAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'interaction_weights', 'w_new'),
        {
          id: 'w_new',
          dimension: 'brand',
          key: 'CeraVe',
          weight: 4,
          updatedAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      updateDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'interaction_weights', 'w_skincare'),
        {
          weight: 6,
          updatedAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'interaction_history', 'evt_2'),
        {
          id: 'evt_2',
          productId: 'p1',
          action: 'view',
          recordedAt: '2026-11-23T12:00:00.000Z',
          createdAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'daily_discovery', 'dismissals', 'p2'),
        {
          productId: 'p2',
          dateKey: '2026-11-23',
          dismissedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      updateDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'daily_discovery', 'dismissals', 'p1'),
        {
          dateKey: '2026-11-24',
          updatedAt: serverTimestamp(),
        }
      )
    );

    // 4d. advisor_sessions/{missing_session}/messages and messages/{missing_message}/{recommendations,conflict_notices}
    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'advisor_sessions', 'missing_sess', 'messages', 'm_x'), {
        id: 'm_x',
        sessionId: 'missing_sess',
        seq: 0,
        role: 'user',
        text: 'Hello',
        timestamp: '2026-11-23T12:00:00.000Z',
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(
        doc(
          ownerDb,
          'users',
          'owner_uid',
          'advisor_sessions',
          'sess_1',
          'messages',
          'missing_msg',
          'recommendations',
          'p2'
        ),
        {
          messageId: 'missing_msg',
          productId: 'p2',
          rationale: 'Orphan recommendation',
          createdAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      setDoc(
        doc(
          ownerDb,
          'users',
          'owner_uid',
          'advisor_sessions',
          'sess_1',
          'messages',
          'missing_msg',
          'conflict_notices',
          'n_x'
        ),
        {
          id: 'n_x',
          messageId: 'missing_msg',
          severity: 'info',
          titleEn: 'Orphan',
          titleAr: 'يتيم',
          detailEn: 'Missing parent message',
          detailAr: 'رسالة أب مفقودة',
          createdAt: serverTimestamp(),
        }
      )
    );
  });

  // =========================================================================
  // 5. Orphan Prevention (Same-Batch Parent+Child) & Bottom-Up Deletion Lifecycle
  // =========================================================================
  it('5. Rejects same-batch child creation before parent commit and permits bottom-up cleanup & retryable orphan deletion', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();

    // Same-batch parent + child fails because exists(parent) checks pre-batch committed state
    const badBatch = writeBatch(ownerDb);
    badBatch.set(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_batch'), {
      id: 'shelf_batch',
      name: 'Batch Shelf',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    badBatch.set(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_batch', 'items', 'p1'), {
      shelfId: 'shelf_batch',
      productId: 'p1',
      addedAt: serverTimestamp(),
    });
    await assertFails(badBatch.commit());

    // Two-step parent-first commit succeeds
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_batch'), {
        id: 'shelf_batch',
        name: 'Batch Shelf',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_batch', 'items', 'p1'), {
        shelfId: 'shelf_batch',
        productId: 'p1',
        addedAt: serverTimestamp(),
      })
    );

    // Depth-4 two-phase locked bottom-up cleanup via real production deleteAdvisorSessionSafely
    const sessCleanup = await deleteAdvisorSessionSafely(ownerDb as any, 'owner_uid', 'sess_1');
    if (!sessCleanup.ok || !sessCleanup.parentDeleted) {
      throw new Error(`Expected deleteAdvisorSessionSafely to succeed: ${JSON.stringify(sessCleanup)}`);
    }

    // Two-phase locked shelf cleanup via real production deleteShelfSafely
    const shelfCleanup = await deleteShelfSafely(ownerDb as any, 'owner_uid', 'shelf_am');
    if (!shelfCleanup.ok || !shelfCleanup.parentDeleted || shelfCleanup.deletedChildren !== 1) {
      throw new Error(`Expected deleteShelfSafely to clean item and shelf: ${JSON.stringify(shelfCleanup)}`);
    }

    // Orphan recovery: even if a parent was prematurely removed out-of-band, owner can still delete surviving orphans
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await deleteDoc(doc(adminDb, 'users', 'owner_uid', 'shelves', 'shelf_batch'));
    });
    await assertSucceeds(deleteDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_batch', 'items', 'p1')));
  });

  // =========================================================================
  // 6. Client Timestamp Spoofing Rejection
  // =========================================================================
  it('6. Rejects client-supplied fake timestamps on create and update (including preferences & dismissals)', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();
    const fakePast = new Date('2020-01-01T00:00:00.000Z');

    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_fake_ts'), {
        id: 'shelf_fake_ts',
        name: 'Spoofed TS Shelf',
        createdAt: fakePast,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_am'), {
        name: 'Spoofed Update TS',
        updatedAt: fakePast,
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna'), {
        skinType: 'Dry',
        updatedAt: fakePast,
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'reminder_prefs'), {
        discoveryDigest: true,
        updatedAt: '2026-11-23T00:00:00.000Z',
      })
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'daily_discovery', 'dismissals', 'p9'), {
        productId: 'p9',
        dateKey: '2026-11-23',
        dismissedAt: fakePast,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'daily_discovery', 'dismissals', 'p1'),
        {
          dateKey: '2026-11-24',
          updatedAt: fakePast,
        }
      )
    );
  });

  // =========================================================================
  // 7. Invalid & Oversized Payloads Rejection
  // =========================================================================
  it('7. Rejects second-element enum bypass, arbitrary maps, unknown fields, out-of-range bounds, and oversized text', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();

    // [1]-index enum injection inside taste_dna lists (hasOnly rejects any element beyond index 0)
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna'), {
        interests: ['Skincare', 'InvalidInterest'],
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna'), {
        skinConcerns: ['hydration', 'nonexistent_concern'],
        updatedAt: serverTimestamp(),
      })
    );

    // Out-of-bounds budgetMaxEgp
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna'), {
        budgetMaxEgp: 500000,
        updatedAt: serverTimestamp(),
      })
    );

    // Arbitrary preference payload or disallowed prefId
    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'custom_pref'), {
        prefId: 'custom_pref',
        payload: { any: 'thing' },
        updatedAt: serverTimestamp(),
      })
    );

    // Interaction weight out of [-15, 25]
    await assertFails(
      updateDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'interaction_weights', 'w_skincare'),
        {
          weight: 99,
          updatedAt: serverTimestamp(),
        }
      )
    );

    // Advisor session messageCount > 60
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1'), {
        messageCount: 61,
        updatedAt: serverTimestamp(),
      })
    );

    // Advisor message > 4000 chars & extra property inside shelfScanSummary
    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1', 'messages', 'msg_big'), {
        id: 'msg_big',
        sessionId: 'sess_1',
        seq: 1,
        role: 'assistant',
        text: 'a'.repeat(4001),
        timestamp: '2026-11-23T12:00:00.000Z',
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1', 'messages', 'msg_bad_summary'), {
        id: 'msg_bad_summary',
        sessionId: 'sess_1',
        seq: 1,
        role: 'assistant',
        text: 'Scan complete',
        timestamp: '2026-11-23T12:00:00.000Z',
        shelfScanSummary: {
          detectedCount: 2,
          itemsLabel: 'Cleanser, Moisturizer',
          gapsCount: 1,
          unexpectedKey: 'blocked',
        },
        createdAt: serverTimestamp(),
      })
    );

    // Experience log > 400 chars & invalid document ID
    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'p1', 'experience_logs', 'log_big'), {
        id: 'log_big',
        productId: 'p1',
        date: '2026-11-23',
        text: 'x'.repeat(401),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'bad$id'), {
        id: 'bad$id',
        name: 'Bad Shelf ID',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 8. Immutable Fields & Append-Only Subcollections Protection
  // =========================================================================
  it('8. Blocks mutation of immutable IDs/timestamps on update and blocks updates on append-only subcollections', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();

    // Immutable fields on mutable docs
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_am'), {
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'p1', 'experience_logs', 'log_1'), {
        productId: 'p2',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'p1', 'conflicting_notes', 'conf_1'), {
        sourceId: 'src_other',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'interaction_weights', 'w_skincare'),
        {
          dimension: 'brand',
          weight: 6,
          updatedAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      updateDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'daily_discovery', 'dismissals', 'p1'),
        {
          dismissedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1'), {
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Append-only subcollections enforce allow update: if false
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_am', 'items', 'p1'), {
        addedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'favorite_brands', 'lrp'),
        {
          brandName: 'Tampered Brand',
        }
      )
    );
    await assertFails(
      updateDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'disliked_traits', 'sticky'),
        {
          label: 'Tampered Trait',
        }
      )
    );
    await assertFails(
      updateDoc(
        doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna', 'interaction_history', 'evt_1'),
        {
          action: 'skip',
        }
      )
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1', 'messages', 'msg_1'), {
        text: 'Mutated transcript',
      })
    );
    await assertFails(
      updateDoc(
        doc(
          ownerDb,
          'users',
          'owner_uid',
          'advisor_sessions',
          'sess_1',
          'messages',
          'msg_1',
          'recommendations',
          'p1'
        ),
        {
          rationale: 'Mutated rationale',
        }
      )
    );
    await assertFails(
      updateDoc(
        doc(
          ownerDb,
          'users',
          'owner_uid',
          'advisor_sessions',
          'sess_1',
          'messages',
          'msg_1',
          'conflict_notices',
          'notice_1'
        ),
        {
          severity: 'info',
        }
      )
    );
  });

  // =========================================================================
  // 9. No Broad-Rule Bypass on Unmatched Nested Paths
  // =========================================================================
  it('9. Confirms global catch-all denies unmatched nested paths for both owner and admin (no broad wildcard leak)', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();
    const primaryAdminDb = testEnv
      .authenticatedContext('primary_admin_uid', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();

    for (const db of [ownerDb, primaryAdminDb]) {
      await assertFails(getDoc(doc(db, 'users', 'owner_uid', 'unknown_subcollection', 'doc_1')));
      await assertFails(
        setDoc(doc(db, 'users', 'owner_uid', 'unknown_subcollection', 'doc_1'), {
          hello: 'world',
        })
      );
      await assertFails(
        setDoc(doc(db, 'users', 'owner_uid', 'preferences', 'taste_dna', 'unexpected_sub', 'x'), {
          id: 'x',
        })
      );
      await assertFails(
        setDoc(doc(db, 'users', 'owner_uid', 'preferences', 'daily_discovery', 'unexpected_sub', 'x'), {
          id: 'x',
        })
      );
      await assertFails(
        setDoc(doc(db, 'users', 'owner_uid', 'advisor_sessions', 'sess_1', 'extra_sub', 'x'), {
          id: 'x',
        })
      );
    }
  });

  // =========================================================================
  // Seed large shelf helper for paginated production service emulator tests
  // =========================================================================

  async function seedManyShelfItems(uid: string, shelfId: string, count: number): Promise<void> {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const now = new Date();
      await setDoc(doc(adminDb, 'users', uid, 'shelves', shelfId), {
        id: shelfId,
        name: `Shelf ${shelfId}`,
        description: 'Large shelf for paginated cleanup tests',
        createdAt: now,
        updatedAt: now,
      });

      const chunkSize = 250;
      for (let start = 0; start < count; start += chunkSize) {
        const batch = writeBatch(adminDb);
        const end = Math.min(start + chunkSize, count);
        for (let i = start; i < end; i += 1) {
          const pid = `item_${String(i).padStart(4, '0')}`;
          batch.set(doc(adminDb, 'users', uid, 'shelves', shelfId, 'items', pid), {
            shelfId,
            productId: pid,
            addedAt: now,
          });
        }
        await batch.commit();
      }
    });
  }

  // =========================================================================
  // 10. Two-Phase deletingAt Lock Enforcement (Blocks Un-Locked Parent Deletes)
  // =========================================================================
  it('10. Denies un-locked direct parent deletion across all Stage 2 parents and denies admin deletion of /users/{uid}', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();
    const secondaryAdminDb = testEnv
      .authenticatedContext('secondary_admin_uid', { email: 'curator@example.com', email_verified: true })
      .firestore();

    // All direct un-locked parent deletes MUST be rejected
    await assertFails(deleteDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_am')));
    await assertFails(deleteDoc(doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'p1')));
    await assertFails(deleteDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna')));
    await assertFails(deleteDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'daily_discovery')));
    await assertFails(
      deleteDoc(doc(ownerDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1', 'messages', 'msg_1'))
    );
    await assertFails(deleteDoc(doc(ownerDb, 'users', 'owner_uid', 'advisor_sessions', 'sess_1')));
    await assertFails(deleteDoc(doc(ownerDb, 'users', 'owner_uid')));

    // Secondary admin CANNOT delete /users/owner_uid or read/delete any Stage 2 docs
    await assertFails(deleteDoc(doc(secondaryAdminDb, 'users', 'owner_uid')));
    await assertFails(getDoc(doc(secondaryAdminDb, 'users', 'owner_uid', 'shelves', 'shelf_am', 'items', 'p1')));
    await assertFails(deleteDoc(doc(secondaryAdminDb, 'users', 'owner_uid', 'shelves', 'shelf_am', 'items', 'p1')));
  });

  // =========================================================================
  // 11. Two-Phase Write Freeze & Orphan Retry Cleanup
  // =========================================================================
  it('11. Freezes descendant writes once deletingAt lock is set while allowing leaf cleanup & locked parent deletion', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();

    // Lock shelf_am via deletingAt -> blocks new item creation under shelf_am
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_am'), {
        deletingAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_am', 'items', 'p_new_locked'), {
        shelfId: 'shelf_am',
        productId: 'p_new_locked',
        addedAt: serverTimestamp(),
      })
    );

    // Owner can clean up leaf child even if parent was locked or removed earlier, then delete locked parent
    await assertSucceeds(deleteDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_am', 'items', 'p1')));
    await assertSucceeds(deleteDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_am')));
  });

  // =========================================================================
  // 12. >500 Descendants Across Multiple Pages (Real Production Service)
  // =========================================================================
  it('12. Production deleteShelfSafely deletes 525 descendants across bounded pages before deleting the locked parent shelf', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();

    await seedManyShelfItems('owner_uid', 'shelf_big', 525);

    const res = await deleteShelfSafely(ownerDb as any, 'owner_uid', 'shelf_big', { pageSize: 250 });
    if (!res.ok || res.deletedChildren !== 525 || res.pagesCommitted !== 3 || !res.parentDeleted) {
      throw new Error(`Unexpected paginated cleanup result: ${JSON.stringify(res)}`);
    }

    const remainingItems = await getDocs(collection(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_big', 'items'));
    const parentSnap = await getDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_big'));
    if (!remainingItems.empty || parentSnap.exists()) {
      throw new Error(
        `Expected zero remaining items and deleted parent; items=${remainingItems.size}, parentExists=${parentSnap.exists()}`
      );
    }
  });

  // =========================================================================
  // 13. Mid-Pagination Batch Commit Failure & Safe Idempotent Retry (Real Service)
  // =========================================================================
  it('13. deleteShelfSafely preserves deletingAt lock and parent on page 2 failure, then resumes cleanly on retry', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();

    await seedManyShelfItems('owner_uid', 'shelf_retry', 525);

    const failedAttempt = await deleteShelfSafely(ownerDb as any, 'owner_uid', 'shelf_retry', {
      pageSize: 250,
      commitBatch: async (_refs, pageNumber, defaultCommit) => {
        if (pageNumber === 2) {
          throw new Error('Simulated batch commit failure on page 2');
        }
        await defaultCommit();
      },
    });

    if (
      failedAttempt.ok !== false ||
      failedAttempt.parentDeleted !== false ||
      !failedAttempt.parentMarkedDeleting ||
      failedAttempt.deletedChildren !== 250 ||
      failedAttempt.pagesCommitted !== 1 ||
      !failedAttempt.error?.includes('Simulated batch commit failure on page 2')
    ) {
      throw new Error(`Failed attempt did not preserve strict failure invariants: ${JSON.stringify(failedAttempt)}`);
    }

    // Parent remains locked with deletingAt and 275 items remain; concurrent child writes are frozen
    const midItems = await getDocs(collection(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_retry', 'items'));
    const midParent = await getDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_retry'));
    if (midItems.size !== 275 || !midParent.exists() || !midParent.data()?.deletingAt) {
      throw new Error(`Unexpected mid-failure state: remaining=${midItems.size}, parentExists=${midParent.exists()}`);
    }
    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_retry', 'items', 'race_item'), {
        shelfId: 'shelf_retry',
        productId: 'race_item',
        addedAt: serverTimestamp(),
      })
    );

    // Idempotent retry cleans the remaining 2 pages (250 + 25) and then deletes the locked parent
    const retryAttempt = await deleteShelfSafely(ownerDb as any, 'owner_uid', 'shelf_retry', { pageSize: 250 });
    if (
      !retryAttempt.ok ||
      retryAttempt.deletedChildren !== 275 ||
      retryAttempt.pagesCommitted !== 2 ||
      !retryAttempt.parentDeleted
    ) {
      throw new Error(`Unexpected retry cleanup result: ${JSON.stringify(retryAttempt)}`);
    }

    const finalItems = await getDocs(collection(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_retry', 'items'));
    const finalParent = await getDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_retry'));
    if (!finalItems.empty || finalParent.exists()) {
      throw new Error(`Retry left remnants: items=${finalItems.size}, parentExists=${finalParent.exists()}`);
    }
  });

  // =========================================================================
  // 14. Cross-User & Admin Deletion Denial During Partial Cleanup & Retry
  // =========================================================================
  it('14. Denies cross-user and admin deletions on Stage 2 parents/orphans and ensures retries never touch another user data', async () => {
    const attackerDb = testEnv
      .authenticatedContext('attacker_uid', { email: 'attacker@example.com', email_verified: true })
      .firestore();
    const secondaryAdminDb = testEnv
      .authenticatedContext('secondary_admin_uid', { email: 'curator@example.com', email_verified: true })
      .firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const now = new Date();
      await setDoc(doc(adminDb, 'users', 'victim_uid'), makeUserDoc('victim_uid', 'victim@example.com', true, now));
      await setDoc(doc(adminDb, 'users', 'victim_uid', 'shelves', 'shelf_v'), {
        id: 'shelf_v',
        name: 'Victim Shelf',
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(adminDb, 'users', 'victim_uid', 'shelves', 'shelf_v', 'items', 'vp1'), {
        shelfId: 'shelf_v',
        productId: 'vp1',
        addedAt: now,
      });
      await setDoc(doc(adminDb, 'users', 'victim_uid', 'library_meta', 'vp1'), {
        productId: 'vp1',
        personalNote: 'Victim private note',
        alreadyOwned: true,
        updatedAt: now,
      });
      await setDoc(doc(adminDb, 'users', 'victim_uid', 'library_meta', 'vp1', 'experience_logs', 'vlog_1'), {
        id: 'vlog_1',
        productId: 'vp1',
        date: '2026-11-23',
        text: 'Victim private log',
        createdAt: now,
        updatedAt: now,
      });
    });

    // Attacker & secondary admin cannot touch victim_uid Stage 2 docs
    await assertFails(deleteDoc(doc(attackerDb, 'users', 'victim_uid')));
    await assertFails(deleteDoc(doc(attackerDb, 'users', 'victim_uid', 'shelves', 'shelf_v')));
    await assertFails(deleteDoc(doc(attackerDb, 'users', 'victim_uid', 'shelves', 'shelf_v', 'items', 'vp1')));
    await assertFails(deleteDoc(doc(secondaryAdminDb, 'users', 'victim_uid')));
    await assertFails(deleteDoc(doc(secondaryAdminDb, 'users', 'victim_uid', 'shelves', 'shelf_v')));
    await assertFails(
      deleteDoc(doc(secondaryAdminDb, 'users', 'victim_uid', 'library_meta', 'vp1', 'experience_logs', 'vlog_1'))
    );

    const attackCleanup = await deleteShelfSafely(attackerDb as any, 'victim_uid', 'shelf_v', { pageSize: 250 });
    if (attackCleanup.ok || attackCleanup.deletedChildren !== 0 || attackCleanup.parentDeleted) {
      throw new Error(`Attacker cleanup should have been completely rejected: ${JSON.stringify(attackCleanup)}`);
    }

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const victimDocs = await Promise.all([
        getDoc(doc(adminDb, 'users', 'victim_uid')),
        getDoc(doc(adminDb, 'users', 'victim_uid', 'shelves', 'shelf_v')),
        getDoc(doc(adminDb, 'users', 'victim_uid', 'shelves', 'shelf_v', 'items', 'vp1')),
        getDoc(doc(adminDb, 'users', 'victim_uid', 'library_meta', 'vp1', 'experience_logs', 'vlog_1')),
      ]);
      for (const snap of victimDocs) {
        if (!snap.exists()) {
          throw new Error(`Cross-user isolation violated; victim doc missing: ${snap.ref.path}`);
        }
      }
    });
  });

  // =========================================================================
  // 15. Full Account Data Cleanup & Post-Deletion Blocking (Real Service)
  // =========================================================================
  it('15. deleteUserAccountDataSafely locks /users/{uid}, cleans all Stage 1+2 descendants bottom-up, and blocks subsequent writes', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();

    const accountCleanup = await deleteUserAccountDataSafely(ownerDb as any, 'owner_uid', {
      includeStage2: true,
      clearLocalScope: false,
    });
    if (!accountCleanup.ok || !accountCleanup.userDocDeleted) {
      throw new Error(`Expected full account cleanup to succeed: ${JSON.stringify(accountCleanup)}`);
    }

    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'shelves', 'shelf_after_user_del'), {
        id: 'shelf_after_user_del',
        name: 'Post-Delete Shelf',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'reminder_prefs'), {
        discoveryDigest: true,
        updatedAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 16. Conflicting Notes `recordedAt` Validation (string | null)
  // =========================================================================
  it('16. Accepts recordedAt as ISO string or null on conflicting_notes and rejects empty strings', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();

    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'p1', 'conflicting_notes', 'conf_null'), {
        id: 'conf_null',
        productId: 'p1',
        sourceId: 'legacy-unknown-ts',
        note: 'Legacy note without known capture timestamp.',
        recordedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'p1', 'conflicting_notes', 'conf_iso'), {
        id: 'conf_iso',
        productId: 'p1',
        sourceId: 'legacy-known-ts',
        note: 'Legacy note with known capture timestamp.',
        recordedAt: '2026-09-01T10:00:00.000Z',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(ownerDb, 'users', 'owner_uid', 'library_meta', 'p1', 'conflicting_notes', 'conf_empty'), {
        id: 'conf_empty',
        productId: 'p1',
        sourceId: 'legacy-empty-ts',
        note: 'Should reject empty string timestamp.',
        recordedAt: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 17. Taste DNA `budgetMaxEgp` Semantics (0, null, positive vs <0 / >100000)
  // =========================================================================
  it('17. Enforces budgetMaxEgp domain [0, 100000] | null on preferences/taste_dna', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();

    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna'), {
        budgetMaxEgp: 0,
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna'), {
        budgetMaxEgp: null,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna'), {
        budgetMaxEgp: -1,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', 'owner_uid', 'preferences', 'taste_dna'), {
        budgetMaxEgp: 100001,
        updatedAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 18. Hardened Element-Wise Nested Validation (Priority 4)
  // =========================================================================
  it('18. Enforces full-list/map validation on ingredients[1], benefits[1], claims[1], shared productIds[12], ranks values, and comments[1]', async () => {
    const primaryAdminDb = testEnv
      .authenticatedContext('primary_admin_uid', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();

    await assertFails(
      setDoc(doc(primaryAdminDb, 'products', 'p_stage2_bad_ing'), {
        id: 'p_stage2_bad_ing',
        name: 'Serum',
        brand: 'Zawq',
        category: 'Skincare',
        ingredients: ['Panthenol', { bad: true }],
      })
    );
    await assertFails(
      setDoc(doc(primaryAdminDb, 'products', 'p_stage2_bad_ben'), {
        id: 'p_stage2_bad_ben',
        name: 'Serum',
        brand: 'Zawq',
        category: 'Skincare',
        benefits: [{ title: 'OK', subtitle: 'Sub', icon: 'check' }, { title: '' }],
      })
    );
    await assertFails(
      setDoc(doc(primaryAdminDb, 'products', 'p_stage2_bad_claim'), {
        id: 'p_stage2_bad_claim',
        name: 'Serum',
        brand: 'Zawq',
        category: 'Skincare',
        claims: ['Claim 1', 404],
      })
    );

    await assertFails(
      setDoc(doc(ownerDb, 'shared_libraries', 'owner_bad_pids'), {
        ownerUid: 'owner_uid',
        username: 'owner_bad_pids',
        displayName: 'Nourhan',
        isPublic: true,
        shareWishlist: false,
        shareShelves: true,
        ranks: { p1: 'favorite' },
        shelves: [
          {
            id: 's1',
            name: 'AM',
            productIds: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11', 'p12', ''],
          },
        ],
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(ownerDb, 'shared_libraries', 'owner_bad_rank'), {
        ownerUid: 'owner_uid',
        username: 'owner_bad_rank',
        displayName: 'Nourhan',
        isPublic: true,
        shareWishlist: false,
        shareShelves: false,
        ranks: { p1: 'not_a_valid_tier' },
        shelves: [],
        updatedAt: serverTimestamp(),
      })
    );
  });

  // =========================================================================
  // 19. Server-Only Account Deletion Tombstone Enforcement
  // =========================================================================
  it('19. Locks /account_deletions/{uid} writes and deletes against owner, attacker, and admins while preserving owner get and profile creation lock', async () => {
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();
    const attackerDb = testEnv
      .authenticatedContext('attacker_uid', { email: 'attacker@example.com', email_verified: true })
      .firestore();
    const primaryAdminDb = testEnv
      .authenticatedContext('primary_admin_uid', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const now = new Date();
      await setDoc(doc(adminDb, 'account_deletions', 'stage2_tomb_uid'), {
        uid: 'stage2_tomb_uid',
        status: 'cleanup_pending',
        requestedAt: now,
        updatedAt: now,
      });
    });

    const tombOwnerDb = testEnv
      .authenticatedContext('stage2_tomb_uid', { email: 'tomb@example.com', email_verified: true })
      .firestore();

    await assertSucceeds(getDoc(doc(tombOwnerDb, 'account_deletions', 'stage2_tomb_uid')));
    await assertFails(getDoc(doc(attackerDb, 'account_deletions', 'stage2_tomb_uid')));
    await assertFails(getDocs(collection(ownerDb, 'account_deletions')));

    for (const actorDb of [ownerDb, tombOwnerDb, attackerDb, primaryAdminDb]) {
      await assertFails(
        setDoc(doc(actorDb, 'account_deletions', 'new_tomb_uid'), {
          uid: 'new_tomb_uid',
          status: 'cleanup_pending',
          requestedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(actorDb, 'account_deletions', 'stage2_tomb_uid'), {
          status: 'auth_pending',
          completedCleanupAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(actorDb, 'account_deletions', 'stage2_tomb_uid')));
    }

    await assertFails(
      setDoc(doc(tombOwnerDb, 'users', 'stage2_tomb_uid'), makeUserDoc('stage2_tomb_uid', 'tomb@example.com', true, new Date()))
    );
  });

  // =========================================================================
  // 20. Cash-on-Delivery Orders, Idempotency & Store Settings Protection
  // =========================================================================
  it('20. Enforces server-only writes on /orders & /order_idempotency and admin-only writes on /store_settings/shipping', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    const ownerDb = testEnv
      .authenticatedContext('owner_uid', { email: 'owner@example.com', email_verified: true })
      .firestore();
    const attackerDb = testEnv
      .authenticatedContext('attacker_uid', { email: 'attacker@example.com', email_verified: true })
      .firestore();
    const primaryAdminDb = testEnv
      .authenticatedContext('primary_admin_uid', { email: 'dinasaad808@gmail.com', email_verified: true })
      .firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const bypassDb = ctx.firestore();
      const now = new Date();
      await setDoc(doc(bypassDb, 'orders', 'stage2_ord_owner'), {
        id: 'stage2_ord_owner',
        orderNumber: 'ZWQ-20261129-STAGE2',
        customerUid: 'owner_uid',
        customerType: 'authenticated',
        paymentMethod: 'cash_on_delivery',
        status: 'pending_confirmation',
        subtotalEgp: 720,
        shippingFeeEgp: 65,
        totalEgp: 785,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(bypassDb, 'order_idempotency', 'stage2_idem_1'), {
        keyHash: 'stage2_idem_1',
        orderId: 'stage2_ord_owner',
        requestHash: 'req_1',
        createdAt: now,
      });
    });

    await assertSucceeds(getDoc(doc(ownerDb, 'orders', 'stage2_ord_owner')));
    await assertFails(getDoc(doc(attackerDb, 'orders', 'stage2_ord_owner')));
    await assertFails(getDoc(doc(anonDb, 'orders', 'stage2_ord_owner')));
    await assertSucceeds(getDoc(doc(primaryAdminDb, 'orders', 'stage2_ord_owner')));

    for (const badActor of [anonDb, ownerDb, attackerDb, primaryAdminDb]) {
      await assertFails(
        setDoc(doc(badActor, 'orders', 'forged_stage2'), {
          id: 'forged_stage2',
          customerUid: 'owner_uid',
          totalEgp: 1,
        })
      );
      await assertFails(
        getDoc(doc(badActor, 'order_idempotency', 'stage2_idem_1'))
      );
    }

    await assertSucceeds(
      setDoc(doc(primaryAdminDb, 'store_settings', 'shipping'), {
        shippingFeeEgp: 65,
        codEnabled: true,
        updatedByUid: 'primary_admin_uid',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(getDoc(doc(anonDb, 'store_settings', 'shipping')));
    await assertFails(
      updateDoc(doc(ownerDb, 'store_settings', 'shipping'), {
        shippingFeeEgp: 0,
        updatedAt: serverTimestamp(),
      })
    );
  });
});

