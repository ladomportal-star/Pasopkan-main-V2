import { createHash } from 'node:crypto';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { build, defineConfig, type Plugin } from 'vite';
import type { StartPage } from './src/lib/startPlan';

const START_PAGES: StartPage[] = [
  'Account',
  'ApprovalCenter',
  'CategoryEvents',
  'Checkout',
  'Dashboard',
  'EventDetails',
  'Help',
  'Login',
  'StaffScanner',
];

/**
 * Makes the built page start sooner (production builds only):
 * - builds src/boot.ts into its own small file and tells it the file names of each page;
 * - lets the loading dots appear before the stylesheet has downloaded. The browser still runs
 *   the app only after the stylesheet, so nothing is ever shown unstyled.
 */
function earlyStart(): Plugin {
  let env: Record<string, string> = {};
  return {
    name: 'pasopkan-early-start',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      env = config.env;
    },
    async generateBundle(_options, bundle) {
      const html = bundle['index.html'];
      if (html?.type !== 'asset') return;
      const files = (name: string, found = new Set<string>()) => {
        const chunk = bundle[name];
        if (chunk?.type !== 'chunk' || found.has(name)) return found;
        found.add(name);
        chunk.imports.forEach((imported) => files(imported, found));
        return found;
      };
      const chunks = Object.values(bundle).filter((item) => item.type === 'chunk');
      const app = files(chunks.find((chunk) => chunk.isEntry)?.fileName ?? '');
      const filesFor = (source: string) => {
        const chunk = chunks.find((item) => item.moduleIds.some((id) => id.endsWith(source)));
        if (!chunk) this.error(`Early start: no separate file was built for ${source}.`);
        return [...files(chunk.fileName)].filter((name) => !app.has(name)).map((name) => `/${name}`);
      };
      const pageFiles = {
        signIn: filesFor('/src/lib/supabase.ts'),
        ...Object.fromEntries(START_PAGES.map((page) => [page, filesFor(`/src/pages/${page}.tsx`)])),
      };

      const built = await build({
        configFile: false,
        envFile: false,
        logLevel: 'warn',
        define: {
          __PAGE_FILES__: JSON.stringify(pageFiles),
          'import.meta.env.VITE_API_URL': JSON.stringify(env.VITE_API_URL ?? ''),
          'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(env.VITE_SUPABASE_URL ?? ''),
        },
        publicDir: false,
        build: {
          write: false,
          lib: { entry: path.resolve(__dirname, 'src/boot.ts'), formats: ['iife'], name: 'pasopkanBoot' },
        },
      });
      const output = (Array.isArray(built) ? built[0] : built) as { output: Array<{ code?: string }> };
      const source = output.output[0].code ?? '';
      const fileName = `assets/boot-${createHash('sha256').update(source).digest('hex').slice(0, 8)}.js`;
      this.emitFile({ type: 'asset', fileName, source });

      let page = String(html.source);
      const styles = page.match(/\n\s*<link rel="stylesheet"[^>]*>/g) ?? [];
      const appScript = '<script type="module"';
      if (styles.length !== 1 || !page.includes(appScript) || !page.includes('<noscript>')) {
        this.error('Early start: index.html does not look as expected.');
      }
      page = page
        .replace(styles[0], '')
        .replace('<noscript>', () => `${styles[0].trim()}\n    <noscript>`)
        .replace(appScript, () => `<script async fetchpriority="high" src="/${fileName}"></script>\n    ${appScript}`);
      html.source = page;
    },
  };
}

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
  plugins: [react(), tailwindcss(), earlyStart()],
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
