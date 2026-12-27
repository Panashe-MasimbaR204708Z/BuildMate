// Password hashing. No runtime dependencies beyond Web Crypto, so it can be unit tested.
//
// Scheme: HMAC-SHA-256 with a server-side secret (a "pepper"), then PBKDF2-HMAC-SHA-256 with a random
// salt. The pepper means a leaked database alone is not enough to test password guesses.
//
// Cloudflare Workers refuses PBKDF2 above 100,000 iterations in production (local development does
// not), and the free plan allows 10 ms of CPU per request, which fits only a few tens of thousands. The
// count is therefore capped here so local and deployed behaviour match, and it is stored inside each hash
// so it can change later without locking anyone out. OWASP's figure for this algorithm is 600,000, which
// Workers cannot run. The pepper, the lockout, the password rules and two-factor sign-in make up for part of
// the difference. They do not remove it.

export const MAX_ITERATIONS = 100_000;
export const MIN_ITERATIONS = 10_000;
/** Chosen to fit the Free plan's 10 ms of CPU per request. On a paid plan, raise it with PASSWORD_ITERATIONS. */
export const DEFAULT_ITERATIONS = 20_000;

const PREFIX = 'pbkdf2-sha256';
const enc = new TextEncoder();

export function parseIterations(value: string | undefined): number {
  const n = Number(value);
  if (!Number.isInteger(n)) return DEFAULT_ITERATIONS;
  return Math.min(MAX_ITERATIONS, Math.max(MIN_ITERATIONS, n));
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const s = atob(text);
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

/** Compares two strings in constant time. Both are hashed first, so length does not leak. */
export async function timingSafeEqualText(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  return timingSafeEqualBytes(new Uint8Array(x), new Uint8Array(y));
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number, pepper: string): Promise<Uint8Array> {
  const macKey = await crypto.subtle.importKey('raw', enc.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', macKey, enc.encode(password.normalize('NFKC'))));
  const base = await crypto.subtle.importKey('raw', mac, 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string, pepper: string, iterations: number = DEFAULT_ITERATIONS): Promise<string> {
  const n = Math.min(MAX_ITERATIONS, Math.max(MIN_ITERATIONS, iterations));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, n, pepper);
  return `${PREFIX}$${n}$${toBase64(salt)}$${toBase64(hash)}`;
}

export interface ParsedHash {
  iterations: number;
  salt: Uint8Array<ArrayBuffer>;
  hash: Uint8Array<ArrayBuffer>;
}

export function parseHash(stored: string): ParsedHash | null {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== PREFIX) return null;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) return null;
  try {
    const salt = fromBase64(parts[2]!);
    const hash = fromBase64(parts[3]!);
    return salt.length === 16 && hash.length === 32 ? { iterations, salt, hash } : null;
  } catch {
    return null;
  }
}

export async function verifyPassword(password: string, stored: string, pepper: string): Promise<boolean> {
  const parsed = parseHash(stored);
  if (!parsed) return false;
  const candidate = await derive(password, parsed.salt, parsed.iterations, pepper);
  return timingSafeEqualBytes(candidate, parsed.hash);
}

/**
 * Does the same work as a real check and throws the result away. Used when the email is unknown or the
 * account is locked, so the response takes about as long as a real attempt either way.
 */
export async function burnPassword(password: string, pepper: string, iterations: number): Promise<void> {
  await derive(password, new Uint8Array(16), Math.min(MAX_ITERATIONS, Math.max(MIN_ITERATIONS, iterations)), pepper);
}
