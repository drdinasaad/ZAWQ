import { describe, it, before, after, beforeEach } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

/**
 * Isolated local Firebase Storage Security Rules test suite.
 * Targets ONLY demo-zawq-storage-rules-test on the local Storage Emulator
 * (configured in firebase.json on port 9199 / FIREBASE_STORAGE_EMULATOR_HOST).
 * Never connects to production Storage.
 */
const PROJECT_ID = 'demo-zawq-storage-rules-test';
const MAX_BYTES = 5 * 1024 * 1024;

function resolveStorageEmulatorHost(): { host: string; port: number } {
  const raw = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';
  const lastColon = raw.lastIndexOf(':');
  const host = lastColon > 0 ? raw.slice(0, lastColon).trim() : '127.0.0.1';
  const port = lastColon > 0 ? Number(raw.slice(lastColon + 1).trim()) : 9199;
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
    throw new Error(`Refusing non-local Storage Emulator host: ${host}`);
  }
  return { host, port: Number.isInteger(port) && port > 0 ? port : 9199 };
}

let testEnv: RulesTestEnvironment;

describe('ZAWQ Firebase Storage Security Rules — Local Emulator Suite', () => {
  before(async () => {
    const { host, port } = resolveStorageEmulatorHost();
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      storage: {
        host,
        port,
        rules,
      },
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearStorage();
  });

  it('allows verified owner to upload JPEG, PNG, and WebP <= 5 MB under their own UID and allows public read', async () => {
    const alice = testEnv.authenticatedContext('user_alice', {
      email: 'alice@example.com',
      email_verified: true,
    });
    const jpegPayload = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const pngPayload = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const webpPayload = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00]);
    const exactMaxPayload = new Uint8Array(MAX_BYTES);
    exactMaxPayload[0] = 0xff;
    exactMaxPayload[1] = 0xd8;

    await assertSucceeds(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-101/photo-1.jpg')
        .put(jpegPayload, { contentType: 'image/jpeg' })
        .then(() => undefined)
    );

    await assertSucceeds(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-102/photo-2.png')
        .put(pngPayload, { contentType: 'image/png' })
        .then(() => undefined)
    );

    await assertSucceeds(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-103/photo-3.webp')
        .put(webpPayload, { contentType: 'image/webp' })
        .then(() => undefined)
    );

    await assertSucceeds(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-104/exact-5mb.jpg')
        .put(exactMaxPayload, { contentType: 'image/jpeg' })
        .then(() => undefined)
    );

    // Owner update/overwrite of existing own object succeeds when metadata remains valid
    await assertSucceeds(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-101/photo-1.jpg')
        .put(webpPayload, { contentType: 'image/webp' })
        .then(() => undefined)
    );

    // Public read of uploaded feed images succeeds
    const anon = testEnv.unauthenticatedContext();
    await assertSucceeds(
      anon.storage().ref('feed_posts/user_alice/post-101/photo-1.jpg').getDownloadURL()
    );

    const bob = testEnv.authenticatedContext('user_bob', {
      email: 'bob@example.com',
      email_verified: true,
    });
    await assertSucceeds(
      bob.storage().ref('feed_posts/user_alice/post-102/photo-2.png').getDownloadURL()
    );
  });

  it('denies unauthenticated, unverified, and cross-UID upload or overwrite attempts', async () => {
    const payload = new Uint8Array([1, 2, 3, 4]);

    const anon = testEnv.unauthenticatedContext();
    await assertFails(
      anon
        .storage()
        .ref('feed_posts/user_alice/post-101/photo.jpg')
        .put(payload, { contentType: 'image/jpeg' })
        .then(() => undefined)
    );

    const unverifiedAlice = testEnv.authenticatedContext('user_alice', {
      email: 'alice@example.com',
      email_verified: false,
    });
    await assertFails(
      unverifiedAlice
        .storage()
        .ref('feed_posts/user_alice/post-101/photo.jpg')
        .put(payload, { contentType: 'image/jpeg' })
        .then(() => undefined)
    );

    const bob = testEnv.authenticatedContext('user_bob', {
      email: 'bob@example.com',
      email_verified: true,
    });
    await assertFails(
      bob
        .storage()
        .ref('feed_posts/user_alice/post-101/photo.jpg')
        .put(payload, { contentType: 'image/jpeg' })
        .then(() => undefined)
    );

    // Seed an object as Alice, then verify Bob cannot overwrite it
    const alice = testEnv.authenticatedContext('user_alice', {
      email: 'alice@example.com',
      email_verified: true,
    });
    await assertSucceeds(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-105/photo.jpg')
        .put(payload, { contentType: 'image/jpeg' })
        .then(() => undefined)
    );
    await assertFails(
      bob
        .storage()
        .ref('feed_posts/user_alice/post-105/photo.jpg')
        .put(payload, { contentType: 'image/jpeg' })
        .then(() => undefined)
    );
  });

  it('denies unsupported MIME types, empty files, oversized (>5 MB) files, and invalid path segments', async () => {
    const alice = testEnv.authenticatedContext('user_alice', {
      email: 'alice@example.com',
      email_verified: true,
    });

    await assertFails(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-101/anim.gif')
        .put(new Uint8Array([1, 2, 3]), { contentType: 'image/gif' })
        .then(() => undefined)
    );

    await assertFails(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-101/doc.pdf')
        .put(new Uint8Array([0x25, 0x50, 0x44, 0x46]), { contentType: 'application/pdf' })
        .then(() => undefined)
    );

    await assertFails(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-101/vector.svg')
        .put(new Uint8Array([0x3c, 0x73, 0x76, 0x67]), { contentType: 'image/svg+xml' })
        .then(() => undefined)
    );

    await assertFails(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-101/empty.jpg')
        .put(new Uint8Array(0), { contentType: 'image/jpeg' })
        .then(() => undefined)
    );

    const oversized = new Uint8Array(MAX_BYTES + 1);
    await assertFails(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-101/huge.jpg')
        .put(oversized, { contentType: 'image/jpeg' })
        .then(() => undefined)
    );

    await assertFails(
      alice
        .storage()
        .ref('feed_posts/user_alice/invalid$post/photo.jpg')
        .put(new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' })
        .then(() => undefined)
    );

    await assertFails(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-101/bad$name.jpg')
        .put(new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' })
        .then(() => undefined)
    );
  });

  it('allows owner and verified primary admin (dinasaad808@gmail.com) to delete, and denies non-owners, unverified admins, and legacy emails', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx
        .storage()
        .ref('feed_posts/user_alice/post-101/photo.jpg')
        .put(new Uint8Array([1, 2, 3, 4]), { contentType: 'image/jpeg' });
      await ctx
        .storage()
        .ref('feed_posts/user_alice/post-102/photo.jpg')
        .put(new Uint8Array([1, 2, 3, 4]), { contentType: 'image/jpeg' });
    });

    const anon = testEnv.unauthenticatedContext();
    await assertFails(
      anon.storage().ref('feed_posts/user_alice/post-101/photo.jpg').delete()
    );

    const bob = testEnv.authenticatedContext('user_bob', {
      email: 'bob@example.com',
      email_verified: true,
    });
    await assertFails(
      bob.storage().ref('feed_posts/user_alice/post-101/photo.jpg').delete()
    );

    const unverifiedAlice = testEnv.authenticatedContext('user_alice', {
      email: 'alice@example.com',
      email_verified: false,
    });
    await assertFails(
      unverifiedAlice.storage().ref('feed_posts/user_alice/post-101/photo.jpg').delete()
    );

    const unverifiedAdminSpoof = testEnv.authenticatedContext('spoof_admin_uid', {
      email: 'dinasaad808@gmail.com',
      email_verified: false,
    });
    await assertFails(
      unverifiedAdminSpoof.storage().ref('feed_posts/user_alice/post-101/photo.jpg').delete()
    );

    const oldAdmin = testEnv.authenticatedContext('old_admin_uid', {
      email: 'eng.abobakr9696@gmail.com',
      email_verified: true,
    });
    await assertFails(
      oldAdmin.storage().ref('feed_posts/user_alice/post-101/photo.jpg').delete()
    );

    const alice = testEnv.authenticatedContext('user_alice', {
      email: 'alice@example.com',
      email_verified: true,
    });
    await assertSucceeds(
      alice.storage().ref('feed_posts/user_alice/post-101/photo.jpg').delete()
    );

    const primaryAdmin = testEnv.authenticatedContext('admin_uid', {
      email: 'dinasaad808@gmail.com',
      email_verified: true,
    });
    await assertSucceeds(
      primaryAdmin.storage().ref('feed_posts/user_alice/post-102/photo.jpg').delete()
    );
  });

  it('enforces ownership and denies reads and writes on all non-feed_posts storage paths by default', async () => {
    const alice = testEnv.authenticatedContext('user_alice', {
      email: 'alice@example.com',
      email_verified: true,
    });
    await assertFails(
      alice
        .storage()
        .ref('private/user_alice/secret.jpg')
        .put(new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' })
        .then(() => undefined)
    );
    await assertFails(
      alice.storage().ref('private/user_alice/secret.jpg').getDownloadURL()
    );
    await assertFails(
      alice
        .storage()
        .ref('feed_posts/user_alice/post-101/nested/extra.jpg')
        .put(new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' })
        .then(() => undefined)
    );
  });
});
