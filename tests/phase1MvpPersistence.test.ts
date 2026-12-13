import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  MAX_POST_IMAGE_BYTES,
  isFirebaseStorageDownloadUrl,
  sanitizeUploadedPostImageUrl,
  validatePostImageFile,
} from '../src/services/postImageUploadService';
import { classifyMerchantUrl, sanitizeImageUrl } from '../src/services/catalogSanitizer';
import {
  mergeCloudAndLocalShelves,
  sanitizeShelfForFirestore,
} from '../src/services/shelvesSyncService';
import {
  mergeCloudAndLocalLibraryMeta,
  sanitizeExperienceLogDocPayload,
  sanitizeLibraryMetaDocPayload,
} from '../src/services/libraryMetaSyncService';
import {
  hasTastePersonalizationSignals,
  mergeCloudAndLocalTasteDna,
  sanitizeTasteDnaForRules,
  toValidTasteSubId,
} from '../src/services/tasteDnaSyncService';
import { DEFAULT_TASTE_DNA } from '../src/services/tasteDnaService';
import {
  INITIAL_FEED_POSTS,
  buildModeratedPostDocPayload,
  mergeModerationStates,
  sortFeedPostsChronologically,
} from '../src/services/feedService';
import { INITIAL_PRODUCTS } from '../src/data/products';
import { resolveCanonicalProductId } from '../src/services/productIdentity';
import { SocialPostCard } from '../src/components/social/SocialPostCard';
import {
  USER_SCOPED_KEYS,
  createMemoryStorage,
  readScopedJson,
  resolveUserScope,
  writeScopedJson,
} from '../src/services/userStorage';
import { migrateGuestDataToAccount } from '../src/services/guestMigrationService';
import {
  DeletionDocRef,
  DeletionPageDoc,
  FirestoreDeletionBackend,
  deleteUserAccountDataSafely,
} from '../src/services/firestoreDeletionService';

describe('Phase 1 MVP Persistence — Media, Shelves, Library Meta, Taste DNA, Moderation & Cleanup', () => {
  it('validates post image files, rejects Base64/blob URLs, and allows 750-char Firebase Storage URLs while keeping merchant URLs capped at 600', () => {
    assert.equal(validatePostImageFile(null).ok, false);
    assert.equal(validatePostImageFile({ type: 'image/gif', size: 1024, name: 'a.gif' }).ok, false);
    assert.equal(validatePostImageFile({ type: 'image/jpeg', size: 0, name: 'empty.jpg' }).ok, false);
    assert.equal(
      validatePostImageFile({ type: 'image/png', size: MAX_POST_IMAGE_BYTES + 1, name: 'big.png' }).ok,
      false
    );
    assert.equal(validatePostImageFile({ type: 'image/webp', size: 120_000, name: 'ok.webp' }).ok, true);

    const longStorageUrl =
      'https://firebasestorage.googleapis.com/v0/b/alert-cascade-78f9p.firebasestorage.app/o/feed_posts%2Fuid1%2Fpost1%2Fphoto.jpg?alt=media&token=' +
      'a'.repeat(620);
    assert.ok(longStorageUrl.length > 700 && longStorageUrl.length < 900);
    assert.equal(isFirebaseStorageDownloadUrl(longStorageUrl), true);
    assert.equal(sanitizeUploadedPostImageUrl(longStorageUrl), longStorageUrl);
    assert.equal(sanitizeImageUrl(longStorageUrl), longStorageUrl);

    assert.equal(sanitizeUploadedPostImageUrl('data:image/jpeg;base64,/9j/4AAQ'), '');
    assert.equal(sanitizeUploadedPostImageUrl('blob:https://example.com/1234'), '');
    assert.equal(isFirebaseStorageDownloadUrl('https://cdn.example.com/pic.jpg'), false);

    const longMerchantUrl = 'https://www.amazon.eg/dp/B08N5WRWNW?' + 'q=1&'.repeat(160);
    assert.ok(longMerchantUrl.length > 600);
    assert.equal(classifyMerchantUrl(longMerchantUrl), 'invalid');

    const emulatorDownloadUrl =
      'http://127.0.0.1:9199/v0/b/demo-zawq-ci-nonprod.firebasestorage.app/o/feed_posts%2Fu1%2Fp1%2Fpic.jpg?alt=media&token=emu-tok';
    const prevStorageHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
    try {
      delete process.env.FIREBASE_STORAGE_EMULATOR_HOST;
      assert.equal(sanitizeUploadedPostImageUrl(emulatorDownloadUrl), '');
      assert.equal(isFirebaseStorageDownloadUrl(emulatorDownloadUrl), false);

      process.env.FIREBASE_STORAGE_EMULATOR_HOST = '127.0.0.1:9199';
      assert.equal(sanitizeUploadedPostImageUrl(emulatorDownloadUrl), emulatorDownloadUrl);
      assert.equal(isFirebaseStorageDownloadUrl(emulatorDownloadUrl), true);
      assert.equal(
        sanitizeUploadedPostImageUrl('http://127.0.0.1:3000/fake-local.jpg'),
        ''
      );
      assert.equal(classifyMerchantUrl(emulatorDownloadUrl), 'invalid');
    } finally {
      if (prevStorageHost === undefined) {
        delete process.env.FIREBASE_STORAGE_EMULATOR_HOST;
      } else {
        process.env.FIREBASE_STORAGE_EMULATOR_HOST = prevStorageHost;
      }
    }
  });

  it('sanitizes custom shelves and merges cloud + local shelves without leaking starter mock shelves', () => {
    const dirtyShelf = sanitizeShelfForFirestore({
      id: 'shelf/morning routine!',
      name: '  Morning Routine  ',
      description: '  Gentle hydration  ',
      coverImage: 'data:image/png;base64,abc',
      productIds: ['ordinary-niacinamide', 'the-ordinary-niacinamide-10-zinc-1', 'lrp-cicaplast'],
      createdAt: '2026-06-01',
    });

    assert.equal(/^[a-zA-Z0-9_-]{1,128}$/.test(dirtyShelf.id), true);
    assert.equal(dirtyShelf.name, 'Morning Routine');
    assert.equal(dirtyShelf.coverImage, '');
    assert.equal(dirtyShelf.productIds.length, 2);

    // When cloud is empty and local was NOT explicitly customized, preferLocalWhenCloudEmpty: false stays empty
    const noAutoSeed = mergeCloudAndLocalShelves(
      [],
      [{ id: 'shelf-summer', name: 'Starter', description: '', coverImage: '', productIds: ['p1'], createdAt: '' }],
      { preferLocalWhenCloudEmpty: false }
    );
    assert.deepEqual(noAutoSeed, []);

    const merged = mergeCloudAndLocalShelves(
      [{ id: 'shelf-1', name: 'Cloud Shelf', description: 'AM', coverImage: '', productIds: ['lrp-cicaplast'], createdAt: '2026-06-01' }],
      [{ id: 'shelf-1', name: 'Local Shelf', description: 'PM', coverImage: '', productIds: ['lrp-cicaplast', 'ordinary-niacinamide'], createdAt: '2026-05-01' }]
    );
    assert.equal(merged.length, 1);
    assert.equal(merged[0].name, 'Cloud Shelf');
    assert.equal(merged[0].productIds.length, 2);
  });

  it('sanitizes library_meta payloads & experience logs and merges multi-device updates safely', () => {
    const metaPayload = sanitizeLibraryMetaDocPayload('ordinary-niacinamide', {
      personalNote: 'Works well under sunscreen'.padEnd(700, 'x'),
      alreadyOwned: true,
    });
    assert.equal(metaPayload.productId, 'the-ordinary-niacinamide-10-zinc-1');
    assert.equal(metaPayload.personalNote.length, 600);
    assert.equal(metaPayload.alreadyOwned, true);

    const logPayload = sanitizeExperienceLogDocPayload('ordinary-niacinamide', {
      id: 'log-1',
      date: '2026-06-10',
      text: '  Day 7: Calmer T-zone  ',
    });
    assert.equal(logPayload.productId, 'the-ordinary-niacinamide-10-zinc-1');
    assert.equal(logPayload.text, 'Day 7: Calmer T-zone');

    const merged = mergeCloudAndLocalLibraryMeta(
      {
        'lrp-cicaplast': {
          personalNote: 'Cloud note',
          alreadyOwned: false,
          experienceLogs: [{ id: 'l-cloud', date: '2026-06-02', text: 'Cloud log' }],
          updatedAt: '2026-06-02T10:00:00.000Z',
        },
      },
      {
        'lrp-cicaplast': {
          personalNote: 'Local older note',
          alreadyOwned: true,
          experienceLogs: [{ id: 'l-local', date: '2026-06-01', text: 'Local log' }],
          updatedAt: '2026-06-01T10:00:00.000Z',
        },
      }
    );
    const canonicalCicaplast = resolveCanonicalProductId('lrp-cicaplast');
    assert.equal(merged[canonicalCicaplast].personalNote, 'Cloud note');
    assert.equal(merged[canonicalCicaplast].alreadyOwned, true);
    assert.equal(merged[canonicalCicaplast].experienceLogs.length, 2);
  });

  it('enforces Firestore rules schemas on Taste DNA, keeps subcollection IDs collision-free, and merges signals', () => {
    const idA = toValidTasteSubId('brand', "L'Oréal Paris");
    const idB = toValidTasteSubId('brand', 'Loreal Paris');
    const idAr = toValidTasteSubId('trait', 'عطر قوي جداً');
    assert.notEqual(idA, idB);
    assert.equal(/^[a-zA-Z0-9_-]{1,128}$/.test(idA), true);
    assert.equal(/^[a-zA-Z0-9_-]{1,128}$/.test(idAr), true);

    const sanitized = sanitizeTasteDnaForRules({
      ...DEFAULT_TASTE_DNA,
      interests: ['Skincare', 'Bodycare', 'InvalidCat'],
      skinType: 'Combination',
      skinConcerns: ['hydration', 'made_up_concern'],
      fragrancePrefs: ['floral', 'unknown'],
      texturePrefs: ['gel_water', 'invalid_tex'],
      avoidIngredients: ['Fragrance', 'FakeIngredient'],
      budgetMaxEgp: 250_000,
      onboardingCompleted: true,
    });
    assert.deepEqual(sanitized.interests, ['Skincare', 'Body']);
    assert.deepEqual(sanitized.skinConcerns, ['hydration']);
    assert.deepEqual(sanitized.fragrancePrefs, ['floral']);
    assert.deepEqual(sanitized.texturePrefs, ['gel_water']);
    assert.deepEqual(sanitized.avoidIngredients, ['Fragrance']);
    assert.equal(sanitized.budgetMaxEgp, 100_000);

    assert.equal(hasTastePersonalizationSignals(DEFAULT_TASTE_DNA), false);
    const localWithPrefs = {
      ...DEFAULT_TASTE_DNA,
      skinType: 'Sensitive' as const,
      favoriteBrands: ['La Roche-Posay'],
      updatedAt: '2026-06-05T10:00:00.000Z',
    };
    assert.equal(hasTastePersonalizationSignals(localWithPrefs), true);

    const merged = mergeCloudAndLocalTasteDna(
      {
        ...DEFAULT_TASTE_DNA,
        skinType: 'Dry',
        favoriteBrands: ['CeraVe'],
        updatedAt: '2026-06-06T10:00:00.000Z',
      },
      localWithPrefs
    );
    assert.equal(merged.skinType, 'Dry');
    assert.deepEqual(merged.favoriteBrands, ['CeraVe', 'La Roche-Posay']);
  });

  it('merges moderation state and renders single user experience photo inside SocialPostCard', () => {
    const payload = buildModeratedPostDocPayload({
      postId: 'post-99',
      hidden: true,
      reported: true,
      reason: '  Spam link  ',
    });
    assert.deepEqual(payload, {
      postId: 'post-99',
      hidden: true,
      reported: true,
      reason: 'Spam link',
    });

    const mergedMod = mergeModerationStates(
      { hiddenIds: ['p1'], reportedIds: { p1: 'spam' } },
      { hiddenIds: ['p2'], reportedIds: { p2: 'misleading' } }
    );
    assert.deepEqual(mergedMod.hiddenIds, ['p1', 'p2']);
    assert.equal(mergedMod.reportedIds['p2'], 'misleading');

    const singlePhotoPost = {
      ...INITIAL_FEED_POSTS[0],
      id: 'post-single-photo',
      beforeImage: undefined,
      afterImage:
        'https://firebasestorage.googleapis.com/v0/b/alert-cascade-78f9p.firebasestorage.app/o/feed_posts%2Fu1%2Fp1%2Fexp.jpg?alt=media&token=tok123',
    };

    const html = renderToStaticMarkup(
      React.createElement(SocialPostCard, {
        post: singlePhotoPost,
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

    assert.ok(html.includes('data-testid="single-experience-photo"'));
    assert.ok(html.includes('token=tok123'));
  });

  it('pushes migrated shelves, library metadata, and Taste DNA before clearing guest storage', async () => {
    const storage = createMemoryStorage();
    const uid = 'uid-guest-mig-1';

    writeScopedJson('guest', USER_SCOPED_KEYS.CUSTOM_SHELVES, [
      {
        id: 'shelf-night',
        name: 'Night Routine',
        description: '',
        coverImage: '',
        productIds: ['lrp-cicaplast'],
        createdAt: '2026-06-01',
      },
    ], storage);
    writeScopedJson('guest', USER_SCOPED_KEYS.LIBRARY_META, {
      'lrp-cicaplast': {
        personalNote: 'Great barrier balm',
        alreadyOwned: true,
        experienceLogs: [],
        updatedAt: '2026-06-01T12:00:00.000Z',
      },
    }, storage);
    writeScopedJson('guest', USER_SCOPED_KEYS.TASTE_DNA, {
      ...DEFAULT_TASTE_DNA,
      skinType: 'Sensitive',
      onboardingCompleted: true,
      updatedAt: '2026-06-01T12:00:00.000Z',
    }, storage);

    // 1. Simulate failed shelf push -> guest data MUST NOT be cleared
    const failedRes = await migrateGuestDataToAccount({
      uid,
      mode: 'merge',
      storage,
      pushShelvesToCloud: async () => ({ ok: false, error: 'offline' }),
      pushLibraryMetaToCloud: async () => ({ ok: true }),
      pushTasteDnaToCloud: async () => ({ ok: true }),
    });
    assert.equal(failedRes.cloudSynced, false);
    assert.equal(failedRes.guestCleared, false);
    assert.ok(readScopedJson('guest', USER_SCOPED_KEYS.CUSTOM_SHELVES, null, storage));

    // Reset target scope so second run re-pushes all migrated payloads cleanly
    const targetScope = resolveUserScope(uid);
    writeScopedJson(targetScope, USER_SCOPED_KEYS.CUSTOM_SHELVES, [], storage);
    writeScopedJson(targetScope, USER_SCOPED_KEYS.LIBRARY_META, {}, storage);
    writeScopedJson(targetScope, USER_SCOPED_KEYS.TASTE_DNA, DEFAULT_TASTE_DNA, storage);

    const calls: string[] = [];
    const okRes = await migrateGuestDataToAccount({
      uid,
      mode: 'merge',
      storage,
      pushShelvesToCloud: async (shelves) => {
        calls.push(`shelves:${shelves.length}`);
        return { ok: true };
      },
      pushLibraryMetaToCloud: async (meta) => {
        calls.push(`meta:${Object.keys(meta).length}`);
        return { ok: true };
      },
      pushTasteDnaToCloud: async (dna) => {
        calls.push(`dna:${dna.skinType}`);
        return { ok: true };
      },
    });
    assert.equal(okRes.cloudSynced, true);
    assert.equal(okRes.guestCleared, true);
    assert.deepEqual(calls, ['shelves:1', 'meta:1', 'dna:Sensitive']);
    assert.equal(readScopedJson('guest', USER_SCOPED_KEYS.CUSTOM_SHELVES, null, storage), null);
  });

  it('cleans up users/{uid}/moderated_posts inside deleteUserAccountDataSafely before deleting the user doc', async () => {
    const deletedPaths: string[] = [];
    const docs = new Map<string, Record<string, unknown>>([
      ['users/u1', { uid: 'u1' }],
      ['users/u1/moderated_posts/post-1', { postId: 'post-1', hidden: true, reported: false, reason: '' }],
      ['users/u1/moderated_posts/post-2', { postId: 'post-2', hidden: true, reported: true, reason: 'spam' }],
    ]);

    const backend: FirestoreDeletionBackend = {
      async getDocData(pathSegments) {
        return docs.get(pathSegments.join('/')) ?? null;
      },
      async listDocs(colPath) {
        const prefix = colPath.join('/') + '/';
        const matches: DeletionPageDoc[] = [];
        for (const [k, data] of docs.entries()) {
          if (k.startsWith(prefix)) {
            const rest = k.slice(prefix.length);
            if (!rest.includes('/')) {
              matches.push({ id: rest, ref: { path: k }, data });
            }
          }
        }
        return matches;
      },
      async markDeleting(pathSegments) {
        const key = pathSegments.join('/');
        const curr = docs.get(key) || {};
        docs.set(key, { ...curr, deletingAt: 'LOCKED' });
      },
      async deleteSingleDoc(pathSegments) {
        const key = pathSegments.join('/');
        deletedPaths.push(key);
        docs.delete(key);
      },
      async deleteBatch(refs: readonly DeletionDocRef[]) {
        for (const r of refs) {
          deletedPaths.push(r.path);
          docs.delete(r.path);
        }
      },
    };

    const res = await deleteUserAccountDataSafely(backend, 'u1', {
      includePublicContent: false,
      clearLocalScope: false,
    });

    assert.equal(res.ok, true);
    assert.equal(res.userDocDeleted, true);
    const mod1Idx = deletedPaths.indexOf('users/u1/moderated_posts/post-1');
    const mod2Idx = deletedPaths.indexOf('users/u1/moderated_posts/post-2');
    const userIdx = deletedPaths.indexOf('users/u1');
    assert.ok(mod1Idx !== -1 && mod2Idx !== -1 && userIdx > mod1Idx && userIdx > mod2Idx);
  });

  it('sorts feed posts chronologically newest-first and honors explicit cleared personal notes on newer device', () => {
    const sorted = sortFeedPostsChronologically([
      { ...INITIAL_FEED_POSTS[0], id: 'post-1', createdAtMs: 1_700_000_000_000 },
      { ...INITIAL_FEED_POSTS[1], id: 'post-2', createdAtMs: 1_700_000_100_000 },
      { ...INITIAL_FEED_POSTS[2], id: 'post-1765600000000', createdAtMs: 1_765_600_000_000 },
    ]);
    assert.deepEqual(
      sorted.map((p) => p.id),
      ['post-1765600000000', 'post-2', 'post-1']
    );

    const clearedNoteMerge = mergeCloudAndLocalLibraryMeta(
      {
        'lrp-cicaplast': {
          personalNote: '',
          alreadyOwned: true,
          experienceLogs: [],
          updatedAt: '2026-06-05T10:00:00.000Z',
        },
      },
      {
        'lrp-cicaplast': {
          personalNote: 'Stale note from older device',
          alreadyOwned: true,
          experienceLogs: [],
          updatedAt: '2026-06-01T10:00:00.000Z',
        },
      }
    );
    const canonicalCicaplast = resolveCanonicalProductId('lrp-cicaplast');
    assert.equal(clearedNoteMerge[canonicalCicaplast].personalNote, '');
  });
});
