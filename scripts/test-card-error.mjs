// With an INVALID Stripe test key in .dev.vars, checks that the card path fails safely.
// Usage: node scripts/test-card-error.mjs [base]
import { request } from 'playwright-core';

const base = process.argv[2] ?? 'http://localhost:4321';
const api = await request.newContext({ baseURL: base, extraHTTPHeaders: { Origin: base } });
let failed = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` (${extra})` : ''}`);
  if (!ok) failed++;
};

const res = await api.post('/api/checkout', {
  data: { name: 'Card Tester', email: 'card@example.com', paymentMethod: 'card', items: [{ id: 'p-timber-stud-2x4', qty: 1 }] },
});
const body = await res.json();
check('rejected Stripe call returns a safe 502', res.status() === 502, `${res.status()}`);
check('error message does not leak Stripe details', !JSON.stringify(body).toLowerCase().includes('stripe') && !JSON.stringify(body).includes('sk_'), JSON.stringify(body));

const webhook = await api.post('/api/stripe/webhook', { data: '{}', headers: { 'Stripe-Signature': 't=1,v1=abc' } });
check('webhook without a configured secret answers 501', webhook.status() === 501, `${webhook.status()}`);
process.exit(failed ? 1 : 0);
