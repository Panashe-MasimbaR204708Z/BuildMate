// Phase 2 checks: admin access control, product and content editing, checkout, reset.
// Usage: node scripts/e2e-admin.mjs [base]
// Expects freshly reset sample data (npm run db:reset).
import { chromium, request } from 'playwright-core';

const base = process.argv[2] ?? 'http://localhost:4321';
let failed = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` (${extra})` : ''}`);
  if (!ok) failed++;
};

// 1. Access control, with no session at all.
const anon = await request.newContext({ baseURL: base, maxRedirects: 0 });
for (const path of ['/admin', '/admin/products', '/admin/products/new', '/admin/products/p-timber-stud-2x4', '/admin/orders', '/admin/orders/1', '/admin/content', '/admin/messages']) {
  const res = await anon.get(path);
  check(`anonymous GET ${path} is redirected to login`, res.status() === 303 && res.headers()['location'] === '/admin/login', `${res.status()}`);
}
for (const [method, path] of [['POST', '/api/admin/reset'], ['POST', '/api/admin/logout']]) {
  const res = await anon.fetch(path, { method, headers: { Origin: base } });
  check(`anonymous ${method} ${path} is refused`, res.status() === 401, `${res.status()}`);
}
const forged = await anon.get('/admin', { headers: { Cookie: `bm_admin=${'a'.repeat(64)}` } });
check('forged session cookie is refused', forged.status() === 303);
const crossSite = await anon.post('/api/checkout', { headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, data: '{}' });
check('cross-site JSON write is refused', crossSite.status() === 403, `${crossSite.status()}`);

// 2. Server-side pricing and validation.
const api = await request.newContext({ baseURL: base, extraHTTPHeaders: { Origin: base } });
const post = (data) => api.post('/api/checkout', { data });
const valid = { name: 'Test Person', email: 'test@example.com', paymentMethod: 'cash' };
let r = await post({ ...valid, items: [{ id: 'p-timber-stud-2x4', qty: 2, priceCents: 1 }] });
let body = await r.json();
check('cash order accepted', r.status() === 200 && body.redirect?.startsWith('/checkout/success?order='), `${r.status()}`);
r = await post({ ...valid, items: [{ id: 'p-nope', qty: 1 }] });
check('unknown product is refused', r.status() === 409, `${r.status()}`);
r = await post({ ...valid, items: [{ id: 'p-timber-stud-2x4', qty: -1 }] });
check('negative quantity is refused', r.status() === 422, `${r.status()}`);
r = await post({ ...valid, items: [{ id: 'sample:not-a-colour', qty: 1 }] });
check('unknown colour sample is refused', r.status() === 409, `${r.status()}`);
r = await post({ ...valid, email: 'nope', items: [{ id: 'p-timber-stud-2x4', qty: 1 }] });
check('bad email is refused', r.status() === 422, `${r.status()}`);
r = await post({ ...valid, paymentMethod: 'card', items: [{ id: 'p-timber-stud-2x4', qty: 1 }] });
const cardWithoutKey = r.status() === 503;
check('card refused when no Stripe test key', cardWithoutKey || r.status() === 502, `${r.status()}`);

const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && !/(401|403|409|422|429|502|503)/.test(m.text()) && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));

// 3. Storefront checkout, cash.
await page.goto(`${base}/products/oak-sleeper-6x6-8ft`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Add to cart' }).click();
await page.getByRole('dialog').waitFor();
await page.keyboard.press('Escape');
await page.goto(`${base}/colours?colour=lichen`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Add sample to cart' }).click();
await page.getByRole('dialog').waitFor();
await page.getByRole('link', { name: 'View cart' }).click();
await page.getByRole('link', { name: 'Checkout' }).click();
await page.waitForURL('**/checkout');
await page.getByText('Order summary').waitFor();
await page.getByRole('button', { name: 'Place demo order' }).click();
await page.getByText('Enter your name.').waitFor();
check('checkout validates empty fields', true);
await page.getByLabel('Name').fill('Ada Tester');
await page.getByLabel('Email').fill('ada@example.com');
const cardRadio = page.getByRole('radio', { name: /Card/ });
check('card option state matches server config', (await cardRadio.isDisabled()) === cardWithoutKey);
await page.getByRole('radio', { name: /Pay on collection/ }).check();
await page.getByRole('button', { name: 'Place demo order' }).click();
await page.getByRole('heading', { name: 'Order placed.' }).waitFor();
const successText = await page.locator('main').innerText();
const orderNumber = successText.match(/BM-\d{5}/)?.[0];
check('success page shows order number', !!orderNumber, orderNumber ?? '');
check('success page total is $62.00 + $4.50', successText.includes('$66.50'), successText.match(/\$[\d.]+/g)?.join(' '));
await page.waitForFunction(() => localStorage.getItem('buildmate-cart-v1') === '[]');
check('cart is cleared after the order', true);
const publicUrl = page.url();
check('order URL uses an unguessable id', /order=[0-9a-f]{24}$/.test(publicUrl));
const guess = await anon.get('/checkout/success?order=1');
check('order id guessing does not work', guess.status() === 404, `${guess.status()}`);

// 4. Admin sign-in.
await page.goto(`${base}/admin/login`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Enter the demo admin' }).click();
await page.waitForURL('**/admin');
check('one-click login reaches the dashboard', (await page.locator('main h1').innerText()) === 'Dashboard');
const cookie = (await ctx.cookies()).find((c) => c.name === 'bm_admin');
check('session cookie is HttpOnly and SameSite=Lax', !!cookie && cookie.httpOnly && cookie.sameSite === 'Lax');
check('dashboard counts the new order', (await page.locator('main').innerText()).includes('Latest orders') && (await page.locator('main').innerText()).includes(orderNumber ?? 'x'));

// 5. Order management.
await page.goto(`${base}/admin/orders`, { waitUntil: 'networkidle' });
await page.getByRole('link', { name: orderNumber }).click();
await page.getByRole('button', { name: 'Mark as collected and paid' }).click();
await page.getByText('Order updated.').waitFor();
check('cash order can be marked collected', (await page.locator('main').innerText()).includes('Collected and paid in cash'));
check('collected order has no further actions', (await page.getByRole('button', { name: /Cancel order|Mark as collected/ }).count()) === 0);

// 6. Product editing shows up in the shop.
await page.goto(`${base}/admin/products/p-timber-stud-2x4`, { waitUntil: 'networkidle' });
await page.getByLabel('Name', { exact: true }).fill('Kiln-dried pine stud, 2×4 × 8 ft (edited)');
await page.getByLabel('Price (USD)').fill('5.25');
await page.getByRole('button', { name: 'Save changes' }).click();
await page.getByText('Product saved.').waitFor();
await page.goto(`${base}/products/pine-stud-2x4-8ft`, { waitUntil: 'networkidle' });
const productText = await page.locator('main').innerText();
check('edited name and price appear in the shop', productText.includes('(edited)') && productText.includes('$5.25'));

await page.goto(`${base}/admin/products/p-timber-stud-2x4`, { waitUntil: 'networkidle' });
await page.getByLabel('Price (USD)').fill('abc');
await page.getByLabel('Web address').fill('Bad Slug');
await page.getByRole('button', { name: 'Save changes' }).click();
await page.getByText('Enter a price such as 12.50.').waitFor();
check('invalid product fields show errors and keep input', (await page.getByLabel('Price (USD)').inputValue()) === 'abc' && (await page.getByText('Use lowercase letters').count()) === 1);

await page.goto(`${base}/admin/products/p-timber-stud-2x4`, { waitUntil: 'networkidle' });
await page.getByLabel('Web address').fill('oak-sleeper-6x6-8ft');
await page.getByRole('button', { name: 'Save changes' }).click();
await page.getByText('Another product already uses this web address.').waitFor();
check('duplicate web address is refused', true);

// Hide a product.
await page.goto(`${base}/admin/products/p-fix-bolts`, { waitUntil: 'networkidle' });
await page.getByLabel('Visible in the shop').uncheck();
await page.getByRole('button', { name: 'Save changes' }).click();
await page.getByText('Product saved.').waitFor();
const hidden = await anon.get('/products/hex-bolt-nut-set-50');
check('hidden product is not served', hidden.status() === 404, `${hidden.status()}`);
const hiddenCart = await post({ ...valid, items: [{ id: 'p-fix-bolts', qty: 1 }] });
check('hidden product cannot be ordered', hiddenCart.status() === 409, `${hiddenCart.status()}`);

// Create then delete.
await page.goto(`${base}/admin/products/new`, { waitUntil: 'networkidle' });
await page.getByLabel('Name', { exact: true }).fill('Test plank');
await page.getByLabel('Web address').fill('test-plank');
await page.getByLabel('Category').selectOption('timber');
await page.getByLabel('Summary').fill('A plank made for the test.');
await page.getByLabel('Description').fill('A longer description used by the automated test.');
await page.getByLabel('Price (USD)').fill('9.99');
await page.getByLabel('Specification').fill('Length: 6 ft\nSpecies: Pine');
await page.getByLabel('Photo').selectOption('timber-pine');
await page.getByRole('button', { name: 'Create product' }).click();
await page.getByText('Product created.').waitFor();
const created = await anon.get('/products/test-plank');
check('new product is live in the shop', created.status() === 200, `${created.status()}`);
page.once('dialog', (d) => d.accept());
await page.getByRole('link', { name: 'Test plank' }).click();
await page.getByRole('button', { name: 'Delete this product' }).click();
await page.getByText('Product deleted.').waitFor();
check('deleted product is gone', (await anon.get('/products/test-plank')).status() === 404);

// 7. Content editing.
await page.goto(`${base}/admin/content`, { waitUntil: 'networkidle' });
await page.getByLabel('Home: headline').fill('Edited headline for the test');
await page.getByRole('button', { name: 'Save content' }).click();
await page.getByText('Content saved.').waitFor();
await page.goto(`${base}/`, { waitUntil: 'networkidle' });
check('edited headline appears on the home page', (await page.locator('main h1').innerText()).includes('Edited headline for the test'));
await page.goto(`${base}/admin/content`, { waitUntil: 'networkidle' });
await page.getByLabel('Contact: email').fill('not an email');
await page.getByRole('button', { name: 'Save content' }).click();
await page.getByText('Enter a valid email address.').waitFor();
check('invalid content is refused', true);

// 8. Messages page.
await page.goto(`${base}/admin/messages`, { waitUntil: 'networkidle' });
check('messages page loads', (await page.locator('main h1').innerText()) === 'Messages');

// 9. Reset restores sample data.
await page.goto(`${base}/admin`, { waitUntil: 'networkidle' });
page.once('dialog', (d) => d.accept());
await page.getByRole('button', { name: 'Reset to sample data' }).click();
await page.getByText('Sample data restored').waitFor();
check('hidden product is back after reset', (await anon.get('/products/hex-bolt-nut-set-50')).status() === 200);
await page.goto(`${base}/products/pine-stud-2x4-8ft`, { waitUntil: 'networkidle' });
check('edited product text is restored', !(await page.locator('main').innerText()).includes('(edited)'));
await page.goto(`${base}/admin/orders`, { waitUntil: 'networkidle' });
check('orders are cleared by reset', (await page.locator('main').innerText()).includes('No orders yet'));

// 10. Sign out ends the session on the server.
const token = cookie?.value ?? '';
await page.goto(`${base}/admin`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Sign out' }).click();
await page.waitForURL('**/admin/login');
const replay = await anon.get('/admin', { headers: { Cookie: `bm_admin=${token}` } });
check('signed-out token no longer works', replay.status() === 303, `${replay.status()}`);

check('no unexpected console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
