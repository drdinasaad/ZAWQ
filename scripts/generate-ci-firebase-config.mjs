import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_APPLET_CONFIG_OUTPUT_PATH = path.resolve(
  __dirname,
  '../firebase-applet-config.json'
);

export const REQUIRED_FIREBASE_APPLET_CONFIG_FIELDS = Object.freeze([
  'projectId',
  'appId',
  'apiKey',
  'authDomain',
  'firestoreDatabaseId',
  'storageBucket',
  'messagingSenderId',
  'measurementId',
  'oAuthClientId',
  'recaptchaSiteKey',
]);

/**
 * Clearly marked non-production Firebase configuration used exclusively in CI
 * checkouts where `firebase-applet-config.json` is intentionally absent (.gitignore).
 *
 * Uses Firebase's `demo-*` project naming convention and an explicit non-production
 * named database ID so TypeScript checking, Vite bundling, and unit tests pass
 * without exposing real credentials or connecting to production Firebase.
 */
export const DEFAULT_CI_FIREBASE_CONFIG = Object.freeze({
  projectId: 'demo-zawq-ci-nonprod',
  appId: '1:000000000000:web:0000000000000000000000',
  apiKey: 'ci-nonprod-dummy-api-key',
  authDomain: 'demo-zawq-ci-nonprod.firebaseapp.com',
  firestoreDatabaseId: 'ci-nonprod-zawq-db',
  storageBucket: 'demo-zawq-ci-nonprod.firebasestorage.app',
  messagingSenderId: '000000000000',
  measurementId: 'G-CI00000000',
  oAuthClientId: '000000000000-cinonprod.apps.googleusercontent.com',
  recaptchaSiteKey: 'ci-nonprod-recaptcha-site-key',
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validateCiConfigValues(config) {
  for (const field of REQUIRED_FIREBASE_APPLET_CONFIG_FIELDS) {
    const val = config[field];
    if (typeof val !== 'string' || !val.trim()) {
      throw new Error(`CI Firebase config field "${field}" must be a non-empty string.`);
    }
  }

  if (config.projectId === 'remixed-project-id') {
    throw new Error('CI Firebase config "projectId" cannot be "remixed-project-id".');
  }
  if (config.firestoreDatabaseId === 'remixed-firestore-database-id') {
    throw new Error(
      'CI Firebase config "firestoreDatabaseId" cannot be "remixed-firestore-database-id".'
    );
  }
  if (config.firestoreDatabaseId === '(default)') {
    throw new Error(
      'CI Firebase config "firestoreDatabaseId" cannot be "(default)"; Zawq requires a named database ID.'
    );
  }
}

/**
 * Builds the CI Firebase config object from optional GitHub Actions variables/secrets
 * (`FIREBASE_APPLET_CONFIG_JSON` or `CI_FIREBASE_*`) with safe non-production defaults.
 */
export function buildCiFirebaseConfig(env = process.env) {
  const rawJson =
    typeof env.FIREBASE_APPLET_CONFIG_JSON === 'string'
      ? env.FIREBASE_APPLET_CONFIG_JSON.trim()
      : '';

  if (rawJson) {
    let parsed;
    try {
      parsed = JSON.parse(rawJson);
    } catch (err) {
      throw new Error(
        `Invalid FIREBASE_APPLET_CONFIG_JSON: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    if (!isPlainObject(parsed)) {
      throw new Error('FIREBASE_APPLET_CONFIG_JSON must parse to a JSON object.');
    }

    const merged = { ...DEFAULT_CI_FIREBASE_CONFIG };
    for (const field of REQUIRED_FIREBASE_APPLET_CONFIG_FIELDS) {
      if (typeof parsed[field] === 'string' && parsed[field].trim()) {
        merged[field] = parsed[field].trim();
      } else if (field === 'projectId' || field === 'firestoreDatabaseId') {
        throw new Error(
          `FIREBASE_APPLET_CONFIG_JSON is missing required non-empty "${field}".`
        );
      }
    }
    validateCiConfigValues(merged);
    return merged;
  }

  const pickEnv = (key, fallback) => {
    const val = env[key];
    return typeof val === 'string' && val.trim() ? val.trim() : fallback;
  };

  const projectId = pickEnv('CI_FIREBASE_PROJECT_ID', DEFAULT_CI_FIREBASE_CONFIG.projectId);
  const config = {
    projectId,
    appId: pickEnv('CI_FIREBASE_APP_ID', DEFAULT_CI_FIREBASE_CONFIG.appId),
    apiKey: pickEnv('CI_FIREBASE_API_KEY', DEFAULT_CI_FIREBASE_CONFIG.apiKey),
    authDomain: pickEnv('CI_FIREBASE_AUTH_DOMAIN', `${projectId}.firebaseapp.com`),
    firestoreDatabaseId: pickEnv(
      'CI_FIREBASE_DATABASE_ID',
      DEFAULT_CI_FIREBASE_CONFIG.firestoreDatabaseId
    ),
    storageBucket: pickEnv('CI_FIREBASE_STORAGE_BUCKET', `${projectId}.firebasestorage.app`),
    messagingSenderId: pickEnv(
      'CI_FIREBASE_MESSAGING_SENDER_ID',
      DEFAULT_CI_FIREBASE_CONFIG.messagingSenderId
    ),
    measurementId: pickEnv(
      'CI_FIREBASE_MEASUREMENT_ID',
      DEFAULT_CI_FIREBASE_CONFIG.measurementId
    ),
    oAuthClientId: pickEnv(
      'CI_FIREBASE_OAUTH_CLIENT_ID',
      DEFAULT_CI_FIREBASE_CONFIG.oAuthClientId
    ),
    recaptchaSiteKey: pickEnv(
      'CI_FIREBASE_RECAPTCHA_SITE_KEY',
      DEFAULT_CI_FIREBASE_CONFIG.recaptchaSiteKey
    ),
  };

  validateCiConfigValues(config);
  return config;
}

/**
 * Writes a temporary `firebase-applet-config.json` ONLY when it does not already exist
 * (unless `force: true` is explicitly passed), preserving local AI Studio development files.
 */
export function ensureCiFirebaseConfig({
  targetPath = DEFAULT_APPLET_CONFIG_OUTPUT_PATH,
  env = process.env,
  fsImpl = fs,
  force = false,
} = {}) {
  if (!force && fsImpl.existsSync(targetPath)) {
    return {
      written: false,
      skippedExisting: true,
      path: targetPath,
    };
  }

  const config = buildCiFirebaseConfig(env);
  fsImpl.mkdirSync(path.dirname(targetPath), { recursive: true });
  fsImpl.writeFileSync(targetPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');

  return {
    written: true,
    skippedExisting: false,
    path: targetPath,
    projectId: config.projectId,
    firestoreDatabaseId: config.firestoreDatabaseId,
  };
}

export function runCiConfigCli(argv = process.argv.slice(2), env = process.env) {
  const isCi = env.CI === 'true' || env.GITHUB_ACTIONS === 'true';
  const allowLocal = argv.includes('--allow-local');
  if (!isCi && !allowLocal) {
    throw new Error(
      'Refusing to generate CI Firebase config outside CI unless --allow-local is passed.'
    );
  }

  const result = ensureCiFirebaseConfig({ env });

  if (typeof env.GITHUB_OUTPUT === 'string' && env.GITHUB_OUTPUT.trim()) {
    fs.appendFileSync(
      env.GITHUB_OUTPUT,
      `created=${result.written ? 'true' : 'false'}\n`,
      'utf8'
    );
  }

  if (result.skippedExisting) {
    console.log(
      `Existing firebase-applet-config.json detected at ${result.path}; preserving local config.`
    );
  } else {
    console.log(
      `Generated temporary CI firebase-applet-config.json (projectId=${result.projectId}, firestoreDatabaseId=${result.firestoreDatabaseId}).`
    );
  }

  return result;
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  runCiConfigCli();
}
