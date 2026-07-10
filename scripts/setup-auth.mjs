#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { stdin as input, stdout as output } from 'node:process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const ENV_PATH = join(ROOT, '.env');
const ENV_EXAMPLE_PATH = join(ROOT, '.env.example');

const OAUTH_APP_URL =
  'https://github.com/settings/applications/new?name=GitHub%20Maintenance&url=http%3A%2F%2Flocalhost%3A5173&callback=http%3A%2F%2Flocalhost%3A5173';

function print(title, lines = []) {
  console.log(`\n${title}`);
  console.log('─'.repeat(title.length));
  for (const line of lines) {
    console.log(line);
  }
}

function openInBrowser(url) {
  const platform = process.platform;
  const command =
    platform === 'darwin'
      ? 'open'
      : platform === 'win32'
        ? 'cmd'
        : 'xdg-open';
  const args =
    platform === 'win32' ? ['/c', 'start', '', url] : [url];

  try {
    spawn(command, args, { detached: true, stdio: 'ignore' }).unref();
    return true;
  } catch {
    return false;
  }
}

function readExistingEnv() {
  if (!existsSync(ENV_PATH)) return {};
  const content = readFileSync(ENV_PATH, 'utf8');
  const values = {};

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim();
    values[key] = value;
  }

  return values;
}

function writeEnv(clientId, clientSecret) {
  const example = existsSync(ENV_EXAMPLE_PATH)
    ? readFileSync(ENV_EXAMPLE_PATH, 'utf8')
    : 'VITE_GITHUB_CLIENT_ID=\nGITHUB_CLIENT_SECRET=\n';

  const values = {
    VITE_GITHUB_CLIENT_ID: clientId,
    GITHUB_CLIENT_SECRET: clientSecret,
  };

  const lines = example.split('\n').map((line) => {
    for (const [key, value] of Object.entries(values)) {
      if (line.startsWith(`${key}=`)) {
        return `${key}=${value}`;
      }
    }
    return line;
  });

  for (const [key, value] of Object.entries(values)) {
    if (!lines.some((line) => line.startsWith(`${key}=`))) {
      lines.push(`${key}=${value}`);
    }
  }

  writeFileSync(ENV_PATH, `${lines.join('\n').trim()}\n`, 'utf8');
}

function isValidClientId(value) {
  return /^[A-Za-z0-9._-]{10,}$/.test(value);
}

function isValidClientSecret(value) {
  return /^[A-Za-z0-9._-]{20,}$/.test(value);
}

async function askYesNo(rl, prompt, defaultYes = true) {
  const suffix = defaultYes ? '[Y/n]' : '[y/N]';
  const answer = (await rl.question(`${prompt} ${suffix} `)).trim().toLowerCase();

  if (!answer) return defaultYes;
  return answer === 'y' || answer === 'yes';
}

async function main() {
  const rl = createInterface({ input, output });

  print('GitHub Maintenance — auth setup', [
    'This configures Sign in with GitHub for local use.',
    'Credentials are saved to .env (never committed to git).',
  ]);

  const existing = readExistingEnv();
  if (existing.VITE_GITHUB_CLIENT_ID && existing.GITHUB_CLIENT_SECRET) {
    const reuse = await askYesNo(
      rl,
      `Found existing credentials (${existing.VITE_GITHUB_CLIENT_ID.slice(0, 8)}…). Keep them?`,
      true,
    );

    if (reuse) {
      print('Done', [
        'Using the existing credentials from .env.',
        'Start the app with: npm run dev',
        'Then click Sign in with GitHub.',
      ]);
      rl.close();
      return;
    }
  }

  print('Step 1 — Create a GitHub OAuth App', [
    'Use these values on the GitHub form:',
    '  Application name: GitHub Maintenance',
    '  Homepage URL:     http://localhost:5173',
    '  Callback URL:     http://localhost:5173',
    '',
    `Create page: ${OAUTH_APP_URL}`,
  ]);

  const shouldOpen = await askYesNo(rl, 'Open the GitHub OAuth App page in your browser now?', true);
  if (shouldOpen) {
    const opened = openInBrowser(OAUTH_APP_URL);
    if (!opened) {
      console.log('Could not open a browser automatically. Use the URL above.');
    }
  }

  print('Step 2 — Copy OAuth credentials', [
    'After creating the app, open its settings and copy:',
    '  - Client ID',
    '  - Client secret (click "Generate a new client secret" if needed)',
  ]);

  let clientId = '';
  while (!clientId) {
    const answer = (await rl.question('Paste your OAuth App Client ID: ')).trim();
    if (!answer) {
      console.log('Client ID is required to continue.');
      continue;
    }
    if (!isValidClientId(answer)) {
      console.log('That does not look like a valid Client ID. Try again.');
      continue;
    }
    clientId = answer;
  }

  let clientSecret = '';
  while (!clientSecret) {
    const answer = (await rl.question('Paste your OAuth App Client Secret: ')).trim();
    if (!answer) {
      console.log('Client secret is required to continue.');
      continue;
    }
    if (!isValidClientSecret(answer)) {
      console.log('That does not look like a valid client secret. Try again.');
      continue;
    }
    clientSecret = answer;
  }

  if (!existsSync(ENV_PATH) && existsSync(ENV_EXAMPLE_PATH)) {
    writeFileSync(ENV_PATH, readFileSync(ENV_EXAMPLE_PATH, 'utf8'), 'utf8');
  }

  writeEnv(clientId, clientSecret);

  print('Step 3 — Ready to run', [
    `Saved credentials to ${ENV_PATH}`,
    '',
    'Next commands:',
    '  npm run dev',
    '',
    'Then open http://localhost:5173 and click Sign in with GitHub.',
  ]);

  rl.close();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
