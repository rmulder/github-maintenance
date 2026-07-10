import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

interface Env {
  VITE_GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
}

const FORWARDED_HEADER_NAMES = [
  'authorization',
  'accept',
  'content-type',
  'x-github-api-version',
];

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function attachGitHubApiProxy(
  middlewares: { use: (handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void },
) {
  middlewares.use(async (req, res, next) => {
    const rawUrl = req.url ?? '';
    if (!rawUrl.startsWith('/api/github-api')) {
      next();
      return;
    }

    try {
      const requestUrl = new URL(rawUrl, 'http://localhost');
      const githubPath = `${requestUrl.pathname.replace(/^\/api\/github-api/, '')}${requestUrl.search}`;
      const targetUrl = `https://api.github.com${githubPath || '/'}`;

      const headers: Record<string, string> = {
        'User-Agent': 'github-maintenance-app',
      };

      for (const name of FORWARDED_HEADER_NAMES) {
        const value = req.headers[name];
        if (!value) continue;
        headers[name] = Array.isArray(value) ? value.join(', ') : value;
      }

      const init: RequestInit = {
        method: req.method,
        headers,
      };

      if (req.method && !['GET', 'HEAD'].includes(req.method)) {
        init.body = await readBody(req);
      }

      const githubResponse = await fetch(targetUrl, init);
      const body = await githubResponse.text();

      res.statusCode = githubResponse.status;
      const contentType = githubResponse.headers.get('content-type');
      if (contentType) {
        res.setHeader('Content-Type', contentType);
      }
      res.end(body);
    } catch (error) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          message:
            error instanceof Error
              ? error.message
              : 'GitHub API proxy request failed',
        }),
      );
    }
  });
}

function attachTokenExchangeHandler(
  env: Env,
  middlewares: { use: (handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void },
) {
  middlewares.use(async (req, res, next) => {
    const url = req.url?.split('?')[0];
    if (url !== '/api/github/token' || req.method !== 'POST') {
      next();
      return;
    }

    try {
      const clientId = env.VITE_GITHUB_CLIENT_ID?.trim() || '';
      const clientSecret = env.GITHUB_CLIENT_SECRET?.trim() || '';

      if (!clientId) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            error: 'configuration_error',
            error_description:
              'Missing VITE_GITHUB_CLIENT_ID. Add it to .env and restart npm run dev.',
          }),
        );
        return;
      }

      if (!clientSecret) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            error: 'configuration_error',
            error_description:
              'Missing GITHUB_CLIENT_SECRET. Add your OAuth App Client Secret to .env and restart npm run dev.',
          }),
        );
        return;
      }

      const body = await readBody(req);
      const payload = JSON.parse(body) as {
        code?: string;
        redirect_uri?: string;
        code_verifier?: string;
      };

      if (!payload.code || !payload.redirect_uri || !payload.code_verifier) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            error: 'invalid_request',
            error_description: 'Missing OAuth code, redirect URI, or verifier.',
          }),
        );
        return;
      }

      const params = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code: payload.code,
        redirect_uri: payload.redirect_uri,
        code_verifier: payload.code_verifier,
        grant_type: 'authorization_code',
      });

      const githubResponse = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'github-maintenance-app',
        },
        body: params.toString(),
      });

      const text = await githubResponse.text();
      res.statusCode = githubResponse.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(text);
    } catch (error) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: 'server_error',
          error_description:
            error instanceof Error ? error.message : 'Token exchange failed',
        }),
      );
    }
  });
}

export function githubOAuthPlugin(env: Env): Plugin {
  return {
    name: 'github-oauth',
    configureServer(server) {
      attachTokenExchangeHandler(env, server.middlewares);
      attachGitHubApiProxy(server.middlewares);
    },
    configurePreviewServer(server) {
      attachTokenExchangeHandler(env, server.middlewares);
      attachGitHubApiProxy(server.middlewares);
    },
  };
}
