import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, normalizeFirestoreProductId } from './firebase';
import { deletePreferenceSafely } from './firestoreDeletionService';
import { resolveCanonicalProductId } from './productIdentity';
import { MAX_BUDGET_EGP, MIN_BUDGET_EGP, validateBudgetMaxEgp } from '../shared/budgetValidation';
import {
  DEFAULT_TASTE_DNA,
  TasteDNAProfile,
  TasteInteractionLog,
} from './tasteDnaService';

const ALLOWED_INTERESTS = new Set(['Skincare', 'Fragrance', 'Haircare', 'Makeup', 'Body']);
const ALLOWED_SKIN_TYPES = new Set<TasteDNAProfile['skinType']>([
  'All',
  'Oily',
  'Dry',
  'Combination',
  'Sensitive',
  'Normal',
]);
const ALLOWED_CONCERNS = new Set([
  'hydration',
  'barrier_repair',
  'acne',
  'pigmentation',
  'oil_control',
  'sun_protection',
  'scalp_care',
]);
const ALLOWED_FRAGRANCE_PREFS = new Set([
  'floral',
  'oud_woody',
  'fresh_citrus',
  'gourmand_vanilla',
  'musky_amber',
  'fragrance_free',
]);
const ALLOWED_TEXTURE_PREFS = new Set([
  'gel_water',
  'lightweight_serum',
  'rich_cream',
  'mist_spray',
]);
const ALLOWED_AVOID_INGREDIENTS = new Set([
  'Fragrance',
  'Alcohol',
  'Essential Oil',
  'Retinol',
  'Glycolic',
  'Sulfate',
]);
const ALLOWED_ACTIONS = new Set<TasteInteractionLog['action']>([
  'favorite',
  'recommend',
  'maybe',
  'skip',
  'wishlist',
  'owned',
  'view',
  'dismiss_daily',
]);

function isValidFirestoreId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id.trim());
}

function canSyncForUid(uid: string): boolean {
  const cleanUid = (uid || '').trim();
  const user = auth.currentUser;
  return Boolean(cleanUid && user && !user.isAnonymous && user.uid === cleanUid && isValidFirestoreId(cleanUid));
}

function stableShortHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Generates a deterministic Firestore-safe document ID `[a-zA-Z0-9_-]{1,128}`
 * that preserves uniqueness even when brand names or keys contain punctuation/spaces/Unicode.
 */
export function toValidTasteSubId(prefix: string, rawKey: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'item';
  const normalized = rawKey.trim().toLowerCase();
  const slug = normalized
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  const hash = stableShortHash(normalized);
  const id = slug ? `${cleanPrefix}_${slug}_${hash}` : `${cleanPrefix}_${hash}`;
  return id.slice(0, 128);
}

function clampWeight(val: number): number {
  return Math.max(-15, Math.min(25, val));
}

export interface SanitizedTasteDnaFields {
  interests: string[];
  skinType: TasteDNAProfile['skinType'];
  skinConcerns: string[];
  fragrancePrefs: string[];
  texturePrefs: string[];
  budgetMaxEgp: number | null;
  avoidIngredients: string[];
  onboardingCompleted: boolean;
  onboardingDismissed: boolean;
}

/**
 * Normalizes a TasteDNAProfile strictly to match `isValidTasteDnaDoc` in `firestore.rules`.
 */
export function sanitizeTasteDnaForRules(profile: TasteDNAProfile): SanitizedTasteDnaFields {
  const mappedInterests: string[] = [];
  for (const raw of Array.isArray(profile.interests) ? profile.interests : []) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    const mapped = trimmed === 'Bodycare' ? 'Body' : trimmed;
    if (ALLOWED_INTERESTS.has(mapped) && !mappedInterests.includes(mapped)) {
      mappedInterests.push(mapped);
    }
    if (mappedInterests.length >= 5) break;
  }

  const skinType = ALLOWED_SKIN_TYPES.has(profile.skinType) ? profile.skinType : 'All';

  const skinConcerns = Array.from(
    new Set(
      (Array.isArray(profile.skinConcerns) ? profile.skinConcerns : [])
        .filter((c): c is string => typeof c === 'string' && ALLOWED_CONCERNS.has(c.trim()))
        .map((c) => c.trim())
    )
  ).slice(0, 7);

  const fragrancePrefs = Array.from(
    new Set(
      (Array.isArray(profile.fragrancePrefs) ? profile.fragrancePrefs : [])
        .filter((f): f is string => typeof f === 'string' && ALLOWED_FRAGRANCE_PREFS.has(f.trim()))
        .map((f) => f.trim())
    )
  ).slice(0, 6);

  const texturePrefs = Array.from(
    new Set(
      (Array.isArray(profile.texturePrefs) ? profile.texturePrefs : [])
        .filter((t): t is string => typeof t === 'string' && ALLOWED_TEXTURE_PREFS.has(t.trim()))
        .map((t) => t.trim())
    )
  ).slice(0, 4);

  const avoidIngredients = Array.from(
    new Set(
      (Array.isArray(profile.avoidIngredients) ? profile.avoidIngredients : [])
        .filter((a): a is string => typeof a === 'string' && ALLOWED_AVOID_INGREDIENTS.has(a.trim()))
        .map((a) => a.trim())
    )
  ).slice(0, 6);

  const budgetCheck = validateBudgetMaxEgp(profile.budgetMaxEgp);
  const budgetMaxEgp = budgetCheck.ok
    ? budgetCheck.value
    : typeof profile.budgetMaxEgp === 'number' && Number.isFinite(profile.budgetMaxEgp)
    ? Math.max(MIN_BUDGET_EGP, Math.min(MAX_BUDGET_EGP, profile.budgetMaxEgp))
    : null;

  return {
    interests: mappedInterests,
    skinType,
    skinConcerns,
    fragrancePrefs,
    texturePrefs,
    budgetMaxEgp,
    avoidIngredients,
    onboardingCompleted: Boolean(profile.onboardingCompleted),
    onboardingDismissed: Boolean(profile.onboardingDismissed),
  };
}

export function hasTastePersonalizationSignals(dna: TasteDNAProfile | null | undefined): boolean {
  if (!dna) return false;
  return Boolean(
    dna.onboardingCompleted ||
      dna.onboardingDismissed ||
      dna.skinType !== 'All' ||
      dna.interests.length > 0 ||
      dna.skinConcerns.length > 0 ||
      dna.fragrancePrefs.length > 0 ||
      dna.texturePrefs.length > 0 ||
      dna.favoriteBrands.length > 0 ||
      dna.avoidIngredients.length > 0 ||
      dna.dislikedTraits.length > 0 ||
      dna.budgetMaxEgp !== null ||
      dna.interactionSignals.history.length > 0 ||
      Object.keys(dna.interactionSignals.categoryWeights).length > 0 ||
      Object.keys(dna.interactionSignals.brandWeights).length > 0 ||
      Object.keys(dna.interactionSignals.ingredientWeights).length > 0
  );
}

export function mergeCloudAndLocalTasteDna(
  cloud: TasteDNAProfile | null,
  local: TasteDNAProfile
): TasteDNAProfile {
  if (!cloud) return local;
  const cloudHas = hasTastePersonalizationSignals(cloud);
  const localHas = hasTastePersonalizationSignals(local);

  if (!cloudHas && localHas) return local;
  if (cloudHas && !localHas) return cloud;

  const cloudMs = Date.parse(cloud.updatedAt || '') || 0;
  const localMs = Date.parse(local.updatedAt || '') || 0;
  const primary = cloudMs >= localMs ? cloud : local;
  const secondary = cloudMs >= localMs ? local : cloud;

  const mergedBrands = Array.from(
    new Set([...(primary.favoriteBrands || []), ...(secondary.favoriteBrands || [])])
  ).slice(0, 30);
  const mergedTraits = Array.from(
    new Set([...(primary.dislikedTraits || []), ...(secondary.dislikedTraits || [])])
  ).slice(0, 20);

  const historyMap = new Map<string, TasteInteractionLog>();
  for (const item of [
    ...(primary.interactionSignals?.history || []),
    ...(secondary.interactionSignals?.history || []),
  ]) {
    const key = `${item.productId}|${item.action}|${item.at}`;
    if (!historyMap.has(key)) {
      historyMap.set(key, item);
    }
  }
  const mergedHistory = Array.from(historyMap.values())
    .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
    .slice(0, 50);

  return {
    ...DEFAULT_TASTE_DNA,
    ...primary,
    favoriteBrands: mergedBrands,
    dislikedTraits: mergedTraits,
    interactionSignals: {
      categoryWeights: {
        ...(secondary.interactionSignals?.categoryWeights || {}),
        ...(primary.interactionSignals?.categoryWeights || {}),
      },
      brandWeights: {
        ...(secondary.interactionSignals?.brandWeights || {}),
        ...(primary.interactionSignals?.brandWeights || {}),
      },
      ingredientWeights: {
        ...(secondary.interactionSignals?.ingredientWeights || {}),
        ...(primary.interactionSignals?.ingredientWeights || {}),
      },
      history: mergedHistory,
    },
    updatedAt: primary.updatedAt || secondary.updatedAt || new Date().toISOString(),
  };
}

export async function fetchTasteDnaFromFirestore(uid: string): Promise<TasteDNAProfile | null> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !isValidFirestoreId(cleanUid)) return null;

  const prefRef = doc(db, 'users', cleanUid, 'preferences', 'taste_dna');
  const snap = await getDoc(prefRef);
  if (!snap.exists()) return null;

  const data = snap.data();
  if (data?.deletingAt !== undefined && data?.deletingAt !== null) return null;

  const [brandsRes, traitsRes, weightsRes, historyRes] = await Promise.allSettled([
    getDocs(collection(db, 'users', cleanUid, 'preferences', 'taste_dna', 'favorite_brands')),
    getDocs(collection(db, 'users', cleanUid, 'preferences', 'taste_dna', 'disliked_traits')),
    getDocs(collection(db, 'users', cleanUid, 'preferences', 'taste_dna', 'interaction_weights')),
    getDocs(collection(db, 'users', cleanUid, 'preferences', 'taste_dna', 'interaction_history')),
  ]);

  const favoriteBrands: string[] = [];
  if (brandsRes.status === 'fulfilled') {
    brandsRes.value.forEach((d) => {
      const name = d.data()?.brandName;
      if (typeof name === 'string' && name.trim()) {
        favoriteBrands.push(name.trim());
      }
    });
  }

  const dislikedTraits: string[] = [];
  if (traitsRes.status === 'fulfilled') {
    traitsRes.value.forEach((d) => {
      const label = d.data()?.label;
      if (typeof label === 'string' && label.trim()) {
        dislikedTraits.push(label.trim());
      }
    });
  }

  const categoryWeights: Record<string, number> = {};
  const brandWeights: Record<string, number> = {};
  const ingredientWeights: Record<string, number> = {};
  if (weightsRes.status === 'fulfilled') {
    weightsRes.value.forEach((d) => {
      const wData = d.data();
      const dim = wData?.dimension;
      const key = typeof wData?.key === 'string' ? wData.key.trim() : '';
      const weight = typeof wData?.weight === 'number' && Number.isFinite(wData.weight) ? clampWeight(wData.weight) : null;
      if (!key || weight === null) return;
      if (dim === 'category') categoryWeights[key] = weight;
      else if (dim === 'brand') brandWeights[key] = weight;
      else if (dim === 'ingredient') ingredientWeights[key] = weight;
    });
  }

  const history: TasteInteractionLog[] = [];
  if (historyRes.status === 'fulfilled') {
    historyRes.value.forEach((d) => {
      const hData = d.data();
      const productId = typeof hData?.productId === 'string' ? hData.productId.trim() : '';
      const action = hData?.action as TasteInteractionLog['action'];
      const at = typeof hData?.recordedAt === 'string' ? hData.recordedAt.trim() : '';
      if (productId && ALLOWED_ACTIONS.has(action) && at) {
        history.push({ productId, action, at });
      }
    });
  }
  history.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));

  const updatedAt = data?.updatedAt?.toDate
    ? data.updatedAt.toDate().toISOString()
    : typeof data?.updatedAt === 'string'
    ? data.updatedAt
    : new Date().toISOString();

  const sanitized = sanitizeTasteDnaForRules({
    ...DEFAULT_TASTE_DNA,
    interests: Array.isArray(data?.interests) ? data.interests : [],
    skinType: data?.skinType || 'All',
    skinConcerns: Array.isArray(data?.skinConcerns) ? data.skinConcerns : [],
    fragrancePrefs: Array.isArray(data?.fragrancePrefs) ? data.fragrancePrefs : [],
    texturePrefs: Array.isArray(data?.texturePrefs) ? data.texturePrefs : [],
    budgetMaxEgp: typeof data?.budgetMaxEgp === 'number' || data?.budgetMaxEgp === null ? data.budgetMaxEgp : null,
    avoidIngredients: Array.isArray(data?.avoidIngredients) ? data.avoidIngredients : [],
    onboardingCompleted: Boolean(data?.onboardingCompleted),
    onboardingDismissed: Boolean(data?.onboardingDismissed),
    favoriteBrands,
    dislikedTraits,
    interactionSignals: {
      categoryWeights,
      brandWeights,
      ingredientWeights,
      history: history.slice(0, 50),
    },
    updatedAt,
  });

  return {
    ...DEFAULT_TASTE_DNA,
    ...sanitized,
    favoriteBrands: Array.from(new Set(favoriteBrands)).slice(0, 30),
    dislikedTraits: Array.from(new Set(dislikedTraits)).slice(0, 20),
    interactionSignals: {
      categoryWeights,
      brandWeights,
      ingredientWeights,
      history: history.slice(0, 50),
    },
    updatedAt,
  };
}

export async function syncTasteDnaToFirestore(
  uid: string,
  profile: TasteDNAProfile
): Promise<{ ok: boolean; error?: string }> {
  if (!canSyncForUid(uid)) return { ok: false, error: 'auth-required' };
  const prefRef = doc(db, 'users', uid, 'preferences', 'taste_dna');

  try {
    const clean = sanitizeTasteDnaForRules(profile);
    const existing = await getDoc(prefRef);
    if (existing.exists()) {
      const existingData = existing.data();
      if (existingData?.deletingAt !== undefined && existingData?.deletingAt !== null) {
        return { ok: false, error: 'taste-dna-deleting' };
      }
      await updateDoc(prefRef, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(prefRef, {
        prefId: 'taste_dna',
        ...clean,
        updatedAt: serverTimestamp(),
      });
    }

    // Reconcile favorite_brands
    try {
      const brandsCol = collection(db, 'users', uid, 'preferences', 'taste_dna', 'favorite_brands');
      const existingBrandsSnap = await getDocs(brandsCol);
      const desiredBrands = new Map<string, string>();
      for (const rawBrand of (profile.favoriteBrands || []).slice(0, 30)) {
        const cleanBrand = typeof rawBrand === 'string' ? rawBrand.trim().slice(0, 120) : '';
        if (!cleanBrand) continue;
        desiredBrands.set(toValidTasteSubId('brand', cleanBrand), cleanBrand);
      }

      const existingIds = new Set<string>();
      const ops: Promise<unknown>[] = [];
      existingBrandsSnap.forEach((docSnap) => {
        existingIds.add(docSnap.id);
        if (!desiredBrands.has(docSnap.id)) {
          ops.push(deleteDoc(doc(brandsCol, docSnap.id)));
        }
      });
      for (const [brandId, brandName] of desiredBrands.entries()) {
        if (!existingIds.has(brandId)) {
          ops.push(
            setDoc(doc(brandsCol, brandId), {
              brandId,
              brandName,
              createdAt: serverTimestamp(),
            })
          );
        }
      }
      await Promise.allSettled(ops);
    } catch (err) {
      console.warn('Taste DNA favorite_brands sync note:', err);
    }

    // Reconcile disliked_traits
    try {
      const traitsCol = collection(db, 'users', uid, 'preferences', 'taste_dna', 'disliked_traits');
      const existingTraitsSnap = await getDocs(traitsCol);
      const desiredTraits = new Map<string, string>();
      for (const rawTrait of (profile.dislikedTraits || []).slice(0, 20)) {
        const cleanTrait = typeof rawTrait === 'string' ? rawTrait.trim().slice(0, 80) : '';
        if (!cleanTrait) continue;
        desiredTraits.set(toValidTasteSubId('trait', cleanTrait), cleanTrait);
      }

      const existingIds = new Set<string>();
      const ops: Promise<unknown>[] = [];
      existingTraitsSnap.forEach((docSnap) => {
        existingIds.add(docSnap.id);
        if (!desiredTraits.has(docSnap.id)) {
          ops.push(deleteDoc(doc(traitsCol, docSnap.id)));
        }
      });
      for (const [traitId, label] of desiredTraits.entries()) {
        if (!existingIds.has(traitId)) {
          ops.push(
            setDoc(doc(traitsCol, traitId), {
              id: traitId,
              label,
              createdAt: serverTimestamp(),
            })
          );
        }
      }
      await Promise.allSettled(ops);
    } catch (err) {
      console.warn('Taste DNA disliked_traits sync note:', err);
    }

    // Reconcile interaction_weights
    try {
      const weightsCol = collection(db, 'users', uid, 'preferences', 'taste_dna', 'interaction_weights');
      const existingWeightsSnap = await getDocs(weightsCol);
      const existingWeightMap = new Map<string, number>();
      existingWeightsSnap.forEach((d) => {
        const w = d.data()?.weight;
        if (typeof w === 'number') existingWeightMap.set(d.id, w);
      });

      const dimensions: Array<['category' | 'brand' | 'ingredient', Record<string, number>]> = [
        ['category', profile.interactionSignals?.categoryWeights || {}],
        ['brand', profile.interactionSignals?.brandWeights || {}],
        ['ingredient', profile.interactionSignals?.ingredientWeights || {}],
      ];

      const ops: Promise<unknown>[] = [];
      for (const [dimension, weightMap] of dimensions) {
        for (const [rawKey, rawWeight] of Object.entries(weightMap)) {
          const cleanKey = rawKey.trim().slice(0, 120);
          if (!cleanKey || typeof rawWeight !== 'number' || !Number.isFinite(rawWeight)) continue;
          const weight = clampWeight(rawWeight);
          const weightId = toValidTasteSubId(`w_${dimension.slice(0, 3)}`, cleanKey);
          const prevWeight = existingWeightMap.get(weightId);
          if (prevWeight === undefined) {
            ops.push(
              setDoc(doc(weightsCol, weightId), {
                id: weightId,
                dimension,
                key: cleanKey,
                weight,
                updatedAt: serverTimestamp(),
              })
            );
          } else if (Math.abs(prevWeight - weight) > 0.001) {
            ops.push(
              updateDoc(doc(weightsCol, weightId), {
                weight,
                updatedAt: serverTimestamp(),
              })
            );
          }
        }
      }
      await Promise.allSettled(ops);
    } catch (err) {
      console.warn('Taste DNA interaction_weights sync note:', err);
    }

    // Reconcile interaction_history (append-only, up to 20 latest)
    try {
      const historyCol = collection(db, 'users', uid, 'preferences', 'taste_dna', 'interaction_history');
      const existingHistorySnap = await getDocs(historyCol);
      const existingIds = new Set<string>();
      existingHistorySnap.forEach((d) => existingIds.add(d.id));

      const ops: Promise<unknown>[] = [];
      for (const item of (profile.interactionSignals?.history || []).slice(0, 20)) {
        const cleanProductId = normalizeFirestoreProductId(resolveCanonicalProductId(item.productId));
        if (!cleanProductId || !isValidFirestoreId(cleanProductId)) continue;
        if (!ALLOWED_ACTIONS.has(item.action)) continue;
        const recordedAt = (item.at || '').trim().slice(0, 64);
        if (!recordedAt) continue;
        const eventId = toValidTasteSubId('evt', `${recordedAt}|${cleanProductId}|${item.action}`);
        if (!existingIds.has(eventId)) {
          existingIds.add(eventId);
          ops.push(
            setDoc(doc(historyCol, eventId), {
              id: eventId,
              productId: cleanProductId,
              action: item.action,
              recordedAt,
              createdAt: serverTimestamp(),
            })
          );
        }
      }
      await Promise.allSettled(ops);
    } catch (err) {
      console.warn('Taste DNA interaction_history sync note:', err);
    }

    return { ok: true };
  } catch (error) {
    console.warn('Could not sync Taste DNA to Firestore:', error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function resetTasteDnaInFirestore(uid: string): Promise<{ ok: boolean; error?: string }> {
  if (!canSyncForUid(uid)) return { ok: false, error: 'auth-required' };
  const [dnaRes, dailyRes] = await Promise.all([
    deletePreferenceSafely(db, uid, 'taste_dna'),
    deletePreferenceSafely(db, uid, 'daily_discovery'),
  ]);
  return {
    ok: dnaRes.ok && dailyRes.ok,
    error: dnaRes.error || dailyRes.error,
  };
}

function normalizeDateKey(raw?: string): string {
  const candidate = (raw || new Date().toISOString().slice(0, 10)).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(candidate)
    ? candidate
    : new Date().toISOString().slice(0, 10);
}

export async function syncDailyDismissalToFirestore(
  uid: string,
  productId: string,
  dateKey?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!canSyncForUid(uid)) return { ok: false, error: 'auth-required' };
  const cleanProductId = normalizeFirestoreProductId(resolveCanonicalProductId(productId));
  if (!isValidFirestoreId(cleanProductId)) return { ok: false, error: 'invalid-product-id' };
  const cleanDateKey = normalizeDateKey(dateKey);

  try {
    const parentRef = doc(db, 'users', uid, 'preferences', 'daily_discovery');
    const parentSnap = await getDoc(parentRef);
    if (parentSnap.exists()) {
      const parentData = parentSnap.data();
      if (parentData?.deletingAt !== undefined && parentData?.deletingAt !== null) {
        return { ok: false, error: 'daily-discovery-deleting' };
      }
      if (parentData?.dateKey !== cleanDateKey) {
        await updateDoc(parentRef, {
          dateKey: cleanDateKey,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(parentRef, {
        prefId: 'daily_discovery',
        dateKey: cleanDateKey,
        updatedAt: serverTimestamp(),
      });
    }

    const dismissalRef = doc(db, 'users', uid, 'preferences', 'daily_discovery', 'dismissals', cleanProductId);
    const existingDismissal = await getDoc(dismissalRef);
    if (existingDismissal.exists()) {
      await updateDoc(dismissalRef, {
        dateKey: cleanDateKey,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(dismissalRef, {
        productId: cleanProductId,
        dateKey: cleanDateKey,
        dismissedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { ok: true };
  } catch (error) {
    console.warn(`Could not sync daily dismissal for ${cleanProductId}:`, error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function fetchDailyDismissalsFromFirestore(
  uid: string,
  dateKey?: string
): Promise<string[]> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !isValidFirestoreId(cleanUid)) return [];
  const todayKey = normalizeDateKey(dateKey);
  try {
    const snap = await getDocs(
      collection(db, 'users', cleanUid, 'preferences', 'daily_discovery', 'dismissals')
    );
    const ids: string[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (data?.dateKey === todayKey) {
        const pid = typeof data?.productId === 'string' && data.productId.trim() ? data.productId.trim() : docSnap.id;
        ids.push(resolveCanonicalProductId(pid));
      }
    });
    return Array.from(new Set(ids));
  } catch (error) {
    console.warn('Could not load daily dismissals from Firestore:', error);
    return [];
  }
}
