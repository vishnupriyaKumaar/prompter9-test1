import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// Runs the files in api/ during `npm run dev`, the way Vercel runs them online, so sign-up,
// password reset, payments and word listening also work on your own computer.
// Server settings (FIREBASE_SERVICE_ACCOUNT and the like) are read from .env.local.
function apiOnYourComputer(mode) {
  return {
    name: 'prompter9-api',
    configureServer(server) {
      Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
      server.middlewares.use(async (req, res, next) => {
        const name = req.url.match(/^\/api\/([a-z]+)(?:[?#]|$)/)?.[1];
        if (!name) return next();
        try {
          const { default: handler } = await server.ssrLoadModule(`/api/${name}.js`);
          res.status = (code) => ((res.statusCode = code), res);
          res.json = (data) => {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(data));
          };
          await handler(req, res);
        } catch (e) {
          if (e?.code === 'ERR_LOAD_URL' || /Failed to load url/.test(e?.message)) return next();
          console.error(e);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: 'The server part failed. See the terminal.' }));
        }
      });
    },
  };
}

// The public pages (Terms, Privacy, Help, About, the Tamil page, sitemap, robots.txt, llms.txt)
// are plain HTML made by scripts/site-pages.mjs. `npm run build` makes them for the site; this
// makes them during `npm run dev` too, so the links on the sign-in page open on your computer.
// Changes in site/ show on the next reload.
const PUBLIC_PAGE = /^\/(ai-teleprompter|tamil-teleprompter|how-to-use|faq|privacy|terms)\/?$/;
const PUBLIC_FILE = /^\/(site\/[\w.-]+|sitemap\.xml|robots\.txt|llms\.txt|llms-full\.txt)$/;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };
function publicPages() {
  let out;
  let madeAt = 0;
  const make = () => {
    const changed = ['site/content.mjs', 'site/site.css', 'scripts/site-pages.mjs'].reduce((t, f) => Math.max(t, statSync(f).mtimeMs), 0);
    if (out && changed <= madeAt) return;
    out ||= mkdtempSync(join(tmpdir(), 'prompter9-pages-'));
    execFileSync(process.execPath, ['scripts/site-pages.mjs', out, '--pages-only'], { stdio: 'ignore' });
    madeAt = Date.now();
  };
  return {
    name: 'prompter9-public-pages',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url || '').split(/[?#]/)[0];
        const page = PUBLIC_PAGE.exec(path);
        if (!page && !PUBLIC_FILE.test(path)) return next();
        if (page && !path.endsWith('/')) {
          res.statusCode = 301;
          res.setHeader('Location', `${path}/`);
          return res.end();
        }
        try {
          make();
        } catch (e) {
          console.error('[site] The public pages could not be made:', e.message);
          return next();
        }
        const file = join(out, page ? `${page[1]}/index.html` : path.slice(1));
        if (!existsSync(file)) return next();
        res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
        res.end(readFileSync(file));
      });
    },
  };
}

// `npm run dev:phone` serves over HTTPS, which phones require before they allow camera access.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwind(), publicPages(), apiOnYourComputer(mode), ...(mode === 'phone' ? [basicSsl()] : [])],
  build: { chunkSizeWarningLimit: 1600 },
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
}));
