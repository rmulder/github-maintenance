import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { githubOAuthPlugin } from './vite-github-oauth-plugin';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [react(), githubOAuthPlugin(env)],
  };
});
