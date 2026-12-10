import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Cross-origin isolation lets Stockfish use several CPU threads (SharedArrayBuffer).
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  plugins: [react()],
  server: { port: 3003, headers: isolation },
  preview: { port: 3003, headers: isolation },
  build: { chunkSizeWarningLimit: 1500 },
});
