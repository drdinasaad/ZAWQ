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
    env: {
      ...process.env,
      PORT: '4173',
      NODE_ENV: 'production',
    },
    reuseExistingServer: false,
    timeout: 90_000,
  },
});
