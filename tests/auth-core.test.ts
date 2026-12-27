import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ITERATIONS,
  MAX_ITERATIONS,
  MIN_ITERATIONS,
  burnPassword,
  hashPassword,
  parseHash,
  parseIterations,
  timingSafeEqualText,
  verifyPassword,
} from '../src/lib/auth/password-core.ts';
import { checkPassword } from '../src/lib/auth/password-policy.ts';
import { open, seal } from '../src/lib/auth/crypto-box.ts';

const PEPPER = 'test-pepper-0123456789abcdef0123456789abcdef';

test('a hash verifies the right password and rejects wrong ones', async () => {
  const hash = await hashPassword('correct horse battery staple', PEPPER, 10_000);
  assert.equal(await verifyPassword('correct horse battery staple', hash, PEPPER), true);
  assert.equal(await verifyPassword('correct horse battery stapl', hash, PEPPER), false);
  assert.equal(await verifyPassword('', hash, PEPPER), false);
  assert.equal(await verifyPassword('Correct horse battery staple', hash, PEPPER), false);
});

test('the pepper matters: the same hash fails with a different pepper', async () => {
  const hash = await hashPassword('correct horse battery staple', PEPPER, 10_000);
  assert.equal(await verifyPassword('correct horse battery staple', hash, PEPPER + 'x'), false);
});

test('every hash has its own salt', async () => {
  const [a, b] = await Promise.all([hashPassword('same password here', PEPPER, 10_000), hashPassword('same password here', PEPPER, 10_000)]);
  assert.notEqual(a, b);
  assert.notEqual(parseHash(a)!.salt.join(','), parseHash(b)!.salt.join(','));
});

test('the hash records its own iteration count, so counts can change later', async () => {
  const low = await hashPassword('a long enough password', PEPPER, 10_000);
  const high = await hashPassword('a long enough password', PEPPER, 20_000);
  assert.equal(parseHash(low)!.iterations, 10_000);
  assert.equal(parseHash(high)!.iterations, 20_000);
  assert.equal(await verifyPassword('a long enough password', low, PEPPER), true);
  assert.equal(await verifyPassword('a long enough password', high, PEPPER), true);
});

test('iteration counts are clamped to what Cloudflare Workers allows', async () => {
  assert.equal(MAX_ITERATIONS, 100_000);
  assert.equal(parseIterations(undefined), DEFAULT_ITERATIONS);
  assert.equal(parseIterations('abc'), DEFAULT_ITERATIONS);
  assert.equal(parseIterations('1.5'), DEFAULT_ITERATIONS);
  assert.equal(parseIterations('600000'), MAX_ITERATIONS);
  assert.equal(parseIterations('5'), MIN_ITERATIONS);
  assert.equal(parseIterations('50000'), 50_000);
  const hash = await hashPassword('another long password', PEPPER, 600_000);
  assert.equal(parseHash(hash)!.iterations, MAX_ITERATIONS);
});

test('malformed or hostile stored hashes are rejected, never trusted', async () => {
  for (const bad of ['', 'x', 'pbkdf2-sha256$100$AAAA$BBBB', 'pbkdf2-sha256$999999999$AAAA$BBBB', 'md5$60000$AAAA$BBBB', 'pbkdf2-sha256$60000$%%%$%%%']) {
    assert.equal(parseHash(bad), null, bad);
    assert.equal(await verifyPassword('whatever password', bad, PEPPER), false, bad);
  }
});

test('unicode passwords are normalised, so visually identical passwords match', async () => {
  const composed = 'caf\u00e9 au lait 2026';
  const decomposed = 'cafe\u0301 au lait 2026';
  const hash = await hashPassword(composed, PEPPER, 10_000);
  assert.equal(await verifyPassword(decomposed, hash, PEPPER), true);
});

test('burnPassword does the work without throwing', async () => {
  await burnPassword('anything at all', PEPPER, 10_000);
});

test('timingSafeEqualText compares by value, whatever the lengths', async () => {
  assert.equal(await timingSafeEqualText('abc', 'abc'), true);
  assert.equal(await timingSafeEqualText('abc', 'abd'), false);
  assert.equal(await timingSafeEqualText('abc', 'abcd'), false);
  assert.equal(await timingSafeEqualText('', ''), true);
});

test('password policy: length, common passwords, sequences, repeats, personal data', () => {
  assert.match(checkPassword('short1')!, /at least 12/);
  assert.match(checkPassword('x'.repeat(129))!, /at most 128/);
  assert.match(checkPassword('password1234')!, /lists of passwords/);
  assert.match(checkPassword('Password-1234')!, /lists of passwords/);
  assert.match(checkPassword('123456789012')!, /lists of passwords/);
  assert.match(checkPassword('abcdefghijklmn')!, /sequence/);
  assert.match(checkPassword('aabbaabbaabbaa')!, /repeats/);
  assert.match(checkPassword('zzzzzzzzzzzzzzzz')!, /repeats/);
  assert.match(checkPassword('owner.name-is-here', 'owner.name@example.com')!, /email address/);
  assert.match(checkPassword('my-buildmate-secret', '')!, /site name/);
  for (const good of ['correct horse battery staple', 'tr0ub4dor&3-but-longer', 'plum-ladder-orbit-window', 'ünïcödé phrase works too']) {
    assert.equal(checkPassword(good, 'someone@example.com'), null, good);
  }
});

test('password policy counts characters, not UTF-16 units', () => {
  // Twelve emoji are twelve characters, so they pass the length rule (they fail a different rule: too few distinct characters).
  assert.doesNotMatch(checkPassword('😀'.repeat(12)) ?? '', /at least 12/);
  assert.match(checkPassword('😀'.repeat(11))!, /at least 12/);
});

test('sealed values round-trip, and any change, wrong secret or wrong purpose fails', async () => {
  const secret = 'a'.repeat(40);
  const sealed = await seal(secret, 'totp', 'JBSWY3DPEHPK3PXP');
  assert.equal(await open(secret, 'totp', sealed), 'JBSWY3DPEHPK3PXP');
  assert.equal(await open(secret + 'b', 'totp', sealed), null);
  assert.equal(await open(secret, 'totp-setup', sealed), null);
  const parts = sealed.split('.');
  const flipped = `${parts[0]}.${parts[1]}.${parts[2]!.slice(0, -4)}AAAA`;
  assert.equal(await open(secret, 'totp', flipped), null);
  for (const bad of ['', 'v1.x', 'v2.a.b', 'v1.AAAA.AAAA']) assert.equal(await open(secret, 'totp', bad), null, bad);
});

test('sealing is randomised', async () => {
  const [a, b] = await Promise.all([seal('s'.repeat(40), 'totp', 'same'), seal('s'.repeat(40), 'totp', 'same')]);
  assert.notEqual(a, b);
});
