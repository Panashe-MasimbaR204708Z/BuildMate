// Phase 3 checks: daily sales summary, sample history, invoices and unit conversion.
// Usage: node scripts/e2e-sales.mjs [base]   (run `npm run db:reset` first)
import { chromium, request } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { expectedDay, planSampleOrders } from '../src/lib/sample-sales-plan.ts';

const base = process.argv[2] ?? 'http://localhost:4321';
let failed = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` (${extra})` : ''}`);
  if (!ok) failed++;
};
const money = (cents) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const M3 = 0.3048 ** 3;

const seed = JSON.parse(readFileSync(new URL('../seed/products.json', import.meta.url), 'utf8'));
const products = seed.map((p) => ({ id: p.id, name: p.name, unit: p.unit, priceCents: p.price_cents, volumeCuft: p.volume_cuft }));
const dayOf = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

const anon = await request.newContext({ baseURL: base, maxRedirects: 0 });
const api = await request.newContext({ baseURL: base, extraHTTPHeaders: { Origin: base } });
const buyer = { name: 'Invoice Tester', email: 'invoice@example.com', paymentMethod: 'cash' };

// A real order: 2 pine studs, 1 oak sleeper, 1 colour sample.
const order = await api.post('/api/checkout', {
  data: { ...buyer, items: [{ id: 'p-timber-stud-2x4', qty: 2 }, { id: 'p-timber-oak-sleeper', qty: 1 }, { id: 'sample:lichen', qty: 1 }] },
});
const publicId = (await order.json()).redirect?.split('order=')[1];
check('real order placed', order.status() === 200 && /^[0-9a-f]{24}$/.test(publicId ?? ''));
const REAL_CENTS = 2 * 485 + 6200 + 450; // 7620
const REAL_CUFT = 2 * 0.292 + 1.681; // 2.265

// A second order that is cancelled, so it must not count.
const second = await api.post('/api/checkout', { data: { ...buyer, items: [{ id: 'p-sheet-osb', qty: 5 }] } });
const secondId = (await second.json()).redirect?.split('order=')[1];

const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(`${base}/admin/login`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Enter the demo admin' }).click();
await page.waitForURL('**/admin');

// Cancel the second order.
await page.goto(`${base}/admin/orders`, { waitUntil: 'networkidle' });
await page.getByRole('link', { name: 'BM-00002' }).click();
await page.getByRole('button', { name: 'Cancel order' }).click();
await page.getByText('Order updated.').waitFor();

// 1. Summary of real orders only.
const read = async (date) => {
  await page.goto(`${base}/admin/sales?date=${date}`, { waitUntil: 'networkidle' });
  const total = await page.locator('p[aria-label^="Total sales"]').getAttribute('aria-label');
  const main = await page.locator('main').innerText();
  const rows = async (name) =>
    page.getByRole('region', { name }).locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('th,td')].map((c) => c.textContent.replace(/\s+/g, ' ').trim())));
  return { total: total?.replace('Total sales ', ''), main, methods: await rows('Cash and card'), top: await rows('Top items') };
};

const today = dayOf(0);
let s = await read(today);
check('total sales counts the real order only', s.total === money(REAL_CENTS), s.total);
check('order count excludes the cancelled order', /orders\s+1\b/i.test(s.main.replace(/\s+/g, ' ')), '');
check('average order equals the total with one order', s.main.replace(/\s+/g, ' ').toLowerCase().includes(`average order ${money(REAL_CENTS)}`));
check('volume is shown in m³ and ft³', s.main.replace(/\s+/g, ' ').includes(`${num(REAL_CUFT * M3, 3)} m³ ${num(REAL_CUFT, 3)} ft³`), `${num(REAL_CUFT * M3, 3)} m³`);
check('cash row shows the sale, card row is empty', s.methods.some((r) => r[0].startsWith('Cash') && r[2] === money(REAL_CENTS) && r[3] === '100.0%') && s.methods.some((r) => r[0].startsWith('Card') && r[1] === '0' && r[2] === '$0.00'), JSON.stringify(s.methods));
check('top items ranked by quantity, then sales', s.top[0]?.[1].startsWith('Kiln-dried pine stud') && s.top[0]?.[2] === '2' && s.top[1]?.[1].startsWith('Oak sleeper') && s.top[2]?.[1].startsWith('Lichen sample pot'), JSON.stringify(s.top.map((r) => r.slice(1, 3))));
check('cancelled order is reported as left out', s.main.includes('1 cancelled'));

// 2. Empty day, bad dates.
s = await read(dayOf(-3));
check('a day with no orders shows zero', s.total === '$0.00' && s.main.includes('No sales on this day.'));
await page.goto(`${base}/admin/sales?date=not-a-date`, { waitUntil: 'networkidle' });
check('an invalid date falls back to today', (await page.locator('p[aria-label^="Total sales"]').getAttribute('aria-label')) === `Total sales ${money(REAL_CENTS)}`);
await page.goto(`${base}/admin/sales?date=2999-01-01`, { waitUntil: 'networkidle' });
check('a future date falls back to today', (await page.locator('p[aria-label^="Total sales"]').getAttribute('aria-label')) === `Total sales ${money(REAL_CENTS)}`);
await page.goto(`${base}/admin/sales?date=${today}`, { waitUntil: 'networkidle' });
await page.getByRole('link', { name: 'Previous day' }).click();
check('previous day link moves back one day', page.url().endsWith(`date=${dayOf(-1)}`), page.url());

// 3. Sample history matches an independent calculation from the plan.
let plan;
for (let attempt = 0; attempt < 2; attempt++) {
  const hour = new Date().getUTCHours();
  await page.goto(`${base}/admin/sales?date=${today}`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Add sample sales history' }).click();
  await page.getByText('Sample sales history added').waitFor();
  if (new Date().getUTCHours() === hour) {
    plan = planSampleOrders(products, today, hour);
    break;
  }
}
check('sample history was generated', !!plan && plan.length >= 21, `${plan?.length} orders`);

let allMatch = true;
let detail = '';
for (let back = 0; back < 7; back++) {
  const day = dayOf(-back);
  const e = expectedDay(plan, day);
  const realCents = back === 0 ? REAL_CENTS : 0;
  const realOrders = back === 0 ? 1 : 0;
  s = await read(day);
  const expectTotal = money(e.totalCents + realCents);
  const cash = s.methods.find((r) => r[0].startsWith('Cash'));
  const card = s.methods.find((r) => r[0].startsWith('Card'));
  const ok =
    s.total === expectTotal &&
    cash?.[1] === String(e.cashOrders + realOrders) &&
    cash?.[2] === money(e.cashCents + realCents) &&
    card?.[1] === String(e.cardOrders) &&
    card?.[2] === money(e.cardCents);
  if (!ok) {
    allMatch = false;
    detail += ` ${day}: got ${s.total}/${cash?.slice(1, 3)}/${card?.slice(1, 3)} want ${expectTotal}/${e.cashOrders + realOrders},${money(e.cashCents + realCents)}/${e.cardOrders},${money(e.cardCents)}`;
  }
  if (back > 0) {
    const want = e.top.slice(0, 5).map((t) => [t.name, String(t.qty), money(t.cents)]);
    const got = s.top.map((r) => [r[1].replace(/\s+(each|per .*)$/, ''), r[2], r[3]]);
    const sameTop = want.length === got.length && want.every((w, i) => got[i][0].startsWith(w[0]) && got[i][1] === w[1] && got[i][2] === w[2]);
    if (!sameTop) {
      allMatch = false;
      detail += ` ${day}: top items differ`;
    }
    if (!s.main.replace(/\s+/g, ' ').includes(`${num(e.volumeCuft * M3, 3)} m³ ${num(e.volumeCuft, 3)} ft³`)) {
      allMatch = false;
      detail += ` ${day}: volume differs`;
    }
  }
}
check('seven days of totals, cash/card, top items and volume match the plan', allMatch, detail.trim());

// 4. Seven-day table agrees with the day pages.
await page.goto(`${base}/admin/sales?date=${today}`, { waitUntil: 'networkidle' });
const week = await page.getByRole('region', { name: /Seven days/ }).locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('th,td')].map((c) => c.textContent.trim())));
check('seven-day table has seven rows ending today', week.length === 7);
check("seven-day table's last row matches today", week[6]?.[3] === money(expectedDay(plan, today).totalCents + REAL_CENTS), JSON.stringify(week[6]));

// 5. Running the sample again replaces it, and real orders survive.
const before = await page.locator('p[aria-label^="Total sales"]').getAttribute('aria-label');
await page.getByRole('button', { name: 'Add sample sales history' }).click();
await page.getByText('Sample sales history added').waitFor();
const after = await page.locator('p[aria-label^="Total sales"]').getAttribute('aria-label');
check('adding sample history twice gives the same totals', before === after, `${before} / ${after}`);
await page.goto(`${base}/admin/orders`, { waitUntil: 'networkidle' });
const ordersText = await page.locator('main').innerText();
check('real orders are kept alongside sample orders', ordersText.includes('Invoice Tester'));
const firstRow = await page.locator('tbody tr').first().innerText();
check('orders list is newest first by time placed', firstRow.includes('Invoice Tester') || firstRow.includes(today), firstRow.split('\n')[0]);

// 6. Invoice.
const inv = await ctx.newPage();
await inv.goto(`${base}/invoice/${publicId}`, { waitUntil: 'networkidle' });
const text = (await inv.locator('main').innerText()).replace(/\s+/g, ' ');
check('invoice has an invoice number and order number', /INV-\d{5}/.test(text) && /BM-\d{5}/.test(text));
check('invoice names the customer', text.includes('Invoice Tester') && text.includes('invoice@example.com'));
check('invoice lines and total are correct', text.includes('$9.70') && text.includes('$62.00') && text.includes('$4.50') && text.includes(money(REAL_CENTS)), '');
check('invoice shows the cash payment status', text.includes('Payment due in cash on collection'));
const rows = await inv.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((c) => c.textContent.replace(/\s+/g, ' ').trim())));
check('stud line: 2 x 0.292 = 0.584 ft³ = 0.017 m³', rows[0]?.[4] === '0.584' && rows[0]?.[5] === num(0.584 * M3, 3), JSON.stringify(rows[0]));
check('oak line: 1.681 ft³ = 0.048 m³', rows[1]?.[4] === '1.681' && rows[1]?.[5] === num(1.681 * M3, 3), JSON.stringify(rows[1]));
check('sample pot has no volume', rows[2]?.[4] === '–' && rows[2]?.[5] === '–', JSON.stringify(rows[2]));
const foot = await inv.locator('tfoot td').allInnerTexts();
check('total volume converts the exact sum', foot[1]?.trim() === num(REAL_CUFT, 3) && foot[2]?.trim() === num(REAL_CUFT * M3, 3), JSON.stringify(foot));
check('conversion factor is stated', text.includes('1 ft³ = 0.0283168 m³'));
check('missing volume is explained', text.includes('A dash means no volume is recorded'));
check('invoice is labelled as a demo', text.includes('Demo invoice.'));

// 7. Invoice access rules.
for (const [label, id] of [['cancelled order', secondId], ['malformed id', 'abc'], ['unknown id', 'f'.repeat(24)]]) {
  const res = await anon.get(`/invoice/${id}`);
  check(`invoice for ${label} is not served`, res.status() === 404, `${res.status()}`);
}
const headers = (await anon.get(`/invoice/${publicId}`)).headers();
check('invoice is not cached or indexed', headers['cache-control'] === 'no-store' && /noindex/.test(headers['x-robots-tag'] ?? ''));

// 8. Print layout hides the admin chrome and the toolbar.
await inv.emulateMedia({ media: 'print' });
check('invoice toolbar is hidden when printing', !(await inv.getByRole('button', { name: 'Print invoice' }).isVisible()));
await page.goto(`${base}/admin/sales?date=${today}`, { waitUntil: 'networkidle' });
await page.emulateMedia({ media: 'print' });
check('admin menu and demo banner are hidden when printing', !(await page.getByRole('navigation', { name: 'Admin' }).isVisible()) && !(await page.getByText('Demo admin.').first().isVisible()));
check('sales figures stay visible when printing', await page.locator('p[aria-label^="Total sales"]').isVisible());
await page.emulateMedia({ media: 'screen' });

// 9. Links to the invoice.
await page.goto(`${base}/admin/orders`, { waitUntil: 'networkidle' });
await page.getByRole('link', { name: 'BM-00001' }).click();
const href = await page.getByRole('link', { name: 'Open invoice' }).getAttribute('href');
check('admin order page links to the invoice', href === `/invoice/${publicId}?from=admin`, href ?? '');

// 10. Narrow screens.
const mobile = await browser.newContext({ viewport: { width: 390, height: 800 } });
const mp = await mobile.newPage();
await mp.goto(`${base}/admin/login`);
await mp.getByRole('button', { name: 'Enter the demo admin' }).click();
await mp.waitForURL('**/admin');
for (const path of ['/admin/sales', '/admin', `/invoice/${publicId}`]) {
  await mp.goto(`${base}${path}`, { waitUntil: 'networkidle' });
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`no horizontal page scroll at 390px: ${path.replace(publicId, ':id')}`, overflow <= 0, `${overflow}px`);
}

check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
