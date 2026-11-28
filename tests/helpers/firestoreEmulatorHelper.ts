import fs from 'node:fs';
import path from 'node:path';
import { deleteApp, FirebaseApp, initializeApp } from 'firebase/app';
import {
  connectFirestoreEmulator,
  EmulatorMockTokenOptions,
  Firestore,
  getFirestore,
  terminate,
} from 'firebase/firestore';
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

export const PRODUCTION_PROJECT_ID = 'alert-cascade-78f9p';
export const CONFIGURED_APP_DATABASE_ID =
  'ai-studio-zawqskincaredisc-689f95a0-a7aa-4b71-a1ef-efca92733c80';

export type IsolatedEmulatorTokenClaims = Omit<
  Partial<EmulatorMockTokenOptions>,
  'sub' | 'user_id' | 'uid'
> & {
  sub?: never;
  user_id?: never;
  uid?: never;
  [claim: string]: unknown;
};

export interface ResolveIsolatedEmulatorConfigOptions {
  projectId: string;
  rulesPath?: string;
  workspaceRoot?: string;
  env?: NodeJS.ProcessEnv;
}

export interface IsolatedEmulatorConfig {
  projectId: string;
  databaseId: string;
  rulesPath: string;
  emulatorHost: string;
  emulatorPort: number;
}

export interface NamedDbTestContext {
  firestore: () => Firestore;
}

export interface IsolatedEmulatorEnv {
  projectId: string;
  databaseId: string;
  baseEnv: RulesTestEnvironment;
  unauthenticatedContext: () => NamedDbTestContext;
  authenticatedContext: (
    uid: string,
    tokenOptions?: IsolatedEmulatorTokenClaims
  ) => NamedDbTestContext;
  withSecurityRulesDisabled: (
    callback: (context: NamedDbTestContext) => Promise<void>
  ) => Promise<void>;
  clearFirestore: () => Promise<void>;
  cleanup: () => Promise<void>;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function parseEmulatorHostPort(rawHost: string): { host: string; port: number } {
  const trimmed = rawHost.trim();
  if (!trimmed) {
    throw new Error(
      'Fail-closed: FIRESTORE_EMULATOR_HOST is empty. Refusing to initialize Firestore rules tests.'
    );
  }
  const lastColon = trimmed.lastIndexOf(':');
  if (lastColon <= 0) {
    throw new Error(
      `Fail-closed: Invalid FIRESTORE_EMULATOR_HOST "${trimmed}". Expected host:port.`
    );
  }
  const host = trimmed.slice(0, lastColon).trim();
  const port = Number(trimmed.slice(lastColon + 1).trim());
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new Error(
      `Fail-closed: Firestore emulator host "${host}" is not loopback. Refusing non-local connection.`
    );
  }
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(
      `Fail-closed: Invalid Firestore emulator port "${trimmed}".`
    );
  }
  return { host, port };
}

function assertValidNamedDatabaseId(databaseId: string, sourceLabel: string): void {
  const clean = typeof databaseId === 'string' ? databaseId.trim() : '';
  if (!clean) {
    throw new Error(
      `Fail-closed: Missing Firestore database ID in ${sourceLabel}. Refusing default database fallback.`
    );
  }
  if (clean === '(default)') {
    throw new Error(
      `Fail-closed: Database ID in ${sourceLabel} cannot be "(default)". Zawq requires an isolated named database.`
    );
  }
  if (clean === 'remixed-firestore-database-id') {
    throw new Error(
      `Fail-closed: Database ID in ${sourceLabel} is still set to placeholder "remixed-firestore-database-id".`
    );
  }
}

export function assertIsolatedDemoProjectId(projectId: string): string {
  const clean = typeof projectId === 'string' ? projectId.trim() : '';
  if (!clean) {
    throw new Error('Fail-closed: Emulator projectId must be a non-empty string.');
  }
  if (clean === PRODUCTION_PROJECT_ID) {
    throw new Error(
      `Fail-closed: Refusing to run tests against production project "${PRODUCTION_PROJECT_ID}".`
    );
  }
  if (clean === 'remixed-project-id') {
    throw new Error(
      'Fail-closed: Project ID cannot be placeholder "remixed-project-id".'
    );
  }
  if (!clean.startsWith('demo-')) {
    throw new Error(
      `Fail-closed: Emulator projectId "${clean}" must use the isolated "demo-" prefix.`
    );
  }
  return clean;
}

export function resolveIsolatedEmulatorConfig(
  options: ResolveIsolatedEmulatorConfigOptions
): IsolatedEmulatorConfig {
  const workspaceRoot = options.workspaceRoot
    ? path.resolve(options.workspaceRoot)
    : process.cwd();
  const env = options.env ?? process.env;
  const projectId = assertIsolatedDemoProjectId(options.projectId);

  const firebaseJsonPath = path.join(workspaceRoot, 'firebase.json');
  if (!fs.existsSync(firebaseJsonPath)) {
    throw new Error(
      `Fail-closed: Missing firebase.json at ${firebaseJsonPath}.`
    );
  }

  let firebaseJson: {
    firestore?: { database?: string; rules?: string };
    emulators?: { firestore?: { host?: string; port?: number } };
  };
  try {
    firebaseJson = JSON.parse(fs.readFileSync(firebaseJsonPath, 'utf8'));
  } catch (err) {
    throw new Error(
      `Fail-closed: Invalid firebase.json (${err instanceof Error ? err.message : String(err)}).`
    );
  }

  const firebaseJsonDb = firebaseJson?.firestore?.database || '';
  assertValidNamedDatabaseId(firebaseJsonDb, 'firebase.json#firestore.database');

  const appletConfigPath = path.join(workspaceRoot, 'firebase-applet-config.json');
  let appletProjectId = '';
  let appletDbId = '';
  if (fs.existsSync(appletConfigPath)) {
    let appletConfig: { projectId?: string; firestoreDatabaseId?: string };
    try {
      appletConfig = JSON.parse(fs.readFileSync(appletConfigPath, 'utf8'));
    } catch (err) {
      throw new Error(
        `Fail-closed: Invalid firebase-applet-config.json (${err instanceof Error ? err.message : String(err)}).`
      );
    }

    appletProjectId =
      typeof appletConfig.projectId === 'string' ? appletConfig.projectId.trim() : '';
    appletDbId =
      typeof appletConfig.firestoreDatabaseId === 'string'
        ? appletConfig.firestoreDatabaseId.trim()
        : '';

    assertValidNamedDatabaseId(
      appletDbId,
      'firebase-applet-config.json#firestoreDatabaseId'
    );
    if (appletProjectId === projectId && projectId === PRODUCTION_PROJECT_ID) {
      throw new Error(
        `Fail-closed: Test projectId cannot equal production projectId "${PRODUCTION_PROJECT_ID}".`
      );
    }
    if (appletProjectId && !appletProjectId.startsWith('demo-') && appletDbId !== firebaseJsonDb) {
      throw new Error(
        `Fail-closed: firebase.json database "${firebaseJsonDb}" disagrees with firebase-applet-config.json "${appletDbId}".`
      );
    }
  }

  const envDbId =
    typeof env.FIRESTORE_EMULATOR_DATABASE_ID === 'string'
      ? env.FIRESTORE_EMULATOR_DATABASE_ID.trim()
      : '';
  const databaseId =
    envDbId ||
    (appletProjectId.startsWith('demo-') && appletDbId ? appletDbId : '') ||
    firebaseJsonDb;
  assertValidNamedDatabaseId(databaseId, 'resolved emulator databaseId');

  const rawRulesPath =
    options.rulesPath || firebaseJson?.firestore?.rules || 'firestore.rules';
  const rulesPath = path.isAbsolute(rawRulesPath)
    ? rawRulesPath
    : path.resolve(workspaceRoot, rawRulesPath);
  if (!fs.existsSync(rulesPath)) {
    throw new Error(`Fail-closed: Security rules file not found at ${rulesPath}.`);
  }

  const rawEmulatorHost =
    (typeof env.FIRESTORE_EMULATOR_HOST === 'string' && env.FIRESTORE_EMULATOR_HOST.trim()) ||
    `${firebaseJson?.emulators?.firestore?.host || '127.0.0.1'}:${
      firebaseJson?.emulators?.firestore?.port || 8080
    }`;
  const { host: emulatorHost, port: emulatorPort } = parseEmulatorHostPort(rawEmulatorHost);

  return {
    projectId,
    databaseId,
    rulesPath,
    emulatorHost,
    emulatorPort,
  };
}

export function buildEmulatorMockUserToken(
  uid: string,
  tokenOptions: IsolatedEmulatorTokenClaims = {}
): EmulatorMockTokenOptions {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid) {
    throw new Error('authenticatedContext requires a non-empty uid.');
  }
  if ('uid' in tokenOptions && tokenOptions.uid !== undefined) {
    throw new Error('Emulator mock token claims cannot define "uid"; pass uid as the first argument.');
  }

  const { sub: _ignoredSub, user_id: _ignoredUserId, uid: _ignoredUid, ...restClaims } = tokenOptions;
  return {
    ...restClaims,
    sub: cleanUid,
    user_id: cleanUid,
  };
}

export async function createIsolatedEmulatorEnv(
  options: ResolveIsolatedEmulatorConfigOptions
): Promise<IsolatedEmulatorEnv> {
  const config = resolveIsolatedEmulatorConfig(options);

  const baseEnv = await initializeTestEnvironment({
    projectId: config.projectId,
    firestore: {
      host: config.emulatorHost,
      port: config.emulatorPort,
      rules: fs.readFileSync(config.rulesPath, 'utf8'),
    },
  });

  const cachedClients = new Map<
    string,
    { app: FirebaseApp; db: Firestore }
  >();
  let appCounter = 0;

  const getNamedDb = (
    cacheKey: string,
    mockUserToken?: 'owner' | EmulatorMockTokenOptions
  ): Firestore => {
    const existing = cachedClients.get(cacheKey);
    if (existing) {
      return existing.db;
    }

    appCounter += 1;
    const app = initializeApp(
      {
        projectId: config.projectId,
        apiKey: 'demo-emulator-api-key',
      },
      `emulator-${config.projectId}-${appCounter}`
    );
    const db = getFirestore(app, config.databaseId);
    connectFirestoreEmulator(
      db,
      config.emulatorHost,
      config.emulatorPort,
      mockUserToken ? { mockUserToken } : undefined
    );
    cachedClients.set(cacheKey, { app, db });
    return db;
  };

  return {
    projectId: config.projectId,
    databaseId: config.databaseId,
    baseEnv,
    unauthenticatedContext: () => ({
      firestore: () => getNamedDb('anon'),
    }),
    authenticatedContext: (uid: string, tokenOptions: IsolatedEmulatorTokenClaims = {}) => {
      const tokenPayload = buildEmulatorMockUserToken(uid, tokenOptions);
      const cacheKey = `auth:${uid.trim()}:${JSON.stringify(tokenPayload)}`;
      return {
        firestore: () => getNamedDb(cacheKey, tokenPayload),
      };
    },
    withSecurityRulesDisabled: async (callback) => {
      const ownerDb = getNamedDb('rules-disabled-owner', 'owner');
      await callback({ firestore: () => ownerDb });
    },
    clearFirestore: async () => {
      const url = `http://${config.emulatorHost}:${config.emulatorPort}/emulator/v1/projects/${encodeURIComponent(
        config.projectId
      )}/databases/${encodeURIComponent(config.databaseId)}/documents`;
      const response = await fetch(url, { method: 'DELETE' });
      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(
          `Failed to clear isolated emulator database "${config.databaseId}" (${response.status}): ${body}`
        );
      }
    },
    cleanup: async () => {
      for (const client of cachedClients.values()) {
        await terminate(client.db).catch(() => undefined);
        await deleteApp(client.app).catch(() => undefined);
      }
      cachedClients.clear();
      await baseEnv.cleanup();
    },
  };
}
