import { defineConfig, devices } from '@playwright/test';

/**
 * Local (default): scripts/serve-test.sh serves dist/ plus the real PHP endpoint,
 * the same split as production. Run `npm run build` first (npm test does).
 *
 * Live site:  BASE_URL=https://185.233.45.87 npx playwright test
 * Tests tagged @local read the test database, so they are skipped on a live run.
 */
const liveUrl = process.env.BASE_URL;

export default defineConfig({
  testDir: 'tests',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  grepInvert: liveUrl ? /@local/ : undefined,
  use: {
    baseURL: liveUrl ?? 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'mobile-390',
      testMatch: /landing\.spec\.ts/,
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
    {
      name: 'desktop',
      testMatch: /landing\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'api',
      testMatch: /api\.spec\.ts/,
    },
  ],
  webServer: liveUrl
    ? undefined
    : [
        // Main server: generous rate limit so the suite never trips it.
        { command: 'bash scripts/serve-test.sh 4173 1000', url: 'http://127.0.0.1:4173/', timeout: 120_000, gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 } },
        // Second server with a limit of 3, for the rate-limit test.
        { command: 'bash scripts/serve-test.sh 4174 3', url: 'http://127.0.0.1:4174/', timeout: 120_000, gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 } },
      ],
});
