// Browser checks against a running server. Usage: node scripts/e2e.mjs [base]
import { chromium } from 'playwright-core';

const base = process.argv[2] ?? 'http://localhost:4321';
const browser = await chromium.launch({ channel: 'chrome' });
let failed = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` (${extra})` : ''}`);
  if (!ok) failed++;
};

const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && !m.text().includes('422') && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));

// Cart flow
await page.goto(`${base}/products/pine-stud-2x4-8ft`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Increase quantity' }).click();
await page.getByRole('button', { name: 'Add to cart' }).click();
const dialog = page.getByRole('dialog', { name: 'Shopping cart' });
await dialog.waitFor();
check('drawer opens after add', await dialog.isVisible());
check('drawer shows item', (await dialog.innerText()).includes('Kiln-dried pine stud'));
check('drawer subtotal is 2 x $4.85', (await dialog.innerText()).includes('$9.70'));
check('focus moves into drawer', await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')));
await page.keyboard.press('Escape');
await dialog.waitFor({ state: 'hidden' });
check('Escape closes drawer', true);
check('focus returns to cart button', await page.evaluate(() => document.activeElement?.textContent?.includes('Cart') ?? false));

// Persistence across reload and navigation
await page.reload({ waitUntil: 'networkidle' });
check('cart count survives reload', (await page.locator('header button[aria-haspopup=dialog]', { hasText: 'Cart' }).innerText()).includes('2'));

// Colour sample
await page.goto(`${base}/colours?colour=kiln-brick`, { waitUntil: 'networkidle' });
check('colour from URL is selected', (await page.locator('h2').first().innerText()).includes('Kiln Brick'));
await page.getByRole('button', { name: 'Add sample to cart' }).click();
await page.getByRole('dialog').waitFor();
await page.keyboard.press('Escape');

// Cart page
await page.goto(`${base}/cart`, { waitUntil: 'networkidle' });
await page.getByText('Summary').waitFor();
const body = await page.locator('main').innerText();
check('cart page lists product and sample', body.includes('Kiln-dried pine stud') && body.includes('Kiln Brick sample pot'));
check('cart total is $9.70 + $4.50', body.includes('$14.20'), body.match(/\$\d+\.\d\d/g)?.join(' '));
check('cart links to checkout', (await page.getByRole('link', { name: /Checkout/ }).getAttribute('href')) === '/checkout');
await page.getByRole('button', { name: 'Remove Kiln Brick sample pot' }).click();
check('remove works', !(await page.locator('main').innerText()).includes('Kiln Brick sample pot'));

// Contact form
await page.goto(`${base}/contact`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Send message' }).click();
await page.getByText('Enter your name.').waitFor();
check('empty form shows errors', (await page.locator('main').innerText()).includes('Enter your name.'));
check('first invalid field gets focus', await page.evaluate(() => document.activeElement?.getAttribute('name') === 'name'));
await page.getByLabel('Name').fill('Test Person');
await page.getByLabel('Email').fill('test@example.com');
await page.getByLabel('Topic').selectOption('Colour advice');
await page.getByLabel('Message').fill('Testing the contact form from the browser.');
await page.getByRole('button', { name: 'Send message' }).click();
await page.getByText('Message received.').waitFor();
check('valid form shows confirmation', true);

// Keyboard: skip link
await page.goto(`${base}/`, { waitUntil: 'networkidle' });
await page.keyboard.press('Tab');
check('skip link is first tab stop', await page.evaluate(() => document.activeElement?.textContent?.trim() === 'Skip to content'));

// Reduced motion: reveal targets must be visible without scrolling animation
const rm = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
const rp = await rm.newPage();
await rp.goto(`${base}/`, { waitUntil: 'networkidle' });
const hidden = await rp.evaluate(() =>
  [...document.querySelectorAll('[data-reveal]')].filter((el) => getComputedStyle(el).opacity === '0').length,
);
check('reduced motion: no hidden reveal elements', hidden === 0, `${hidden} hidden`);

// Mobile layout has no horizontal overflow
const mobile = await browser.newContext({ viewport: { width: 390, height: 800 } });
const mp = await mobile.newPage();
for (const path of ['/', '/products', '/products/oak-sleeper-6x6-8ft', '/colours', '/contact', '/cart']) {
  await mp.goto(`${base}${path}`, { waitUntil: 'networkidle' });
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`mobile no horizontal scroll ${path}`, overflow <= 0, `overflow ${overflow}px`);
}

check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
