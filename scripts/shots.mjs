// Dev helper: full-page screenshots with the system Chrome. Scrolls the page first so reveals fire.
// Usage: node scripts/shots.mjs <base> <outDir> <width> path1 path2 ...
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';

const [base, outDir, widthArg, ...paths] = process.argv.slice(2);
const width = Number(widthArg);
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width, height: width < 600 ? 800 : 900 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(`${m.text()}`));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
if (process.env.ADMIN) {
  await page.goto(base + '/admin/login');
  await page.getByRole('button', { name: 'Enter the demo admin' }).click();
  await page.waitForURL('**/admin');
}
for (const p of paths) {
  await page.goto(base + p, { waitUntil: 'networkidle' });
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 500) {
    await page.evaluate((v) => window.scrollTo(0, v), y);
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(900);
  await page.evaluate(() => window.scrollTo(0, 0));
  const name = (p === '/' ? 'home' : p.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')) + `-${width}.png`;
  await page.screenshot({ path: `${outDir}/${name}`, fullPage: true });
  console.log('shot', name, height);
}
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors');
await browser.close();
