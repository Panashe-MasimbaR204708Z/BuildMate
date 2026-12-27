import test from 'node:test';
import assert from 'node:assert/strict';
import { signStripePayload, verifyStripeSignature } from '../src/lib/stripe-signature.ts';

const secret = 'whsec_test_secret';
const payload = JSON.stringify({ type: 'checkout.session.completed', data: { object: { client_reference_id: 'abc' } } });
const now = 1_800_000_000;

async function header(ts = now, body = payload, key = secret) {
  return `t=${ts},v1=${await signStripePayload(body, key, ts)}`;
}

test('accepts a correctly signed payload', async () => {
  assert.equal(await verifyStripeSignature(payload, await header(), secret, now), true);
});

test('accepts when one of several v1 signatures matches', async () => {
  const good = await header();
  assert.equal(await verifyStripeSignature(payload, `${good},v1=deadbeef`, secret, now), true);
});

test('rejects a tampered body', async () => {
  assert.equal(await verifyStripeSignature(payload + ' ', await header(), secret, now), false);
});

test('rejects a wrong secret', async () => {
  assert.equal(await verifyStripeSignature(payload, await header(now, payload, 'other'), secret, now), false);
});

test('rejects a timestamp outside the five minute window', async () => {
  assert.equal(await verifyStripeSignature(payload, await header(now - 301), secret, now), false);
  assert.equal(await verifyStripeSignature(payload, await header(now - 299), secret, now), true);
});

test('rejects missing or malformed headers', async () => {
  for (const bad of [null, '', 'v1=abc', 't=abc,v1=abc', `t=${now}`]) {
    assert.equal(await verifyStripeSignature(payload, bad, secret, now), false, String(bad));
  }
  assert.equal(await verifyStripeSignature(payload, await header(), '', now), false);
});
