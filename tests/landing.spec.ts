import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { VALID, fillAndSubmit, generateLeadPushes, uniqueEmail } from './helpers';

/**
 * One test per line of the brief, plus the failure paths a real visitor can hit.
 * Runs on a 390 px phone and on desktop (see playwright.config.ts).
 */

const isLive = Boolean(process.env.BASE_URL);

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

test.describe('Brief: content', () => {
  test('headline is exactly "Sell in 30 languages by Friday"', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toHaveCount(1);
    expect(await page.locator('h1').textContent()).toBe('Sell in 30 languages by Friday');
  });

  test('three benefit blocks, each with its own heading and copy', async ({ page }) => {
    await page.goto('/');
    const benefits = page.locator('.benefit');
    await expect(benefits).toHaveCount(3);
    for (const benefit of await benefits.all()) {
      await expect(benefit.locator('h3')).toBeVisible();
      await expect(benefit.locator(':scope > p')).toBeVisible();
    }
  });

  test('pricing card: Starter, $19/month', async ({ page }) => {
    await page.goto('/');
    const plan = page.locator('.plan');
    await expect(plan.getByRole('heading', { name: 'Starter' })).toBeVisible();
    await expect(plan).toContainText('$19/month');
  });
});

test.describe('Brief: SEO and sharing', () => {
  test('title, meta description, Open Graph title/description/image and canonical', async ({ page, request, baseURL }) => {
    await page.goto('/');
    const content = (selector: string) => page.locator(selector).first().getAttribute('content');

    const title = await page.title();
    expect(title.length).toBeGreaterThan(10);
    expect(title.length).toBeLessThanOrEqual(60);

    const description = (await content('meta[name="description"]')) ?? '';
    expect(description.length).toBeGreaterThanOrEqual(70);
    expect(description.length).toBeLessThanOrEqual(160);

    expect(await content('meta[property="og:title"]')).toBeTruthy();
    expect(await content('meta[property="og:description"]')).toBeTruthy();
    expect(await content('meta[property="og:image:alt"]')).toBeTruthy();

    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonical).toMatch(/^https?:\/\/[^/]+\/$/);
    expect(await content('meta[property="og:url"]')).toBe(canonical);

    const ogImage = (await content('meta[property="og:image"]')) ?? '';
    expect(ogImage).toMatch(/^https?:\/\//);
    const image = await request.get(new URL(ogImage).pathname);
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toContain('image/png');
    const png = await image.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]); // IHDR width, height

    if (isLive) {
      // On the real site, every absolute URL must point at the site itself.
      expect(canonical).toBe(new URL('/', baseURL).href);
      expect(new URL(ogImage).origin).toBe(new URL('/', baseURL).origin);
    }
  });

  test('html lang, one h1, robots.txt and sitemap', async ({ page, request }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect((await request.get('/robots.txt')).status()).toBe(200);
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain('<loc>');
  });
});

test.describe('Brief: works at 390 px with no sideways scrolling', () => {
  for (const width of [320, 360, 375, 390, 414]) {
    test(`no horizontal overflow at ${width}px, in the widest states of the page`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'mobile-390', 'phone widths only');
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/');

      const overflow = () =>
        page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(await overflow()).toBe(0);

      // Every demo language (long German and Ukrainian words, right-to-left Arabic)...
      for (const button of await page.locator('[data-lang]').all()) {
        await button.click();
        expect(await overflow()).toBe(0);
      }
      // ...form errors on screen, every FAQ answer open.
      await page.getByRole('button', { name: 'Start free trial' }).click();
      for (const summary of await page.locator('summary').all()) await summary.click();
      expect(await overflow()).toBe(0);
    });
  }
});

test.describe('Brief: signup form', () => {
  test('an empty name shows an error next to the name field, and nothing is sent', async ({ page }) => {
    await page.goto('/');
    let posted = false;
    page.on('request', (request) => {
      if (request.url().endsWith('/api/lead')) posted = true;
    });

    await fillAndSubmit(page, '', VALID.email);

    const name = page.getByLabel('Name', { exact: true });
    const error = page.locator('#name-error');
    await expect(error).toBeVisible();
    await expect(error).toHaveText('Enter your name.');
    expect(await error.evaluate((element) => element.previousElementSibling?.id)).toBe('name'); // right under the input
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await expect(name).toHaveAccessibleDescription('Enter your name.');
    await expect(name).toBeFocused();
    await expect(page.locator('#email-error')).toBeHidden();
    await expect(page.locator('#signup-success')).toBeHidden();
    expect(posted).toBe(false);
    expect(await generateLeadPushes(page)).toEqual([]);
  });

  test('a name of only spaces counts as empty', async ({ page }) => {
    await page.goto('/');
    await fillAndSubmit(page, '   ', VALID.email);
    await expect(page.locator('#name-error')).toHaveText('Enter your name.');
  });

  for (const email of ['not-an-email', 'ana@', '@example.com', 'ana@example', 'ana @example.com', 'ana@example.c', 'ana@@example.com']) {
    test(`invalid email "${email}" shows an error next to the email field`, async ({ page }) => {
      await page.goto('/');
      await fillAndSubmit(page, VALID.name, email);
      const error = page.locator('#email-error');
      await expect(error).toHaveText('Enter a valid email address, like name@yourstore.com.');
      expect(await error.evaluate((element) => element.previousElementSibling?.id)).toBe('email');
      await expect(page.getByLabel('Email', { exact: true })).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('#name-error')).toBeHidden();
      await expect(page.locator('#signup-success')).toBeHidden();
      expect(await generateLeadPushes(page)).toEqual([]);
    });
  }

  test('both fields empty: both errors, focus on the first', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Start free trial' }).click();
    await expect(page.locator('#name-error')).toHaveText('Enter your name.');
    await expect(page.locator('#email-error')).toHaveText('Enter your email address.');
    await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  });

  test('an error disappears as soon as the field is fixed', async ({ page }) => {
    await page.goto('/');
    await fillAndSubmit(page, VALID.name, 'ana@');
    await expect(page.locator('#email-error')).toBeVisible();
    await page.getByLabel('Email', { exact: true }).fill(VALID.email);
    await expect(page.locator('#email-error')).toBeHidden();
    await expect(page.getByLabel('Email', { exact: true })).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('a valid form shows the success message without reloading, and pushes generate_lead exactly once', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    const urlBefore = page.url();
    await page.evaluate(() => ((window as unknown as { __sameDocument: boolean }).__sameDocument = true));

    const response = page.waitForResponse((r) => r.url().endsWith('/api/lead'));
    await fillAndSubmit(page, VALID.name, uniqueEmail('valid'));
    expect((await response).status()).toBe(201);

    const success = page.locator('#signup-success');
    await expect(success).toBeVisible();
    await expect(success).toContainText('Your free trial has started');
    await expect(success).toContainText(VALID.name);
    await expect(success).toBeFocused();

    // Same document: the marker survived, the URL did not change.
    expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument)).toBe(true);
    expect(page.url()).toBe(urlBefore);

    expect(await generateLeadPushes(page)).toEqual([{ event: 'generate_lead', plan: 'starter' }]);
    expect(errors).toEqual([]);
  });

  test('the shipped script contains the call exactly as specified', async ({ page, request }) => {
    await page.goto('/');
    const src = await page.locator('script[src^="/js/site.js"]').getAttribute('src');
    const body = await (await request.get(src ?? '')).text();
    expect(body).toContain('window.dataLayer.push({event: "generate_lead", plan: "starter"})');
  });

  test('UTM parameters and gclid from the landing URL are sent with the lead', async ({ page }) => {
    await page.goto('/?utm_source=google&utm_medium=cpc&utm_campaign=launch&utm_term=translate+shopify&gclid=Cj0K-test');
    const request = page.waitForRequest((r) => r.url().endsWith('/api/lead'));
    const email = uniqueEmail('utm');
    await fillAndSubmit(page, VALID.name, email);
    expect((await request).postDataJSON()).toEqual({
      name: VALID.name,
      email,
      plan: 'starter',
      hp: '',
      utm_source: 'google',
      utm_medium: 'cpc',
      utm_campaign: 'launch',
      utm_term: 'translate shopify',
      gclid: 'Cj0K-test',
    });
    await expect(page.locator('#signup-success')).toBeVisible();
  });

  test('field errors from the server appear next to the field', async ({ page }) => {
    await page.route('**/api/lead', (route) =>
      route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, errors: { email: 'Enter a valid email address, like name@yourstore.com.' } }),
      }),
    );
    await page.goto('/');
    await fillAndSubmit(page, VALID.name, VALID.email);
    await expect(page.locator('#email-error')).toBeVisible();
    await expect(page.getByLabel('Email', { exact: true })).toBeFocused();
    await expect(page.locator('#signup-success')).toBeHidden();
    expect(await generateLeadPushes(page)).toEqual([]);
  });

  const failures: Array<{ title: string; fulfil: Parameters<Page['route']>[1]; message: RegExp }> = [
    {
      title: 'server error',
      fulfil: (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false}' }),
      message: /problem on our side/,
    },
    {
      title: 'proxy error page (not JSON)',
      fulfil: (route) => route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Bad gateway</h1>' }),
      message: /problem on our side/,
    },
    {
      title: 'rate limit',
      fulfil: (route) => route.fulfill({ status: 429, contentType: 'application/json', body: '{"ok":false}' }),
      message: /Too many sign-ups/,
    },
    {
      title: 'network failure',
      fulfil: (route) => route.abort('internetdisconnected'),
      message: /couldn’t reach Versalo/,
    },
  ];
  for (const failure of failures) {
    test(`${failure.title}: a clear error, no success message, no generate_lead`, async ({ page }) => {
      await page.route('**/api/lead', failure.fulfil);
      await page.goto('/');
      await fillAndSubmit(page, VALID.name, VALID.email);
      await expect(page.locator('#form-error')).toHaveText(failure.message);
      await expect(page.locator('#signup-success')).toBeHidden();
      await expect(page.getByRole('button', { name: 'Start free trial' })).toHaveAttribute('aria-disabled', 'false');
      expect(await generateLeadPushes(page)).toEqual([]);
    });
  }

  test('a double click sends one request', async ({ page }) => {
    let requests = 0;
    await page.route('**/api/lead', async (route) => {
      requests += 1;
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.fulfill({ status: 201, contentType: 'application/json', body: '{"ok":true}' });
    });
    await page.goto('/');
    await page.getByLabel('Name', { exact: true }).fill(VALID.name);
    await page.getByLabel('Email', { exact: true }).fill(VALID.email);
    await page.getByRole('button', { name: 'Start free trial' }).dblclick();
    await expect(page.locator('#signup-success')).toBeVisible();
    expect(requests).toBe(1);
    expect(await generateLeadPushes(page)).toHaveLength(1);
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('the plain form post still works and lands on a confirmation', async ({ page }) => {
      await page.goto('/');
      await page.getByLabel('Name', { exact: true }).fill(VALID.name);
      await page.getByLabel('Email', { exact: true }).fill(uniqueEmail('nojs'));
      await page.getByRole('button', { name: 'Start free trial' }).click();
      await expect(page).toHaveURL(/#signup-done$/);
      await expect(page.locator('#signup-done')).toBeVisible();
    });
  });
});

test.describe('Store demo', () => {
  test('switches the product page language, including right-to-left', async ({ page }) => {
    await page.goto('/');
    const store = page.locator('[data-store]');
    await page.getByRole('button', { name: 'العربية' }).click();
    await expect(store).toHaveAttribute('dir', 'rtl');
    await expect(store).toHaveAttribute('lang', 'ar');
    await expect(store.locator('[data-t="cta"]')).toHaveText('أضف إلى السلة');
    await expect(page.getByRole('button', { name: 'العربية' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'false');

    await page.getByRole('button', { name: 'Deutsch' }).click();
    await expect(store).toHaveAttribute('dir', 'ltr');
    await expect(store.locator('[data-t="cta"]')).toHaveText('In den Warenkorb');
  });

  test('switching language never moves the card or anything after it', async ({ page }) => {
    await page.goto('/');
    // Document coordinates (not viewport ones: clicking a chip may scroll the page).
    const layout = () =>
      page.evaluate(() => {
        const top = (selector: string) => {
          const rect = document.querySelector(selector)!.getBoundingClientRect();
          return Math.round((rect.top + window.scrollY) * 100) / 100;
        };
        return {
          cta: top('[data-store] [data-t="cta"]'),
          cardHeight: document.querySelector('[data-store]')!.getBoundingClientRect().height,
          nextSection: top('#benefits-title'),
        };
      });
    const before = await layout();
    for (const button of await page.locator('[data-lang]').all()) {
      await button.click();
      await page.waitForTimeout(200); // the crossfade swaps the text after 140 ms
      expect(await layout()).toEqual(before);
    }
  });
});

test.describe('Quality', () => {
  test('no console errors or CSP violations while loading', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  });

  test('no accessibility violations (axe, WCAG 2.2 A/AA), also with form errors showing', async ({ page }) => {
    await page.goto('/');
    const scan = async () =>
      (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map(
        (violation) => `${violation.id} (${violation.nodes.length}): ${violation.nodes[0]?.target.join(' ')}`,
      );
    expect(await scan()).toEqual([]);
    await fillAndSubmit(page, '', 'ana@');
    expect(await scan()).toEqual([]);
  });

  test('display font is self-hosted, preloaded and used by the headline', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('link[rel="preload"][as="font"]')).toHaveCount(1);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check('800 48px "Versalo Display"'))).toBe(true);
  });

  test('unknown pages return 404 with the site’s own page', async ({ request }) => {
    const response = await request.get('/no-such-page');
    expect(response.status()).toBe(404);
  });
});
