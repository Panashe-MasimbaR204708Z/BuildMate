// Dev helper: screenshots of the assistant panel and the email previews.
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';

const base = process.argv[2] ?? 'http://localhost:4321';
await mkdir('.shots', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });

for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  await page.goto(`${base}/products`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ask about the range' });
  await dialog.waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `.shots/chat-empty-${name}.png` });
  await dialog.getByRole('button', { name: 'How much is a sheet of birch plywood?' }).click();
  await dialog.getByText('Assistant', { exact: true }).waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `.shots/chat-answer-${name}.png` });
}

const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
await page.goto(`${base}/admin/login`);
await page.getByRole('button', { name: 'Enter the demo admin' }).click();
await page.waitForURL('**/admin');
await page.goto(`${base}/admin/emails`, { waitUntil: 'networkidle' });
await page.screenshot({ path: '.shots/emails-welcome.png', fullPage: true });
await page.goto(`${base}/admin/emails?template=abandoned&qty=2`, { waitUntil: 'networkidle' });
await page.screenshot({ path: '.shots/emails-abandoned.png', fullPage: true });
await page.goto(`${base}/admin/products/p-timber-stud-2x4`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Draft summary and description with AI' }).click();
await page.getByRole('status').filter({ hasText: /Nothing is saved yet/ }).waitFor();
await page.screenshot({ path: '.shots/product-draft.png', fullPage: false });
await browser.close();
console.log('done');
