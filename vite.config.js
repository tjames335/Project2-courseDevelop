import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { authHandler } from './authServer.js';

export default defineConfig(({ mode }) => {
  const auth = authHandler(loadEnv(mode, process.cwd(), ''));
  const install = server => { server.middlewares.use(auth); };
  return {
    plugins: [
      { name: 'auth-session', configureServer: install, configurePreviewServer: install },
      react(), tailwindcss(),
    ],
  };
});
