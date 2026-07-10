import { useEffect, useState } from 'react';
import { GitHubClient } from '../github/api';
import {
  clearOAuthCallbackFromUrl,
  clearToken,
  createOAuthAppUrl,
  createPatUrl,
  exchangeOAuthCode,
  getStoredClientId,
  getStoredToken,
  markOAuthCallbackHandled,
  readOAuthCallback,
  redirectToGitHub,
  storeClientId,
  storeToken,
  wasOAuthCallbackHandled,
} from '../github/auth';
import type { GitHubUser } from '../types';

interface AuthPanelProps {
  onAuthenticated: (client: GitHubClient, user: GitHubUser) => void;
}

type AuthMode = 'github' | 'token';

export function AuthPanel({ onAuthenticated }: AuthPanelProps) {
  const [mode, setMode] = useState<AuthMode>('github');
  const [clientIdInput, setClientIdInput] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const envClientId = import.meta.env.VITE_GITHUB_CLIENT_ID?.trim() ?? '';
  const hasEnvClientId = Boolean(envClientId);
  const resolvedClientId = getStoredClientId() || clientIdInput.trim();

  useEffect(() => {
    void initializeAuth();
  }, []);

  async function initializeAuth() {
    setLoading(true);
    setError(null);

    try {
      const callback = readOAuthCallback();
      if (callback) {
        if (wasOAuthCallbackHandled(callback.code)) {
          clearOAuthCallbackFromUrl();
          return;
        }

        markOAuthCallbackHandled(callback.code);
        setStatusMessage('Completing GitHub sign-in…');
        const clientId = getStoredClientId();
        if (!clientId) {
          throw new Error(
            'Missing OAuth Client ID after redirect. Restart npm run dev and sign in again.',
          );
        }

        const accessToken = await exchangeOAuthCode(clientId, callback);
        clearOAuthCallbackFromUrl();
        await authenticateWithToken(accessToken, false);
        return;
      }

      const saved = getStoredToken();
      if (saved) {
        await authenticateWithToken(saved, false);
      }
    } catch (err) {
      clearOAuthCallbackFromUrl();
      setError(err instanceof Error ? err.message : 'Authentication failed');
      clearToken();
    } finally {
      setLoading(false);
      setStatusMessage(null);
    }
  }

  async function authenticateWithToken(value: string, showEmptyError = true) {
    const trimmed = value.trim();
    if (!trimmed) {
      if (showEmptyError) setError('Enter a GitHub personal access token.');
      return;
    }

    setLoading(true);
    setError(null);
    setStatusMessage(null);

    try {
      const client = new GitHubClient(trimmed);
      const user = await client.validateToken();
      storeToken(trimmed);
      onAuthenticated(client, user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
      clearToken();
    } finally {
      setLoading(false);
    }
  }

  async function startGitHubSignIn() {
    const trimmedClientId = resolvedClientId;
    if (!trimmedClientId) {
      setError(
        hasEnvClientId
          ? 'Client ID is missing. Restart the dev server after changing .env, or paste the Client ID below.'
          : 'Add your OAuth App Client ID below, or run npm run setup.',
      );
      return;
    }

    setError(null);
    setStatusMessage('Redirecting to GitHub…');
    storeClientId(trimmedClientId);
    await redirectToGitHub(trimmedClientId);
  }

  return (
    <div className="auth-panel">
      <div className="auth-card">
        <h1>GitHub Maintenance</h1>
        <p>
          Sign in to list and bulk-delete repositories you own. Authentication
          stays in this browser session only.
        </p>

        <div className="auth-tabs" role="tablist" aria-label="Sign-in method">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'github'}
            className={mode === 'github' ? 'tab active' : 'tab'}
            onClick={() => setMode('github')}
          >
            Browser sign-in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'token'}
            className={mode === 'token' ? 'tab active' : 'tab'}
            onClick={() => setMode('token')}
          >
            Personal token
          </button>
        </div>

        {mode === 'github' && (
          <section className="auth-section" role="tabpanel">
            <p className="auth-lead">
              Redirects to GitHub to approve access, then returns here automatically.
            </p>

            {hasEnvClientId ? (
              <p className="muted small">
                OAuth Client ID loaded from <code>.env</code>. Client secret is kept on the
                local dev server only.
              </p>
            ) : (
              <div className="setup-box">
                <h2>One-time setup</h2>
                <p className="muted small">
                  Run <code>npm run setup</code> in the project folder, or follow the steps below.
                </p>
                <ol>
                  <li>
                    <a href={createOAuthAppUrl()} target="_blank" rel="noreferrer">
                      Create a GitHub OAuth App
                    </a>{' '}
                    using <code>http://localhost:5173</code> for homepage and callback URL.
                  </li>
                  <li>Copy the <strong>Client ID</strong> and paste it below.</li>
                </ol>

                <label htmlFor="client-id">OAuth App Client ID</label>
                <input
                  id="client-id"
                  type="text"
                  value={clientIdInput}
                  onChange={(e) => setClientIdInput(e.target.value)}
                  placeholder="Ov23li..."
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            )}

            <button
              type="button"
              className="github-signin"
              disabled={loading || !resolvedClientId}
              onClick={() => void startGitHubSignIn()}
            >
              {loading ? 'Signing in…' : 'Sign in with GitHub'}
            </button>

            {!resolvedClientId && (
              <p className="muted small">
                If you recently created <code>.env</code>, restart with <code>npm run dev</code>.
              </p>
            )}
          </section>
        )}

        {mode === 'token' && (
          <section className="auth-section" role="tabpanel">
            <p className="auth-lead">
              Alternative if you prefer a personal access token.
            </p>

            <a className="button-link" href={createPatUrl()} target="_blank" rel="noreferrer">
              Create token with required scopes
            </a>

            <label htmlFor="token">Personal Access Token</label>
            <input
              id="token"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="ghp_..."
              autoComplete="off"
              spellCheck={false}
            />

            <details className="token-help">
              <summary>Required scopes</summary>
              <ul>
                <li>
                  <code>repo</code> — read private repos and commit history
                </li>
                <li>
                  <code>delete_repo</code> — delete repositories
                </li>
              </ul>
            </details>

            <button
              type="button"
              disabled={loading || !token.trim()}
              onClick={() => void authenticateWithToken(token)}
            >
              {loading ? 'Connecting…' : 'Connect with token'}
            </button>
          </section>
        )}

        {statusMessage && <p className="status-text">{statusMessage}</p>}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

export function signOut() {
  clearToken();
}
