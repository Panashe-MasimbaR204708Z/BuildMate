import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCartInput, priceCart, type CatalogueEntry } from '../src/lib/checkout-core.ts';

const catalogue = new Map<string, CatalogueEntry>([
  ['p-1', { kind: 'product', productId: 'p-1', name: 'Pine stud', unit: 'each', priceCents: 485, volumeCuft: 0.292 }],
  ['sample:kiln-brick', { kind: 'sample', productId: null, name: 'Kiln Brick sample pot', unit: 'per pot', priceCents: 450, volumeCuft: null }],
]);

test('parseCartInput merges duplicate ids and caps quantity', () => {
  const r = parseCartInput([
    { id: 'p-1', qty: 60 },
    { id: 'p-1', qty: 60 },
  ]);
  assert.ok(r.ok);
  assert.deepEqual(r.items, [{ id: 'p-1', qty: 99 }]);
});

test('parseCartInput rejects empty carts, bad quantities and bad shapes', () => {
  for (const bad of [[], null, 'x', [{ id: 'p-1', qty: 0 }], [{ id: 'p-1', qty: 1.5 }], [{ id: 'p-1', qty: 100 }], [{ id: '', qty: 1 }], [{ qty: 1 }], [5]]) {
    assert.equal(parseCartInput(bad).ok, false, JSON.stringify(bad));
  }
});

test('parseCartInput rejects more than 30 lines', () => {
  const many = Array.from({ length: 31 }, (_, i) => ({ id: `p-${i}`, qty: 1 }));
  assert.equal(parseCartInput(many).ok, false);
});

test('priceCart uses catalogue prices and ignores anything else', () => {
  const r = priceCart(
    [
      { id: 'p-1', qty: 2 },
      { id: 'sample:kiln-brick', qty: 1 },
    ],
    catalogue,
  );
  assert.ok(r.ok);
  assert.equal(r.totalCents, 2 * 485 + 450);
  assert.equal(r.lines.length, 2);
  assert.equal(r.lines[0]!.volumeCuft, 0.292);
});

test('priceCart fails and names items that are no longer available', () => {
  const r = priceCart(
    [
      { id: 'p-1', qty: 1 },
      { id: 'p-gone', qty: 1 },
    ],
    catalogue,
  );
  assert.equal(r.ok, false);
  assert.deepEqual(!r.ok && r.missing, ['p-gone']);
});

test('priceCart does not trust a price field smuggled into the input', () => {
  const parsed = parseCartInput([{ id: 'p-1', qty: 1, priceCents: 1 }]);
  assert.ok(parsed.ok);
  const r = priceCart(parsed.items, catalogue);
  assert.ok(r.ok);
  assert.equal(r.totalCents, 485);
});
