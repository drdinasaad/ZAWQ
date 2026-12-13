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

const DEFAULT_EMU_PROJECT_ID = 'demo-zawq-ci-nonprod';
const DEFAULT_EMU_DATABASE_ID = 'ci-nonprod-zawq-db';

function resolveEmulatorSafeIds(): { projectId: string; databaseId: string } {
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
      // Fall back to safe defaults
    }
  }

  const envProjectId = process.env.CI_FIREBASE_PROJECT_ID?.trim() || '';
  const projectId = envProjectId.startsWith('demo-')
    ? envProjectId
    : fileProjectId.startsWith('demo-')
    ? fileProjectId
    : DEFAULT_EMU_PROJECT_ID;

  const envDbId = process.env.CI_FIREBASE_DATABASE_ID?.trim() || '';
  const isValidDb = (id: string) =>
    Boolean(id) && id !== '(default)' && id !== 'remixed-firestore-database-id';
  const databaseId = isValidDb(envDbId)
    ? envDbId
    : fileProjectId.startsWith('demo-') && isValidDb(fileDatabaseId)
    ? fileDatabaseId
    : DEFAULT_EMU_DATABASE_ID;

  return { projectId, databaseId };
}

function buildEmulatorWebServerEnv(): Record<string, string> {
  const missingEmulators = [
    'FIREBASE_AUTH_EMULATOR_HOST',
    'FIRESTORE_EMULATOR_HOST',
    'FIREBASE_STORAGE_EMULATOR_HOST',
  ].filter((key) => !process.env[key]?.trim());

  if (missingEmulators.length > 0) {
    throw new Error(
      `Fail-closed: Real Emulator integration tests require ${missingEmulators.join(
        ', '
      )} (run via: firebase emulators:exec --only auth,firestore,storage --project demo-zawq-ci-nonprod "bun run test:e2e:emulator").`
    );
  }

  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string') {
      env[key] = value;
    }
  }

  delete env.GOOGLE_APPLICATION_CREDENTIALS;
  const safeIds = resolveEmulatorSafeIds();
  env.FIREBASE_PROJECT_ID = safeIds.projectId;
  env.FIRESTORE_DATABASE_ID = safeIds.databaseId;
  env.PORT = '4174';
  env.NODE_ENV = 'production';
  return env;
}

const executablePath = resolveChromiumExecutable();

export default defineConfig({
  testDir: './e2e-emulator',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4174',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  webServer: {
    command: HAS_BUILT_DIST
      ? 'npx tsx server.ts'
      : 'npm run build && npx tsx server.ts',
    url: 'http://127.0.0.1:4174',
    env: buildEmulatorWebServerEnv(),
    reuseExistingServer: false,
    timeout: 90_000,
  },
});
