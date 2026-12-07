// Renders the social card (public/og.png, 1200x630) and the Apple touch icon
// (public/apple-touch-icon.png, 180x180) from HTML, with the page's own font.
// Run after changing the headline or brand: npm run og
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const font = readFileSync(new URL('../src/assets/fonts/versalo-display.woff2', import.meta.url)).toString('base64');
const mark = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const languages = ['English', 'Deutsch', 'Français', 'Español', '日本語', 'العربية', 'Українська'];

const card = /* html */ `<!doctype html>
<html><head><meta charset="utf-8"><style>
  @font-face { font-family: 'Versalo Display'; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 600 800; }
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; padding: 64px 72px; background: #fff; color: #17203a;
         font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;
         display: flex; flex-direction: column; justify-content: space-between; position: relative; overflow: hidden; }
  body::after { content: ''; position: absolute; inset: auto 0 0 0; height: 14px; background: #2b45d8; }
  .brand { display: flex; align-items: center; gap: 16px; font: 800 34px 'Versalo Display'; letter-spacing: -0.01em; }
  .brand svg { width: 52px; height: 52px; }
  h1 { font: 800 96px/0.98 'Versalo Display'; letter-spacing: -0.03em; }
  .chips { display: flex; gap: 10px; }
  .chip { padding: 8px 16px; border: 2px solid #d9e0ec; border-radius: 999px; font-size: 21px; white-space: nowrap; }
  .chip.on { border-color: #2b45d8; background: #e6ebfd; color: #1f33a8; font-weight: 600; }
  .chip.more { border-style: dashed; color: #4b5571; }
  .foot { display: flex; justify-content: space-between; align-items: baseline; font-size: 26px; color: #4b5571; padding-bottom: 6px; }
  .foot b { color: #17203a; font-weight: 700; }
</style></head><body>
  <div class="brand">${mark}<span>Versalo</span></div>
  <h1>Sell in 30 languages by Friday</h1>
  <div class="chips">
    ${languages.map((l, i) => `<span class="chip${i === 0 ? ' on' : ''}">${l}</span>`).join('')}
    <span class="chip more">+23 more</span>
  </div>
  <p class="foot"><span>Translate your whole Shopify store in one click</span><span><b>Starter</b> $19/month</span></p>
</body></html>`;

const icon = /* html */ `<!doctype html><html><head><style>
  * { margin: 0; } body { width: 180px; height: 180px; background: #2b45d8; }
  svg { width: 180px; height: 180px; }
</style></head><body>${mark.replace('rx="8"', 'rx="0"')}</body></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(card, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: new URL('../public/og.png', import.meta.url).pathname, type: 'png' });

  await page.setViewportSize({ width: 180, height: 180 });
  await page.setContent(icon, { waitUntil: 'load' });
  await page.screenshot({ path: new URL('../public/apple-touch-icon.png', import.meta.url).pathname, type: 'png' });
  console.log('Wrote public/og.png (1200x630) and public/apple-touch-icon.png (180x180)');
} finally {
  await browser.close();
}
