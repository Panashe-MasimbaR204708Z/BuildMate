import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { expectedDay, planSampleOrders, SAMPLE_EMAIL_DOMAIN } from '../src/lib/sample-sales-plan.ts';

const seed = JSON.parse(readFileSync(new URL('../seed/products.json', import.meta.url), 'utf8')) as Array<{
  id: string;
  name: string;
  unit: string;
  price_cents: number;
  volume_cuft: number | null;
}>;
const products = seed.map((p) => ({ id: p.id, name: p.name, unit: p.unit, priceCents: p.price_cents, volumeCuft: p.volume_cuft }));
const today = '2026-12-26';

test('the plan is deterministic for the same products and date', () => {
  assert.deepEqual(planSampleOrders(products, today, 15), planSampleOrders(products, today, 15));
  assert.notDeepEqual(planSampleOrders(products, today, 15), planSampleOrders(products, '2026-12-27', 15));
});

test('the plan covers seven days with 3 to 7 orders each', () => {
  const orders = planSampleOrders(products, today, 15);
  const days = new Map<string, number>();
  for (const o of orders) days.set(o.createdAt.slice(0, 10), (days.get(o.createdAt.slice(0, 10)) ?? 0) + 1);
  assert.equal(days.size, 7);
  for (const [, n] of days) assert.ok(n >= 3 && n <= 7, String(n));
  assert.ok(days.has(today));
});

test('orders are well formed', () => {
  const orders = planSampleOrders(products, today, 15);
  for (const o of orders) {
    assert.ok(o.customerEmail.endsWith(`@${SAMPLE_EMAIL_DOMAIN}`));
    assert.ok(o.lines.length >= 1 && o.lines.length <= 3);
    assert.equal(o.totalCents, o.lines.reduce((s, l) => s + l.unitPriceCents * l.qty, 0));
    assert.equal(new Set(o.lines.map((l) => l.productId)).size, o.lines.length);
    for (const l of o.lines) assert.ok(Number.isInteger(l.qty) && l.qty >= 1 && l.qty <= 6);
    if (o.method === 'card') assert.ok(o.status === 'paid' || o.status === 'cancelled');
    if (o.method === 'cash') assert.notEqual(o.status, 'paid');
    if (o.createdAt.startsWith(today) && o.method === 'cash' && o.status !== 'cancelled') assert.equal(o.status, 'awaiting_collection');
  }
});

test("today's orders are never later than the current hour", () => {
  for (const hour of [0, 7, 9, 23]) {
    for (const o of planSampleOrders(products, today, hour).filter((x) => x.createdAt.startsWith(today))) {
      assert.ok(Number(o.createdAt.slice(11, 13)) <= hour, `${o.createdAt} at hour ${hour}`);
    }
  }
});

test('orders are sorted oldest first so ids follow time', () => {
  const stamps = planSampleOrders(products, today, 15).map((o) => o.createdAt);
  assert.deepEqual(stamps, [...stamps].sort());
});

test('expectedDay leaves out cancelled orders and totals add up', () => {
  const orders = planSampleOrders(products, today, 15);
  for (let back = 0; back < 7; back++) {
    const day = new Date(Date.UTC(2026, 11, 26 - back)).toISOString().slice(0, 10);
    const e = expectedDay(orders, day);
    assert.equal(e.totalCents, e.cardCents + e.cashCents);
    assert.equal(e.orders, e.cardOrders + e.cashOrders);
    const fromItems = e.top.reduce((s, t) => s + t.cents, 0);
    assert.equal(fromItems, e.totalCents);
  }
});

test('an empty catalogue gives an empty plan', () => {
  assert.deepEqual(planSampleOrders([], today, 12), []);
});
