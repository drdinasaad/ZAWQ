import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

import {
  DEFAULT_CI_FIREBASE_CONFIG,
  REQUIRED_FIREBASE_APPLET_CONFIG_FIELDS,
  buildCiFirebaseConfig,
  ensureCiFirebaseConfig,
  runCiConfigCli,
} from '../scripts/generate-ci-firebase-config.mjs';
import {
  PRODUCTION_DATABASE_ID,
  PRODUCTION_PROJECT_ID,
  verifyTargetConfig,
} from '../scripts/upload-products-admin.js';

describe('CI Firebase Configuration Strategy', () => {
  it('provides all required fields with clearly marked non-production defaults', () => {
    for (const field of REQUIRED_FIREBASE_APPLET_CONFIG_FIELDS) {
      const value = DEFAULT_CI_FIREBASE_CONFIG[field as keyof typeof DEFAULT_CI_FIREBASE_CONFIG];
      assert.equal(typeof value, 'string', `${field} must be a string`);
      assert.ok(value.trim().length > 0, `${field} must be non-empty`);
    }

    assert.ok(DEFAULT_CI_FIREBASE_CONFIG.projectId.startsWith('demo-'));
    assert.notEqual(DEFAULT_CI_FIREBASE_CONFIG.projectId, 'remixed-project-id');
    assert.notEqual(DEFAULT_CI_FIREBASE_CONFIG.projectId, PRODUCTION_PROJECT_ID);
    assert.notEqual(DEFAULT_CI_FIREBASE_CONFIG.firestoreDatabaseId, '(default)');
    assert.notEqual(
      DEFAULT_CI_FIREBASE_CONFIG.firestoreDatabaseId,
      'remixed-firestore-database-id'
    );
    assert.notEqual(DEFAULT_CI_FIREBASE_CONFIG.firestoreDatabaseId, PRODUCTION_DATABASE_ID);

    const targetCheck = verifyTargetConfig({ appletConfig: DEFAULT_CI_FIREBASE_CONFIG });
    assert.equal(targetCheck.verified, true);
    assert.equal(targetCheck.isProductionTarget, false);
  });

  it('initializes Firebase App, Auth, and named Firestore DB with CI dummy config without touching production', async () => {
    const ciApp = initializeApp(
      { ...DEFAULT_CI_FIREBASE_CONFIG },
      `ci-config-test-${Date.now()}`
    );
    try {
      const ciDb = getFirestore(ciApp, DEFAULT_CI_FIREBASE_CONFIG.firestoreDatabaseId);
      const ciAuth = getAuth(ciApp);

      assert.equal(ciApp.options.projectId, DEFAULT_CI_FIREBASE_CONFIG.projectId);
      assert.equal(ciDb.app.name, ciApp.name);
      assert.equal(ciAuth.app.name, ciApp.name);
    } finally {
      await deleteApp(ciApp);
    }
  });

  it('supports optional GitHub Actions JSON or CI_FIREBASE_* env overrides and fails closed on invalid values', () => {
    const fromJson = buildCiFirebaseConfig({
      FIREBASE_APPLET_CONFIG_JSON: JSON.stringify({
        projectId: 'demo-zawq-override',
        firestoreDatabaseId: 'ci-override-db',
        apiKey: 'ci-override-key',
      }),
    });
    assert.equal(fromJson.projectId, 'demo-zawq-override');
    assert.equal(fromJson.firestoreDatabaseId, 'ci-override-db');
    assert.equal(fromJson.apiKey, 'ci-override-key');
    assert.equal(fromJson.appId, DEFAULT_CI_FIREBASE_CONFIG.appId);

    const fromVars = buildCiFirebaseConfig({
      CI_FIREBASE_PROJECT_ID: 'demo-zawq-vars',
      CI_FIREBASE_DATABASE_ID: 'ci-vars-db',
    });
    assert.equal(fromVars.projectId, 'demo-zawq-vars');
    assert.equal(fromVars.authDomain, 'demo-zawq-vars.firebaseapp.com');
    assert.equal(fromVars.storageBucket, 'demo-zawq-vars.firebasestorage.app');
    assert.equal(fromVars.firestoreDatabaseId, 'ci-vars-db');

    assert.throws(
      () =>
        buildCiFirebaseConfig({
          CI_FIREBASE_PROJECT_ID: 'remixed-project-id',
        }),
      /remixed-project-id/
    );
    assert.throws(
      () =>
        buildCiFirebaseConfig({
          CI_FIREBASE_DATABASE_ID: '(default)',
        }),
      /\(default\)/
    );
    assert.throws(
      () =>
        buildCiFirebaseConfig({
          FIREBASE_APPLET_CONFIG_JSON: '{not-valid-json',
        }),
      /Invalid FIREBASE_APPLET_CONFIG_JSON/
    );
  });

  it('creates temporary CI config only when absent and never overwrites existing local configuration', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zawq-ci-firebase-'));
    try {
      const configPath = path.join(tmpDir, 'firebase-applet-config.json');

      const created = ensureCiFirebaseConfig({ targetPath: configPath, env: {} });
      assert.equal(created.written, true);
      assert.equal(created.skippedExisting, false);
      const writtenJson = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      assert.deepEqual(writtenJson, DEFAULT_CI_FIREBASE_CONFIG);

      const sentinel = JSON.stringify({ projectId: 'local-ai-studio-keep-me' });
      fs.writeFileSync(configPath, sentinel, 'utf8');

      const skipped = ensureCiFirebaseConfig({ targetPath: configPath, env: {} });
      assert.equal(skipped.written, false);
      assert.equal(skipped.skippedExisting, true);
      assert.equal(fs.readFileSync(configPath, 'utf8'), sentinel);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('refuses direct CLI execution outside CI unless --allow-local is provided', () => {
    assert.throws(
      () => runCiConfigCli([], {}),
      /Refusing to generate CI Firebase config outside CI/
    );
  });

  it('keeps firebase-applet-config.json in .gitignore, keeps tsconfig strict, and wires CI generation before lint/build/test', () => {
    const gitignore = fs.readFileSync(path.resolve(process.cwd(), '.gitignore'), 'utf8');
    assert.match(gitignore, /^firebase-applet-config\.json$/m);

    const tsconfig = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'tsconfig.json'), 'utf8')
    );
    const excluded: string[] = Array.isArray(tsconfig.exclude) ? tsconfig.exclude : [];
    assert.equal(excluded.includes('src/services/firebase.ts'), false);
    assert.equal(excluded.includes('tests/firestoreConnection.test.ts'), false);

    const workflow = fs.readFileSync(
      path.resolve(process.cwd(), '.github/workflows/test.yml'),
      'utf8'
    );
    const genIdx = workflow.indexOf('node scripts/generate-ci-firebase-config.mjs');
    const lintIdx = workflow.indexOf('bun run lint');
    const buildIdx = workflow.indexOf('bun run build');
    const testIdx = workflow.indexOf('bun run test');
    const e2eIdx = workflow.indexOf('bun run test:e2e');
    const firestoreRulesIdx = workflow.indexOf('bun run test:rules:prod && bun run test:rules:draft');
    const storageRulesIdx = workflow.indexOf('bun run test:rules:storage');
    const storageIntIdx = workflow.indexOf('bun run test:integration:storage');
    assert.ok(genIdx > 0, 'CI workflow must invoke generate-ci-firebase-config.mjs');
    assert.ok(
      genIdx < lintIdx &&
        lintIdx < buildIdx &&
        buildIdx < testIdx &&
        testIdx < firestoreRulesIdx &&
        firestoreRulesIdx < storageRulesIdx &&
        storageRulesIdx < e2eIdx &&
        e2eIdx < storageIntIdx
    );
    assert.match(workflow, /rm -f firebase-applet-config\.json/);
    assert.match(
      workflow,
      /firebase emulators:exec --only firestore --project demo-zawq-ci-nonprod "bun run test:e2e"/
    );
    assert.equal(workflow.includes(PRODUCTION_PROJECT_ID), false);

    const firebaseJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'firebase.json'), 'utf8')
    ) as {
      storage?: { rules?: string };
      emulators?: { auth?: { port?: number }; firestore?: { port?: number }; storage?: { port?: number } };
    };
    assert.equal(firebaseJson.storage?.rules, 'storage.rules');
    assert.equal(firebaseJson.emulators?.auth?.port, 9099);
    assert.equal(firebaseJson.emulators?.firestore?.port, 8080);
    assert.equal(firebaseJson.emulators?.storage?.port, 9199);
  });

  it('enforces non-production Firebase isolation and CI emulator requirement in playwright.config.ts', () => {
    const pwConfig = fs.readFileSync(
      path.resolve(process.cwd(), 'playwright.config.ts'),
      'utf8'
    );
    assert.match(pwConfig, /DEFAULT_E2E_PROJECT_ID = 'demo-zawq-ci-nonprod'/);
    assert.match(pwConfig, /DEFAULT_E2E_DATABASE_ID = 'ci-nonprod-zawq-db'/);
    assert.match(pwConfig, /delete env\.GOOGLE_APPLICATION_CREDENTIALS/);
    assert.match(pwConfig, /process\.env\.CI === 'true' && !process\.env\.FIRESTORE_EMULATOR_HOST/);
    assert.equal(pwConfig.includes(PRODUCTION_PROJECT_ID), false);
  });

  it('routes Firebase Admin Firestore cleanly to FIRESTORE_EMULATOR_HOST without ADC metadata lookup', async () => {
    const { execFileSync } = await import('node:child_process');
    const script = [
      "import { getFirebaseAdminProjectId, getConfiguredFirestoreDatabaseId, getFirebaseAdminFirestore } from './server/firebaseAdmin';",
      'const db = getFirebaseAdminFirestore();',
      'const settings = (db as unknown as { _settings?: Record<string, unknown> })._settings || {};',
      'console.log(JSON.stringify({',
      '  projectId: getFirebaseAdminProjectId(),',
      '  databaseId: getConfiguredFirestoreDatabaseId(),',
      '  servicePath: settings.servicePath,',
      '  port: settings.port,',
      '  ssl: settings.ssl,',
      '}));',
    ].join('\n');

    const stdout = execFileSync(
      'npx',
      ['tsx', '-e', script],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
          FIREBASE_PROJECT_ID: DEFAULT_CI_FIREBASE_CONFIG.projectId,
          FIRESTORE_DATABASE_ID: DEFAULT_CI_FIREBASE_CONFIG.firestoreDatabaseId,
          GOOGLE_APPLICATION_CREDENTIALS: '',
        },
        encoding: 'utf8',
      }
    ).trim();

    const parsed = JSON.parse(stdout.split('\n').pop() || '{}') as {
      projectId?: string;
      databaseId?: string;
      servicePath?: string;
      port?: number;
      ssl?: boolean;
    };
    assert.equal(parsed.projectId, DEFAULT_CI_FIREBASE_CONFIG.projectId);
    assert.equal(parsed.databaseId, DEFAULT_CI_FIREBASE_CONFIG.firestoreDatabaseId);
    assert.equal(parsed.servicePath, '127.0.0.1');
    assert.equal(parsed.port, 8080);
    assert.equal(parsed.ssl, false);
  });
});
