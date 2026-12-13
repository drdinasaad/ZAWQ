import { FieldValue, Firestore } from 'firebase-admin/firestore';
import type { AuthenticatedFirebaseUser } from '../middleware/auth';
import {
  getConfiguredStorageBucket,
  getFirebaseAdminAuth,
  getFirebaseAdminFirestore,
  getFirebaseAdminStorage,
  PRIMARY_ADMIN_EMAIL,
} from '../firebaseAdmin';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export interface AdminDocRef {
  path: string;
  id: string;
  rawRef?: unknown;
}

export interface AdminDocSnapshot {
  id: string;
  ref: AdminDocRef;
  data: Record<string, unknown> | null;
}

export interface AdminCleanupBackend {
  getDoc(path: readonly string[]): Promise<Record<string, unknown> | null>;
  setDoc(path: readonly string[], data: Record<string, unknown>, options?: { merge?: boolean }): Promise<void>;
  deleteDoc(path: readonly string[]): Promise<void>;
  recursiveDeleteDoc(path: readonly string[]): Promise<void>;
  queryWhereEq(collectionPath: readonly string[], field: string, value: unknown): Promise<AdminDocSnapshot[]>;
  listCollectionGroup(groupName: string, limitCount: number): Promise<AdminDocSnapshot[]>;
  queryCollectionGroupWhereEq(groupName: string, field: string, value: unknown): Promise<AdminDocSnapshot[]>;
  deleteStoragePrefix?(prefix: string): Promise<number>;
  deleteAuthUser(uid: string): Promise<void>;
  serverTimestampValue(): unknown;
}

export interface ServiceResponse<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  body: T;
}

export function isValidFirestoreDocId(id: string): boolean {
  return typeof id === 'string' && VALID_ID_REGEX.test(id);
}

/**
 * Detects AI Studio Starter Tier / missing IAM errors when Firebase Admin Firestore or Auth
 * management APIs fail due to unprivileged preview service accounts.
 */
export function isStarterTierIamLimitationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    const msg = String(err ?? '').toLowerCase();
    return msg.includes('permission_denied') || msg.includes('insufficient permission');
  }

  const record = err as { code?: unknown; status?: unknown; message?: unknown };
  const code = record.code;
  const message = typeof record.message === 'string' ? record.message.toLowerCase() : '';

  if (
    code === 7 ||
    code === '7' ||
    code === 403 ||
    code === '403' ||
    code === 'permission-denied' ||
    code === 'PERMISSION_DENIED' ||
    code === 'auth/insufficient-permission' ||
    code === 'storage/unauthorized' ||
    code === 'app/invalid-credential'
  ) {
    return true;
  }

  return (
    message.includes('permission_denied') ||
    message.includes('missing or insufficient permissions') ||
    message.includes('insufficient permission') ||
    message.includes('could not load the default credentials') ||
    message.includes('caller does not have permission') ||
    message.includes('does not have permission') ||
    message.includes('storage.objects.list') ||
    message.includes('storage.objects.delete')
  );
}

function starterTierLimitationBody(operationLabel: string) {
  return {
    error: 'ADMIN_IAM_UNAVAILABLE',
    iamLimitation: true,
    messageEn: `Server-side ${operationLabel} requires Google Cloud IAM permissions (roles/datastore.user or roles/firebaseauth.admin) that are not available on the Starter Tier service account.`,
    messageAr: `تنفيذ ${operationLabel} من الخادم يتطلب صلاحيات Google Cloud IAM غير متوفرة على الخطة الأساسية (Starter Tier).`,
  };
}

function buildAdminDocRef(db: Firestore, segments: readonly string[]) {
  if (segments.length < 2 || segments.length % 2 !== 0) {
    throw new Error(`Invalid Firestore document path: ${segments.join('/')}`);
  }
  return db.doc(segments.join('/'));
}

export function createFirebaseAdminCleanupBackend(explicitDatabaseId?: string): AdminCleanupBackend {
  const getDb = () => getFirebaseAdminFirestore(explicitDatabaseId);
  const getAuthClient = () => getFirebaseAdminAuth();

  return {
    async getDoc(path) {
      const snap = await buildAdminDocRef(getDb(), path).get();
      if (!snap.exists) return null;
      return (snap.data() || {}) as Record<string, unknown>;
    },

    async setDoc(path, data, options) {
      const ref = buildAdminDocRef(getDb(), path);
      if (options?.merge) {
        await ref.set(data, { merge: true });
      } else {
        await ref.set(data);
      }
    },

    async deleteDoc(path) {
      await buildAdminDocRef(getDb(), path).delete();
    },

    async recursiveDeleteDoc(path) {
      const db = getDb();
      await db.recursiveDelete(buildAdminDocRef(db, path));
    },

    async queryWhereEq(collectionPath, field, value) {
      const snap = await getDb()
        .collection(collectionPath.join('/'))
        .where(field, '==', value)
        .get();
      return snap.docs.map((d) => ({
        id: d.id,
        ref: { path: d.ref.path, id: d.id, rawRef: d.ref },
        data: (d.data() || {}) as Record<string, unknown>,
      }));
    },

    async listCollectionGroup(groupName, limitCount) {
      const clamped = Math.min(Math.max(Math.floor(limitCount), 1), 500);
      const snap = await getDb().collectionGroup(groupName).limit(clamped).get();
      return snap.docs.map((d) => ({
        id: d.id,
        ref: { path: d.ref.path, id: d.id, rawRef: d.ref },
        data: (d.data() || {}) as Record<string, unknown>,
      }));
    },

    async queryCollectionGroupWhereEq(groupName, field, value) {
      const snap = await getDb()
        .collectionGroup(groupName)
        .where(field, '==', value)
        .get();
      return snap.docs.map((d) => ({
        id: d.id,
        ref: { path: d.ref.path, id: d.id, rawRef: d.ref },
        data: (d.data() || {}) as Record<string, unknown>,
      }));
    },

    async deleteAuthUser(uid) {
      await getAuthClient().deleteUser(uid);
    },

    async deleteStoragePrefix(prefix) {
      const cleanPrefix = typeof prefix === 'string' ? prefix.trim() : '';
      if (!/^feed_posts\/[a-zA-Z0-9_-]{1,128}\/$/.test(cleanPrefix)) {
        throw new Error(`Refusing unsafe Storage cleanup prefix: ${cleanPrefix}`);
      }

      const bucket = getFirebaseAdminStorage().bucket(getConfiguredStorageBucket());
      let deletedCount = 0;
      let pageToken: string | undefined;

      do {
        let files: Array<{ name: string; delete: (opts?: { ignoreNotFound?: boolean }) => Promise<unknown> }> = [];
        let nextQuery: { pageToken?: string } | undefined;
        try {
          const [listedFiles, , apiResponse] = await bucket.getFiles({
            prefix: cleanPrefix,
            autoPaginate: false,
            maxResults: 200,
            ...(pageToken ? { pageToken } : {}),
          });
          files = listedFiles;
          nextQuery =
            apiResponse && typeof apiResponse === 'object' && 'nextPageToken' in apiResponse
              ? { pageToken: String((apiResponse as { nextPageToken?: unknown }).nextPageToken || '') }
              : undefined;
        } catch (err) {
          const record = err as { code?: unknown; message?: unknown };
          const msg = typeof record?.message === 'string' ? record.message.toLowerCase() : '';
          if (
            (record?.code === 404 || record?.code === '404') &&
            (msg.includes('specified bucket does not exist') || msg.includes('not found'))
          ) {
            return deletedCount;
          }
          throw err;
        }

        for (const file of files) {
          if (!file.name.startsWith(cleanPrefix)) continue;
          await file.delete({ ignoreNotFound: true });
          deletedCount += 1;
        }

        pageToken = nextQuery?.pageToken || undefined;
      } while (pageToken);

      return deletedCount;
    },

    serverTimestampValue() {
      return FieldValue.serverTimestamp();
    },
  };
}

export async function isVerifiedAdminCaller(
  auth: AuthenticatedFirebaseUser,
  backend: AdminCleanupBackend
): Promise<boolean> {
  if (!auth.emailVerified) {
    return false;
  }
  if (auth.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) {
    return true;
  }
  const adminDoc = await backend.getDoc(['admins', auth.uid]);
  return Boolean(adminDoc && adminDoc.role === 'admin');
}

export async function deleteFeedPostRecursively(params: {
  postId: string;
  auth: AuthenticatedFirebaseUser;
  backend?: AdminCleanupBackend;
}): Promise<ServiceResponse> {
  const { postId, auth } = params;
  const backend = params.backend ?? createFirebaseAdminCleanupBackend();

  if (!isValidFirestoreDocId(postId)) {
    return {
      ok: false,
      status: 400,
      body: {
        error: 'INVALID_POST_ID',
        messageEn: 'Invalid feed post identifier.',
        messageAr: 'معرف المنشور غير صالح.',
      },
    };
  }

  try {
    const postData = await backend.getDoc(['feed_posts', postId]);
    if (!postData) {
      return {
        ok: false,
        status: 404,
        body: {
          error: 'POST_NOT_FOUND',
          messageEn: 'Feed post was not found.',
          messageAr: 'المنشور غير موجود.',
        },
      };
    }

    const isPostOwner =
      typeof postData.authorUid === 'string' && postData.authorUid === auth.uid;
    const isAdmin = isPostOwner ? false : await isVerifiedAdminCaller(auth, backend);

    if (!isPostOwner && !isAdmin) {
      return {
        ok: false,
        status: 403,
        body: {
          error: 'FORBIDDEN',
          messageEn: 'Only the post author or a verified administrator can delete this post.',
          messageAr: 'فقط صاحبة المنشور أو المسؤولة الموثقة يمكنها حذف هذا المنشور.',
        },
      };
    }

    await backend.recursiveDeleteDoc(['feed_posts', postId]);
    return {
      ok: true,
      status: 200,
      body: {
        ok: true,
        postId,
        deletedRecursively: true,
      },
    };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: false,
        status: 503,
        body: starterTierLimitationBody('recursive post deletion'),
      };
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'POST_DELETE_FAILED',
        messageEn: 'Could not delete feed post from server.',
        messageAr: 'تعذر حذف المنشور من الخادم.',
      },
    };
  }
}

export async function cleanupOrphanedFeedSubcollections(params: {
  auth: AuthenticatedFirebaseUser;
  dryRun?: boolean;
  limit?: number;
  backend?: AdminCleanupBackend;
}): Promise<ServiceResponse> {
  const { auth, dryRun = false } = params;
  const limitCount =
    typeof params.limit === 'number' && Number.isFinite(params.limit)
      ? Math.min(Math.max(Math.floor(params.limit), 1), 500)
      : 200;
  const backend = params.backend ?? createFirebaseAdminCleanupBackend();

  try {
    const isAdmin = await isVerifiedAdminCaller(auth, backend);
    if (!isAdmin) {
      return {
        ok: false,
        status: 403,
        body: {
          error: 'ADMIN_REQUIRED',
          messageEn: 'Verified administrator access is required to clean up orphaned feed documents.',
          messageAr: 'يلزم صلاحيات مشرفة موثقة لتنظيف البيانات اليتيمة.',
        },
      };
    }

    const postExistsCache = new Map<string, boolean>();
    const commentExistsCache = new Map<string, boolean>();

    const checkPostExists = async (postId: string): Promise<boolean> => {
      if (postExistsCache.has(postId)) {
        return postExistsCache.get(postId) === true;
      }
      const exists = (await backend.getDoc(['feed_posts', postId])) !== null;
      postExistsCache.set(postId, exists);
      return exists;
    };

    const checkCommentExists = async (postId: string, commentId: string): Promise<boolean> => {
      const key = `${postId}/${commentId}`;
      if (commentExistsCache.has(key)) {
        return commentExistsCache.get(key) === true;
      }
      const exists = (await backend.getDoc(['feed_posts', postId, 'comments', commentId])) !== null;
      commentExistsCache.set(key, exists);
      return exists;
    };

    const orphanPaths: string[] = [];
    let orphanedComments = 0;
    let orphanedLikes = 0;
    let deletedCount = 0;

    const comments = await backend.listCollectionGroup('comments', limitCount);
    for (const commentSnap of comments) {
      const segments = commentSnap.ref.path.split('/').filter(Boolean);
      // Expected: feed_posts/{postId}/comments/{commentId}
      if (segments.length === 4 && segments[0] === 'feed_posts' && segments[2] === 'comments') {
        const postId = segments[1];
        const postExists = await checkPostExists(postId);
        if (!postExists) {
          orphanedComments += 1;
          orphanPaths.push(commentSnap.ref.path);
          if (!dryRun) {
            await backend.recursiveDeleteDoc(segments);
            deletedCount += 1;
          }
        }
      }
    }

    const likes = await backend.listCollectionGroup('likes', limitCount);
    for (const likeSnap of likes) {
      const segments = likeSnap.ref.path.split('/').filter(Boolean);
      if (segments.length === 4 && segments[0] === 'feed_posts' && segments[2] === 'likes') {
        const postExists = await checkPostExists(segments[1]);
        if (!postExists) {
          orphanedLikes += 1;
          orphanPaths.push(likeSnap.ref.path);
          if (!dryRun) {
            await backend.deleteDoc(segments);
            deletedCount += 1;
          }
        }
      } else if (
        segments.length === 6 &&
        segments[0] === 'feed_posts' &&
        segments[2] === 'comments' &&
        segments[4] === 'likes'
      ) {
        const postExists = await checkPostExists(segments[1]);
        const commentExists = postExists ? await checkCommentExists(segments[1], segments[3]) : false;
        if (!postExists || !commentExists) {
          orphanedLikes += 1;
          orphanPaths.push(likeSnap.ref.path);
          if (!dryRun) {
            await backend.deleteDoc(segments);
            deletedCount += 1;
          }
        }
      }
    }

    return {
      ok: true,
      status: 200,
      body: {
        ok: true,
        dryRun,
        scannedComments: comments.length,
        scannedLikes: likes.length,
        orphanedComments,
        orphanedLikes,
        deletedCount,
        orphanPaths,
      },
    };
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: false,
        status: 503,
        body: starterTierLimitationBody('orphan cleanup'),
      };
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'ORPHAN_CLEANUP_FAILED',
        messageEn: 'Could not complete orphaned feed cleanup.',
        messageAr: 'تعذر إتمام تنظيف البيانات اليتيمة.',
      },
    };
  }
}

export const RECENT_AUTH_MAX_AGE_SECONDS = 300;
const MAX_CLOCK_SKEW_SECONDS = 60;

export function isRecentAuthentication(
  authTimeSeconds: number | null | undefined,
  nowMs: number = Date.now(),
  maxAgeSeconds: number = RECENT_AUTH_MAX_AGE_SECONDS
): boolean {
  if (typeof authTimeSeconds !== 'number' || !Number.isFinite(authTimeSeconds) || authTimeSeconds <= 0) {
    return false;
  }
  const nowSeconds = Math.floor(nowMs / 1000);
  const ageSeconds = nowSeconds - authTimeSeconds;
  return ageSeconds >= -MAX_CLOCK_SKEW_SECONDS && ageSeconds <= maxAgeSeconds;
}

function getAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  return '';
}

export async function deleteAccountServerSide(params: {
  auth: AuthenticatedFirebaseUser;
  backend?: AdminCleanupBackend;
  nowMs?: () => number;
  maxRecentAuthAgeSeconds?: number;
}): Promise<ServiceResponse> {
  const { auth } = params;
  const uid = auth.uid;
  const backend = params.backend ?? createFirebaseAdminCleanupBackend();
  const currentNowMs = (params.nowMs ?? (() => Date.now()))();
  const maxRecentAuthAgeSeconds = params.maxRecentAuthAgeSeconds ?? RECENT_AUTH_MAX_AGE_SECONDS;

  if (!isValidFirestoreDocId(uid)) {
    return {
      ok: false,
      status: 400,
      body: {
        error: 'INVALID_UID',
        messageEn: 'Invalid authenticated user identifier.',
        messageAr: 'معرف المستخدم غير صالح.',
      },
    };
  }

  if (!isRecentAuthentication(auth.authTimeSeconds, currentNowMs, maxRecentAuthAgeSeconds)) {
    return {
      ok: false,
      status: 401,
      body: {
        error: 'RECENT_AUTH_REQUIRED',
        requiresRecentLogin: true,
        firestoreCleanupCompleted: false,
        authDeleted: false,
        messageEn:
          'Recent re-authentication is required before permanently deleting your account. Please re-authenticate and try again.',
        messageAr:
          'يلزم إعادة تأكيد هويتكِ حديثاً قبل حذف الحساب نهائياً. أعيدي التحقق ثم حاولي مجدداً.',
      },
    };
  }

  let firestoreCleanupCompleted = false;
  let storageCleanupCompleted = false;
  let deletedSharedLibraries = 0;
  let deletedFeedPosts = 0;
  let deletedComments = 0;
  let deletedLikes = 0;
  let deletedStorageFiles = 0;

  try {
    const existingTombstone = await backend.getDoc(['account_deletions', uid]);
    if (!existingTombstone) {
      await backend.setDoc(['account_deletions', uid], {
        uid,
        status: 'cleanup_pending',
        requestedAt: backend.serverTimestampValue(),
        updatedAt: backend.serverTimestampValue(),
      });
    } else if (existingTombstone.status !== 'auth_pending') {
      await backend.setDoc(
        ['account_deletions', uid],
        {
          status: 'cleanup_pending',
          updatedAt: backend.serverTimestampValue(),
        },
        { merge: true }
      );
    }

    // 1. Delete entire private /users/{uid} hierarchy atomically/recursively
    await backend.recursiveDeleteDoc(['users', uid]);

    // 2. Delete all owned shared_libraries/*
    const sharedLibraries = await backend.queryWhereEq(['shared_libraries'], 'ownerUid', uid);
    for (const lib of sharedLibraries) {
      await backend.deleteDoc(['shared_libraries', lib.id]);
      deletedSharedLibraries += 1;
    }

    // 3. Delete user's own likes and comments across all feed posts first
    const ownedLikes = await backend.queryCollectionGroupWhereEq('likes', 'uid', uid);
    for (const likeDoc of ownedLikes) {
      const segments = likeDoc.ref.path.split('/').filter(Boolean);
      if (segments[0] === 'feed_posts') {
        await backend.deleteDoc(segments);
        deletedLikes += 1;
      }
    }

    const ownedComments = await backend.queryCollectionGroupWhereEq('comments', 'authorUid', uid);
    for (const commentDoc of ownedComments) {
      const segments = commentDoc.ref.path.split('/').filter(Boolean);
      if (segments[0] === 'feed_posts') {
        await backend.recursiveDeleteDoc(segments);
        deletedComments += 1;
      }
    }

    // 4. Recursively delete all feed_posts authored by uid (eliminates child likes/comments)
    const ownedPosts = await backend.queryWhereEq(['feed_posts'], 'authorUid', uid);
    for (const postDoc of ownedPosts) {
      await backend.recursiveDeleteDoc(['feed_posts', postDoc.id]);
      deletedFeedPosts += 1;
    }

    // 5. Delete all Storage media strictly under feed_posts/{uid}/ before marking auth_pending
    if (backend.deleteStoragePrefix) {
      deletedStorageFiles = await backend.deleteStoragePrefix(`feed_posts/${uid}/`);
      storageCleanupCompleted = true;
    }

    // 6. Advance durable tombstone to auth_pending BEFORE calling adminAuth.deleteUser(uid)
    const tombstonePatch: Record<string, unknown> = {
      uid,
      status: 'auth_pending',
      storageCleanupCompleted,
      updatedAt: backend.serverTimestampValue(),
    };
    if (!existingTombstone?.completedCleanupAt) {
      tombstonePatch.completedCleanupAt = backend.serverTimestampValue();
    }
    await backend.setDoc(['account_deletions', uid], tombstonePatch, { merge: true });
    firestoreCleanupCompleted = true;
  } catch (err) {
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: false,
        status: 503,
        body: {
          ...starterTierLimitationBody('account deletion'),
          firestoreCleanupCompleted: false,
          storageCleanupCompleted: false,
          authDeleted: false,
          tombstoneStatus: 'cleanup_pending',
        },
      };
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'ACCOUNT_CLEANUP_FAILED',
        firestoreCleanupCompleted: false,
        storageCleanupCompleted: false,
        authDeleted: false,
        tombstoneStatus: 'cleanup_pending',
        messageEn: 'Account data cleanup failed before removing authentication.',
        messageAr: 'تعذر إتمام حذف بيانات الحساب قبل حذف حساب المصادقة.',
      },
    };
  }

  try {
    await backend.deleteAuthUser(uid);
    return {
      ok: true,
      status: 200,
      body: {
        ok: true,
        uid,
        firestoreCleanupCompleted,
        storageCleanupCompleted,
        authDeleted: true,
        deletedSharedLibraries,
        deletedFeedPosts,
        deletedComments,
        deletedLikes,
        deletedStorageFiles,
      },
    };
  } catch (err) {
    if (getAuthErrorCode(err) === 'auth/user-not-found') {
      return {
        ok: true,
        status: 200,
        body: {
          ok: true,
          uid,
          firestoreCleanupCompleted,
          storageCleanupCompleted,
          authDeleted: true,
          alreadyDeleted: true,
          deletedSharedLibraries,
          deletedFeedPosts,
          deletedComments,
          deletedLikes,
          deletedStorageFiles,
        },
      };
    }
    if (isStarterTierIamLimitationError(err)) {
      return {
        ok: false,
        status: 503,
        body: {
          ...starterTierLimitationBody('Firebase Auth user deletion'),
          firestoreCleanupCompleted,
          storageCleanupCompleted,
          authDeleted: false,
          tombstoneStatus: 'auth_pending',
        },
      };
    }
    return {
      ok: false,
      status: 500,
      body: {
        error: 'AUTH_DELETE_FAILED',
        firestoreCleanupCompleted,
        storageCleanupCompleted,
        authDeleted: false,
        tombstoneStatus: 'auth_pending',
        messageEn:
          'Account data was removed and locked, but Firebase Authentication account deletion failed. Retry to finish.',
        messageAr:
          'تم حذف بيانات الحساب وقفلها، ولكن تعذر حذف حساب المصادقة. أعيدي المحاولة لإتمام الحذف.',
      },
    };
  }
}
