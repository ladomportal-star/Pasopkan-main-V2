import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * Standalone Vite SPA on port 5173. The Backend runs as its own process on
 * port 3000 (see ../Backend); the dev server proxies `/api/*` to it so
 * src/lib/api.ts uses this proxy when VITE_API_URL is empty. Production must
 * set VITE_API_URL to the Railway origin (for example https://api.pasopkan.la).
 * `DISABLE_HMR=true` turns off Hot Module Replacement (e.g. sandboxed editors).
 * `VITE_API_PROXY_TARGET` overrides the proxy target (default http://localhost:3000).
 * Client env vars (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_URL)
 * live in frontend/.env.
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Group only libraries every page needs. Everything else (PDF export, charts,
        // QR scanner, spreadsheets) stays in the lazily loaded chunk of the page that
        // uses it; forcing them into named chunks made shared helpers pull those large
        // chunks into the first page load.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) return 'vendor-react';
          if (id.includes('node_modules/@supabase/')) return 'vendor-supabase';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
    open: true,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:3000',
        changeOrigin: true,
      },
    },
    hmr: process.env.DISABLE_HMR !== 'true',
  },
});
