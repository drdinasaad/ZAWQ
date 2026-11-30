import { BrowserContext, Route } from '@playwright/test';

export interface IsolatedTestUser {
  localId: string;
  email: string;
  password: string;
  displayName: string;
  emailVerified: boolean;
  photoUrl: string;
  createdAtMs: number;
  lastLoginAtMs: number;
}

export interface FirebaseIsolationController {
  usersById: Map<string, IsolatedTestUser>;
  usersByEmail: Map<string, IsolatedTestUser>;
  interceptedExternalUrls: string[];
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/=+$/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function decodeBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function createFakeFirebaseIdToken(user: IsolatedTestUser): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = encodeBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'e2e-demo-key' }));
  const payload = encodeBase64Url(
    JSON.stringify({
      iss: 'https://securetoken.google.com/demo-zawq-e2e',
      aud: 'demo-zawq-e2e',
      auth_time: nowSec,
      user_id: user.localId,
      sub: user.localId,
      iat: nowSec,
      exp: nowSec + 3600,
      email: user.email,
      email_verified: user.emailVerified,
      name: user.displayName,
      firebase: {
        identities: { email: [user.email] },
        sign_in_provider: 'password',
      },
    })
  );
  return `${header}.${payload}.e2e-demo-signature`;
}

function parseUserIdFromToken(idToken: string | undefined): string | null {
  if (!idToken || typeof idToken !== 'string') return null;
  const parts = idToken.split('.');
  if (parts.length < 2) return null;
  try {
    const parsed = JSON.parse(decodeBase64Url(parts[1])) as {
      user_id?: string;
      sub?: string;
    };
    return parsed.user_id || parsed.sub || null;
  } catch {
    return null;
  }
}

function formatIdentityUser(user: IsolatedTestUser) {
  return {
    localId: user.localId,
    email: user.email,
    emailVerified: user.emailVerified,
    displayName: user.displayName,
    photoUrl: user.photoUrl,
    passwordHash: 'UkVEQUNURUQ=',
    passwordUpdatedAt: user.createdAtMs,
    validSince: String(Math.floor(user.createdAtMs / 1000)),
    createdAt: String(user.createdAtMs),
    lastLoginAt: String(user.lastLoginAtMs),
    providerUserInfo: [
      {
        providerId: 'password',
        displayName: user.displayName,
        federatedId: user.email,
        email: user.email,
        rawId: user.email,
      },
    ],
  };
}

function readJsonBody(route: Route): Record<string, unknown> {
  const raw = route.request().postData();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function parseFormOrJsonBody(route: Route): Record<string, string> {
  const raw = route.request().postData() || '';
  if (raw.trim().startsWith('{')) {
    const obj = readJsonBody(route);
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  }
  const params = new URLSearchParams(raw);
  const out: Record<string, string> = {};
  params.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

export async function installFirebaseNetworkIsolation(
  context: BrowserContext,
  seedUsers: IsolatedTestUser[] = []
): Promise<FirebaseIsolationController> {
  const usersById = new Map<string, IsolatedTestUser>();
  const usersByEmail = new Map<string, IsolatedTestUser>();
  const interceptedExternalUrls: string[] = [];

  for (const user of seedUsers) {
    usersById.set(user.localId, user);
    usersByEmail.set(user.email.toLowerCase(), user);
  }

  let userSeq = seedUsers.length + 1;

  const fulfillJson = (route: Route, status: number, body: unknown) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
      },
      body: JSON.stringify(body),
    });

  await context.route('**/*', async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return route.continue();
    }

    const host = parsedUrl.hostname.toLowerCase();
    const isLocalHost = host === '127.0.0.1' || host === 'localhost';
    if (isLocalHost) {
      return route.continue();
    }

    const isFirebaseOrGoogleEndpoint =
      host.endsWith('googleapis.com') ||
      host.endsWith('firebaseapp.com') ||
      host.endsWith('firebaseio.com') ||
      host.endsWith('firebasestorage.app') ||
      host === 'accounts.google.com' ||
      host === 'securetoken.google.com';

    if (!isFirebaseOrGoogleEndpoint) {
      return route.continue();
    }

    interceptedExternalUrls.push(url);

    if (method === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
          'access-control-allow-headers': '*',
        },
      });
    }

    if (host === 'identitytoolkit.googleapis.com') {
      const body = readJsonBody(route);
      const pathname = parsedUrl.pathname;

      if (pathname.endsWith('accounts:signUp')) {
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        if (!email || !password) {
          return fulfillJson(route, 400, {
            error: { code: 400, message: 'MISSING_EMAIL_OR_PASSWORD' },
          });
        }
        if (usersByEmail.has(email)) {
          return fulfillJson(route, 400, {
            error: { code: 400, message: 'EMAIL_EXISTS' },
          });
        }
        const nowMs = Date.now();
        const localId = `demo-e2e-uid-${userSeq++}`;
        const newUser: IsolatedTestUser = {
          localId,
          email,
          password,
          displayName: typeof body.displayName === 'string' ? body.displayName : 'Zawq Member',
          emailVerified: true,
          photoUrl: '',
          createdAtMs: nowMs,
          lastLoginAtMs: nowMs,
        };
        usersById.set(localId, newUser);
        usersByEmail.set(email, newUser);
        return fulfillJson(route, 200, {
          kind: 'identitytoolkit#SignupNewUserResponse',
          idToken: createFakeFirebaseIdToken(newUser),
          email: newUser.email,
          refreshToken: `e2e-refresh-${newUser.localId}`,
          expiresIn: '3600',
          localId: newUser.localId,
        });
      }

      if (pathname.endsWith('accounts:signInWithPassword')) {
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const user = usersByEmail.get(email);
        if (!user || user.password !== password) {
          return fulfillJson(route, 400, {
            error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' },
          });
        }
        user.lastLoginAtMs = Date.now();
        return fulfillJson(route, 200, {
          kind: 'identitytoolkit#VerifyPasswordResponse',
          localId: user.localId,
          email: user.email,
          displayName: user.displayName,
          idToken: createFakeFirebaseIdToken(user),
          registered: true,
          refreshToken: `e2e-refresh-${user.localId}`,
          expiresIn: '3600',
        });
      }

      if (pathname.endsWith('accounts:lookup')) {
        const uid = parseUserIdFromToken(
          typeof body.idToken === 'string' ? body.idToken : undefined
        );
        const user = uid ? usersById.get(uid) : undefined;
        if (!user) {
          return fulfillJson(route, 400, {
            error: { code: 400, message: 'INVALID_ID_TOKEN' },
          });
        }
        return fulfillJson(route, 200, {
          kind: 'identitytoolkit#GetAccountInfoResponse',
          users: [formatIdentityUser(user)],
        });
      }

      if (pathname.endsWith('accounts:update')) {
        const uid = parseUserIdFromToken(
          typeof body.idToken === 'string' ? body.idToken : undefined
        );
        const user = uid ? usersById.get(uid) : undefined;
        if (!user) {
          return fulfillJson(route, 400, {
            error: { code: 400, message: 'INVALID_ID_TOKEN' },
          });
        }
        if (typeof body.displayName === 'string' && body.displayName.trim()) {
          user.displayName = body.displayName.trim();
        }
        if (typeof body.photoUrl === 'string') {
          user.photoUrl = body.photoUrl;
        }
        return fulfillJson(route, 200, {
          kind: 'identitytoolkit#SetAccountInfoResponse',
          localId: user.localId,
          email: user.email,
          displayName: user.displayName,
          photoUrl: user.photoUrl,
          providerUserInfo: formatIdentityUser(user).providerUserInfo,
          idToken: createFakeFirebaseIdToken(user),
          refreshToken: `e2e-refresh-${user.localId}`,
          expiresIn: '3600',
        });
      }

      if (pathname.endsWith('accounts:sendOobCode')) {
        return fulfillJson(route, 200, {
          kind: 'identitytoolkit#GetOobConfirmationCodeResponse',
          email: typeof body.email === 'string' ? body.email : '',
        });
      }

      return fulfillJson(route, 400, {
        error: { code: 400, message: 'E2E_UNSUPPORTED_AUTH_OPERATION' },
      });
    }

    if (host === 'securetoken.googleapis.com') {
      const form = parseFormOrJsonBody(route);
      const refreshToken = form.refresh_token || '';
      const uid = refreshToken.replace(/^e2e-refresh-/, '');
      const user = usersById.get(uid);
      if (!user) {
        return fulfillJson(route, 400, {
          error: { code: 400, message: 'INVALID_REFRESH_TOKEN' },
        });
      }
      const idToken = createFakeFirebaseIdToken(user);
      return fulfillJson(route, 200, {
        access_token: idToken,
        expires_in: '3600',
        token_type: 'Bearer',
        refresh_token: `e2e-refresh-${user.localId}`,
        id_token: idToken,
        user_id: user.localId,
        project_id: 'demo-zawq-e2e',
      });
    }

    if (host === 'firestore.googleapis.com') {
      // Fail fast with PERMISSION_DENIED so live/prod Firestore is never reached
      // and the app cleanly stays in local/session isolation mode without stalls.
      return fulfillJson(route, 403, [
        {
          error: {
            code: 403,
            message: 'Isolated E2E mode blocks live Firestore network requests.',
            status: 'PERMISSION_DENIED',
          },
        },
      ]);
    }

    return route.abort();
  });

  return {
    usersById,
    usersByEmail,
    interceptedExternalUrls,
  };
}
