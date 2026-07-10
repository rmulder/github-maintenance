import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { GitHubClient } from './github/api';
import type { GitHubUser } from './types';
import { AuthPanel } from './components/AuthPanel';
import { RepoManager } from './components/RepoManager';
import './index.css';

function App() {
  const [session, setSession] = useState<{
    client: GitHubClient;
    user: GitHubUser;
  } | null>(null);

  if (!session) {
    return (
      <AuthPanel
        onAuthenticated={(client, user) => setSession({ client, user })}
      />
    );
  }

  return (
    <RepoManager
      client={session.client}
      user={session.user}
      onSignOut={() => setSession(null)}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
