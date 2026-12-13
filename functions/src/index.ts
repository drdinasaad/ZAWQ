import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, Firestore, getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const RECENT_AUTH_MAX_AGE_SECONDS = 300;
const STORAGE_PAGE_SIZE = 200;

const DEFAULT_FIRESTORE_DATABASE_ID =
  'ai-studio-zawqskincaredisc-689f95a0-a7aa-4b71-a1ef-efca92733c80';
const DEFAULT_STORAGE_BUCKET = 'alert-cascade-78f9p.firebasestorage.app';

const FORBIDDEN_TARGET_UID_FIELDS = [
  'uid',
  'targetUid',
  'userId',
  'targetUserId',
  'accountUid',
  'ownerUid',
] as const;

function resolveNamedDatabaseId(): string {
  const configured = (process.env.ZAWQ_FIRESTORE_DATABASE_ID || DEFAULT_FIRESTORE_DATABASE_ID).trim();
  if (!configured || configured === '(default)' || configured === 'remixed-firestore-database-id') {
    throw new HttpsError(
      'failed-precondition',
      'Invalid Firestore database ID configuration; default database is disallowed.'
    );
  }
  return configured;
}

function resolveStorageBucketName(): string {
  const configured = (process.env.ZAWQ_STORAGE_BUCKET || DEFAULT_STORAGE_BUCKET).trim();
  if (!configured) {
    throw new HttpsError('failed-precondition', 'Firebase Storage bucket is not configured.');
  }
  return configured;
}

function getAdminApp() {
  const bucket = resolveStorageBucketName();
  return getApps().length ? getApp() : initializeApp({ storageBucket: bucket });
}

function getNamedFirestore(): Firestore {
  return getFirestore(getAdminApp(), resolveNamedDatabaseId());
}

function isBucketNotFoundError(err: unknown): boolean {
  const rec = err as { code?: unknown; message?: unknown };
  const msg = typeof rec?.message === 'string' ? rec.message.toLowerCase() : '';
  return (
    (rec?.code === 404 || rec?.code === '404') &&
    (msg.includes('specified bucket does not exist') || msg.includes('not found'))
  );
}

/**
 * Deletes only Storage objects strictly under `feed_posts/{uid}/` in bounded pages.
 * Verifies every object name starts with the caller's exact prefix before deleting.
 */
async function deleteUserFeedStoragePrefix(uid: string): Promise<number> {
  if (!VALID_ID_REGEX.test(uid)) {
    throw new HttpsError('invalid-argument', 'Invalid caller UID for Storage cleanup.');
  }

  const expectedPrefix = `feed_posts/${uid}/`;
  const bucket = getStorage(getAdminApp()).bucket(resolveStorageBucketName());
  let deletedCount = 0;
  let pageToken: string | undefined;

  do {
    let listedFiles;
    let nextPageToken: string | undefined;
    try {
      const [files, , apiResponse] = await bucket.getFiles({
        prefix: expectedPrefix,
        autoPaginate: false,
        maxResults: STORAGE_PAGE_SIZE,
        ...(pageToken ? { pageToken } : {}),
      });
      listedFiles = files;
      const tokenCandidate =
        apiResponse && typeof apiResponse === 'object' && 'nextPageToken' in apiResponse
          ? (apiResponse as { nextPageToken?: unknown }).nextPageToken
          : undefined;
      nextPageToken = typeof tokenCandidate === 'string' && tokenCandidate ? tokenCandidate : undefined;
    } catch (err) {
      if (isBucketNotFoundError(err)) {
        return deletedCount;
      }
      throw err;
    }

    for (const file of listedFiles) {
      if (!file.name.startsWith(expectedPrefix)) {
        continue;
      }
      await file.delete({ ignoreNotFound: true });
      deletedCount += 1;
    }

    pageToken = nextPageToken;
  } while (pageToken);

  return deletedCount;
}

/**
 * HTTPS Callable Cloud Function v2 for permanent user account deletion.
 *
 * Security invariants:
 * - Requires authenticated, non-anonymous Firebase caller (`request.auth.uid`).
 * - Rejects any caller-supplied target UID fields; operates strictly on `request.auth.uid`.
 * - Enforces recent sign-in (`auth_time` <= 300 seconds).
 * - Uses `account_deletions/{uid}` tombstone (`cleanup_pending` -> `auth_pending` -> `completed`)
 *   so partial failures in Storage, Firestore, or Auth never delete Auth prematurely and retries
 *   resume idempotently.
 */
export const deleteMyAccount = onCall(
  {
    region: 'europe-west1',
    timeoutSeconds: 120,
    memory: '256MiB',
  },
  async (request) => {
    const callerAuth = request.auth;
    if (!callerAuth || !callerAuth.uid) {
      throw new HttpsError('unauthenticated', 'Authentication is required to delete your account.');
    }

    const provider = callerAuth.token?.firebase?.sign_in_provider;
    if (provider === 'anonymous') {
      throw new HttpsError(
        'permission-denied',
        'Anonymous sessions cannot perform permanent account deletion.'
      );
    }

    const uid = callerAuth.uid.trim();
    if (!VALID_ID_REGEX.test(uid)) {
      throw new HttpsError('invalid-argument', 'Authenticated user ID has an invalid format.');
    }

    if (request.data && typeof request.data === 'object' && !Array.isArray(request.data)) {
      const dataRecord = request.data as Record<string, unknown>;
      for (const forbidden of FORBIDDEN_TARGET_UID_FIELDS) {
        if (
          Object.prototype.hasOwnProperty.call(dataRecord, forbidden) &&
          dataRecord[forbidden] !== undefined
        ) {
          throw new HttpsError(
            'invalid-argument',
            'Target UID parameters are forbidden; deletion strictly applies to the caller UID.'
          );
        }
      }
    }

    const authTimeSeconds = Number(callerAuth.token?.auth_time ?? 0);
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(authTimeSeconds) || authTimeSeconds <= 0 || nowSeconds - authTimeSeconds > RECENT_AUTH_MAX_AGE_SECONDS) {
      throw new HttpsError(
        'failed-precondition',
        'RECENT_AUTH_REQUIRED',
        { requiresRecentLogin: true }
      );
    }

    const db = getNamedFirestore();
    const tombstoneRef = db.doc(`account_deletions/${uid}`);
    let deletedStorageFiles = 0;
    let deletedSharedLibraries = 0;
    let deletedFeedPosts = 0;
    let deletedComments = 0;
    let deletedLikes = 0;

    try {
      const existingTombstone = await tombstoneRef.get();
      if (!existingTombstone.exists) {
        await tombstoneRef.set({
          uid,
          status: 'cleanup_pending',
          requestedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else if (existingTombstone.data()?.status !== 'auth_pending') {
        await tombstoneRef.set(
          {
            status: 'cleanup_pending',
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      // 1. Delete Storage objects strictly under feed_posts/{uid}/
      deletedStorageFiles = await deleteUserFeedStoragePrefix(uid);

      // 2. Recursively delete /users/{uid} and subcollections
      await db.recursiveDelete(db.doc(`users/${uid}`));

      // 3. Delete owned shared_libraries/*
      const sharedLibs = await db
        .collection('shared_libraries')
        .where('ownerUid', '==', uid)
        .get();
      for (const libDoc of sharedLibs.docs) {
        await libDoc.ref.delete();
        deletedSharedLibraries += 1;
      }

      // 4. Delete likes and comments authored by uid across feed_posts
      const ownedLikes = await db.collectionGroup('likes').where('uid', '==', uid).get();
      for (const likeDoc of ownedLikes.docs) {
        if (likeDoc.ref.path.startsWith('feed_posts/')) {
          await likeDoc.ref.delete();
          deletedLikes += 1;
        }
      }

      const ownedComments = await db
        .collectionGroup('comments')
        .where('authorUid', '==', uid)
        .get();
      for (const commentDoc of ownedComments.docs) {
        if (commentDoc.ref.path.startsWith('feed_posts/')) {
          await db.recursiveDelete(commentDoc.ref);
          deletedComments += 1;
        }
      }

      // 5. Recursively delete feed_posts authored by uid
      const ownedPosts = await db.collection('feed_posts').where('authorUid', '==', uid).get();
      for (const postDoc of ownedPosts.docs) {
        await db.recursiveDelete(postDoc.ref);
        deletedFeedPosts += 1;
      }

      const patch: Record<string, unknown> = {
        uid,
        status: 'auth_pending',
        storageCleanupCompleted: true,
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (!existingTombstone.data()?.completedCleanupAt) {
        patch.completedCleanupAt = FieldValue.serverTimestamp();
      }
      await tombstoneRef.set(patch, { merge: true });
    } catch (err) {
      if (err instanceof HttpsError) {
        throw err;
      }
      throw new HttpsError(
        'internal',
        'ACCOUNT_CLEANUP_FAILED: Data or Storage cleanup failed before Auth deletion; retry safely.'
      );
    }

    try {
      await getAuth(getAdminApp()).deleteUser(uid);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/user-not-found') {
        await tombstoneRef.set(
          { status: 'completed', updatedAt: FieldValue.serverTimestamp() },
          { merge: true }
        );
        return {
          ok: true,
          uid,
          alreadyDeleted: true,
          storageCleanupCompleted: true,
          firestoreCleanupCompleted: true,
          authDeleted: true,
          deletedStorageFiles,
          deletedSharedLibraries,
          deletedFeedPosts,
          deletedComments,
          deletedLikes,
        };
      }
      throw new HttpsError(
        'internal',
        'AUTH_DELETE_FAILED: Data and Storage were purged; retry to finish Auth deletion.'
      );
    }

    await tombstoneRef.set(
      { status: 'completed', updatedAt: FieldValue.serverTimestamp() },
      { merge: true }
    );

    return {
      ok: true,
      uid,
      storageCleanupCompleted: true,
      firestoreCleanupCompleted: true,
      authDeleted: true,
      deletedStorageFiles,
      deletedSharedLibraries,
      deletedFeedPosts,
      deletedComments,
      deletedLikes,
    };
  }
);
