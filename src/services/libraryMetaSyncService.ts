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
import type { ExperienceLogEntry, LibraryMetadataMap, ProductLibraryMeta } from './libraryMetadataService';
import { normalizeLibraryMetadataMap, resolveCanonicalProductId } from './productIdentity';

function isValidId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id.trim());
}

function canSyncForUid(uid: string): boolean {
  const cleanUid = uid.trim();
  const user = auth.currentUser;
  return Boolean(cleanUid && user && !user.isAnonymous && user.uid === cleanUid && isValidId(cleanUid));
}

export function sanitizeLibraryMetaDocPayload(
  productId: string,
  meta: Pick<ProductLibraryMeta, 'personalNote' | 'alreadyOwned'>
): {
  productId: string;
  personalNote: string;
  alreadyOwned: boolean;
} {
  const cleanProductId = normalizeFirestoreProductId(resolveCanonicalProductId(productId));
  return {
    productId: cleanProductId,
    personalNote: (typeof meta.personalNote === 'string' ? meta.personalNote : '').slice(0, 600),
    alreadyOwned: Boolean(meta.alreadyOwned),
  };
}

export function sanitizeExperienceLogDocPayload(
  productId: string,
  entry: ExperienceLogEntry
): {
  id: string;
  productId: string;
  date: string;
  text: string;
} {
  const cleanProductId = normalizeFirestoreProductId(resolveCanonicalProductId(productId));
  const cleanLogId = normalizeFirestoreProductId(entry.id || `log-${Date.now()}`).slice(0, 128);
  const cleanDate =
    (typeof entry.date === 'string' && entry.date.trim() ? entry.date.trim() : new Date().toISOString().slice(0, 10)).slice(0, 32);
  const cleanText = (typeof entry.text === 'string' ? entry.text.trim() : '').slice(0, 400);
  return {
    id: cleanLogId,
    productId: cleanProductId,
    date: cleanDate,
    text: cleanText,
  };
}

export function mergeCloudAndLocalLibraryMeta(
  cloudMap: LibraryMetadataMap,
  localMap: LibraryMetadataMap
): LibraryMetadataMap {
  const normCloud = normalizeLibraryMetadataMap(cloudMap);
  const normLocal = normalizeLibraryMetadataMap(localMap);
  const allIds = new Set([...Object.keys(normCloud), ...Object.keys(normLocal)]);
  const merged: LibraryMetadataMap = {};

  for (const id of allIds) {
    const cloud = normCloud[id];
    const local = normLocal[id];
    if (cloud && !local) {
      merged[id] = cloud;
      continue;
    }
    if (local && !cloud) {
      merged[id] = local;
      continue;
    }
    if (!cloud || !local) continue;

    const cloudMs = Date.parse(cloud.updatedAt || '') || 0;
    const localMs = Date.parse(local.updatedAt || '') || 0;
    const newer = cloudMs >= localMs ? cloud : local;

    const logsById = new Map<string, ExperienceLogEntry>();
    for (const entry of [...(cloud.experienceLogs || []), ...(local.experienceLogs || [])]) {
      if (entry.id && !logsById.has(entry.id)) {
        logsById.set(entry.id, entry);
      }
    }
    const mergedLogs = Array.from(logsById.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 25);

    const hasStrictNewer = cloudMs !== localMs && (cloudMs > 0 || localMs > 0);
    merged[id] = {
      personalNote: hasStrictNewer
        ? newer.personalNote
        : newer.personalNote || cloud.personalNote || local.personalNote || '',
      alreadyOwned: Boolean(cloud.alreadyOwned || local.alreadyOwned),
      experienceLogs: mergedLogs,
      updatedAt: newer.updatedAt || cloud.updatedAt || local.updatedAt || new Date().toISOString(),
      ...(newer.conflictingNotes ? { conflictingNotes: newer.conflictingNotes } : {}),
    };
  }

  return normalizeLibraryMetadataMap(merged);
}

export async function fetchUserLibraryMetaFromFirestore(uid: string): Promise<LibraryMetadataMap> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !isValidId(cleanUid)) return {};

  const metaSnap = await getDocs(collection(db, 'users', cleanUid, 'library_meta'));
  const result: LibraryMetadataMap = {};

  for (const docSnap of metaSnap.docs) {
    const data = docSnap.data();
    if (data?.deletingAt !== undefined && data?.deletingAt !== null) continue;
    const productId = resolveCanonicalProductId(
      typeof data?.productId === 'string' && data.productId.trim() ? data.productId.trim() : docSnap.id
    );

    const logs: ExperienceLogEntry[] = [];
    try {
      const logsSnap = await getDocs(collection(db, 'users', cleanUid, 'library_meta', docSnap.id, 'experience_logs'));
      logsSnap.forEach((logDoc) => {
        const logData = logDoc.data();
        const text = typeof logData?.text === 'string' ? logData.text.trim() : '';
        const date = typeof logData?.date === 'string' ? logData.date.trim() : '';
        if (text && date) {
          logs.push({
            id: typeof logData?.id === 'string' && logData.id.trim() ? logData.id.trim() : logDoc.id,
            text,
            date,
          });
        }
      });
    } catch (err) {
      console.warn(`Could not read experience_logs for ${productId}:`, err);
    }

    logs.sort((a, b) => b.date.localeCompare(a.date));

    result[productId] = {
      personalNote: typeof data?.personalNote === 'string' ? data.personalNote : '',
      alreadyOwned: Boolean(data?.alreadyOwned),
      experienceLogs: logs.slice(0, 25),
      updatedAt: data?.updatedAt?.toDate
        ? data.updatedAt.toDate().toISOString()
        : typeof data?.updatedAt === 'string'
        ? data.updatedAt
        : '',
    };
  }

  return normalizeLibraryMetadataMap(result);
}

export async function syncLibraryMetaToFirestore(
  uid: string,
  productId: string,
  meta: Pick<ProductLibraryMeta, 'personalNote' | 'alreadyOwned'>
): Promise<{ ok: boolean; error?: string }> {
  if (!canSyncForUid(uid)) return { ok: false, error: 'auth-required' };
  const payload = sanitizeLibraryMetaDocPayload(productId, meta);
  if (!isValidId(payload.productId)) return { ok: false, error: 'invalid-product-id' };

  const metaRef = doc(db, 'users', uid, 'library_meta', payload.productId);
  try {
    const existing = await getDoc(metaRef);
    if (existing.exists()) {
      const existingData = existing.data();
      if (existingData?.deletingAt !== undefined && existingData?.deletingAt !== null) {
        return { ok: false, error: 'meta-deleting' };
      }
      await updateDoc(metaRef, {
        personalNote: payload.personalNote,
        alreadyOwned: payload.alreadyOwned,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(metaRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
    return { ok: true };
  } catch (error) {
    console.warn(`Could not sync library_meta for ${payload.productId}:`, error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function syncExperienceLogAddToFirestore(
  uid: string,
  productId: string,
  entry: ExperienceLogEntry,
  parentMeta?: Pick<ProductLibraryMeta, 'personalNote' | 'alreadyOwned'>
): Promise<{ ok: boolean; error?: string }> {
  if (!canSyncForUid(uid)) return { ok: false, error: 'auth-required' };
  const cleanPayload = sanitizeExperienceLogDocPayload(productId, entry);
  if (!isValidId(cleanPayload.productId) || !isValidId(cleanPayload.id) || !cleanPayload.text) {
    return { ok: false, error: 'invalid-argument' };
  }

  try {
    const parentRes = await syncLibraryMetaToFirestore(uid, cleanPayload.productId, {
      personalNote: parentMeta?.personalNote || '',
      alreadyOwned: Boolean(parentMeta?.alreadyOwned),
    });
    if (!parentRes.ok) {
      return parentRes;
    }

    await setDoc(
      doc(db, 'users', uid, 'library_meta', cleanPayload.productId, 'experience_logs', cleanPayload.id),
      {
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }
    );
    return { ok: true };
  } catch (error) {
    console.warn(`Could not sync experience log ${cleanPayload.id}:`, error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function syncExperienceLogDeleteToFirestore(
  uid: string,
  productId: string,
  logId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!canSyncForUid(uid)) return { ok: false, error: 'auth-required' };
  const cleanProductId = normalizeFirestoreProductId(resolveCanonicalProductId(productId));
  const cleanLogId = normalizeFirestoreProductId(logId);
  if (!isValidId(cleanProductId) || !isValidId(cleanLogId)) {
    return { ok: false, error: 'invalid-argument' };
  }

  try {
    await deleteDoc(doc(db, 'users', uid, 'library_meta', cleanProductId, 'experience_logs', cleanLogId));
    return { ok: true };
  } catch (error) {
    console.warn(`Could not delete experience log ${cleanLogId}:`, error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function syncAllLibraryMetaToFirestore(
  uid: string,
  map: LibraryMetadataMap
): Promise<{ ok: boolean; syncedCount: number }> {
  if (!canSyncForUid(uid)) return { ok: false, syncedCount: 0 };
  let syncedCount = 0;
  let failedCount = 0;
  for (const [productId, meta] of Object.entries(normalizeLibraryMetadataMap(map))) {
    const res = await syncLibraryMetaToFirestore(uid, productId, meta);
    if (!res.ok) {
      failedCount += 1;
      continue;
    }
    syncedCount += 1;
    for (const log of meta.experienceLogs || []) {
      const logRes = await syncExperienceLogAddToFirestore(uid, productId, log, meta);
      if (!logRes.ok) {
        failedCount += 1;
      }
    }
  }
  return { ok: failedCount === 0, syncedCount };
}
