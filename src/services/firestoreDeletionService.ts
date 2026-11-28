/**
 * ZAWQ Authoritative Bottom-Up Firestore Deletion & Account Cleanup Service
 *
 * Infrastructure Limitation Note (AI Studio Starter Tier):
 * Server-side Firebase Admin SDK bulk deletion (`firestore.recursiveDelete()`) and
 * `adminAuth.deleteUser()` require IAM roles (`roles/datastore.user`, `roles/firebaseauth.admin`)
 * that are not provisioned on the AI Studio Starter Tier.
 *
 * Accordingly, this service implements safe, idempotent, two-phase locked bottom-up
 * client cleanup paired with Firestore Security Rules (`deletingAt` write-freeze + lock):
 * 1. Lock parent (`deletingAt = request.time`) -> freezes all child creates/updates across tabs.
 * 2. Paginate & delete deepest descendants upward in bounded batches (<= 450 ops, strictly < 500).
 * 3. Delete parent ONLY after every descendant batch commits with zero errors.
 * 4. Delete Firebase Auth account ONLY after Firestore data cleanup returns `ok: true`.
 *
 * Production Upgrade Path:
 * Once hosted on a user-owned GCP/Firebase project with Blaze/IAM permissions, move the
 * recursive cascade behind a Cloud Function / authenticated backend endpoint invoking
 * `firestore.recursiveDelete(userDocRef)` and `adminAuth.deleteUser(uid)`.
 */

import {
  collection,
  deleteDoc,
  doc,
  DocumentReference,
  Firestore,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  getDefaultStorage,
  getScopeStoragePrefix,
  listAllStorageKeys,
  resolveUserScope,
  StorageLike,
} from './userStorage';

export const DEFAULT_DELETION_PAGE_SIZE = 250;
export const MAX_DELETION_BATCH_SIZE = 450; // Strictly below Firestore's 500-write batch limit
export const PENDING_AUTH_DELETION_KEY_PREFIX = 'zawq_pending_auth_delete_';

export function getPendingAuthDeletionKey(uid: string): string {
  const clean = typeof uid === 'string' ? uid.trim().replace(/[^a-zA-Z0-9_-]/g, '_') : '';
  return `${PENDING_AUTH_DELETION_KEY_PREFIX}${clean}`;
}

export function setPendingAuthDeletionMarker(
  uid: string,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage || !isNonEmptyId(uid)) return;
  try {
    storage.setItem(getPendingAuthDeletionKey(uid), new Date().toISOString());
  } catch {
    // Ignore storage quota/restriction errors
  }
}

export function hasPendingAuthDeletionMarker(
  uid: string,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage || !isNonEmptyId(uid)) return false;
  try {
    return Boolean(storage.getItem(getPendingAuthDeletionKey(uid)));
  } catch {
    return false;
  }
}

export function clearPendingAuthDeletionMarker(
  uid: string,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage || !isNonEmptyId(uid)) return;
  try {
    storage.removeItem(getPendingAuthDeletionKey(uid));
  } catch {
    // Ignore storage restriction errors
  }
}

export interface DeletionDocRef {
  path: string;
  rawRef?: unknown;
}

export interface DeletionPageDoc {
  ref: DeletionDocRef;
  id: string;
  data: Record<string, unknown>;
}

export type AccountDeletionTombstoneStatus = 'cleanup_pending' | 'auth_pending';

export interface AccountDeletionTombstone {
  uid: string;
  status: AccountDeletionTombstoneStatus;
  reason?: string;
  requestedAt?: unknown;
  completedCleanupAt?: unknown;
  updatedAt?: unknown;
}

export interface FirestoreDeletionBackend {
  getDocData(path: readonly string[]): Promise<Record<string, unknown> | null>;
  listDocs(
    collectionPath: readonly string[],
    pageSize: number,
    options?: { onlyWithDeletingAt?: boolean }
  ): Promise<DeletionPageDoc[]>;
  queryWhereEq?(
    collectionPath: readonly string[],
    field: string,
    value: unknown,
    pageSize: number
  ): Promise<DeletionPageDoc[]>;
  listCollectionPage?(
    collectionPath: readonly string[],
    pageSize: number,
    cursor?: unknown | null
  ): Promise<{ docs: DeletionPageDoc[]; nextCursor: unknown | null }>;
  setDocWithServerTimestamps?(
    path: readonly string[],
    data: Record<string, unknown>,
    serverTimestampFields: readonly string[],
    options?: { merge?: boolean }
  ): Promise<void>;
  updateDocWithServerTimestamps?(
    path: readonly string[],
    data: Record<string, unknown>,
    serverTimestampFields: readonly string[]
  ): Promise<void>;
  markDeleting(
    path: readonly string[],
    options?: { includeUpdatedAt?: boolean }
  ): Promise<void>;
  deleteSingleDoc(path: readonly string[]): Promise<void>;
  deleteBatch(refs: readonly DeletionDocRef[], pageNumber: number): Promise<void>;
}

export interface SafeDeleteOptions {
  pageSize?: number;
  commitBatch?: (
    refs: readonly DeletionDocRef[],
    pageNumber: number,
    defaultCommit: () => Promise<void>
  ) => Promise<void>;
  skipParentLock?: boolean;
}

export interface SafeDeleteResult {
  ok: boolean;
  deletedChildren: number;
  pagesCommitted: number;
  parentMarkedDeleting: boolean;
  parentDeleted: boolean;
  alreadyMissing?: boolean;
  failedStage?: string;
  error?: string;
}

export interface SafeAccountDataDeleteOptions extends SafeDeleteOptions {
  includeStage2?: boolean;
  includePublicContent?: boolean;
  sharedLibraryUsername?: string | null;
  storage?: StorageLike | null;
  clearLocalScope?: boolean;
  tombstoneReason?: string;
  skipAccountDeletion?: boolean;
}

export interface SafeAccountDataDeleteResult {
  ok: boolean;
  deletedDocs: number;
  pagesCommitted: number;
  userDocDeleted: boolean;
  sharedLibraryDeleted: boolean;
  deletedSharedLibrariesCount?: number;
  deletedPublicDocs?: number;
  localKeysRemoved: number;
  failedStages: string[];
  error?: string;
}

export interface DeletableAuthUser {
  uid: string;
  delete: () => Promise<void>;
}

export interface AccountWithAuthDeleteResult {
  ok: boolean;
  authDeleted: boolean;
  requiresRecentLogin: boolean;
  iamLimitation?: boolean;
  dataCleanup: SafeAccountDataDeleteResult;
  error?: string;
}

export interface ResumePendingDeletionsResult {
  ok: boolean;
  resumedParents: number;
  userAccountResumed: boolean;
  pendingAuthDeletion?: boolean;
  deletedChildren: number;
  pagesCommitted: number;
  errors: string[];
}

function clampPageSize(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_DELETION_PAGE_SIZE;
  }
  return Math.min(Math.max(Math.floor(raw), 1), MAX_DELETION_BATCH_SIZE);
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}

function extractErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  return '';
}

function isNonEmptyId(value: string): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Default modular Firebase JS SDK backend (`db` from `firebase/firestore` or `@firebase/rules-unit-testing`).
 */
export function createFirebaseDeletionBackend(db: Firestore): FirestoreDeletionBackend {
  const buildDocRef = (segments: readonly string[]): DocumentReference => {
    if (segments.length < 2 || segments.length % 2 !== 0) {
      throw new Error(`Invalid Firestore document path segments: ${segments.join('/')}`);
    }
    return doc(db, segments[0], ...segments.slice(1));
  };

  return {
    async getDocData(pathSegments) {
      const snap = await getDoc(buildDocRef(pathSegments));
      if (!snap.exists()) return null;
      return (snap.data() || {}) as Record<string, unknown>;
    },

    async listDocs(collectionPath, pageSize, options) {
      if (collectionPath.length < 1 || collectionPath.length % 2 === 0) {
        throw new Error(`Invalid Firestore collection path segments: ${collectionPath.join('/')}`);
      }
      const colRef = collection(db, collectionPath[0], ...collectionPath.slice(1));
      const clamped = clampPageSize(pageSize);
      const q = options?.onlyWithDeletingAt
        ? query(colRef, where('deletingAt', '!=', null), limit(clamped))
        : query(colRef, limit(clamped));
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({
        id: d.id,
        ref: { path: d.ref.path, rawRef: d.ref },
        data: (d.data() || {}) as Record<string, unknown>,
      }));
    },

    async queryWhereEq(collectionPath, field, value, pageSize) {
      if (collectionPath.length < 1 || collectionPath.length % 2 === 0) {
        throw new Error(`Invalid Firestore collection path segments: ${collectionPath.join('/')}`);
      }
      const colRef = collection(db, collectionPath[0], ...collectionPath.slice(1));
      const clamped = clampPageSize(pageSize);
      const snap = await getDocs(query(colRef, where(field, '==', value), limit(clamped)));
      return snap.docs.map((d) => ({
        id: d.id,
        ref: { path: d.ref.path, rawRef: d.ref },
        data: (d.data() || {}) as Record<string, unknown>,
      }));
    },

    async listCollectionPage(collectionPath, pageSize, cursor) {
      if (collectionPath.length < 1 || collectionPath.length % 2 === 0) {
        throw new Error(`Invalid Firestore collection path segments: ${collectionPath.join('/')}`);
      }
      const colRef = collection(db, collectionPath[0], ...collectionPath.slice(1));
      const clamped = clampPageSize(pageSize);
      const q = cursor
        ? query(colRef, limit(clamped), startAfter(cursor))
        : query(colRef, limit(clamped));
      const snap = await getDocs(q);
      const docs = snap.docs.map((d) => ({
        id: d.id,
        ref: { path: d.ref.path, rawRef: d.ref },
        data: (d.data() || {}) as Record<string, unknown>,
      }));
      const nextCursor = snap.docs.length === clamped ? snap.docs[snap.docs.length - 1] : null;
      return { docs, nextCursor };
    },

    async setDocWithServerTimestamps(pathSegments, data, serverTimestampFields, options) {
      const payload: Record<string, unknown> = { ...data };
      for (const field of serverTimestampFields) {
        payload[field] = serverTimestamp();
      }
      if (options?.merge) {
        await setDoc(buildDocRef(pathSegments), payload, { merge: true });
      } else {
        await setDoc(buildDocRef(pathSegments), payload);
      }
    },

    async updateDocWithServerTimestamps(pathSegments, data, serverTimestampFields) {
      const payload: Record<string, unknown> = { ...data };
      for (const field of serverTimestampFields) {
        payload[field] = serverTimestamp();
      }
      await updateDoc(buildDocRef(pathSegments), payload);
    },

    async markDeleting(pathSegments, options) {
      const payload: Record<string, unknown> = {
        deletingAt: serverTimestamp(),
      };
      if (options?.includeUpdatedAt !== false) {
        payload.updatedAt = serverTimestamp();
      }
      await updateDoc(buildDocRef(pathSegments), payload);
    },

    async deleteSingleDoc(pathSegments) {
      await deleteDoc(buildDocRef(pathSegments));
    },

    async deleteBatch(refs) {
      if (refs.length === 0) return;
      if (refs.length > MAX_DELETION_BATCH_SIZE) {
        throw new Error(`Deletion batch size ${refs.length} exceeds safe limit ${MAX_DELETION_BATCH_SIZE}.`);
      }
      const batch = writeBatch(db);
      for (const item of refs) {
        const ref =
          (item.rawRef as DocumentReference | undefined) ??
          buildDocRef(item.path.split('/').filter(Boolean));
        batch.delete(ref);
      }
      await batch.commit();
    },
  };
}

function resolveBackend(dbOrBackend: Firestore | FirestoreDeletionBackend): FirestoreDeletionBackend {
  if (
    dbOrBackend &&
    typeof dbOrBackend === 'object' &&
    'getDocData' in dbOrBackend &&
    'deleteBatch' in dbOrBackend
  ) {
    return dbOrBackend as FirestoreDeletionBackend;
  }
  return createFirebaseDeletionBackend(dbOrBackend as Firestore);
}

export async function getAccountDeletionTombstone(
  dbOrBackend: Firestore | FirestoreDeletionBackend,
  uid: string
): Promise<AccountDeletionTombstone | null> {
  if (!isNonEmptyId(uid)) return null;
  const backend = resolveBackend(dbOrBackend);
  const raw = await backend.getDocData(['account_deletions', uid]);
  if (!raw) return null;
  const status = raw.status === 'auth_pending' ? 'auth_pending' : 'cleanup_pending';
  return {
    uid: typeof raw.uid === 'string' && raw.uid ? raw.uid : uid,
    status,
    ...(typeof raw.reason === 'string' ? { reason: raw.reason } : {}),
    requestedAt: raw.requestedAt,
    completedCleanupAt: raw.completedCleanupAt,
    updatedAt: raw.updatedAt,
  };
}

export async function writeAccountDeletionTombstone(
  dbOrBackend: Firestore | FirestoreDeletionBackend,
  uid: string,
  status: AccountDeletionTombstoneStatus,
  reason?: string
): Promise<boolean> {
  if (!isNonEmptyId(uid)) return false;
  const backend = resolveBackend(dbOrBackend);
  if (!backend.setDocWithServerTimestamps || !backend.updateDocWithServerTimestamps) {
    return false;
  }

  const cleanReason =
    typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 160) : undefined;
  const tombstonePath = ['account_deletions', uid];
  const existing = await backend.getDocData(tombstonePath);

  if (!existing) {
    await backend.setDocWithServerTimestamps(
      tombstonePath,
      {
        uid,
        status: 'cleanup_pending',
        ...(cleanReason ? { reason: cleanReason } : {}),
      },
      ['requestedAt', 'updatedAt']
    );
    if (status === 'auth_pending') {
      await backend.updateDocWithServerTimestamps(
        tombstonePath,
        {
          status: 'auth_pending',
          ...(cleanReason ? { reason: cleanReason } : {}),
        },
        ['completedCleanupAt', 'updatedAt']
      );
    }
    return true;
  }

  if (existing.status === 'auth_pending') {
    return true;
  }

  if (status === 'auth_pending') {
    await backend.updateDocWithServerTimestamps(
      tombstonePath,
      {
        status: 'auth_pending',
        ...(cleanReason ? { reason: cleanReason } : {}),
      },
      ['completedCleanupAt', 'updatedAt']
    );
    return true;
  }

  await backend.updateDocWithServerTimestamps(
    tombstonePath,
    {
      status: 'cleanup_pending',
      ...(cleanReason ? { reason: cleanReason } : {}),
    },
    ['updatedAt']
  );
  return true;
}

/**
 * Clears all localStorage keys belonging strictly to `uid:${uid}` (never touches guest or other UIDs).
 */
export function clearUidScopedStorage(
  uid: string,
  storage: StorageLike | null = getDefaultStorage()
): number {
  if (!storage || !isNonEmptyId(uid)) return 0;
  const prefix = getScopeStoragePrefix(resolveUserScope(uid));
  const keys = listAllStorageKeys(storage);
  let removed = 0;
  for (const key of keys) {
    if (key.startsWith(prefix)) {
      try {
        storage.removeItem(key);
        removed += 1;
      } catch {
        // Ignore storage removal errors
      }
    }
  }
  return removed;
}

async function lockParentForDeletion(
  backend: FirestoreDeletionBackend,
  parentPath: readonly string[],
  options: { includeUpdatedAt?: boolean; skipParentLock?: boolean } = {}
): Promise<{ exists: boolean; locked: boolean }> {
  const existing = await backend.getDocData(parentPath);
  if (!existing) {
    return { exists: false, locked: false };
  }
  if (existing.deletingAt !== undefined && existing.deletingAt !== null) {
    return { exists: true, locked: true };
  }
  if (!options.skipParentLock) {
    await backend.markDeleting(parentPath, {
      includeUpdatedAt: options.includeUpdatedAt !== false,
    });
  }
  return { exists: true, locked: true };
}

async function deleteCollectionPaginated(
  backend: FirestoreDeletionBackend,
  collectionPath: readonly string[],
  options: SafeDeleteOptions = {},
  pageCounterOffset = 0,
  onPageCommitted?: (deletedInPage: number) => void
): Promise<{ deletedCount: number; pagesCommitted: number }> {
  const pageSize = clampPageSize(options.pageSize);
  let deletedCount = 0;
  let pagesCommitted = 0;

  while (true) {
    const docs = await backend.listDocs(collectionPath, pageSize);
    if (docs.length === 0) break;

    const globalPageNumber = pageCounterOffset + pagesCommitted + 1;
    const refs = docs.map((d) => d.ref);
    const defaultCommit = () => backend.deleteBatch(refs, globalPageNumber);

    if (options.commitBatch) {
      await options.commitBatch(refs, globalPageNumber, defaultCommit);
    } else {
      await defaultCommit();
    }
    pagesCommitted += 1;
    deletedCount += docs.length;
    onPageCommitted?.(docs.length);
  }

  return { deletedCount, pagesCommitted };
}

/**
 * Two-phase locked, paginated bottom-up deletion for `users/{uid}/shelves/{shelfId}`.
 */
export async function deleteShelfSafely(
  dbOrBackend: Firestore | FirestoreDeletionBackend,
  uid: string,
  shelfId: string,
  options: SafeDeleteOptions = {}
): Promise<SafeDeleteResult> {
  if (!isNonEmptyId(uid) || !isNonEmptyId(shelfId)) {
    return {
      ok: false,
      deletedChildren: 0,
      pagesCommitted: 0,
      parentMarkedDeleting: false,
      parentDeleted: false,
      failedStage: 'validate_args',
      error: 'Valid uid and shelfId are required.',
    };
  }

  const backend = resolveBackend(dbOrBackend);
  const shelfPath = ['users', uid, 'shelves', shelfId];
  let deletedChildren = 0;
  let pagesCommitted = 0;
  let parentMarkedDeleting = false;

  try {
    const lockRes = await lockParentForDeletion(backend, shelfPath, {
      includeUpdatedAt: true,
      skipParentLock: options.skipParentLock,
    });
    parentMarkedDeleting = lockRes.locked;

    // Even if parent was already deleted prematurely, still clean up any orphaned items!
    await deleteCollectionPaginated(
      backend,
      [...shelfPath, 'items'],
      options,
      0,
      (count) => {
        deletedChildren += count;
        pagesCommitted += 1;
      }
    );

    if (!lockRes.exists) {
      return {
        ok: true,
        deletedChildren,
        pagesCommitted,
        parentMarkedDeleting: false,
        parentDeleted: false,
        alreadyMissing: true,
      };
    }

    await backend.deleteSingleDoc(shelfPath);
    return {
      ok: true,
      deletedChildren,
      pagesCommitted,
      parentMarkedDeleting,
      parentDeleted: true,
    };
  } catch (err) {
    return {
      ok: false,
      deletedChildren,
      pagesCommitted,
      parentMarkedDeleting,
      parentDeleted: false,
      failedStage: 'delete_shelf',
      error: extractErrorMessage(err),
    };
  }
}

/**
 * Two-phase locked, paginated bottom-up deletion for `users/{uid}/library_meta/{productId}`.
 */
export async function deleteLibraryMetaSafely(
  dbOrBackend: Firestore | FirestoreDeletionBackend,
  uid: string,
  productId: string,
  options: SafeDeleteOptions = {}
): Promise<SafeDeleteResult> {
  if (!isNonEmptyId(uid) || !isNonEmptyId(productId)) {
    return {
      ok: false,
      deletedChildren: 0,
      pagesCommitted: 0,
      parentMarkedDeleting: false,
      parentDeleted: false,
      failedStage: 'validate_args',
      error: 'Valid uid and productId are required.',
    };
  }

  const backend = resolveBackend(dbOrBackend);
  const metaPath = ['users', uid, 'library_meta', productId];
  let deletedChildren = 0;
  let pagesCommitted = 0;
  let parentMarkedDeleting = false;

  try {
    const lockRes = await lockParentForDeletion(backend, metaPath, {
      includeUpdatedAt: true,
      skipParentLock: options.skipParentLock,
    });
    parentMarkedDeleting = lockRes.locked;

    for (const subCol of ['experience_logs', 'conflicting_notes'] as const) {
      await deleteCollectionPaginated(
        backend,
        [...metaPath, subCol],
        options,
        pagesCommitted,
        (count) => {
          deletedChildren += count;
          pagesCommitted += 1;
        }
      );
    }

    if (!lockRes.exists) {
      return {
        ok: true,
        deletedChildren,
        pagesCommitted,
        parentMarkedDeleting: false,
        parentDeleted: false,
        alreadyMissing: true,
      };
    }

    await backend.deleteSingleDoc(metaPath);
    return {
      ok: true,
      deletedChildren,
      pagesCommitted,
      parentMarkedDeleting,
      parentDeleted: true,
    };
  } catch (err) {
    return {
      ok: false,
      deletedChildren,
      pagesCommitted,
      parentMarkedDeleting,
      parentDeleted: false,
      failedStage: 'delete_library_meta',
      error: extractErrorMessage(err),
    };
  }
}

const PREF_SUBCOLLECTIONS: Record<string, readonly string[]> = {
  taste_dna: ['favorite_brands', 'disliked_traits', 'interaction_weights', 'interaction_history'],
  daily_discovery: ['dismissals'],
  reminder_prefs: [],
  analytics_opt_out: [],
};

/**
 * Two-phase locked, paginated bottom-up deletion for `users/{uid}/preferences/{prefId}`.
 */
export async function deletePreferenceSafely(
  dbOrBackend: Firestore | FirestoreDeletionBackend,
  uid: string,
  prefId: string,
  options: SafeDeleteOptions = {}
): Promise<SafeDeleteResult> {
  if (!isNonEmptyId(uid) || !isNonEmptyId(prefId)) {
    return {
      ok: false,
      deletedChildren: 0,
      pagesCommitted: 0,
      parentMarkedDeleting: false,
      parentDeleted: false,
      failedStage: 'validate_args',
      error: 'Valid uid and prefId are required.',
    };
  }

  const backend = resolveBackend(dbOrBackend);
  const prefPath = ['users', uid, 'preferences', prefId];
  let deletedChildren = 0;
  let pagesCommitted = 0;
  let parentMarkedDeleting = false;

  try {
    const lockRes = await lockParentForDeletion(backend, prefPath, {
      includeUpdatedAt: true,
      skipParentLock: options.skipParentLock,
    });
    parentMarkedDeleting = lockRes.locked;

    const subCollections = PREF_SUBCOLLECTIONS[prefId] ?? [];
    for (const subCol of subCollections) {
      await deleteCollectionPaginated(
        backend,
        [...prefPath, subCol],
        options,
        pagesCommitted,
        (count) => {
          deletedChildren += count;
          pagesCommitted += 1;
        }
      );
    }

    if (!lockRes.exists) {
      return {
        ok: true,
        deletedChildren,
        pagesCommitted,
        parentMarkedDeleting: false,
        parentDeleted: false,
        alreadyMissing: true,
      };
    }

    await backend.deleteSingleDoc(prefPath);
    return {
      ok: true,
      deletedChildren,
      pagesCommitted,
      parentMarkedDeleting,
      parentDeleted: true,
    };
  } catch (err) {
    return {
      ok: false,
      deletedChildren,
      pagesCommitted,
      parentMarkedDeleting,
      parentDeleted: false,
      failedStage: 'delete_preference',
      error: extractErrorMessage(err),
    };
  }
}

/**
 * Two-phase locked, paginated bottom-up deletion for an AI Advisor message
 * (`users/{uid}/advisor_sessions/{sessionId}/messages/{messageId}`) and its
 * nested `recommendations` & `conflict_notices` subcollections.
 */
export async function deleteAdvisorMessageSafely(
  dbOrBackend: Firestore | FirestoreDeletionBackend,
  uid: string,
  sessionId: string,
  messageId: string,
  options: SafeDeleteOptions = {}
): Promise<SafeDeleteResult> {
  if (!isNonEmptyId(uid) || !isNonEmptyId(sessionId) || !isNonEmptyId(messageId)) {
    return {
      ok: false,
      deletedChildren: 0,
      pagesCommitted: 0,
      parentMarkedDeleting: false,
      parentDeleted: false,
      failedStage: 'validate_args',
      error: 'Valid uid, sessionId, and messageId are required.',
    };
  }

  const backend = resolveBackend(dbOrBackend);
  const messagePath = ['users', uid, 'advisor_sessions', sessionId, 'messages', messageId];
  let deletedChildren = 0;
  let pagesCommitted = 0;
  let parentMarkedDeleting = false;

  try {
    const lockRes = await lockParentForDeletion(backend, messagePath, {
      includeUpdatedAt: false,
      skipParentLock: options.skipParentLock,
    });
    parentMarkedDeleting = lockRes.locked;

    for (const subCol of ['recommendations', 'conflict_notices'] as const) {
      await deleteCollectionPaginated(
        backend,
        [...messagePath, subCol],
        options,
        pagesCommitted,
        (count) => {
          deletedChildren += count;
          pagesCommitted += 1;
        }
      );
    }

    if (!lockRes.exists) {
      return {
        ok: true,
        deletedChildren,
        pagesCommitted,
        parentMarkedDeleting: false,
        parentDeleted: false,
        alreadyMissing: true,
      };
    }

    await backend.deleteSingleDoc(messagePath);
    return {
      ok: true,
      deletedChildren,
      pagesCommitted,
      parentMarkedDeleting,
      parentDeleted: true,
    };
  } catch (err) {
    return {
      ok: false,
      deletedChildren,
      pagesCommitted,
      parentMarkedDeleting,
      parentDeleted: false,
      failedStage: 'delete_advisor_message',
      error: extractErrorMessage(err),
    };
  }
}

/**
 * Depth-4 bottom-up deletion for `users/{uid}/advisor_sessions/{sessionId}`:
 * Locks session -> iterates pages of messages -> locks & cleans each message's
 * recommendations + conflict_notices -> deletes message -> deletes session.
 */
export async function deleteAdvisorSessionSafely(
  dbOrBackend: Firestore | FirestoreDeletionBackend,
  uid: string,
  sessionId: string,
  options: SafeDeleteOptions = {}
): Promise<SafeDeleteResult> {
  if (!isNonEmptyId(uid) || !isNonEmptyId(sessionId)) {
    return {
      ok: false,
      deletedChildren: 0,
      pagesCommitted: 0,
      parentMarkedDeleting: false,
      parentDeleted: false,
      failedStage: 'validate_args',
      error: 'Valid uid and sessionId are required.',
    };
  }

  const backend = resolveBackend(dbOrBackend);
  const sessionPath = ['users', uid, 'advisor_sessions', sessionId];
  const pageSize = clampPageSize(options.pageSize);
  let deletedChildren = 0;
  let pagesCommitted = 0;
  let parentMarkedDeleting = false;

  try {
    const lockRes = await lockParentForDeletion(backend, sessionPath, {
      includeUpdatedAt: true,
      skipParentLock: options.skipParentLock,
    });
    parentMarkedDeleting = lockRes.locked;

    const messagesCol = [...sessionPath, 'messages'];
    while (true) {
      const messages = await backend.listDocs(messagesCol, pageSize);
      if (messages.length === 0) break;

      for (const msg of messages) {
        const msgRes = await deleteAdvisorMessageSafely(backend, uid, sessionId, msg.id, {
          ...options,
          skipParentLock: options.skipParentLock,
        });
        deletedChildren += msgRes.deletedChildren;
        pagesCommitted += msgRes.pagesCommitted;
        if (!msgRes.ok) {
          return {
            ok: false,
            deletedChildren,
            pagesCommitted,
            parentMarkedDeleting,
            parentDeleted: false,
            failedStage: `advisor_message:${msg.id}`,
            error: msgRes.error,
          };
        }
        if (msgRes.parentDeleted) {
          deletedChildren += 1;
        }
      }
    }

    if (!lockRes.exists) {
      return {
        ok: true,
        deletedChildren,
        pagesCommitted,
        parentMarkedDeleting: false,
        parentDeleted: false,
        alreadyMissing: true,
      };
    }

    await backend.deleteSingleDoc(sessionPath);
    return {
      ok: true,
      deletedChildren,
      pagesCommitted,
      parentMarkedDeleting,
      parentDeleted: true,
    };
  } catch (err) {
    return {
      ok: false,
      deletedChildren,
      pagesCommitted,
      parentMarkedDeleting,
      parentDeleted: false,
      failedStage: 'delete_advisor_session',
      error: extractErrorMessage(err),
    };
  }
}

/**
 * Full bottom-up account data cleanup for `users/{uid}`:
 * 1. Locks `/users/{uid}` (`deletingAt`) to freeze all child writes across sessions/tabs.
 * 2. Cleans Stage 2 nested collections (`shelves`, `library_meta`, `preferences`, `advisor_sessions`).
 * 3. Cleans Stage 1 `library/*` collection in bounded pages.
 * 4. Optionally deletes owned `shared_libraries/{username}` if owned by `uid`.
 * 5. Deletes `/users/{uid}` ONLY if every prior stage succeeded.
 */
export async function deleteUserAccountDataSafely(
  dbOrBackend: Firestore | FirestoreDeletionBackend,
  uid: string,
  options: SafeAccountDataDeleteOptions = {}
): Promise<SafeAccountDataDeleteResult> {
  const emptyResult = (error: string, failedStage: string): SafeAccountDataDeleteResult => ({
    ok: false,
    deletedDocs: 0,
    pagesCommitted: 0,
    userDocDeleted: false,
    sharedLibraryDeleted: false,
    localKeysRemoved: 0,
    failedStages: [failedStage],
    error,
  });

  if (!isNonEmptyId(uid)) {
    return emptyResult('Valid uid is required.', 'validate_uid');
  }

  const backend = resolveBackend(dbOrBackend);
  const userPath = ['users', uid];
  const pageSize = clampPageSize(options.pageSize);
  const includeStage2 = options.includeStage2 !== false;

  let deletedDocs = 0;
  let pagesCommitted = 0;
  let userDocDeleted = false;
  let sharedLibraryDeleted = false;
  let deletedSharedLibrariesCount = 0;
  let deletedPublicDocs = 0;
  let localKeysRemoved = 0;
  const failedStages: string[] = [];

  let userExists = false;
  try {
    await writeAccountDeletionTombstone(
      backend,
      uid,
      'cleanup_pending',
      options.tombstoneReason || 'user_requested_account_deletion'
    );
  } catch (err) {
    return emptyResult(extractErrorMessage(err), 'write_tombstone');
  }

  try {
    const lockRes = await lockParentForDeletion(backend, userPath, {
      includeUpdatedAt: true,
      skipParentLock: options.skipParentLock,
    });
    userExists = lockRes.exists;
    // Mark pending auth deletion outside UID-scoped storage so even if /users/{uid}
    // finishes deleting before authUser.delete() succeeds, reload will not resurrect /users/{uid}.
    setPendingAuthDeletionMarker(uid, options.storage);
  } catch (err) {
    return emptyResult(extractErrorMessage(err), 'lock_user_doc');
  }

  // Stage 2 private subcollections (shelves, library_meta, preferences, advisor_sessions)
  if (includeStage2) {
    const deleteParentCollection = async (
      colName: string,
      deleteOne: (docId: string) => Promise<SafeDeleteResult>
    ) => {
      try {
        while (true) {
          const parents = await backend.listDocs(['users', uid, colName], pageSize);
          if (parents.length === 0) break;
          for (const parent of parents) {
            const res = await deleteOne(parent.id);
            deletedDocs += res.deletedChildren;
            pagesCommitted += res.pagesCommitted;
            if (!res.ok) {
              failedStages.push(`${colName}/${parent.id}:${res.failedStage || 'error'}`);
              return res.error || `Failed deleting ${colName}/${parent.id}`;
            }
            if (res.parentDeleted) deletedDocs += 1;
          }
        }
        return null;
      } catch (err) {
        const code = extractErrorCode(err);
        if (code === 'permission-denied') {
          failedStages.push(`${colName}:permission-denied`);
          return extractErrorMessage(err);
        }
        failedStages.push(`${colName}:list_error`);
        return extractErrorMessage(err);
      }
    };

    const errShelves = await deleteParentCollection('shelves', (id) =>
      deleteShelfSafely(backend, uid, id, options)
    );
    if (errShelves) {
      return {
        ok: false,
        deletedDocs,
        pagesCommitted,
        userDocDeleted: false,
        sharedLibraryDeleted: false,
        localKeysRemoved: 0,
        failedStages,
        error: errShelves,
      };
    }

    const errMeta = await deleteParentCollection('library_meta', (id) =>
      deleteLibraryMetaSafely(backend, uid, id, options)
    );
    if (errMeta) {
      return {
        ok: false,
        deletedDocs,
        pagesCommitted,
        userDocDeleted: false,
        sharedLibraryDeleted: false,
        localKeysRemoved: 0,
        failedStages,
        error: errMeta,
      };
    }

    const errPrefs = await deleteParentCollection('preferences', (id) =>
      deletePreferenceSafely(backend, uid, id, options)
    );
    if (errPrefs) {
      return {
        ok: false,
        deletedDocs,
        pagesCommitted,
        userDocDeleted: false,
        sharedLibraryDeleted: false,
        localKeysRemoved: 0,
        failedStages,
        error: errPrefs,
      };
    }

    const errSessions = await deleteParentCollection('advisor_sessions', (id) =>
      deleteAdvisorSessionSafely(backend, uid, id, options)
    );
    if (errSessions) {
      return {
        ok: false,
        deletedDocs,
        pagesCommitted,
        userDocDeleted: false,
        sharedLibraryDeleted: false,
        localKeysRemoved: 0,
        failedStages,
        error: errSessions,
      };
    }
  }

  // Stage 1 users/{uid}/library/*
  try {
    await deleteCollectionPaginated(
      backend,
      ['users', uid, 'library'],
      options,
      pagesCommitted,
      (count) => {
        deletedDocs += count;
        pagesCommitted += 1;
      }
    );
  } catch (err) {
    failedStages.push('library');
    return {
      ok: false,
      deletedDocs,
      pagesCommitted,
      userDocDeleted: false,
      sharedLibraryDeleted: false,
      localKeysRemoved: 0,
      failedStages,
      error: extractErrorMessage(err),
    };
  }

  // All owned shared_libraries/* slugs (handles handle changes & multiple slugs via ownerUid query)
  const commitBoundedRefs = async (refs: readonly DeletionDocRef[]) => {
    for (let i = 0; i < refs.length; i += pageSize) {
      const slice = refs.slice(i, i + pageSize);
      const pageNumber = pagesCommitted + 1;
      const defaultCommit = () => backend.deleteBatch(slice, pageNumber);
      if (options.commitBatch) {
        await options.commitBatch(slice, pageNumber, defaultCommit);
      } else {
        await defaultCommit();
      }
      pagesCommitted += 1;
      deletedDocs += slice.length;
    }
  };

  if (backend.queryWhereEq) {
    try {
      while (true) {
        const ownedShared = await backend.queryWhereEq(['shared_libraries'], 'ownerUid', uid, pageSize);
        if (ownedShared.length === 0) break;
        await commitBoundedRefs(ownedShared.map((d) => d.ref));
        deletedSharedLibrariesCount += ownedShared.length;
        sharedLibraryDeleted = true;
      }
    } catch (err) {
      failedStages.push('shared_libraries');
      return {
        ok: false,
        deletedDocs,
        pagesCommitted,
        userDocDeleted: false,
        sharedLibraryDeleted,
        deletedSharedLibrariesCount,
        localKeysRemoved: 0,
        failedStages,
        error: extractErrorMessage(err),
      };
    }
  }

  // Fallback / explicit check for passed sharedLibraryUsername
  const cleanUsername =
    typeof options.sharedLibraryUsername === 'string'
      ? options.sharedLibraryUsername.trim().toLowerCase()
      : '';
  if (cleanUsername) {
    try {
      const sharedPath = ['shared_libraries', cleanUsername];
      const sharedData = await backend.getDocData(sharedPath);
      if (sharedData && sharedData.ownerUid === uid) {
        await backend.deleteSingleDoc(sharedPath);
        sharedLibraryDeleted = true;
        deletedSharedLibrariesCount += 1;
        deletedDocs += 1;
      }
    } catch (err) {
      failedStages.push(`shared_libraries/${cleanUsername}`);
      return {
        ok: false,
        deletedDocs,
        pagesCommitted,
        userDocDeleted: false,
        sharedLibraryDeleted,
        deletedSharedLibrariesCount,
        localKeysRemoved: 0,
        failedStages,
        error: extractErrorMessage(err),
      };
    }
  }

  // Accessible user-owned public community content cleanup (client-permitted under rules without Admin SDK):
  // Note: nested /feed_posts/{postId}/comments & /likes cannot use collectionGroup under current nested rules,
  // and third-party comments/likes under a user's deleted feed_post require Firebase Admin SDK recursiveDelete().
  if (options.includePublicContent !== false) {
    try {
      if (backend.listCollectionPage) {
        let postCursor: unknown | null = null;
        while (true) {
          const postPage = await backend.listCollectionPage(['feed_posts'], pageSize, postCursor);
          if (postPage.docs.length === 0) break;

          for (const postDoc of postPage.docs) {
            // 1. Delete user's own post like doc if present
            const postLike = await backend.getDocData(['feed_posts', postDoc.id, 'likes', uid]);
            if (postLike) {
              await backend.deleteSingleDoc(['feed_posts', postDoc.id, 'likes', uid]);
              deletedPublicDocs += 1;
              deletedDocs += 1;
            }

            // 2. Walk comments page-by-page to delete user's own comment likes & user's own comments
            let commentCursor: unknown | null = null;
            const userOwnedCommentRefs: DeletionDocRef[] = [];
            while (true) {
              const commentPage = await backend.listCollectionPage(
                ['feed_posts', postDoc.id, 'comments'],
                pageSize,
                commentCursor
              );
              if (commentPage.docs.length === 0) break;

              for (const commentDoc of commentPage.docs) {
                const commentLike = await backend.getDocData([
                  'feed_posts',
                  postDoc.id,
                  'comments',
                  commentDoc.id,
                  'likes',
                  uid,
                ]);
                if (commentLike) {
                  await backend.deleteSingleDoc([
                    'feed_posts',
                    postDoc.id,
                    'comments',
                    commentDoc.id,
                    'likes',
                    uid,
                  ]);
                  deletedPublicDocs += 1;
                  deletedDocs += 1;
                }
                if (commentDoc.data.authorUid === uid) {
                  userOwnedCommentRefs.push(commentDoc.ref);
                }
              }

              if (!commentPage.nextCursor) break;
              commentCursor = commentPage.nextCursor;
            }

            if (userOwnedCommentRefs.length > 0) {
              await commitBoundedRefs(userOwnedCommentRefs);
              deletedPublicDocs += userOwnedCommentRefs.length;
            }
          }

          if (!postPage.nextCursor) break;
          postCursor = postPage.nextCursor;
        }
      }

      if (backend.queryWhereEq) {
        while (true) {
          const ownedPosts = await backend.queryWhereEq(['feed_posts'], 'authorUid', uid, pageSize);
          if (ownedPosts.length === 0) break;
          await commitBoundedRefs(ownedPosts.map((d) => d.ref));
          deletedPublicDocs += ownedPosts.length;
        }
      }
    } catch (err) {
      failedStages.push('public_content');
      return {
        ok: false,
        deletedDocs,
        pagesCommitted,
        userDocDeleted: false,
        sharedLibraryDeleted,
        deletedSharedLibrariesCount,
        deletedPublicDocs,
        localKeysRemoved: 0,
        failedStages,
        error: extractErrorMessage(err),
      };
    }
  }

  // Delete /users/{uid} ONLY after all descendant & accessible owned collections succeeded
  if (userExists) {
    try {
      await backend.deleteSingleDoc(userPath);
      userDocDeleted = true;
      deletedDocs += 1;
    } catch (err) {
      failedStages.push('user_doc');
      return {
        ok: false,
        deletedDocs,
        pagesCommitted,
        userDocDeleted: false,
        sharedLibraryDeleted,
        deletedSharedLibrariesCount,
        deletedPublicDocs,
        localKeysRemoved: 0,
        failedStages,
        error: extractErrorMessage(err),
      };
    }
  }

  try {
    await writeAccountDeletionTombstone(
      backend,
      uid,
      'auth_pending',
      options.tombstoneReason || 'user_requested_account_deletion'
    );
  } catch (err) {
    failedStages.push('finalize_tombstone');
    return {
      ok: false,
      deletedDocs,
      pagesCommitted,
      userDocDeleted,
      sharedLibraryDeleted,
      deletedSharedLibrariesCount,
      deletedPublicDocs,
      localKeysRemoved: 0,
      failedStages,
      error: extractErrorMessage(err),
    };
  }

  if (options.clearLocalScope !== false) {
    localKeysRemoved = clearUidScopedStorage(uid, options.storage);
  }

  return {
    ok: true,
    deletedDocs,
    pagesCommitted,
    userDocDeleted,
    sharedLibraryDeleted,
    deletedSharedLibrariesCount,
    deletedPublicDocs,
    localKeysRemoved,
    failedStages: [],
  };
}

/**
 * Deletes a user's Firestore data BEFORE deleting their Firebase Authentication account.
 * If Firestore cleanup fails (or partially fails), Auth deletion is aborted so the
 * authenticated user retains permission to retry cleanup idempotently.
 * If Auth deletion fails after Firestore cleanup succeeded, the non-scoped pending-auth-deletion
 * marker remains set so reload will NOT resurrect /users/{uid}.
 */
export async function deleteAccountWithAuthOrderSafely(params: {
  dbOrBackend: Firestore | FirestoreDeletionBackend;
  authUser: DeletableAuthUser | null | undefined;
  options?: SafeAccountDataDeleteOptions;
}): Promise<AccountWithAuthDeleteResult> {
  const { dbOrBackend, authUser, options } = params;
  if (!authUser || !isNonEmptyId(authUser.uid)) {
    return {
      ok: false,
      authDeleted: false,
      requiresRecentLogin: false,
      dataCleanup: {
        ok: false,
        deletedDocs: 0,
        pagesCommitted: 0,
        userDocDeleted: false,
        sharedLibraryDeleted: false,
        localKeysRemoved: 0,
        failedStages: ['auth_missing'],
        error: 'An authenticated user is required.',
      },
      error: 'An authenticated user is required.',
    };
  }

  const dataCleanup = await deleteUserAccountDataSafely(dbOrBackend, authUser.uid, options);
  if (!dataCleanup.ok) {
    return {
      ok: false,
      authDeleted: false,
      requiresRecentLogin: false,
      dataCleanup,
      error:
        dataCleanup.error ||
        'Account data cleanup did not complete; Firebase Auth account was preserved so you can safely retry.',
    };
  }

  try {
    await authUser.delete();
    clearPendingAuthDeletionMarker(authUser.uid, options?.storage);
    return {
      ok: true,
      authDeleted: true,
      requiresRecentLogin: false,
      dataCleanup,
    };
  } catch (err) {
    const code = extractErrorCode(err);
    const requiresRecentLogin = code === 'auth/requires-recent-login';
    return {
      ok: false,
      authDeleted: false,
      requiresRecentLogin,
      dataCleanup,
      error: requiresRecentLogin
        ? 'Your account data has been removed, but Firebase requires recent sign-in to delete your authentication account. Re-authenticate and complete deletion.'
        : extractErrorMessage(err),
    };
  }
}

/**
 * Resumes any interrupted parent deletions marked with `deletingAt` under `users/{uid}`,
 * and surfaces `pendingAuthDeletion: true` when Firestore cleanup finished while Auth deletion
 * is still pending.
 */
export async function resumePendingDeletions(
  dbOrBackend: Firestore | FirestoreDeletionBackend,
  uid: string,
  options: SafeAccountDataDeleteOptions = {}
): Promise<ResumePendingDeletionsResult> {
  if (!isNonEmptyId(uid)) {
    return {
      ok: false,
      resumedParents: 0,
      userAccountResumed: false,
      pendingAuthDeletion: false,
      deletedChildren: 0,
      pagesCommitted: 0,
      errors: ['Valid uid is required.'],
    };
  }

  const backend = resolveBackend(dbOrBackend);
  const pageSize = clampPageSize(options.pageSize);
  let resumedParents = 0;
  let userAccountResumed = false;
  let pendingAuthDeletion = hasPendingAuthDeletionMarker(uid, options.storage);
  let deletedChildren = 0;
  let pagesCommitted = 0;
  const errors: string[] = [];

  try {
    const [tombstone, userDoc] = await Promise.all([
      getAccountDeletionTombstone(backend, uid),
      backend.getDocData(['users', uid]),
    ]);

    if (tombstone?.status === 'auth_pending') {
      setPendingAuthDeletionMarker(uid, options.storage);
      if (userDoc) {
        const fullRes = await deleteUserAccountDataSafely(backend, uid, options);
        return {
          ok: fullRes.ok,
          resumedParents: fullRes.ok ? 1 : 0,
          userAccountResumed: true,
          pendingAuthDeletion: true,
          deletedChildren: fullRes.deletedDocs,
          pagesCommitted: fullRes.pagesCommitted,
          errors: fullRes.ok ? [] : [fullRes.error || 'Failed finishing user doc cleanup'],
        };
      }
      return {
        ok: true,
        resumedParents: 0,
        userAccountResumed: true,
        pendingAuthDeletion: true,
        deletedChildren: 0,
        pagesCommitted: 0,
        errors: [],
      };
    }

    if (
      tombstone?.status === 'cleanup_pending' ||
      (userDoc && userDoc.deletingAt !== undefined && userDoc.deletingAt !== null)
    ) {
      if (options.skipAccountDeletion) {
        return {
          ok: true,
          resumedParents: 0,
          userAccountResumed: true,
          pendingAuthDeletion: false,
          deletedChildren: 0,
          pagesCommitted: 0,
          errors: [],
        };
      }
      const fullRes = await deleteUserAccountDataSafely(backend, uid, options);
      userAccountResumed = true;
      deletedChildren += fullRes.deletedDocs;
      pagesCommitted += fullRes.pagesCommitted;
      if (!fullRes.ok) {
        errors.push(fullRes.error || 'Failed resuming user account deletion');
      } else {
        pendingAuthDeletion = true;
      }
      return {
        ok: fullRes.ok,
        resumedParents: fullRes.ok ? 1 : 0,
        userAccountResumed,
        pendingAuthDeletion,
        deletedChildren,
        pagesCommitted,
        errors,
      };
    }
    if (!userDoc && pendingAuthDeletion) {
      return {
        ok: true,
        resumedParents: 0,
        userAccountResumed: true,
        pendingAuthDeletion: true,
        deletedChildren: 0,
        pagesCommitted: 0,
        errors: [],
      };
    }
  } catch (err) {
    errors.push(extractErrorMessage(err));
  }

  const resumeCollection = async (
    colName: string,
    handler: (docId: string) => Promise<SafeDeleteResult>
  ) => {
    try {
      while (true) {
        const pending = await backend.listDocs(['users', uid, colName], pageSize, {
          onlyWithDeletingAt: true,
        });
        if (pending.length === 0) break;
        for (const docItem of pending) {
          const res = await handler(docItem.id);
          deletedChildren += res.deletedChildren;
          pagesCommitted += res.pagesCommitted;
          if (!res.ok) {
            errors.push(res.error || `Failed resuming ${colName}/${docItem.id}`);
            return;
          }
          resumedParents += 1;
        }
      }
    } catch (err) {
      errors.push(extractErrorMessage(err));
    }
  };

  if (options.includeStage2 !== false) {
    await resumeCollection('shelves', (id) => deleteShelfSafely(backend, uid, id, options));
    await resumeCollection('library_meta', (id) => deleteLibraryMetaSafely(backend, uid, id, options));
    await resumeCollection('preferences', (id) => deletePreferenceSafely(backend, uid, id, options));
    await resumeCollection('advisor_sessions', (id) =>
      deleteAdvisorSessionSafely(backend, uid, id, options)
    );
  }

  return {
    ok: errors.length === 0,
    resumedParents,
    userAccountResumed,
    pendingAuthDeletion,
    deletedChildren,
    pagesCommitted,
    errors,
  };
}
