import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertValidConfiguredDatabaseId,
  db,
  firebaseApp,
  FIRESTORE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  testFirestoreConnection,
  handleFirestoreError,
} from '../src/services/firebase';
import {
  assertValidAdminDatabaseId,
  getConfiguredFirestoreDatabaseId,
} from '../server/firebaseAdmin';
import {
  assertIsolatedDemoProjectId,
  buildEmulatorMockUserToken,
  CONFIGURED_APP_DATABASE_ID,
  PRODUCTION_PROJECT_ID,
  resolveIsolatedEmulatorConfig,
} from './helpers/firestoreEmulatorHelper';
import os from 'node:os';
import firebaseConfig from '../firebase-applet-config.json';

test('firebase.ts initializes safely in Node without triggering browser-only long-polling error', () => {
  assert.ok(firebaseApp, 'firebaseApp should be initialized');
  assert.ok(db, 'Firestore db instance should be initialized');
  assert.equal(FIREBASE_PROJECT_ID, firebaseConfig.projectId);
  assert.equal(FIRESTORE_DATABASE_ID, firebaseConfig.firestoreDatabaseId);
  assert.equal(typeof testFirestoreConnection, 'function');
  assert.equal(typeof handleFirestoreError, 'function');
});

test('firebase.ts configures experimentalForceLongPolling only for browser runtime and binds named database', () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firebase.ts'),
    'utf8'
  );

  assert.match(source, /initializeFirestore\s*\(/);
  assert.match(source, /experimentalForceLongPolling:\s*true/);
  assert.match(source, /process\.versions\?\.node/);
  assert.match(source, /firebaseConfig\.firestoreDatabaseId/);
  assert.doesNotMatch(source, /useFetchStreams/);
});

test('testFirestoreConnection preserves getDocFromServer check and treats permission-denied as reachable backend', () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firebase.ts'),
    'utf8'
  );

  assert.match(source, /getDocFromServer\(doc\(db,\s*'test',\s*'connection'\)\)/);
  assert.match(source, /code === 'permission-denied'/);
  assert.match(source, /Missing or insufficient permissions/);
});

test('App.tsx clears isSyncingFromFirestore with a fallback timer if offline', () => {
  const appSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );

  assert.match(appSource, /offlineFallbackTimer/);
  assert.match(appSource, /setIsSyncingFromFirestore\(false\)/);
});

test('Named database isolation fails closed on missing, (default), placeholder, or production targets across client, admin, and emulator helpers', () => {
  // 1. Client & Admin named database assertions reject empty, (default), and placeholder values
  for (const invalidDb of ['', '   ', '(default)', 'remixed-firestore-database-id']) {
    assert.throws(() => assertValidConfiguredDatabaseId(invalidDb), /Fail-closed/);
    assert.throws(() => assertValidAdminDatabaseId(invalidDb), /databaseId/);
  }
  assert.equal(
    assertValidConfiguredDatabaseId(CONFIGURED_APP_DATABASE_ID),
    CONFIGURED_APP_DATABASE_ID
  );
  assert.equal(
    getConfiguredFirestoreDatabaseId(),
    firebaseConfig.firestoreDatabaseId
  );

  // 2. Emulator helper rejects production project ID and requires demo-* prefix
  assert.throws(() => assertIsolatedDemoProjectId(PRODUCTION_PROJECT_ID), /Fail-closed/);
  assert.throws(() => assertIsolatedDemoProjectId('some-live-project'), /demo-/);
  assert.equal(assertIsolatedDemoProjectId('demo-zawq-test'), 'demo-zawq-test');

  // 3. Emulator mock token helper builds valid EmulatorMockTokenOptions & rejects explicit uid
  const token = buildEmulatorMockUserToken('user_123', {
    email: 'user@example.com',
    email_verified: true,
    auth_time: 1700000000,
  });
  assert.equal(token.sub, 'user_123');
  assert.equal(token.user_id, 'user_123');
  assert.equal(token.email, 'user@example.com');
  assert.equal(token.email_verified, true);
  assert.throws(() => buildEmulatorMockUserToken('', { email: 'x@example.com' }), /non-empty uid/);
  const invalidTokenWithUid: Record<string, unknown> = { uid: 'spoof' };
  assert.throws(
    () => buildEmulatorMockUserToken('user_123', invalidTokenWithUid as Parameters<typeof buildEmulatorMockUserToken>[1]),
    /cannot define "uid"/
  );

  // 4. resolveIsolatedEmulatorConfig binds the configured named database and rejects (default) override
  const resolved = resolveIsolatedEmulatorConfig({
    projectId: 'demo-zawq-isolation',
    env: { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' },
  });
  assert.equal(resolved.databaseId, CONFIGURED_APP_DATABASE_ID);
  assert.throws(
    () =>
      resolveIsolatedEmulatorConfig({
        projectId: 'demo-zawq-isolation',
        env: {
          FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
          FIRESTORE_EMULATOR_DATABASE_ID: '(default)',
        },
      }),
    /cannot be "\(default\)"/
  );

  // 5. Missing firebase.json database ID fails closed
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zawq-emu-cfg-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'firebase.json'),
      JSON.stringify({ firestore: { rules: 'firestore.rules' } })
    );
    fs.writeFileSync(path.join(tmpDir, 'firestore.rules'), 'rules_version = "2";');
    assert.throws(
      () =>
        resolveIsolatedEmulatorConfig({
          projectId: 'demo-zawq-isolation',
          workspaceRoot: tmpDir,
          env: { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' },
        }),
      /Missing Firestore database ID/
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
