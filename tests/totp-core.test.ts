import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  groupSecret,
  looksLikeRecoveryCode,
  normaliseRecoveryCode,
  otpauthUri,
  sha256Hex,
  stepAt,
  totpCode,
  verifyTotp,
} from '../src/lib/auth/totp-core.ts';

// RFC 6238 appendix B: the SHA-1 secret is the ASCII string "12345678901234567890".
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

test('base32 matches RFC 4648 vectors and round-trips', () => {
  const enc = new TextEncoder();
  assert.equal(base32Encode(enc.encode('foobar')), 'MZXW6YTBOI');
  assert.equal(base32Encode(enc.encode('fooba')), 'MZXW6YTB');
  assert.equal(base32Encode(enc.encode('f')), 'MY');
  assert.equal(new TextDecoder().decode(base32Decode('MZXW6YTBOI======')!), 'foobar');
  assert.equal(new TextDecoder().decode(base32Decode('mzxw 6ytb-oi')!), 'foobar');
  const random = crypto.getRandomValues(new Uint8Array(20));
  assert.deepEqual([...base32Decode(base32Encode(random))!], [...random]);
  assert.equal(base32Decode('not base32 !'), null);
  assert.equal(base32Decode(''), null);
});

test('codes match the RFC 6238 test vectors (last six digits of the eight-digit values)', async () => {
  assert.equal(await totpCode(RFC_SECRET, 59), '287082');
  assert.equal(await totpCode(RFC_SECRET, 1111111109), '081804');
  assert.equal(await totpCode(RFC_SECRET, 1111111111), '050471');
  assert.equal(await totpCode(RFC_SECRET, 1234567890), '005924');
  assert.equal(await totpCode(RFC_SECRET, 2000000000), '279037');
});

test('a code is accepted in its own step and one step either side, not two', async () => {
  const now = 1_800_000_010;
  const code = await totpCode(RFC_SECRET, now);
  assert.equal(await verifyTotp(RFC_SECRET, code, now), stepAt(now));
  assert.equal(await verifyTotp(RFC_SECRET, code, now + 30), stepAt(now));
  assert.equal(await verifyTotp(RFC_SECRET, code, now - 30), stepAt(now));
  assert.equal(await verifyTotp(RFC_SECRET, code, now + 60), null);
  assert.equal(await verifyTotp(RFC_SECRET, code, now - 60), null);
});

test('a code cannot be used twice', async () => {
  const now = 1_800_000_010;
  const code = await totpCode(RFC_SECRET, now);
  const step = await verifyTotp(RFC_SECRET, code, now, 0);
  assert.ok(step);
  assert.equal(await verifyTotp(RFC_SECRET, code, now, step), null);
  assert.equal(await verifyTotp(RFC_SECRET, code, now + 30, step), null);
});

test('spaces are ignored and anything that is not six digits is refused', async () => {
  const now = 1_800_000_010;
  const code = await totpCode(RFC_SECRET, now);
  assert.ok(await verifyTotp(RFC_SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, now));
  for (const bad of ['', '12345', '1234567', 'abcdef', '12 34 5x', `${code}0`]) assert.equal(await verifyTotp(RFC_SECRET, bad, now), null, bad);
  assert.equal(await verifyTotp(RFC_SECRET, '000000', now), code === '000000' ? stepAt(now) : null);
  assert.equal(await verifyTotp('!!!', code, now), null);
});

test('a wrong code is refused', async () => {
  const now = 1_800_000_010;
  const code = await totpCode(RFC_SECRET, now);
  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
  assert.equal(await verifyTotp(RFC_SECRET, wrong, now), null);
});

test('new secrets are 160 bits of base32 and differ every time', () => {
  const a = generateTotpSecret();
  const b = generateTotpSecret();
  assert.match(a, /^[A-Z2-7]{32}$/);
  assert.notEqual(a, b);
  assert.equal(base32Decode(a)!.length, 20);
});

test('the provisioning link carries the issuer, account and secret', () => {
  const uri = otpauthUri({ secret: 'ABCDEFGH', email: 'me+test@example.com', issuer: 'BuildMate' });
  assert.ok(uri.startsWith('otpauth://totp/BuildMate:me%2Btest%40example.com?'));
  const params = new URL(uri).searchParams;
  assert.equal(params.get('secret'), 'ABCDEFGH');
  assert.equal(params.get('issuer'), 'BuildMate');
  assert.equal(params.get('digits'), '6');
  assert.equal(params.get('period'), '30');
  assert.equal(groupSecret('ABCDEFGHIJKL'), 'ABCD EFGH IJKL');
});

test('recovery codes: format, uniqueness, alphabet and normalising', () => {
  const codes = generateRecoveryCodes(8);
  assert.equal(codes.length, 8);
  assert.equal(new Set(codes).size, 8);
  for (const c of codes) {
    assert.match(c, /^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/);
    assert.equal(looksLikeRecoveryCode(c), true);
    assert.equal(looksLikeRecoveryCode(c.toLowerCase().replace('-', ' ')), true);
    assert.equal(normaliseRecoveryCode(c.toLowerCase()), c.replace('-', ''));
  }
  assert.equal(looksLikeRecoveryCode('123456'), false);
  assert.equal(looksLikeRecoveryCode('ABCDE-FGHIJ'), false); // I is not in the alphabet
});

test('sha256Hex is stable and hex', async () => {
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
