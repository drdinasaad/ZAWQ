import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { SharedLibraryProfile, ProductStatus } from '../types';
import { CustomShelf } from './store';

const STORAGE_PREFIX = 'zawq_shared_lib_';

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
        coverImage: '/src/assets/images/hero_skincare_bottles_stone_1792766346523.jpg',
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
        coverImage: '/src/assets/images/moisturizer_cream_jar_1792766388410.jpg',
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

/**
 * Publishes or updates the user's shared library in Firestore and local storage
 */
export async function publishSharedLibrary(profile: SharedLibraryProfile): Promise<boolean> {
  const cleanUsername = normalizeUsername(profile.username);
  if (!cleanUsername) return false;

  // Explicitly construct public-only payload; private notes, logs, owned items, and Taste DNA never leave local storage
  const publicRanks: Record<string, ProductStatus> = {};
  for (const [productId, status] of Object.entries(profile.ranks || {})) {
    if (!status || status === 'unranked') continue;
    if (status === 'wishlist' && !profile.shareWishlist) continue;
    publicRanks[productId] = status;
  }

  const publicShelves: CustomShelf[] = profile.shareShelves
    ? (profile.shelves || []).map((shelf) => ({
        id: String(shelf.id),
        name: String(shelf.name),
        description: shelf.description ? String(shelf.description) : '',
        coverImage: String(shelf.coverImage || ''),
        productIds: Array.isArray(shelf.productIds) ? [...shelf.productIds] : [],
        createdAt: String(shelf.createdAt || ''),
      }))
    : [];

  const payload: SharedLibraryProfile = {
    username: cleanUsername,
    displayName: profile.displayName || cleanUsername,
    bio: profile.bio || '',
    avatarUrl: profile.avatarUrl || '',
    isPublic: Boolean(profile.isPublic),
    shareWishlist: Boolean(profile.shareWishlist),
    shareShelves: Boolean(profile.shareShelves),
    ranks: publicRanks,
    shelves: publicShelves,
    updatedAt: new Date().toISOString(),
    ecoPoints: typeof profile.ecoPoints === 'number' ? profile.ecoPoints : 0,
  };

  // 1. Persist to local storage cache immediately
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${cleanUsername}`, JSON.stringify(payload));
  } catch (err) {
    console.warn('LocalStorage save note for shared library:', err);
  }

  // 2. Persist to Firestore shared_libraries collection
  try {
    await setDoc(doc(db, 'shared_libraries', cleanUsername), payload, { merge: true });
    return true;
  } catch (dbErr) {
    console.warn('Firestore shared_libraries save note (using local cache):', dbErr);
    return true;
  }
}

/**
 * Fetches a shared library by username, checking Firestore first, then local cache and curated libraries
 */
export async function fetchSharedLibrary(username: string): Promise<SharedLibraryProfile | null> {
  const cleanUsername = normalizeUsername(username);
  if (!cleanUsername) return null;

  // 1. Try fetching from Firestore
  try {
    const docRef = doc(db, 'shared_libraries', cleanUsername);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as SharedLibraryProfile;
      // Update local cache
      try {
        localStorage.setItem(`${STORAGE_PREFIX}${cleanUsername}`, JSON.stringify(data));
      } catch {}
      return data;
    }
  } catch (err) {
    console.warn(`Firestore fetch note for @${cleanUsername}:`, err);
  }

  // 2. Try fetching from local storage cache
  try {
    const local = localStorage.getItem(`${STORAGE_PREFIX}${cleanUsername}`);
    if (local) {
      return JSON.parse(local) as SharedLibraryProfile;
    }
  } catch {}

  // 3. Fallback to curated mock profiles
  if (CURATED_SHARED_LIBRARIES[cleanUsername]) {
    return CURATED_SHARED_LIBRARIES[cleanUsername];
  }

  return null;
}

/**
 * Updates library privacy status (public vs private) and options
 */
export async function updateLibraryPrivacy(
  username: string,
  isPublic: boolean,
  options?: { shareWishlist?: boolean; shareShelves?: boolean }
): Promise<void> {
  const cleanUsername = normalizeUsername(username);
  if (!cleanUsername) return;

  const existing = await fetchSharedLibrary(cleanUsername);
  if (existing) {
    const updated: SharedLibraryProfile = {
      ...existing,
      isPublic,
      shareWishlist: options?.shareWishlist !== undefined ? options.shareWishlist : existing.shareWishlist,
      shareShelves: options?.shareShelves !== undefined ? options.shareShelves : existing.shareShelves,
      updatedAt: new Date().toISOString(),
    };
    await publishSharedLibrary(updated);
  }
}
