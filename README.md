# Versalo landing page

A one-page landing page for **Versalo**, a fictional Shopify app that translates a store into 30 languages in one click. Built as a hiring work sample.

- **Page:** [Astro 7](https://astro.build), static HTML with no framework JavaScript. One small script for the form and the demo.
- **API:** [Laravel 13](https://laravel.com) on PHP 8.3, one endpoint: `POST /api/lead`.
- **Hosting:** Ubuntu 24.04 VPS, Caddy (automatic HTTPS, HTTP/3) → static files + PHP-FPM.
- **Live:** https://185.233.45.87

## The brief, and how each line is met

| Requirement | How | Checked by |
| --- | --- | --- |
| Headline exactly "Sell in 30 languages by Friday" | the page's only `<h1>`, nothing else inside it | `landing.spec.ts` › headline is exactly… |
| Three benefit blocks, own copy | each opens with a small specimen of what it promises (store parts, a search result, a glossary) | › three benefit blocks |
| Pricing card: Starter, $19/month | `<article class="plan">` | › pricing card |
| Empty name / invalid email → error next to the field | message right under the input, linked with `aria-describedby`, `aria-invalid`, focus moves to the first problem; the same rules and wording in the browser and in Laravel | › an empty name shows…, › invalid email "…" (7 cases), `StoreLeadTest` |
| Valid form → success message without reload | `fetch` to `/api/lead`; the message appears once the server confirms the save | › a valid form shows the success message… (checks the same document and URL) |
| Runs exactly `window.dataLayer.push({event: "generate_lead", plan: "starter"})` | [`public/js/site.js`](public/js/site.js) is served as written (never minified), so the call ships character for character; it runs **only after the server confirms** the lead | › pushes generate_lead exactly once, › the shipped script contains the call exactly |
| Title, meta description, OG title/description/image, canonical | [`src/layouts/Base.astro`](src/layouts/Base.astro); absolute URLs from `SITE_URL`; 1200×630 image rendered from HTML by `npm run og` | › title, meta description, Open Graph… (fetches the image and reads its size) |
| Works at 390 px, no sideways scrolling | fluid type and layout; checked at 320–414 px in the widest states (every demo language incl. Arabic, errors shown, FAQ open) | › no horizontal overflow at …px |
| Mobile PageSpeed ≥ 90 | ~10 KB of HTML+CSS (gzip), 19 KB font, 4 KB script, no third-party requests | Lighthouse mobile run in CI after every deploy; PageSpeed Insights |
| Published, code public | this repository; deployed by GitHub Actions | the `deploy` and `verify` jobs |

Beyond the brief: an accessibility scan (axe, WCAG 2.2 AA) with and without form errors on screen, no console errors or CSP violations, a working form without JavaScript, and a layout-shift check on the language demo.

## How it fits together

```
Browser ──HTTPS──> Caddy ──┬── /            → /srv/versalo/current/public      (Astro build)
                           └── /api/*       → PHP-FPM → Laravel                (backend/)
                                                         └── SQLite /var/lib/versalo/database.sqlite
```

- **`src/`**: Astro components: `Hero` with the live language demo, `Benefits`, `Week`, `Pricing` + `SignupForm`, `Faq`.
- **`public/js/site.js`**: the only script: dataLayer, UTM capture, the demo switcher, form validation and submission.
- **`backend/`**: Laravel. The parts that matter:
  - `routes/api.php`: `POST /api/lead` → `GuardLeadEndpoint` (same origin, JSON or form, ≤ 8 KB, valid JSON) → `throttle:leads` (20 per IP per 10 min)
  - `app/Http/Requests/StoreLeadRequest.php`: validation with the page's own messages
  - `app/Models/Lead.php`: one upsert per signup (a repeat updates the row, the first campaign is kept), pruned after 30 days
  - `bootstrap/app.php`: JSON errors for the page, redirects for a no-JavaScript form post, no personal data in logs
- **`deploy/`**: server setup, Caddy and PHP-FPM config, release scripts.

## Run it

```sh
npm install
npm run dev          # http://localhost:4321; a dev-only stand-in answers /api/lead (astro.config.mjs)
```

With the real Laravel API (needs PHP 8.3 + Composer, or Docker):

```sh
composer install --working-dir=backend
npm run build && bash scripts/serve-test.sh 4173   # http://127.0.0.1:4173: the page + Laravel, like production
```

## Tests

```sh
cd backend && php artisan test   # 23 Laravel feature tests: validation, UTC times, SQL injection, duplicates, rate limits (IPv4 and IPv6), methods, pruning…
npm test                         # builds, then ~80 Playwright tests at 390 px and desktop against the page + real Laravel API
BASE_URL=https://185.233.45.87 npm run test:live   # the same browser tests against the live site
npx astro check                  # TypeScript / Astro
```

`scripts/serve-test.sh` uses local PHP if installed, otherwise the `php:8.3-cli` Docker image (the server's PHP version).

## Deploy

A push to `main` runs CI: type check, code style (Pint), Laravel tests, browser tests. Then it builds one release (Astro build + Laravel with production dependencies) and uploads it next to the live one over SSH with a deploy-only key. It switches the `current` symlink atomically, runs migrations, caches config and routes, reloads PHP-FPM, and finally runs the browser tests and Lighthouse against the live site.

```sh
deploy/deploy.sh                                  # the same from your machine
ssh deploy@185.233.45.87 versalo-activate --list  # releases, newest first
ssh deploy@185.233.45.87 versalo-activate <id>    # roll back
```

The server is set up by [`deploy/provision.sh`](deploy/provision.sh) (idempotent):
- **Caddy** with automatic HTTPS (a short-lived Let's Encrypt certificate for the IP address) and HTTP/3.
- **A PHP-FPM pool** running as its own `versalo` user, with `open_basedir` and dangerous functions disabled.
- **A `deploy` user** that can upload releases and reload PHP, nothing more.
- **ufw** (22/80/443), **fail2ban**, unattended security upgrades, key-only SSH, a UTC clock.
- **A systemd timer** for Laravel's scheduler (deletes signups after 30 days).

GitHub configuration: secrets `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` (the pinned host key); variables `DEPLOY_HOST`, `SITE_URL`, `DEPLOY_ENABLED=true`.

## Decisions worth knowing

- **The conversion fires on the server's "yes", not on the click.** `generate_lead` is pushed only after `/api/lead` answers 201. A failed request, a validation error or a double click never counts as a lead, so ads and analytics can't report more signups than the database has.
- **The analytics call ships byte for byte.** The brief asks for an exact call, and a minifier would rewrite it to `{event:"generate_lead",plan:"starter"}`. `site.js` lives in `public/` so nothing processes it, and a test reads the served file to check.
- **One set of rules, two places.** The browser checks first for instant feedback; Laravel checks again with the same pattern and wording. A test compares both message sets.
- **No bot check that a test robot would trip.** A hidden field and rate limiting stop scripted spam. There's no "submitted too fast" timer and no CAPTCHA, which would block automated reviewers and real people on autofill.
- **Privacy.** Leads are deleted after 30 days (the form says so). Caddy logs keep only the network part of IP addresses. Database errors are logged without the SQL bindings, which hold names and emails. Rate limiting keys on the IP in the cache only.
- **Performance.** The display font is Archivo, cut by [`scripts/build-font.py`](scripts/build-font.py) to one width, weights 600–800 and Latin only (90 KB → 19 KB), with a metric-matched fallback so the headline doesn't jump. CSS is inlined. Nothing loads from third parties.
- **Security headers.** A CSP with hashes for every inline style (Astro), scripts from this origin only, HSTS, nosniff, a strict referrer policy and permissions policy. Framing is allowed on purpose: there's no logged-in state to clickjack, and review tools often preview pages in a frame.

## How it was built and checked

Built with an AI coding assistant (Claude Code). Every requirement has a test, and the AI's output was checked by those tests, by screenshots at 390 px and desktop, by Lighthouse, and by hand in PageSpeed Insights. Things the tests caught and that were fixed:
- the error icon was read aloud by screen readers as part of the message ("! Enter your name.");
- Laravel answered personal data with `Cache-Control: no-cache` instead of `no-store`;
- two deploy-script bugs that only showed on the first real deployment: a root-owned log file that blocked Caddy's reload, and a release folder uploaded as 0700.
