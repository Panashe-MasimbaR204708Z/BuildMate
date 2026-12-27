// Runs axe-core (WCAG 2.1 A/AA rules) on each page, public and admin. Usage: node scripts/a11y.mjs [base]
// Expects freshly reset sample data. Creates one cash order so the order pages have content.
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';

const base = process.argv[2] ?? 'http://localhost:4321';
const axeSource = await readFile('node_modules/axe-core/axe.min.js', 'utf8');
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
let total = 0;

async function scan(label) {
  // Show everything the reveal animations hide, so contrast is measured on final colours.
  await page.addStyleTag({ content: '[data-reveal]{opacity:1!important;transform:none!important}' });
  await page.evaluate(axeSource);
  const result = await page.evaluate(() =>
    // @ts-ignore
    axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }),
  );
  console.log(`${label}: ${result.violations.length} violation(s)`);
  for (const v of result.violations) {
    total++;
    console.log(`  - ${v.id} (${v.impact}): ${v.help}`);
    for (const n of v.nodes.slice(0, 3)) console.log(`      ${n.target.join(' ')}  ${n.failureSummary?.split('\n')[1] ?? ''}`);
  }
}
async function visit(path) {
  await page.goto(base + path, { waitUntil: 'networkidle' });
  await scan(path);
}

for (const path of ['/', '/products', '/products/pine-stud-2x4-8ft', '/cart', '/colours', '/contact', '/credits', '/admin/login']) await visit(path);

// The assistant panel, empty and with a conversation.
await page.goto(base + '/', { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Ask', exact: true }).click();
const chat = page.getByRole('dialog', { name: 'Ask about the range' });
await chat.waitFor();
await scan('/ (assistant open, empty)');
await chat.getByRole('button', { name: 'What timber do you sell?' }).click();
await chat.getByText('Assistant', { exact: true }).waitFor();
await scan('/ (assistant open, with answer)');
await page.keyboard.press('Escape');

// Checkout with something in the cart, then place a cash order.
await page.goto(`${base}/products/pine-stud-2x4-8ft`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Add to cart' }).click();
await page.getByRole('dialog').waitFor();
await page.keyboard.press('Escape');
await page.goto(`${base}/checkout`, { waitUntil: 'networkidle' });
await page.getByText('Order summary').waitFor();
await scan('/checkout');
await page.getByLabel('Name').fill('Axe Tester');
await page.getByLabel('Email').fill('axe@example.com');
await page.getByRole('radio', { name: /Pay on collection/ }).check();
await page.getByRole('button', { name: 'Place demo order' }).click();
await page.getByRole('heading', { name: 'Order placed.' }).waitFor();
await scan('/checkout/success');
const invoiceHref = await page.getByRole('link', { name: 'View invoice' }).getAttribute('href');
await visit(invoiceHref);

await page.goto(`${base}/admin/login`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Enter the demo admin' }).click();
await page.waitForURL('**/admin');
await page.goto(base + '/admin/sales', { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Add sample sales history' }).click();
await page.getByText('Sample sales history added').waitFor();
await scan('/admin/sales (with sample history)');
await page.goto(base + '/admin/products/p-timber-stud-2x4', { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Draft summary and description with AI' }).click();
await page.getByRole('status').filter({ hasText: /Nothing is saved yet/ }).waitFor();
await scan('/admin/products/:id (after AI draft)');
for (const path of ['/admin/emails', '/admin/emails?template=abandoned&qty=2', '/admin/sales?date=2020-01-01', '/admin', '/admin/products', '/admin/products/p-timber-stud-2x4', '/admin/products/new', '/admin/orders', '/admin/orders/1', '/admin/content', '/admin/messages']) await visit(path);

await browser.close();
process.exit(total ? 1 : 0);
