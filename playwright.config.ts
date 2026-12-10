import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const PREINSTALLED_CHROMIUM_SHELL =
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const HAS_BUILT_DIST = fs.existsSync(
  path.resolve(import.meta.dirname, 'dist', 'index.html')
);

function resolveChromiumExecutable(): string | undefined {
  const fromEnv = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) {
    return fromEnv;
  }
  if (fs.existsSync(PREINSTALLED_CHROMIUM_SHELL)) {
    return PREINSTALLED_CHROMIUM_SHELL;
  }
  return undefined;
}

const DEFAULT_E2E_PROJECT_ID = 'demo-zawq-ci-nonprod';
const DEFAULT_E2E_DATABASE_ID = 'ci-nonprod-zawq-db';

function resolveSafeNonProdE2eFirebaseIds(): {
  projectId: string;
  databaseId: string;
} {
  let fileProjectId = '';
  let fileDatabaseId = '';
  const configPath = path.resolve(import.meta.dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
        projectId?: unknown;
        firestoreDatabaseId?: unknown;
      };
      if (typeof parsed.projectId === 'string') fileProjectId = parsed.projectId.trim();
      if (typeof parsed.firestoreDatabaseId === 'string') {
        fileDatabaseId = parsed.firestoreDatabaseId.trim();
      }
    } catch {
      // Ignore malformed file and fall back to safe non-production defaults
    }
  }

  const envProjectId = process.env.CI_FIREBASE_PROJECT_ID?.trim() || '';
  const projectId = envProjectId.startsWith('demo-')
    ? envProjectId
    : fileProjectId.startsWith('demo-')
    ? fileProjectId
    : DEFAULT_E2E_PROJECT_ID;

  const envDbId = process.env.CI_FIREBASE_DATABASE_ID?.trim() || '';
  const isValidDb = (id: string) =>
    Boolean(id) && id !== '(default)' && id !== 'remixed-firestore-database-id';
  const databaseId = isValidDb(envDbId)
    ? envDbId
    : fileProjectId.startsWith('demo-') && isValidDb(fileDatabaseId)
    ? fileDatabaseId
    : DEFAULT_E2E_DATABASE_ID;

  return { projectId, databaseId };
}

function buildE2eWebServerEnv(): Record<string, string> {
  if (process.env.CI === 'true' && !process.env.FIRESTORE_EMULATOR_HOST?.trim()) {
    throw new Error(
      'Fail-closed: CI Playwright E2E requires FIRESTORE_EMULATOR_HOST (run inside firebase emulators:exec --only firestore --project demo-zawq-ci-nonprod).'
    );
  }

  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string') {
      env[key] = value;
    }
  }

  // Never allow real ADC service-account credentials or production Firebase targets in E2E
  delete env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!env.FIRESTORE_EMULATOR_HOST?.trim()) {
    env.METADATA_SERVER_DETECTION = 'none';
  }

  const safeIds = resolveSafeNonProdE2eFirebaseIds();
  env.FIREBASE_PROJECT_ID = safeIds.projectId;
  env.FIRESTORE_DATABASE_ID = safeIds.databaseId;
  env.PORT = '4173';
  env.NODE_ENV = 'production';
  return env;
}

const executablePath = resolveChromiumExecutable();

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  webServer: {
    command: HAS_BUILT_DIST
      ? 'npx tsx server.ts'
      : 'npm run build && npx tsx server.ts',
    url: 'http://127.0.0.1:4173',
    env: buildE2eWebServerEnv(),
    reuseExistingServer: false,
    timeout: 90_000,
  },
});
