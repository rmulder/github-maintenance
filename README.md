# GitHub Maintenance

A local React app for reviewing and bulk-deleting GitHub repositories you own.

## Features

- Lists all repositories you own (public and private)
- Sortable columns: name, fork status, created date, last modified, last push, extra commits, total commits, stars, size
- Filter by name, description, language, or fork parent
- Multi-select with page-level select-all
- Bulk delete with confirmation
- Lazy-loads 100 repositories per page from GitHub (Next/Previous fetches more)
- Click the repository name to open it on GitHub in a new tab
- Shows fork parent, description, language, branch, privacy/archived badges, and commit counts

## Quick start

```bash
npm install
npm run setup   # one-time GitHub OAuth App setup
npm run dev
```

Open `http://localhost:5173`, click **Sign in with GitHub**, then **Load repositories**.

## Authentication

The app supports two ways to connect:

### Option 1: Sign in with GitHub (recommended)

Uses GitHub's standard browser redirect flow — click the button, approve on GitHub, and you're returned here automatically. No Device flow setting required.

**One-time OAuth App setup:**

```bash
npm run setup
```

The setup script will:
1. Open GitHub's OAuth App creation page with the right URLs prefilled
2. Ask for your **Client ID** and **Client secret**
3. Save them to `.env`

Manual alternative:

1. [Create a GitHub OAuth App](https://github.com/settings/applications/new)
   - Homepage URL: `http://localhost:5173`
   - Authorization callback URL: `http://localhost:5173`
2. Copy the **Client ID** and generate a **Client secret**
3. Add both to `.env`:

```bash
cp .env.example .env
```

```env
VITE_GITHUB_CLIENT_ID=your_client_id
GITHUB_CLIENT_SECRET=your_client_secret
```

The client secret stays server-side during local development and is never sent to the browser.

**Team sharing:** commit `.env.example`, never commit `.env`. Teammates can either run `npm run setup` themselves or you can share the Client ID privately in your team's secrets manager.

### Option 2: Personal access token

Use the **Use access token** tab. The app links directly to GitHub's token creation page with `repo` and `delete_repo` scopes pre-selected.

## Development

```bash
npm install
npm run dev
```

## How commit counts work

- **Total commits** — commits on the default branch
- **Extra commits** — total minus the initial commit (`max(0, total - 1)`)

Repos that were scaffolded but never developed typically show **0** extra commits.

## Safety notes

- Deletion is permanent and cannot be undone through this app.
- Your token is stored only in `sessionStorage` for the current browser tab session.
- Deletes run with limited concurrency to reduce GitHub API rate-limit issues.
- Forks, archived repos, and private repos are all shown — review carefully before deleting.

## Build

```bash
npm run build
npm run preview
```
