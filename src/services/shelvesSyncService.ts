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
import { sanitizeImageUrl } from './catalogSanitizer';
import { deleteShelfSafely } from './firestoreDeletionService';
import {
  areEquivalentProductIds,
  isProductIdInListOrAlias,
  normalizeCustomShelves,
  resolveCanonicalProductId,
} from './productIdentity';
import type { CustomShelf } from './store';

export type ShelfMutationEvent =
  | { type: 'create'; shelf: CustomShelf }
  | { type: 'update'; shelfId: string; updates: Partial<Pick<CustomShelf, 'name' | 'description' | 'coverImage'>> }
  | { type: 'delete'; shelfId: string }
  | { type: 'add_item'; shelfId: string; productId: string; shelfSnapshot?: CustomShelf }
  | { type: 'remove_item'; shelfId: string; productId: string };

export function isValidShelfFirestoreId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id.trim());
}

export function sanitizeShelfForFirestore(shelf: CustomShelf): {
  id: string;
  name: string;
  description: string;
  coverImage: string;
  productIds: string[];
} {
  const cleanId = normalizeFirestoreProductId(shelf.id || `shelf-${Date.now()}`).slice(0, 128);
  const cleanName = (typeof shelf.name === 'string' ? shelf.name.trim() : '').slice(0, 80) || 'Shelf';
  const cleanDescription = (typeof shelf.description === 'string' ? shelf.description.trim() : '').slice(0, 300);
  const sanitizedCover = sanitizeImageUrl(shelf.coverImage);
  const cleanCover = sanitizedCover.length <= 600 ? sanitizedCover : '';
  const dedupedIds: string[] = [];
  for (const pid of Array.isArray(shelf.productIds) ? shelf.productIds : []) {
    const canonical = normalizeFirestoreProductId(resolveCanonicalProductId(pid));
    if (canonical && !isProductIdInListOrAlias(dedupedIds, canonical)) {
      dedupedIds.push(canonical);
    }
  }
  return {
    id: cleanId,
    name: cleanName,
    description: cleanDescription,
    coverImage: cleanCover,
    productIds: dedupedIds,
  };
}

export function mergeCloudAndLocalShelves(
  cloudShelves: CustomShelf[],
  localShelves: CustomShelf[],
  options: { preferLocalWhenCloudEmpty?: boolean } = {}
): CustomShelf[] {
  const byId = new Map<string, CustomShelf>();

  for (const shelf of normalizeCustomShelves(cloudShelves)) {
    byId.set(shelf.id, {
      ...shelf,
      name: shelf.name?.trim() || 'Shelf',
      description: shelf.description || '',
      coverImage: shelf.coverImage || '',
      createdAt: shelf.createdAt || '',
    });
  }

  // If cloud already has shelves, only supplement missing local-only productIds on matching IDs
  // or keep local-only shelves when cloud is empty (initial device migration).
  if (cloudShelves.length === 0) {
    if (options.preferLocalWhenCloudEmpty === false) {
      return [];
    }
    return normalizeCustomShelves(localShelves).map((shelf) => ({
      ...shelf,
      name: shelf.name?.trim() || 'Shelf',
      description: shelf.description || '',
      coverImage: shelf.coverImage || '',
      createdAt: shelf.createdAt || '',
    }));
  }

  for (const localShelf of normalizeCustomShelves(localShelves)) {
    const existing = byId.get(localShelf.id);
    if (!existing) {
      continue;
    }
    const mergedIds = [...existing.productIds];
    for (const pid of localShelf.productIds) {
      if (!isProductIdInListOrAlias(mergedIds, pid)) {
        mergedIds.push(resolveCanonicalProductId(pid));
      }
    }
    byId.set(localShelf.id, {
      ...existing,
      productIds: mergedIds,
    });
  }

  return Array.from(byId.values());
}

function canSyncForUid(uid: string): boolean {
  const cleanUid = uid.trim();
  const user = auth.currentUser;
  return Boolean(cleanUid && user && !user.isAnonymous && user.uid === cleanUid && isValidShelfFirestoreId(cleanUid));
}

export async function fetchUserShelvesFromFirestore(uid: string): Promise<CustomShelf[]> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !isValidShelfFirestoreId(cleanUid)) return [];

  const shelvesSnap = await getDocs(collection(db, 'users', cleanUid, 'shelves'));
  const result: CustomShelf[] = [];

  for (const shelfDoc of shelvesSnap.docs) {
    const data = shelfDoc.data();
    if (data?.deletingAt !== undefined && data?.deletingAt !== null) continue;
    const shelfId = typeof data?.id === 'string' && data.id.trim() ? data.id.trim() : shelfDoc.id;

    let itemIds: string[] = [];
    try {
      const itemsSnap = await getDocs(collection(db, 'users', cleanUid, 'shelves', shelfId, 'items'));
      itemIds = itemsSnap.docs
        .map((d) => {
          const itemData = d.data();
          const rawId = typeof itemData?.productId === 'string' && itemData.productId.trim() ? itemData.productId.trim() : d.id;
          return resolveCanonicalProductId(rawId);
        })
        .filter((id): id is string => Boolean(id));
    } catch (err) {
      console.warn(`Could not read items for shelf ${shelfId}:`, err);
    }

    result.push({
      id: shelfId,
      name: typeof data?.name === 'string' && data.name.trim() ? data.name.trim() : 'Shelf',
      description: typeof data?.description === 'string' ? data.description : '',
      coverImage: typeof data?.coverImage === 'string' ? sanitizeImageUrl(data.coverImage) : '',
      productIds: Array.from(new Set(itemIds)),
      createdAt:
        typeof data?.createdAt === 'string'
          ? data.createdAt
          : data?.createdAt?.toDate
          ? data.createdAt.toDate().toISOString().slice(0, 10)
          : '',
    });
  }

  return normalizeCustomShelves(result);
}

export async function upsertUserShelfInFirestore(
  uid: string,
  shelf: CustomShelf
): Promise<{ ok: boolean; error?: string }> {
  if (!canSyncForUid(uid)) {
    return { ok: false, error: 'auth-required' };
  }
  const clean = sanitizeShelfForFirestore(shelf);
  if (!isValidShelfFirestoreId(clean.id)) {
    return { ok: false, error: 'invalid-shelf-id' };
  }

  const shelfRef = doc(db, 'users', uid, 'shelves', clean.id);
  try {
    const existing = await getDoc(shelfRef);
    if (existing.exists()) {
      const existingData = existing.data();
      if (existingData?.deletingAt !== undefined && existingData?.deletingAt !== null) {
        return { ok: false, error: 'shelf-deleting' };
      }
      await updateDoc(shelfRef, {
        name: clean.name,
        description: clean.description,
        coverImage: clean.coverImage,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(shelfRef, {
        id: clean.id,
        name: clean.name,
        description: clean.description,
        coverImage: clean.coverImage,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const pid of clean.productIds) {
      const itemRef = doc(db, 'users', uid, 'shelves', clean.id, 'items', pid);
      const itemSnap = await getDoc(itemRef);
      if (!itemSnap.exists()) {
        await setDoc(itemRef, {
          shelfId: clean.id,
          productId: pid,
          addedAt: serverTimestamp(),
        });
      }
    }
    return { ok: true };
  } catch (error) {
    console.warn(`Could not sync shelf ${clean.id} to Firestore:`, error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function updateUserShelfInFirestore(
  uid: string,
  shelfId: string,
  updates: Partial<Pick<CustomShelf, 'name' | 'description' | 'coverImage'>>
): Promise<{ ok: boolean; error?: string }> {
  if (!canSyncForUid(uid)) return { ok: false, error: 'auth-required' };
  const cleanShelfId = normalizeFirestoreProductId(shelfId);
  if (!isValidShelfFirestoreId(cleanShelfId)) return { ok: false, error: 'invalid-shelf-id' };

  const cleanUpdates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.name === 'string' && updates.name.trim()) {
    cleanUpdates.name = updates.name.trim().slice(0, 80);
  }
  if (typeof updates.description === 'string') {
    cleanUpdates.description = updates.description.trim().slice(0, 300);
  }
  if (typeof updates.coverImage === 'string') {
    const sanitized = sanitizeImageUrl(updates.coverImage);
    cleanUpdates.coverImage = sanitized.length <= 600 ? sanitized : '';
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'shelves', cleanShelfId), cleanUpdates);
    return { ok: true };
  } catch (error) {
    console.warn(`Could not update shelf ${cleanShelfId}:`, error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function addShelfItemInFirestore(
  uid: string,
  shelfId: string,
  productId: string,
  shelfSnapshot?: CustomShelf
): Promise<{ ok: boolean; error?: string }> {
  if (!canSyncForUid(uid)) return { ok: false, error: 'auth-required' };
  const cleanShelfId = normalizeFirestoreProductId(shelfId);
  const cleanProductId = normalizeFirestoreProductId(resolveCanonicalProductId(productId));
  if (!isValidShelfFirestoreId(cleanShelfId) || !isValidShelfFirestoreId(cleanProductId)) {
    return { ok: false, error: 'invalid-argument' };
  }

  try {
    const shelfRef = doc(db, 'users', uid, 'shelves', cleanShelfId);
    const shelfSnap = await getDoc(shelfRef);
    if (!shelfSnap.exists()) {
      if (shelfSnapshot) {
        await upsertUserShelfInFirestore(uid, shelfSnapshot);
      } else {
        await setDoc(shelfRef, {
          id: cleanShelfId,
          name: 'Shelf',
          description: '',
          coverImage: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const itemRef = doc(db, 'users', uid, 'shelves', cleanShelfId, 'items', cleanProductId);
    const itemSnap = await getDoc(itemRef);
    if (!itemSnap.exists()) {
      await setDoc(itemRef, {
        shelfId: cleanShelfId,
        productId: cleanProductId,
        addedAt: serverTimestamp(),
      });
    }
    return { ok: true };
  } catch (error) {
    console.warn(`Could not add item ${cleanProductId} to shelf ${cleanShelfId}:`, error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function removeShelfItemInFirestore(
  uid: string,
  shelfId: string,
  productId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!canSyncForUid(uid)) return { ok: false, error: 'auth-required' };
  const cleanShelfId = normalizeFirestoreProductId(shelfId);
  const cleanProductId = normalizeFirestoreProductId(resolveCanonicalProductId(productId));
  if (!isValidShelfFirestoreId(cleanShelfId) || !isValidShelfFirestoreId(cleanProductId)) {
    return { ok: false, error: 'invalid-argument' };
  }

  try {
    const itemsCol = collection(db, 'users', uid, 'shelves', cleanShelfId, 'items');
    const itemsSnap = await getDocs(itemsCol);
    const deletions: Promise<void>[] = [];
    let matchedExact = false;
    itemsSnap.forEach((docSnap) => {
      if (areEquivalentProductIds(docSnap.id, productId) || docSnap.id === cleanProductId) {
        if (docSnap.id === cleanProductId) matchedExact = true;
        deletions.push(deleteDoc(doc(db, 'users', uid, 'shelves', cleanShelfId, 'items', docSnap.id)));
      }
    });
    if (!matchedExact) {
      deletions.push(deleteDoc(doc(db, 'users', uid, 'shelves', cleanShelfId, 'items', cleanProductId)));
    }
    await Promise.allSettled(deletions);
    return { ok: true };
  } catch (error) {
    console.warn(`Could not remove item ${cleanProductId} from shelf ${cleanShelfId}:`, error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function deleteUserShelfInFirestore(
  uid: string,
  shelfId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!canSyncForUid(uid)) return { ok: false, error: 'auth-required' };
  const cleanShelfId = normalizeFirestoreProductId(shelfId);
  if (!isValidShelfFirestoreId(cleanShelfId)) return { ok: false, error: 'invalid-shelf-id' };

  const res = await deleteShelfSafely(db, uid, cleanShelfId);
  return { ok: res.ok, error: res.error };
}

export async function syncAllShelvesToFirestore(
  uid: string,
  shelves: CustomShelf[]
): Promise<{ ok: boolean; syncedCount: number }> {
  if (!canSyncForUid(uid)) return { ok: false, syncedCount: 0 };
  let syncedCount = 0;
  let failedCount = 0;
  for (const shelf of shelves) {
    const res = await upsertUserShelfInFirestore(uid, shelf);
    if (res.ok) {
      syncedCount += 1;
    } else {
      failedCount += 1;
    }
  }
  return { ok: failedCount === 0, syncedCount };
}
