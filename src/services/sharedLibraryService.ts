import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth } from './firebase';
import { SharedLibraryProfile, ProductStatus } from '../types';
import { CustomShelf } from './store';
import {
  StorageLike,
  getActiveStorageScope,
  getDefaultStorage,
  getScopedSharedLibKey,
  resolveUserScope,
} from './userStorage';
import {
  deduplicateProductIdsCanonical,
  findProductByIdOrAlias,
  normalizeSharedLibraryProfile,
  resolveCanonicalProductId,
} from './productIdentity';
import { Product } from '../types';
import { sanitizeImageUrl } from './catalogSanitizer';

// Seeded authentic Egyptian beauty libraries for immediate demo testing and fallback
const CURATED_SHARED_LIBRARIES: Record<string, SharedLibraryProfile> = {
  dina: {
    username: 'dina',
    displayName: 'Dina Ahmed (دينا أحمد)',
    bio: 'صيدلانية ومهتمة بالتركيبات العلاجية للبشرة المعرضة للحبوب في مناخ القاهرة.',
    avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=240&q=80',
    isPublic: true,
    shareWishlist: true,
    shareShelves: true,
    ranks: {
      'lrp-effaclar': 'favorite',
      'ordinary-niacinamide': 'favorite',
      'boj-glow-serum': 'recommend',
      'cosrx-snail-96': 'recommend',
      'cerave-hydrating-serum': 'maybe',
      'skinceuticals-ce-ferulic': 'wishlist',
    },
    shelves: [
      {
        id: 'shelf-cairo-summer',
        name: 'روتين الصيف بالقاهرة (Anti-Sebum)',
        description: 'تركيبات خفيفة لا تسد المسام ومقاومة للرطوبة ودرجات الحرارة العالية.',
        coverImage: '/assets/images/hero_skincare_bottles_stone_1792766346523.jpg',
        productIds: ['lrp-effaclar', 'ordinary-niacinamide', 'boj-glow-serum'],
        createdAt: 'May 2026',
      },
    ],
    updatedAt: new Date().toISOString(),
    ecoPoints: 340,
  },
  sarah_a: {
    username: 'sarah_a',
    displayName: 'Sarah A. (سارة أحمد)',
    bio: 'Clean beauty enthusiast curating gentle, barrier-safe skincare staples without guesswork.',
    avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=240&q=80',
    isPublic: true,
    shareWishlist: true,
    shareShelves: true,
    ranks: {
      'ordinary-niacinamide': 'favorite',
      'cosrx-snail-96': 'favorite',
      'lrp-cicaplast-baume': 'recommend',
      'boj-glow-serum': 'recommend',
      'ordinary-hyaluronic': 'maybe',
      'skinceuticals-ce-ferulic': 'wishlist',
    },
    shelves: [
      {
        id: 'shelf-barrier-repair',
        name: 'ترميم حاجز البشرة (Barrier First)',
        description: 'مستحضرات السيكا والحلزون والسيراميد لإعادة بناء الحاجز الدهني المتضرر.',
        coverImage: '',
        productIds: ['cosrx-snail-96', 'lrp-cicaplast-baume'],
        createdAt: 'May 2026',
      },
    ],
    updatedAt: new Date().toISOString(),
    ecoPoints: 120,
  },
  dr_yasmine: {
    username: 'dr_yasmine',
    displayName: 'Dr. Yasmine El-Shamy (د. ياسمين الشامي)',
    bio: 'Dermatologist in Giza · Science-backed skincare assessments and clinical tolerance tiers.',
    avatarUrl: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=240&q=80',
    isPublic: true,
    shareWishlist: true,
    shareShelves: true,
    ranks: {
      'skinceuticals-ce-ferulic': 'favorite',
      'lrp-cicaplast-baume': 'favorite',
      'lrp-effaclar': 'recommend',
      'ordinary-hyaluronic': 'recommend',
      'cosrx-snail-96': 'maybe',
    },
    shelves: [],
    updatedAt: new Date().toISOString(),
    ecoPoints: 500,
  },
};

export type SharedLibraryErrorCode =
  | 'unauthenticated'
  | 'email_unverified'
  | 'invalid_username'
  | 'owner_mismatch'
  | 'not_owner'
  | 'ranks_limit_exceeded'
  | 'not_published'
  | 'firestore_error';

export interface PublishSharedLibraryResult {
  ok: boolean;
  errorCode?: SharedLibraryErrorCode;
  error?: string;
}

export interface FetchSharedLibraryDetailedResult {
  profile: SharedLibraryProfile | null;
  accessDenied: boolean;
}

export interface SharedLibraryDeps {
  getCurrentUser: () => { uid: string; emailVerified: boolean } | null;
  getDoc: (username: string) => Promise<{ exists: boolean; data?: Record<string, unknown> }>;
  setDoc: (username: string, data: Record<string, unknown>) => Promise<void>;
  storage?: StorageLike | null;
  createTimestamp?: () => unknown;
}

function getFirebaseSharedLibraryDeps(): SharedLibraryDeps {
  return {
    getCurrentUser: () => {
      const user = auth.currentUser;
      if (!user) return null;
      return {
        uid: user.uid,
        emailVerified: Boolean(user.emailVerified),
      };
    },
    getDoc: async (cleanUsername: string) => {
      const snap = await getDoc(doc(db, 'shared_libraries', cleanUsername));
      return {
        exists: snap.exists(),
        data: snap.exists() ? (snap.data() as Record<string, unknown>) : undefined,
      };
    },
    setDoc: async (cleanUsername: string, payload: Record<string, unknown>) => {
      await setDoc(doc(db, 'shared_libraries', cleanUsername), payload, { merge: false });
    },
    storage: getDefaultStorage(),
    createTimestamp: () => serverTimestamp(),
  };
}

function extractErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  return 'unknown';
}

/**
 * Normalizes username string to safe, URL-friendly slug
 */
export function normalizeUsername(username: string): string {
  return username
    .toLowerCase()
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
}

/**
 * Generates the clean, branded short canonical URL for a user's library
 * Format: zawq.app/library/username
 */
export function getCanonicalLibraryUrl(username: string): string {
  const clean = normalizeUsername(username) || 'dina';
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/library/${clean}`;
  }
  return `https://zawq.app/library/${clean}`;
}

/**
 * Formats a clean display URL for sharing (e.g. zawq.app/library/dina)
 */
export function getDisplayLibraryUrl(username: string): string {
  const clean = normalizeUsername(username) || 'dina';
  return `zawq.app/library/${clean}`;
}

export const MAX_SHARED_LIBRARY_RANKS = 500;

export interface AutoPublishCheckParams {
  authLoading: boolean;
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  currentUid: string | null;
  profileOwnerUid: string | null | undefined;
  isLibraryPublic: boolean;
  username: string | undefined;
  activeScope: string;
  stateScope: string;
  dirtyScope: string | null;
}

/**
 * Strict eligibility check for background shared-library publication.
 * Blocks auto-publishing for guests, unverified users, mismatched UIDs,
 * stale scopes, legacy/unclaimed data, or non-mutated initial sessions.
 */
export function canAutoPublishSharedLibrary(params: AutoPublishCheckParams): boolean {
  if (params.authLoading || !params.isAuthenticated || !params.isEmailVerified) {
    return false;
  }
  if (!params.currentUid || params.profileOwnerUid !== params.currentUid) {
    return false;
  }
  if (!params.isLibraryPublic) {
    return false;
  }
  if (!normalizeUsername(params.username || '')) {
    return false;
  }
  if (params.activeScope !== `uid:${params.currentUid}`) {
    return false;
  }
  if (params.stateScope !== params.activeScope || params.dirtyScope !== params.activeScope) {
    return false;
  }
  return true;
}

/**
 * Publishes or updates the user's shared library with strict ownership,
 * email-verification, field-preservation, and 500-rank safeguards.
 * Fails safely without mutating local cache when validation or Firestore fails.
 */
export async function publishSharedLibraryWithDeps(
  profile: SharedLibraryProfile,
  deps: SharedLibraryDeps
): Promise<PublishSharedLibraryResult> {
  const currentUser = deps.getCurrentUser();
  if (!currentUser) {
    return {
      ok: false,
      errorCode: 'unauthenticated',
      error: 'You must be signed in to publish a shared library.',
    };
  }

  if (!currentUser.emailVerified) {
    return {
      ok: false,
      errorCode: 'email_unverified',
      error: 'Please verify your email address before publishing your shared library.',
    };
  }

  if (profile.ownerUid && profile.ownerUid !== currentUser.uid) {
    return {
      ok: false,
      errorCode: 'owner_mismatch',
      error: 'Cannot publish library data belonging to a different account.',
    };
  }

  const cleanUsername = normalizeUsername(profile.username);
  if (!cleanUsername) {
    return {
      ok: false,
      errorCode: 'invalid_username',
      error: 'Please choose a valid library handle before sharing.',
    };
  }

  // Construct public-only ranks; private notes, logs, owned items, and Taste DNA never leave local storage
  const publicRanks: Record<string, ProductStatus> = {};
  for (const [productId, status] of Object.entries(profile.ranks || {})) {
    if (!status || status === 'unranked') continue;
    if (status === 'wishlist' && !profile.shareWishlist) continue;
    publicRanks[productId] = status;
  }

  if (Object.keys(publicRanks).length > MAX_SHARED_LIBRARY_RANKS) {
    return {
      ok: false,
      errorCode: 'ranks_limit_exceeded',
      error: `Shared libraries support up to ${MAX_SHARED_LIBRARY_RANKS} ranked items. You currently have ${Object.keys(publicRanks).length}.`,
    };
  }

  const publicShelves: CustomShelf[] = profile.shareShelves
    ? (Array.isArray(profile.shelves) ? profile.shelves : [])
        .filter(
          (shelf): shelf is CustomShelf =>
            Boolean(shelf && typeof shelf === 'object' && !Array.isArray(shelf) && typeof shelf.id === 'string' && shelf.id.trim())
        )
        .slice(0, 25)
        .map((shelf) => ({
          id: shelf.id.trim().slice(0, 64),
          name: typeof shelf.name === 'string' && shelf.name.trim() ? shelf.name.slice(0, 80) : 'Shelf',
          description: typeof shelf.description === 'string' ? shelf.description.slice(0, 280) : '',
          coverImage: sanitizeImageUrl(typeof shelf.coverImage === 'string' ? shelf.coverImage : '').slice(0, 500),
          productIds: Array.isArray(shelf.productIds)
            ? shelf.productIds
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .slice(0, 100)
                .map((id) => id.trim().slice(0, 128))
            : [],
          createdAt: typeof shelf.createdAt === 'string' ? shelf.createdAt.slice(0, 64) : '',
        }))
    : [];

  // Verify existing shared_libraries/{username} ownership BEFORE updating and preserve existing fields
  let existingData: Record<string, unknown> | undefined;
  try {
    const existingSnap = await deps.getDoc(cleanUsername);
    if (existingSnap.exists) {
      existingData = existingSnap.data;
      const existingOwner = typeof existingData?.ownerUid === 'string' ? existingData.ownerUid : '';
      if (!existingOwner || existingOwner !== currentUser.uid) {
        return {
          ok: false,
          errorCode: 'not_owner',
          error: `Handle "@${cleanUsername}" is already owned by another account.`,
        };
      }
    }
  } catch (err) {
    const code = extractErrorCode(err);
    if (code === 'permission-denied') {
      return {
        ok: false,
        errorCode: 'not_owner',
        error: `Handle "@${cleanUsername}" belongs to another account and cannot be modified.`,
      };
    }
    return {
      ok: false,
      errorCode: 'firestore_error',
      error: 'Could not verify library handle ownership with Firestore. Please try again.',
    };
  }

  // Preserve avatarUrl, bio, displayName, and ecoPoints if caller passed empty fallbacks
  const incomingAvatar = typeof profile.avatarUrl === 'string' ? profile.avatarUrl.trim() : '';
  const existingAvatar = typeof existingData?.avatarUrl === 'string' ? existingData.avatarUrl.trim() : '';
  const resolvedAvatar = (incomingAvatar || existingAvatar).slice(0, 500);

  const incomingDisplayName = typeof profile.displayName === 'string' ? profile.displayName.trim() : '';
  const existingDisplayName = typeof existingData?.displayName === 'string' ? existingData.displayName.trim() : '';
  const resolvedDisplayName = (incomingDisplayName || existingDisplayName || cleanUsername).slice(0, 80);

  const incomingBio = typeof profile.bio === 'string' ? profile.bio.trim() : undefined;
  const existingBio = typeof existingData?.bio === 'string' ? existingData.bio.trim() : '';
  const resolvedBio = (
    incomingBio !== undefined && incomingBio.length > 0
      ? incomingBio
      : existingData
      ? existingBio
      : incomingBio || ''
  ).slice(0, 280);

  const resolvedEcoPoints =
    typeof profile.ecoPoints === 'number' && Number.isFinite(profile.ecoPoints) && profile.ecoPoints > 0
      ? profile.ecoPoints
      : typeof existingData?.ecoPoints === 'number' && Number.isFinite(existingData.ecoPoints)
      ? Math.max(0, existingData.ecoPoints)
      : 0;

  const basePayload = {
    ownerUid: currentUser.uid,
    username: cleanUsername,
    displayName: resolvedDisplayName,
    bio: resolvedBio,
    avatarUrl: resolvedAvatar,
    isPublic: Boolean(profile.isPublic),
    shareWishlist: Boolean(profile.shareWishlist),
    shareShelves: Boolean(profile.shareShelves),
    ranks: publicRanks,
    shelves: publicShelves,
    ecoPoints: resolvedEcoPoints,
  };

  // Persist to Firestore FIRST; never treat failed writes as locally published
  try {
    await deps.setDoc(cleanUsername, {
      ...basePayload,
      updatedAt: deps.createTimestamp ? deps.createTimestamp() : serverTimestamp(),
    });
  } catch (dbErr) {
    const code = extractErrorCode(dbErr);
    if (code === 'permission-denied') {
      return {
        ok: false,
        errorCode: 'not_owner',
        error: 'Firestore rejected publishing this library (check email verification and handle ownership).',
      };
    }
    return {
      ok: false,
      errorCode: 'firestore_error',
      error: 'Could not save shared library to Firestore. Your changes were not published.',
    };
  }

  // Only update UID-scoped local cache after Firestore write succeeds
  const storage = deps.storage !== undefined ? deps.storage : getDefaultStorage();
  if (storage) {
    const scope = resolveUserScope(currentUser.uid);
    const localPayload: SharedLibraryProfile = {
      ...basePayload,
      updatedAt: new Date().toISOString(),
    };
    try {
      storage.setItem(getScopedSharedLibKey(scope, cleanUsername), JSON.stringify(localPayload));
    } catch {
      // Non-fatal cache write failure after authoritative Firestore commit
    }
  }

  return { ok: true };
}

export async function publishSharedLibrary(
  profile: SharedLibraryProfile
): Promise<PublishSharedLibraryResult> {
  return publishSharedLibraryWithDeps(profile, getFirebaseSharedLibraryDeps());
}

/**
 * Fetches a shared library by username with detailed privacy status and UID-safe caching.
 */
export async function fetchSharedLibraryDetailedWithDeps(
  username: string,
  deps: Pick<SharedLibraryDeps, 'getCurrentUser' | 'getDoc' | 'storage'>
): Promise<FetchSharedLibraryDetailedResult> {
  const cleanUsername = normalizeUsername(username);
  if (!cleanUsername) return { profile: null, accessDenied: false };

  const currentUser = deps.getCurrentUser();
  const scope = resolveUserScope(currentUser?.uid ?? null);
  const storage = deps.storage !== undefined ? deps.storage : getDefaultStorage();

  // 1. Try fetching from Firestore first
  try {
    const snap = await deps.getDoc(cleanUsername);
    if (snap.exists && snap.data) {
      const raw = snap.data;
      const rawUpdated = raw.updatedAt as { toDate?: () => Date } | string | undefined;
      const normalizedUpdatedAt =
        rawUpdated && typeof rawUpdated === 'object' && typeof rawUpdated.toDate === 'function'
          ? rawUpdated.toDate().toISOString()
          : typeof rawUpdated === 'string'
          ? rawUpdated
          : new Date().toISOString();
      const data: SharedLibraryProfile = {
        ...(typeof raw.ownerUid === 'string' ? { ownerUid: raw.ownerUid } : {}),
        username: typeof raw.username === 'string' ? raw.username : cleanUsername,
        displayName:
          typeof raw.displayName === 'string' && raw.displayName.trim() ? raw.displayName : cleanUsername,
        bio: typeof raw.bio === 'string' ? raw.bio : '',
        avatarUrl: sanitizeImageUrl(typeof raw.avatarUrl === 'string' ? raw.avatarUrl : ''),
        isPublic: raw.isPublic === true,
        shareWishlist: Boolean(raw.shareWishlist),
        shareShelves: Boolean(raw.shareShelves),
        ranks:
          raw.ranks && typeof raw.ranks === 'object' && !Array.isArray(raw.ranks)
            ? (raw.ranks as Record<string, ProductStatus>)
            : {},
        ...(Array.isArray(raw.shelves) ? { shelves: raw.shelves as CustomShelf[] } : {}),
        ...(typeof raw.ecoPoints === 'number' && Number.isFinite(raw.ecoPoints)
          ? { ecoPoints: Math.max(0, raw.ecoPoints) }
          : {}),
        updatedAt: normalizedUpdatedAt,
      };
      const normalizedData = normalizeSharedLibraryProfile(data);
      // Only cache if public OR owned by the current authenticated user
      if (storage && (normalizedData.isPublic === true || (currentUser?.uid && normalizedData.ownerUid === currentUser.uid))) {
        try {
          storage.setItem(getScopedSharedLibKey(scope, cleanUsername), JSON.stringify(normalizedData));
        } catch {
          // Ignore cache write errors
        }
      }
      return { profile: normalizedData, accessDenied: false };
    }
  } catch (err) {
    const code = extractErrorCode(err);
    if (code === 'permission-denied') {
      // Never leak another owner's cached or curated private profile on permission-denied
      return { profile: null, accessDenied: true };
    }
    console.warn(`Firestore fetch note for @${cleanUsername}:`, err);
  }

  // 2. Try UID-scoped cache only if public or strictly owned by currentUid
  if (storage) {
    try {
      const local = storage.getItem(getScopedSharedLibKey(scope, cleanUsername));
      if (local) {
        const parsed = JSON.parse(local) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const normalizedCached = normalizeSharedLibraryProfile(parsed as SharedLibraryProfile);
          if (
            normalizedCached.isPublic === true ||
            (currentUser?.uid && normalizedCached.ownerUid === currentUser.uid)
          ) {
            return { profile: normalizedCached, accessDenied: false };
          }
        }
      }
    } catch {
      // Ignore corrupt cache
    }
  }

  // 3. Fallback to curated demo profiles
  if (CURATED_SHARED_LIBRARIES[cleanUsername]) {
    return {
      profile: normalizeSharedLibraryProfile(CURATED_SHARED_LIBRARIES[cleanUsername]),
      accessDenied: false,
    };
  }

  return { profile: null, accessDenied: false };
}

/**
 * Resolves ranked & shelved product references on a shared library profile against any catalog
 * (legacy seed, canonical 109, or combined), deduplicating clean canonical entries while keeping conflicts explicit.
 */
export function resolveSharedLibraryProducts(
  profile: SharedLibraryProfile,
  allProducts: readonly Product[]
): {
  rankedByProduct: Array<{ productId: string; status: ProductStatus; product: Product }>;
  resolvedShelves: Array<{
    id: string;
    name: string;
    description: string;
    coverImage: string;
    createdAt: string;
    products: Product[];
  }>;
} {
  const normalized = normalizeSharedLibraryProfile(profile);
  const rankedByProduct: Array<{ productId: string; status: ProductStatus; product: Product }> = [];
  const seenResolved = new Set<string>();

  for (const [productId, status] of Object.entries(normalized.ranks || {})) {
    if (!status || status === 'unranked') continue;
    const product = findProductByIdOrAlias(allProducts, productId);
    if (!product) continue;
    const canonical = resolveCanonicalProductId(productId);
    // Deduplicate only identical canonical status; keep distinct conflicting status entries if both exist
    const dedupeKey = `${canonical}::${status}`;
    if (seenResolved.has(dedupeKey)) continue;
    seenResolved.add(dedupeKey);
    rankedByProduct.push({ productId, status, product });
  }

  const resolvedShelves = (normalized.shelves || []).map((shelf) => {
    const uniqueIds = deduplicateProductIdsCanonical(shelf.productIds || []);
    const products = uniqueIds
      .map((id) => findProductByIdOrAlias(allProducts, id))
      .filter((p): p is Product => Boolean(p));
    return {
      id: shelf.id,
      name: shelf.name,
      description: shelf.description,
      coverImage: shelf.coverImage,
      createdAt: shelf.createdAt,
      products,
    };
  });

  return { rankedByProduct, resolvedShelves };
}

export async function fetchSharedLibraryDetailed(
  username: string
): Promise<FetchSharedLibraryDetailedResult> {
  return fetchSharedLibraryDetailedWithDeps(username, getFirebaseSharedLibraryDeps());
}

export async function fetchSharedLibrary(username: string): Promise<SharedLibraryProfile | null> {
  const res = await fetchSharedLibraryDetailed(username);
  return res.profile;
}

/**
 * Updates library privacy status (public vs private) ONLY from verified Firestore doc owned by current user.
 * Never falls back to cached/curated mock data.
 */
export async function updateLibraryPrivacyWithDeps(
  username: string,
  isPublic: boolean,
  options: { shareWishlist?: boolean; shareShelves?: boolean } | undefined,
  deps: SharedLibraryDeps
): Promise<PublishSharedLibraryResult> {
  const currentUser = deps.getCurrentUser();
  if (!currentUser) {
    return {
      ok: false,
      errorCode: 'unauthenticated',
      error: 'Authentication required to update library privacy.',
    };
  }
  if (!currentUser.emailVerified) {
    return {
      ok: false,
      errorCode: 'email_unverified',
      error: 'Please verify your email address before updating shared library privacy.',
    };
  }

  const cleanUsername = normalizeUsername(username);
  if (!cleanUsername) {
    return {
      ok: false,
      errorCode: 'invalid_username',
      error: 'Invalid library handle.',
    };
  }

  let existingSnap: { exists: boolean; data?: Record<string, unknown> };
  try {
    existingSnap = await deps.getDoc(cleanUsername);
  } catch (err) {
    const code = extractErrorCode(err);
    return {
      ok: false,
      errorCode: code === 'permission-denied' ? 'not_owner' : 'firestore_error',
      error:
        code === 'permission-denied'
          ? 'You do not own this shared library handle.'
          : 'Could not load existing shared library from Firestore.',
    };
  }

  if (!existingSnap.exists || !existingSnap.data) {
    return {
      ok: false,
      errorCode: 'not_published',
      error: 'No published shared library exists yet for this handle.',
    };
  }

  const existing = existingSnap.data as unknown as SharedLibraryProfile;
  if (!existing.ownerUid || existing.ownerUid !== currentUser.uid) {
    return {
      ok: false,
      errorCode: 'not_owner',
      error: 'You can only modify a shared library owned by your account.',
    };
  }

  return publishSharedLibraryWithDeps(
    {
      ...existing,
      ownerUid: currentUser.uid,
      username: cleanUsername,
      isPublic,
      shareWishlist: options?.shareWishlist !== undefined ? options.shareWishlist : Boolean(existing.shareWishlist),
      shareShelves: options?.shareShelves !== undefined ? options.shareShelves : Boolean(existing.shareShelves),
      updatedAt: new Date().toISOString(),
    },
    deps
  );
}

export async function updateLibraryPrivacy(
  username: string,
  isPublic: boolean,
  options?: { shareWishlist?: boolean; shareShelves?: boolean }
): Promise<PublishSharedLibraryResult> {
  return updateLibraryPrivacyWithDeps(username, isPublic, options, getFirebaseSharedLibraryDeps());
}

export function clearScopedSharedLibCacheForActiveScope(): void {
  const storage = getDefaultStorage();
  if (!storage) return;
  const scope = getActiveStorageScope();
  try {
    const prefix = getScopedSharedLibKey(scope, '');
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      const toRemove: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k && k.startsWith(prefix)) toRemove.push(k);
      }
      toRemove.forEach((k) => storage.removeItem(k));
    }
  } catch {
    // Ignore
  }
}
