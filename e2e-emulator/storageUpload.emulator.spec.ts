import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { expect, Page, test } from '@playwright/test';
import { getApps, initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getStorage as getAdminStorage } from 'firebase-admin/storage';
import { initializeApp as initializeClientApp, deleteApp as deleteClientApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth as getClientAuth,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  doc,
  getFirestore as getClientFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  connectStorageEmulator,
  getStorage as getClientStorage,
} from 'firebase/storage';
import {
  deletePostImageFromStorageByPath,
  uploadPostImageToStorage,
} from '../src/services/postImageUploadService';

interface AppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
}

function loadAppletConfig(): AppletConfig {
  const raw = fs.readFileSync(
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    'utf8'
  );
  return JSON.parse(raw) as AppletConfig;
}

/**
 * Generates a valid binary PNG image in memory (1600x1200) so the real browser
 * Canvas pipeline (`preparePostImageUploadBlob`) decodes, resizes, and compresses it.
 */
function buildSolidPngBuffer(width: number, height: number): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const makeChunk = (type: string, data: Buffer): Buffer => {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const rawPixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    rawPixels[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const idx = rowStart + 1 + x * 3;
      rawPixels[idx] = 212;
      rawPixels[idx + 1] = 175;
      rawPixels[idx + 2] = 55;
    }
  }

  const compressed = zlib.deflateSync(rawPixels, { level: 6 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function parseHostPort(raw: string, defaultHost: string, defaultPort: number) {
  const trimmed = raw.trim();
  const idx = trimmed.lastIndexOf(':');
  if (idx <= 0) return { host: defaultHost, port: defaultPort };
  const host = trimmed.slice(0, idx);
  const port = Number(trimmed.slice(idx + 1));
  return {
    host,
    port: Number.isInteger(port) && port > 0 ? port : defaultPort,
  };
}

async function clearEmulatorCollections(config: AppletConfig) {
  const appName = `emu-setup-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const adminApp = initializeApp(
    { projectId: config.projectId, storageBucket: config.storageBucket },
    appName
  );
  try {
    const adminDb = getAdminFirestore(adminApp, config.firestoreDatabaseId);
    const feedSnap = await adminDb.collection('feed_posts').get();
    for (const d of feedSnap.docs) {
      await adminDb.recursiveDelete(d.ref);
    }
    const bucket = getAdminStorage(adminApp).bucket(config.storageBucket);
    try {
      const [files] = await bucket.getFiles({ prefix: 'feed_posts/' });
      await Promise.all(files.map((f) => f.delete({ ignoreNotFound: true })));
    } catch {
      // Bucket may not have objects yet
    }
  } finally {
    await deleteApp(adminApp);
  }
}

async function ensureVerifiedEmulatorUser(
  config: AppletConfig,
  params: { uid: string; email: string; password: string; displayName: string }
) {
  const appName = `emu-auth-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const adminApp = initializeApp({ projectId: config.projectId }, appName);
  try {
    const adminAuth = getAdminAuth(adminApp);
    try {
      await adminAuth.deleteUser(params.uid);
    } catch {
      // Ignore if absent
    }
    await adminAuth.createUser({
      uid: params.uid,
      email: params.email,
      password: params.password,
      displayName: params.displayName,
      emailVerified: true,
    });
  } finally {
    await deleteApp(adminApp);
  }
}

async function enableLoopbackEmulatorsInBrowser(page: Page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('zawq_use_firebase_emulators', 'true');
      (
        window as unknown as { __ZAWQ_USE_FIREBASE_EMULATORS__?: boolean }
      ).__ZAWQ_USE_FIREBASE_EMULATORS__ = true;
    } catch {
      // Ignore
    }
  });
}

async function switchToEnglishIfArabic(page: Page) {
  const switchToEnBtn = page.locator('button[aria-label="Switch to English"]').first();
  if (await switchToEnBtn.isVisible().catch(() => false)) {
    await switchToEnBtn.click();
    await expect(page.locator('button[aria-label="التحويل للعربية"]').first()).toBeVisible();
  }
}

async function signInViaAuthModal(page: Page, email: string, password: string) {
  const signInHeaderBtn = page.locator('header button:has-text("Sign In")').first();
  if (await signInHeaderBtn.isVisible().catch(() => false)) {
    await signInHeaderBtn.click();
  }

  const welcomeSignInBtn = page
    .locator('div:has(> h3:has-text("Zawq.")) button:has-text("Sign In")')
    .first();
  await expect(welcomeSignInBtn).toBeVisible();
  await welcomeSignInBtn.click();

  const authForm = page.locator('form:has(input[type="password"])').first();
  await authForm.locator('input[type="email"]').fill(email);
  await authForm.locator('input[type="password"]').fill(password);
  await authForm.locator('button[type="submit"]').click();

  await expect(page.locator('header button[aria-label="Profile & Settings"]')).toBeVisible({
    timeout: 20_000,
  });
}

test.describe('Real Firebase Emulator Suite — Storage Upload, Firestore Post & Cleanup Integration', () => {
  test.beforeAll(() => {
    const required = [
      'FIREBASE_AUTH_EMULATOR_HOST',
      'FIRESTORE_EMULATOR_HOST',
      'FIREBASE_STORAGE_EMULATOR_HOST',
    ];
    for (const key of required) {
      if (!process.env[key]?.trim()) {
        throw new Error(`Missing required emulator env var ${key}`);
      }
    }
  });

  test('1. Full real browser flow: Select -> Validate -> Compress -> Storage Emulator -> Download URL -> Firestore post -> Display -> Reload -> Second user reads', async ({
    browser,
  }) => {
    const config = loadAppletConfig();
    await clearEmulatorCollections(config);

    const author = {
      uid: 'emu-author-uid-1',
      email: 'emu-author@example.com',
      password: 'ZawqEmuPassword123!',
      displayName: 'Salma Emulator',
    };
    const reader = {
      uid: 'emu-reader-uid-2',
      email: 'emu-reader@example.com',
      password: 'ZawqEmuPassword456!',
      displayName: 'Mariam Reader',
    };
    await ensureVerifiedEmulatorUser(config, author);
    await ensureVerifiedEmulatorUser(config, reader);

    const context1 = await browser.newContext();
    const page1 = await context1.newPage();
    await enableLoopbackEmulatorsInBrowser(page1);

    const reviewText = `Real Storage Emulator Review ${Date.now()}`;
    const pngBuffer = buildSolidPngBuffer(1600, 1200);

    let uploadedUrl = '';

    try {
      await page1.goto('/');
      await switchToEnglishIfArabic(page1);
      await signInViaAuthModal(page1, author.email, author.password);

      // Navigate to Community and open Share Experience modal
      await page1.locator('header nav button:has-text("Community")').click();
      await page1.locator('button:has-text("Share Experience")').first().click();

      const modalForm = page1.locator('form:has(textarea)').first();
      await expect(modalForm).toBeVisible();

      // 1 & 2. Select image and verify client validation + preview
      const fileInput = modalForm.locator('input[type="file"]');
      await fileInput.setInputFiles({
        name: 'bathroom-shelf-photo.png',
        mimeType: 'image/png',
        buffer: pngBuffer,
      });
      await expect(modalForm.locator('img[alt="Preview"]')).toBeVisible();

      // 3-6. Fill review and submit -> Browser compresses via Canvas -> Uploads to Storage Emulator -> Saves Firestore post
      await modalForm.locator('textarea').fill(reviewText);
      await modalForm.locator('button[type="submit"]').click();

      // 7. Read back from Firestore / render in feed with valid Storage Emulator download URL
      const postArticle = page1.locator(`article:has-text("${reviewText}")`).first();
      await expect(postArticle).toBeVisible({ timeout: 25_000 });

      const photoImg = postArticle.locator('img[data-testid="single-experience-photo"]').first();
      await expect(photoImg).toBeVisible({ timeout: 20_000 });

      uploadedUrl = (await photoImg.getAttribute('src')) || '';
      expect(uploadedUrl).toMatch(
        /^http:\/\/(127\.0\.0\.1|localhost):9199\/v0\/b\/.+\/o\/feed_posts%2Femu-author-uid-1%2F/
      );

      // Verify compressed upload is JPEG and loads cleanly with naturalWidth > 0
      const loadedInDom1 = await photoImg.evaluate((el) => {
        const img = el as HTMLImageElement;
        return img.complete && img.naturalWidth > 0;
      });
      expect(loadedInDom1).toBe(true);

      const storageFetch1 = await page1.request.get(uploadedUrl);
      expect(storageFetch1.status()).toBe(200);
      expect(storageFetch1.headers()['content-type'] || '').toContain('image/jpeg');

      // Verify Firestore Emulator actually persisted the document with the Storage Emulator download URL
      const adminApp = initializeApp(
        { projectId: config.projectId, storageBucket: config.storageBucket },
        `verify-emu-post-${Date.now()}`
      );
      try {
        const adminDb = getAdminFirestore(adminApp, config.firestoreDatabaseId);
        const snap = await adminDb
          .collection('feed_posts')
          .where('authorUid', '==', author.uid)
          .get();
        expect(snap.empty).toBe(false);
        const persisted = snap.docs[0].data();
        expect(persisted.afterImage).toBe(uploadedUrl);
      } finally {
        await deleteApp(adminApp);
      }

      // 8. Reload page and verify persisted post + Storage Emulator image stay valid
      await page1.reload();
      await switchToEnglishIfArabic(page1);
      await expect(page1.locator('header button[aria-label="Profile & Settings"]')).toBeVisible({
        timeout: 20_000,
      });
      await page1.locator('header nav button:has-text("Community")').click();

      const reloadedArticle = page1.locator(`article:has-text("${reviewText}")`).first();
      await expect(reloadedArticle).toBeVisible({ timeout: 20_000 });
      const reloadedImg = reloadedArticle
        .locator('img[data-testid="single-experience-photo"]')
        .first();
      await expect(reloadedImg).toBeVisible();
      await expect
        .poll(async () =>
          reloadedImg.evaluate((el) => {
            const img = el as HTMLImageElement;
            return img.complete && img.naturalWidth > 0;
          })
        )
        .toBe(true);
    } finally {
      await context1.close();
    }

    // 9. Second authenticated account reads the public feed post and loads the image per rules
    const context2 = await browser.newContext();
    const page2 = await context2.newPage();
    await enableLoopbackEmulatorsInBrowser(page2);
    try {
      await page2.goto('/');
      await switchToEnglishIfArabic(page2);
      await signInViaAuthModal(page2, reader.email, reader.password);

      await page2.locator('header nav button:has-text("Community")').click();
      const readerArticle = page2.locator(`article:has-text("${reviewText}")`).first();
      await expect(readerArticle).toBeVisible({ timeout: 20_000 });

      const readerImg = readerArticle
        .locator('img[data-testid="single-experience-photo"]')
        .first();
      await expect(readerImg).toBeVisible();
      expect(await readerImg.getAttribute('src')).toBe(uploadedUrl);
      await expect
        .poll(async () =>
          readerImg.evaluate((el) => {
            const img = el as HTMLImageElement;
            return img.complete && img.naturalWidth > 0;
          })
        )
        .toBe(true);
    } finally {
      await context2.close();
    }
  });

  test('2. Failed Firestore post creation triggers Storage Emulator cleanup leaving zero orphaned files', async () => {
    const config = loadAppletConfig();
    const author = {
      uid: 'emu-rollback-uid-1',
      email: 'emu-rollback@example.com',
      password: 'ZawqEmuPassword789!',
      displayName: 'Rollback Tester',
    };
    await ensureVerifiedEmulatorUser(config, author);

    const clientAppName = `emu-rollback-client-${Date.now()}`;
    const clientApp = initializeClientApp(config, clientAppName);
    try {
      const clientAuth = getClientAuth(clientApp);
      const clientDb = getClientFirestore(clientApp, config.firestoreDatabaseId);
      const clientStorage = getClientStorage(clientApp);

      const authEp = parseHostPort(
        process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099',
        '127.0.0.1',
        9099
      );
      const fsEp = parseHostPort(
        process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080',
        '127.0.0.1',
        8080
      );
      const stEp = parseHostPort(
        process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199',
        '127.0.0.1',
        9199
      );

      connectAuthEmulator(clientAuth, `http://${authEp.host}:${authEp.port}`, {
        disableWarnings: true,
      });
      connectFirestoreEmulator(clientDb, fsEp.host, fsEp.port);
      connectStorageEmulator(clientStorage, stEp.host, stEp.port);

      await signInWithEmailAndPassword(clientAuth, author.email, author.password);

      const postId = `post-rollback-${Date.now()}`;
      const pngBytes = buildSolidPngBuffer(320, 240);
      const mockBrowserFile = new File([new Uint8Array(pngBytes)], 'rollback.png', {
        type: 'image/png',
      });

      const uploadRes = await uploadPostImageToStorage({
        uid: author.uid,
        postId,
        file: mockBrowserFile,
        storageInstance: clientStorage,
      });
      expect(uploadRes.ok).toBe(true);
      expect(uploadRes.url).toBeTruthy();
      expect(uploadRes.storagePath).toBeTruthy();

      // Confirm object exists in Storage Emulator prior to failed Firestore write
      const beforeResp = await fetch(uploadRes.url!);
      expect(beforeResp.status).toBe(200);

      // Attempt invalid Firestore write that Firestore Rules reject (spoofed isVerified: true)
      let firestoreFailed = false;
      try {
        await setDoc(doc(clientDb, 'feed_posts', postId), {
          id: postId,
          authorUid: author.uid,
          userName: author.displayName,
          productId: 'p1',
          tier: 'favorite',
          isVerified: true,
          afterImage: uploadRes.url,
          likesCount: 0,
          comments: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        firestoreFailed = true;
      }
      expect(firestoreFailed).toBe(true);

      // Roll back Storage object via exact storagePath (same rollback used by CommunityFeed.tsx)
      await deletePostImageFromStorageByPath(uploadRes.storagePath, clientStorage);

      // Confirm object is deleted from Storage Emulator
      const afterResp = await fetch(uploadRes.url!);
      expect(afterResp.status).toBe(404);
    } finally {
      await deleteClientApp(clientApp);
      if (getApps().length > 0) {
        await Promise.all(getApps().map((a) => deleteApp(a)));
      }
    }
  });
});
