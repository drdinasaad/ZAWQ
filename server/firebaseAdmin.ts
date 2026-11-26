import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { App, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { Auth, DecodedIdToken, getAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CONFIG_PATH = path.resolve(__dirname, '../firebase-applet-config.json');

interface FirebaseAppletConfig {
  projectId?: string;
}

function loadConfiguredProjectId(): string {
  const envProjectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    ''
  ).trim();
  if (envProjectId) {
    return envProjectId;
  }

  if (!fs.existsSync(CONFIG_PATH)) {
    throw new Error(
      'Firebase configuration file firebase-applet-config.json was not found.'
    );
  }

  const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as FirebaseAppletConfig;
  const projectId = typeof raw.projectId === 'string' ? raw.projectId.trim() : '';

  if (!projectId || projectId === 'remixed-project-id') {
    throw new Error(
      'Firebase projectId is missing or still set to a placeholder in firebase-applet-config.json.'
    );
  }

  return projectId;
}

let cachedAdminApp: App | null = null;
let cachedAdminAuth: Auth | null = null;

export function getFirebaseAdminProjectId(): string {
  return loadConfiguredProjectId();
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
 * Verifies a Firebase ID token using Google's public x509 certificates for this project
 * (`checkRevoked = false` so ordinary signature, issuer, audience, and expiry checks work
 * without requiring service-account IAM permissions on Starter Tier / preview runtimes).
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  const adminAuth = getFirebaseAdminAuth();
  return adminAuth.verifyIdToken(idToken, false);
}
