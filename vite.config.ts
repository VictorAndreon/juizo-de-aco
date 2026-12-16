import { defineConfig } from 'vite';

export default defineConfig({
  // no `npm run dev`, /ws vai para o servidor do online (`npm run server`, porta 8787)
  server: { port: 5173, host: true, proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } } },
  preview: { port: 4173, host: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    sourcemap: false,
  },
  optimizeDeps: { exclude: ['jolt-physics'] },
  worker: { format: 'es' },
});
