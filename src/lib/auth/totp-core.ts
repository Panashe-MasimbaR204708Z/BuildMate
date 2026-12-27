// Time-based one-time passwords (RFC 6238) and recovery codes. No runtime dependencies beyond Web
// Crypto, so it can be unit tested. Compatible with Google Authenticator, 1Password, Authy and others.

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Uint8Array<ArrayBuffer> | null {
  const clean = text.toUpperCase().replace(/[\s=-]/g, '');
  if (!clean) return null;
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** A new 160-bit secret as base32. */
export function generateTotpSecret(): string {
  return base32Encode(crypto.getRandomValues(new Uint8Array(20)));
}

async function hotp(secret: Uint8Array<ArrayBuffer>, counter: number): Promise<string> {
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setUint32(4, counter >>> 0);
  new DataView(msg.buffer).setUint32(0, Math.floor(counter / 2 ** 32));
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const offset = mac[mac.length - 1]! & 0x0f;
  const bin =
    ((mac[offset]! & 0x7f) << 24) | (mac[offset + 1]! << 16) | (mac[offset + 2]! << 8) | mac[offset + 3]!;
  return String(bin % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

export function stepAt(nowSeconds: number): number {
  return Math.floor(nowSeconds / TOTP_STEP_SECONDS);
}

/** The code an authenticator shows at a given time. */
export async function totpCode(secretBase32: string, nowSeconds: number): Promise<string> {
  const secret = base32Decode(secretBase32);
  if (!secret) throw new Error('Invalid TOTP secret');
  return hotp(secret, stepAt(nowSeconds));
}

/**
 * Checks a submitted code against the previous, current and next 30-second steps, to allow for clock
 * drift. Returns the matching step, or null. A step at or below `lastUsedStep` is refused, so a code
 * cannot be used twice.
 */
export async function verifyTotp(secretBase32: string, input: string, nowSeconds: number, lastUsedStep = 0): Promise<number | null> {
  const code = input.replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return null;
  const secret = base32Decode(secretBase32);
  if (!secret) return null;
  const current = stepAt(nowSeconds);
  let matched: number | null = null;
  // Check every step, without stopping early, so timing does not reveal which one matched.
  for (const step of [current - 1, current, current + 1]) {
    const expected = await hotp(secret, step);
    let diff = 0;
    for (let i = 0; i < TOTP_DIGITS; i++) diff |= expected.charCodeAt(i) ^ code.charCodeAt(i);
    if (diff === 0 && step > lastUsedStep && matched === null) matched = step;
  }
  return matched;
}

export function otpauthUri(opts: { secret: string; email: string; issuer: string }): string {
  const label = `${encodeURIComponent(opts.issuer)}:${encodeURIComponent(opts.email)}`;
  const params = new URLSearchParams({ secret: opts.secret, issuer: opts.issuer, algorithm: 'SHA1', digits: String(TOTP_DIGITS), period: String(TOTP_STEP_SECONDS) });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/** Groups a secret in fours for reading aloud or typing: ABCD EFGH ... */
export function groupSecret(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

// ---- Recovery codes ----------------------------------------------------------------------------

// No 0, 1, I, L or O, so a code is hard to misread.
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  while (codes.length < count) {
    const bytes = crypto.getRandomValues(new Uint8Array(10));
    // Rejection sampling keeps every character equally likely.
    const chars = [...bytes].filter((b) => b < 248).map((b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]!);
    if (chars.length < 10) continue;
    const s = chars.slice(0, 10).join('');
    codes.push(`${s.slice(0, 5)}-${s.slice(5)}`);
  }
  return codes;
}

export function normaliseRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function looksLikeRecoveryCode(input: string): boolean {
  const n = normaliseRecoveryCode(input);
  return n.length === 10 && [...n].every((c) => RECOVERY_ALPHABET.includes(c));
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
