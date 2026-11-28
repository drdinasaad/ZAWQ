import { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { hasPendingAuthDeletionMarker } from './firestoreDeletionService';

export interface FirestoreUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  emailVerified: boolean;
  username: string;
  bio: string;
  isLibraryPublic: boolean;
  shareWishlist: boolean;
  shareShelves: boolean;
  deletingAt?: Timestamp | string;
  createdAt: Timestamp | string;
  updatedAt: Timestamp | string;
}

export interface ProfileSyncResult {
  profile: FirestoreUserProfile;
  syncedToFirestore: boolean;
  syncErrorCode?: string;
}

export function normalizeProfileSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
}

export function formatJoinedDate(createdAt: unknown, creationTime?: string): string {
  try {
    let date: Date | null = null;
    if (createdAt && typeof (createdAt as Timestamp).toDate === 'function') {
      date = (createdAt as Timestamp).toDate();
    } else if (typeof createdAt === 'string' && createdAt) {
      const parsed = new Date(createdAt);
      if (!Number.isNaN(parsed.getTime())) date = parsed;
    } else if (creationTime) {
      const parsed = new Date(creationTime);
      if (!Number.isNaN(parsed.getTime())) date = parsed;
    }
    if (!date) return '';
    return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  } catch {
    return '';
  }
}

function buildFallbackProfile(firebaseUser: User): FirestoreUserProfile {
  const nowIso = new Date().toISOString();
  return {
    uid: firebaseUser.uid,
    displayName: firebaseUser.displayName?.trim() || 'Zawq Member',
    email: firebaseUser.email || '',
    photoURL: firebaseUser.photoURL || '',
    emailVerified: Boolean(firebaseUser.emailVerified),
    username: '',
    bio: '',
    isLibraryPublic: false,
    shareWishlist: false,
    shareShelves: false,
    createdAt: firebaseUser.metadata?.creationTime || nowIso,
    updatedAt: nowIso,
  };
}

function extractFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  return 'unknown';
}

export async function syncUserProfileOnAuth(firebaseUser: User): Promise<ProfileSyncResult> {
  const userDocRef = doc(db, 'users', firebaseUser.uid);
  const tombstoneRef = doc(db, 'account_deletions', firebaseUser.uid);
  const path = `users/${firebaseUser.uid}`;

  try {
    const tombstoneSnap = await getDoc(tombstoneRef);
    if (tombstoneSnap.exists()) {
      const tombstone = tombstoneSnap.data() as { status?: string };
      return {
        profile: buildFallbackProfile(firebaseUser),
        syncedToFirestore: false,
        syncErrorCode:
          tombstone?.status === 'cleanup_pending' ? 'deleting' : 'pending-auth-deletion',
      };
    }

    const snap = await getDoc(userDocRef);

    if (!snap.exists()) {
      if (hasPendingAuthDeletionMarker(firebaseUser.uid)) {
        return {
          profile: buildFallbackProfile(firebaseUser),
          syncedToFirestore: false,
          syncErrorCode: 'pending-auth-deletion',
        };
      }
      const displayName = (firebaseUser.displayName || '').trim() || 'Zawq Member';
      const newDocPayload = {
        uid: firebaseUser.uid,
        displayName: displayName.slice(0, 80),
        email: (firebaseUser.email || '').slice(0, 160),
        photoURL: (firebaseUser.photoURL || '').slice(0, 500),
        emailVerified: Boolean(firebaseUser.emailVerified),
        username: '',
        bio: '',
        isLibraryPublic: false,
        shareWishlist: false,
        shareShelves: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(userDocRef, newDocPayload);

      const createdSnap = await getDoc(userDocRef);
      const data = createdSnap.exists() ? createdSnap.data() : newDocPayload;
      return {
        profile: {
          ...buildFallbackProfile(firebaseUser),
          ...(data as Partial<FirestoreUserProfile>),
          uid: firebaseUser.uid,
        },
        syncedToFirestore: true,
      };
    }

    const existing = snap.data() as Partial<FirestoreUserProfile>;
    if ('deletingAt' in existing && existing.deletingAt != null) {
      return {
        profile: {
          ...buildFallbackProfile(firebaseUser),
          ...existing,
          uid: firebaseUser.uid,
        },
        syncedToFirestore: false,
        syncErrorCode: 'deleting',
      };
    }

    const updates: Record<string, unknown> = {
      emailVerified: Boolean(firebaseUser.emailVerified),
      updatedAt: serverTimestamp(),
    };

    if (firebaseUser.email && firebaseUser.email !== existing.email) {
      updates.email = firebaseUser.email.slice(0, 160);
    }
    if (!existing.displayName && firebaseUser.displayName) {
      updates.displayName = firebaseUser.displayName.trim().slice(0, 80);
    }
    if (!existing.photoURL && firebaseUser.photoURL) {
      updates.photoURL = firebaseUser.photoURL.slice(0, 500);
    }

    await updateDoc(userDocRef, updates);

    return {
      profile: {
        ...buildFallbackProfile(firebaseUser),
        ...existing,
        emailVerified: Boolean(firebaseUser.emailVerified),
        email: firebaseUser.email || existing.email || '',
        displayName: existing.displayName || firebaseUser.displayName || 'Zawq Member',
        photoURL: existing.photoURL || firebaseUser.photoURL || '',
        uid: firebaseUser.uid,
      },
      syncedToFirestore: true,
    };
  } catch (err) {
    const code = extractFirebaseErrorCode(err);
    console.warn(`User profile Firestore sync skipped (${path}):`, code, err);
    return {
      profile: buildFallbackProfile(firebaseUser),
      syncedToFirestore: false,
      syncErrorCode: code,
    };
  }
}

export async function updateUserProfileInFirestore(
  uid: string,
  updates: Partial<
    Pick<
      FirestoreUserProfile,
      'displayName' | 'bio' | 'username' | 'photoURL' | 'isLibraryPublic' | 'shareWishlist' | 'shareShelves'
    >
  >
): Promise<{ synced: boolean; errorCode?: string }> {
  const path = `users/${uid}`;
  const sanitized: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.displayName === 'string') {
    sanitized.displayName = updates.displayName.trim().slice(0, 80);
  }
  if (typeof updates.bio === 'string') {
    sanitized.bio = updates.bio.trim().slice(0, 280);
  }
  if (typeof updates.username === 'string') {
    sanitized.username = normalizeProfileSlug(updates.username);
  }
  if (typeof updates.photoURL === 'string') {
    sanitized.photoURL = updates.photoURL.trim().slice(0, 500);
  }
  if (typeof updates.isLibraryPublic === 'boolean') {
    sanitized.isLibraryPublic = updates.isLibraryPublic;
  }
  if (typeof updates.shareWishlist === 'boolean') {
    sanitized.shareWishlist = updates.shareWishlist;
  }
  if (typeof updates.shareShelves === 'boolean') {
    sanitized.shareShelves = updates.shareShelves;
  }

  try {
    await updateDoc(doc(db, 'users', uid), sanitized);
    return { synced: true };
  } catch (err) {
    const code = extractFirebaseErrorCode(err);
    if (code === 'permission-denied') {
      console.warn(`Firestore rules pending deployment for ${path}; profile update kept in session state.`);
      return { synced: false, errorCode: code };
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
