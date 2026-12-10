import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// Cross-origin isolation lets Stockfish use several CPU threads (SharedArrayBuffer).
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

// Runs the same /api/*.js handlers locally that Vercel runs online.
function localApi(): Plugin {
  return {
    name: 'local-api',
    configureServer(server) {
      Object.assign(process.env, loadEnv('development', process.cwd(), ''));
      server.middlewares.use(async (req, res, next) => {
        const m = req.url?.match(/^\/api\/([a-z]+)$/);
        if (!m) return next();
        const mod = await import(pathToFileURL(resolve('api', `${m[1]}.js`)).href + `?t=${Date.now()}`);
        return mod.default(req, res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApi()],
  server: { port: 3003, headers: isolation },
  preview: { port: 3003, headers: isolation },
  build: { chunkSizeWarningLimit: 1500 },
});
