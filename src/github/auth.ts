const TOKEN_KEY = 'github-maintenance-token';
const CLIENT_ID_KEY = 'github-maintenance-client-id';
const OAUTH_STATE_KEY = 'github-maintenance-oauth-state';
const OAUTH_VERIFIER_KEY = 'github-maintenance-oauth-verifier';
const OAUTH_HANDLED_PREFIX = 'github-maintenance-oauth-handled';

const SCOPES = ['repo', 'delete_repo'];

// Token exchange runs through a local Vite server endpoint so the client secret
// never ships to the browser.
const TOKEN_EXCHANGE_URL = '/api/github/token';

export function getStoredClientId(): string {
  const fromEnv = import.meta.env.VITE_GITHUB_CLIENT_ID?.trim();
  if (fromEnv) return fromEnv;
  return localStorage.getItem(CLIENT_ID_KEY)?.trim() ?? '';
}

export function storeClientId(clientId: string) {
  localStorage.setItem(CLIENT_ID_KEY, clientId.trim());
}

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function storeToken(token: string) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

export function getRedirectUri(): string {
  return window.location.origin;
}

export function createPatUrl(): string {
  const params = new URLSearchParams({
    scopes: SCOPES.join(','),
    description: 'GitHub Maintenance',
  });
  return `https://github.com/settings/tokens/new?${params}`;
}

export function createOAuthAppUrl(): string {
  const params = new URLSearchParams({
    name: 'GitHub Maintenance',
    url: 'http://localhost:5173',
    callback: 'http://localhost:5173',
  });
  return `https://github.com/settings/applications/new?${params}`;
}

export interface OAuthCallback {
  code: string;
  state: string;
}

export function markOAuthCallbackHandled(code: string) {
  sessionStorage.setItem(`${OAUTH_HANDLED_PREFIX}:${code}`, '1');
}

export function wasOAuthCallbackHandled(code: string): boolean {
  return sessionStorage.getItem(`${OAUTH_HANDLED_PREFIX}:${code}`) === '1';
}

export function readOAuthCallback(): OAuthCallback | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const state = params.get('state');
  const error = params.get('error');
  const errorDescription = params.get('error_description');

  if (error) {
    throw new Error(errorDescription ?? error);
  }

  if (!code || !state) {
    return null;
  }

  return { code, state };
}

export function clearOAuthCallbackFromUrl() {
  const url = new URL(window.location.href);
  url.search = '';
  window.history.replaceState({}, document.title, url.toString());
}

function clearOAuthSession() {
  sessionStorage.removeItem(OAUTH_STATE_KEY);
  sessionStorage.removeItem(OAUTH_VERIFIER_KEY);
}

function oauthFormBody(values: Record<string, string>) {
  return new URLSearchParams(values).toString();
}

function randomString(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const bytes = new Uint8Array(digest);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function parseOAuthError(response: Response, fallback: string): Promise<never> {
  const text = await response.text();
  try {
    const payload = JSON.parse(text) as {
      error?: string;
      error_description?: string;
      message?: string;
    };
    throw new Error(
      payload.error_description ??
        payload.message ??
        payload.error ??
        fallback,
    );
  } catch (error) {
    if (error instanceof Error && error.message !== fallback) {
      throw error;
    }
    throw new Error(text || `${fallback} (${response.status})`);
  }
}

export async function redirectToGitHub(clientId: string): Promise<void> {
  const state = randomString(16);
  const verifier = randomString(48);
  const challenge = await sha256Base64Url(verifier);

  sessionStorage.setItem(OAUTH_STATE_KEY, state);
  sessionStorage.setItem(OAUTH_VERIFIER_KEY, verifier);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri(),
    scope: SCOPES.join(' '),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });

  window.location.assign(`https://github.com/login/oauth/authorize?${params.toString()}`);
}

export async function exchangeOAuthCode(
  clientId: string,
  callback: OAuthCallback,
): Promise<string> {
  const expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
  const verifier = sessionStorage.getItem(OAUTH_VERIFIER_KEY);

  if (!expectedState || !verifier) {
    throw new Error('OAuth session expired. Click Sign in with GitHub to try again.');
  }

  if (callback.state !== expectedState) {
    throw new Error('OAuth state mismatch. Click Sign in with GitHub to try again.');
  }

  const response = await fetch(TOKEN_EXCHANGE_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      code: callback.code,
      redirect_uri: getRedirectUri(),
      code_verifier: verifier,
    }),
  });

  clearOAuthSession();

  if (!response.ok) {
    await parseOAuthError(response, 'Could not complete GitHub sign-in');
  }

  const payload = (await response.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!payload.access_token) {
    throw new Error(
      payload.error_description ?? payload.error ?? 'GitHub did not return an access token',
    );
  }

  return payload.access_token;
}
