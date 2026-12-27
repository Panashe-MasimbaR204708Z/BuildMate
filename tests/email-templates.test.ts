import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, escapeHtml, renderAbandonedCartEmail, renderWelcomeEmail } from '../src/lib/email-templates.ts';

const products = [
  { name: 'Pine stud', slug: 'pine-stud', priceCents: 485, unit: 'each', summary: 'A stud.' },
  { name: 'Oak sleeper', slug: 'oak-sleeper', priceCents: 6200, unit: 'each', summary: 'A sleeper.' },
  { name: 'Red brick', slug: 'red-brick', priceCents: 6400, unit: 'per 100', summary: 'A brick.' },
  { name: 'Fourth product', slug: 'fourth', priceCents: 100, unit: 'each', summary: 'Not shown.' },
];

test('escapeHtml escapes all five characters', () => {
  assert.equal(escapeHtml(`<a href="x" onclick='y'>&</a>`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
});

test('cleanName trims, collapses spaces, limits length and has a default', () => {
  assert.equal(cleanName('  Ada   Lovelace '), 'Ada Lovelace');
  assert.equal(cleanName('   '), 'there');
  assert.equal(cleanName('x'.repeat(100)).length, 60);
});

test('welcome email has a subject, three products, links and a plain-text twin', () => {
  const e = renderWelcomeEmail({ name: 'Ada', origin: 'https://shop.example/', products });
  assert.equal(e.subject, 'Welcome to BuildMate (demo)');
  assert.match(e.html, /Welcome, Ada\./);
  assert.match(e.html, /href="https:\/\/shop\.example\/products\/pine-stud"/);
  assert.match(e.html, /href="https:\/\/shop\.example\/products"/);
  assert.ok(!e.html.includes('Fourth product'), 'only three products are featured');
  assert.match(e.html, /\$4\.85/);
  assert.match(e.html, /Demo email\./);
  assert.match(e.text, /- Pine stud, \$4\.85 each: https:\/\/shop\.example\/products\/pine-stud/);
  assert.ok(!e.text.includes('<'), 'plain text has no markup');
});

test('abandoned cart email lists lines and a correct subtotal', () => {
  const e = renderAbandonedCartEmail({
    name: 'Ada',
    origin: 'https://shop.example',
    items: [
      { name: 'Pine stud', unit: 'each', priceCents: 485, qty: 2 },
      { name: 'Oak sleeper', unit: 'each', priceCents: 6200, qty: 1 },
    ],
  });
  assert.equal(e.subject, 'You left something in your cart');
  assert.match(e.html, /\$9\.70/);
  assert.match(e.html, /\$62\.00/);
  assert.match(e.html, /\$71\.70/);
  assert.match(e.preheader, /2 items saved, \$71\.70 in total\./);
  assert.match(e.html, /href="https:\/\/shop\.example\/cart"/);
  assert.match(e.text, /Subtotal: \$71\.70/);
});

test('abandoned cart handles one item and an empty cart', () => {
  assert.match(renderAbandonedCartEmail({ name: 'A', origin: 'https://x.example', items: [{ name: 'Z', unit: 'each', priceCents: 100, qty: 1 }] }).preheader, /1 item saved/);
  assert.equal(renderAbandonedCartEmail({ name: 'A', origin: 'https://x.example', items: [] }).preheader, 'Your cart is waiting.');
});

test('dynamic values are escaped, so a hostile name or product cannot inject markup', () => {
  const evil = '<script>alert(1)</script>"><img src=x onerror=alert(2)>';
  const w = renderWelcomeEmail({
    name: evil,
    origin: 'https://shop.example',
    products: [{ name: evil, slug: 'a"b<c', priceCents: 1, unit: evil, summary: evil }],
  });
  const a = renderAbandonedCartEmail({ name: evil, origin: 'https://shop.example', items: [{ name: evil, unit: evil, priceCents: 1, qty: 1 }] });
  for (const html of [w.html, a.html]) {
    assert.ok(!html.includes('<script>alert'), 'no raw script tag');
    assert.ok(!html.includes('<img src=x'), 'no raw img tag');
    assert.ok(!/onerror=alert\(2\)>/.test(html.replace(/&lt;img src=x onerror=alert\(2\)&gt;/g, '')), 'handler only appears escaped');
  }
  assert.match(w.html, /href="https:\/\/shop\.example\/products\/a%22b%3Cc"/);
});

test('email uses only the brand colours and the demo label', () => {
  const html = renderWelcomeEmail({ name: 'A', origin: 'https://x.example', products }).html;
  const hexes = new Set((html.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((h) => h.toUpperCase()));
  for (const hex of hexes) assert.ok(['#1C1B19', '#F7F4EF', '#D8D2C7', '#D35F2D', '#595855'].includes(hex), hex);
  assert.match(html, /fictional company/);
});
