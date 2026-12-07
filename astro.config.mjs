// @ts-check
import { defineConfig, fontProviders } from 'astro/config';

// Public address of the live page. Canonical, Open Graph and sitemap URLs are
// built from it, so it must be the address people (and crawlers) actually use.
const site = process.env.SITE_URL ?? 'https://185.233.45.87';

// Same rules and wording as api/lead.php, so `npm run dev` works without PHP.
const EMAIL_PATTERN = /^[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,}$/;

/** Dev server only: a stand-in for api/lead.php. Production uses the PHP endpoint. */
function devLeadApi() {
  return {
    name: 'versalo-dev-lead-api',
    apply: /** @type {const} */ ('serve'),
    /** @param {import('vite').ViteDevServer} server */
    configureServer(server) {
      server.middlewares.use('/api/lead', (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }));
          return;
        }
        let raw = '';
        req.on('data', (chunk) => (raw += chunk));
        req.on('end', () => {
          /** @type {{ name?: unknown, email?: unknown }} */
          let data = {};
          try {
            data = JSON.parse(raw);
          } catch {}
          const name = String(data.name ?? '').trim();
          const email = String(data.email ?? '').trim();
          /** @type {Record<string, string>} */
          const errors = {};
          if (!name) errors.name = 'Enter your name.';
          if (!email) errors.email = 'Enter your email address.';
          else if (!EMAIL_PATTERN.test(email)) errors.email = 'Enter a valid email address, like name@yourstore.com.';
          const invalid = Object.keys(errors).length > 0;
          res.statusCode = invalid ? 422 : 201;
          res.end(JSON.stringify(invalid ? { ok: false, errors } : { ok: true }));
        });
      });
    },
  };
}

export default defineConfig({
  site,
  trailingSlash: 'ignore',
  compressHTML: true,
  devToolbar: { enabled: false },
  markdown: { syntaxHighlight: false }, // no code blocks here; keeps Shiki (CSP-incompatible) out
  build: {
    // One small page: inlining the CSS saves a render-blocking request on mobile.
    inlineStylesheets: 'always',
  },
  security: {
    // Emits a CSP <meta> with hashes for the styles Astro inlines. The only script
    // is /js/site.js (same origin). Header-only directives live in deploy/Caddyfile.
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        "form-action 'self'",
        "base-uri 'self'",
        "object-src 'none'",
      ],
    },
  },
  fonts: [
    {
      // Archivo, cut down to one width (SemiExpanded) and weights 600-800 by
      // scripts/build-font.py: 19 KB instead of 90 KB. Astro adds a size-matched
      // Arial fallback so the headline does not jump when the font arrives.
      provider: fontProviders.local(),
      name: 'Versalo Display',
      cssVariable: '--font-display',
      fallbacks: ['Arial', 'sans-serif'],
      display: 'swap',
      options: {
        variants: [
          { src: ['./src/assets/fonts/versalo-display.woff2'], weight: '600 800', style: 'normal' },
        ],
      },
    },
  ],
  vite: {
    plugins: [devLeadApi()],
  },
});
