import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  firebaseApp,
  FIRESTORE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  testFirestoreConnection,
  handleFirestoreError,
} from '../src/services/firebase';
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
