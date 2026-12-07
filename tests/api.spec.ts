import { expect, request as playwrightRequest, test } from '@playwright/test';
import { uniqueEmail } from './helpers';

/**
 * POST /api/lead from the outside, the way a browser or a bot reaches it: status
 * codes, headers and body shapes. What ends up in the database (UTC times, SQL
 * injection stored as text, duplicates merged, pruning) is covered by the Laravel
 * feature tests in backend/tests/Feature/StoreLeadTest.php.
 */

const json = (data: unknown) => ({ headers: { 'Content-Type': 'application/json' }, data: JSON.stringify(data) });

test.describe('POST /api/lead', () => {
  test('only POST is allowed', async ({ request }) => {
    const response = await request.get('/api/lead');
    expect(response.status()).toBe(405);
    expect(response.headers()['allow']).toBe('POST');
  });

  test('unknown body types are refused', async ({ request }) => {
    const response = await request.post('/api/lead', { headers: { 'Content-Type': 'text/plain' }, data: 'name=x' });
    expect(response.status()).toBe(415);
  });

  test('broken JSON is a 400, not a 500', async ({ request }) => {
    const response = await request.post('/api/lead', { headers: { 'Content-Type': 'application/json' }, data: '{"name":' });
    expect(response.status()).toBe(400);
  });

  test('invalid input is a 422 with the same messages the page shows (not a 200)', async ({ request }) => {
    const response = await request.post('/api/lead', json({ name: ' ', email: 'ana@example' }));
    expect(response.status()).toBe(422);
    expect(response.headers()['content-type']).toContain('application/json');
    expect(await response.json()).toEqual({
      ok: false,
      errors: { name: 'Enter your name.', email: 'Enter a valid email address, like name@yourstore.com.' },
    });
  });

  test('a request from another website is refused', async ({ request }) => {
    const response = await request.post('/api/lead', {
      ...json({ name: 'Ana', email: uniqueEmail('csrf') }),
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' },
    });
    expect(response.status()).toBe(403);
  });

  test('a valid lead is a 201 with JSON', async ({ request }) => {
    const response = await request.post('/api/lead', json({ name: 'Ana Silva', email: uniqueEmail('ok'), plan: 'starter' }));
    expect(response.status()).toBe(201);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers()['cache-control']).toContain('no-store');
  });

  test('a form post without JavaScript is answered with a redirect, never JSON', async ({ request }) => {
    const response = await request.post('/api/lead', {
      form: { name: 'Ana Silva', email: uniqueEmail('form'), plan: 'starter' },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
    expect(response.headers()['location']).toMatch(/\/#signup-done$/);
  });

  test('@local too many signups from one address get a 429 with Retry-After', async () => {
    const limited = await playwrightRequest.newContext({ baseURL: 'http://127.0.0.1:4174' });
    const statuses: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      statuses.push((await limited.post('/api/lead', json({ name: 'Ana', email: uniqueEmail(`rate${i}`) }))).status());
    }
    expect(statuses).toEqual([201, 201, 201, 429]);
    const blocked = await limited.post('/api/lead', json({ name: 'Ana', email: uniqueEmail('rate-blocked') }));
    const retryAfter = Number(blocked.headers()['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(600);
    await limited.dispose();
  });
});
