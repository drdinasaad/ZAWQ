import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { App, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { Auth, DecodedIdToken, getAuth } from 'firebase-admin/auth';
import { Firestore, getFirestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CONFIG_PATH = path.resolve(__dirname, '../firebase-applet-config.json');

export const PRIMARY_ADMIN_EMAIL = 'dinasaad808@gmail.com';

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function readAppletConfigFile(): FirebaseAppletConfig | null {
  if (!fs.existsSync(CONFIG_PATH)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as FirebaseAppletConfig;
}

export function assertValidAdminDatabaseId(rawDatabaseId?: string): string {
  const resolved = typeof rawDatabaseId === 'string' ? rawDatabaseId.trim() : '';
  if (!resolved) {
    throw new Error(
      'Firestore databaseId is missing. ZAWQ requires the configured named database ID.'
    );
  }
  if (resolved === '(default)' || resolved === 'remixed-firestore-database-id') {
    throw new Error(
      `Invalid Firestore databaseId "${resolved}". Default or placeholder database IDs are not permitted.`
    );
  }
  return resolved;
}

function loadConfiguredProjectId(): string {
  const envProjectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    ''
  ).trim();
  if (envProjectId) {
    if (envProjectId === 'remixed-project-id') {
      throw new Error(
        'Firebase projectId environment variable cannot be placeholder "remixed-project-id".'
      );
    }
    return envProjectId;
  }

  const raw = readAppletConfigFile();
  if (!raw) {
    throw new Error(
      'Firebase configuration file firebase-applet-config.json was not found.'
    );
  }

  const projectId = typeof raw.projectId === 'string' ? raw.projectId.trim() : '';

  if (!projectId || projectId === 'remixed-project-id') {
    throw new Error(
      'Firebase projectId is missing or still set to a placeholder in firebase-applet-config.json.'
    );
  }

  return projectId;
}

function loadConfiguredDatabaseId(explicitDatabaseId?: string): string {
  const override = typeof explicitDatabaseId === 'string' ? explicitDatabaseId.trim() : '';
  const envDbId = (process.env.FIRESTORE_DATABASE_ID || '').trim();
  const fileConfig = readAppletConfigFile();
  const fileDbId =
    typeof fileConfig?.firestoreDatabaseId === 'string'
      ? fileConfig.firestoreDatabaseId.trim()
      : '';

  return assertValidAdminDatabaseId(override || envDbId || fileDbId);
}

let cachedAdminApp: App | null = null;
let cachedAdminAuth: Auth | null = null;
const cachedAdminFirestores = new Map<string, Firestore>();

export function getFirebaseAdminProjectId(): string {
  return loadConfiguredProjectId();
}

export function getConfiguredFirestoreDatabaseId(explicitDatabaseId?: string): string {
  return loadConfiguredDatabaseId(explicitDatabaseId);
}

export function getFirebaseAdminApp(): App {
  if (cachedAdminApp) {
    return cachedAdminApp;
  }

  const projectId = loadConfiguredProjectId();
  cachedAdminApp = getApps().length ? getApp() : initializeApp({ projectId });
  return cachedAdminApp;
}

export function getFirebaseAdminAuth(): Auth {
  if (cachedAdminAuth) {
    return cachedAdminAuth;
  }
  cachedAdminAuth = getAuth(getFirebaseAdminApp());
  return cachedAdminAuth;
}

/**
 * Returns a Firebase Admin Firestore instance explicitly bound to the configured named database ID
 * (never implicitly falling back to `(default)`).
 */
export function getFirebaseAdminFirestore(explicitDatabaseId?: string): Firestore {
  const databaseId = loadConfiguredDatabaseId(explicitDatabaseId);
  const existing = cachedAdminFirestores.get(databaseId);
  if (existing) {
    return existing;
  }
  const db = getFirestore(getFirebaseAdminApp(), databaseId);
  cachedAdminFirestores.set(databaseId, db);
  return db;
}

/**
 * Verifies a Firebase ID token using Google's public x509 certificates for this project
 * (`checkRevoked = false` so ordinary signature, issuer, audience, and expiry checks work
 * without requiring service-account IAM permissions on Starter Tier / preview runtimes).
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  const adminAuth = getFirebaseAdminAuth();
  return adminAuth.verifyIdToken(idToken, false);
}
