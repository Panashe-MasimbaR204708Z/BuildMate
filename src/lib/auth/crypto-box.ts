// Authenticated encryption for small secrets (the two-factor seed). AES-256-GCM with a key derived from
// the AUTH_SECRET setting. No runtime dependencies beyond Web Crypto, so it can be unit tested.
import { fromBase64, toBase64 } from './password-core.ts';

const enc = new TextEncoder();
const dec = new TextDecoder();

async function key(secret: string, purpose: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest('SHA-256', enc.encode(`${purpose}:${secret}`));
  return crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Encrypts and authenticates `plaintext`. The result is safe to store or put in a hidden form field. */
export async function seal(secret: string, purpose: string, plaintext: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(purpose) }, await key(secret, purpose), enc.encode(plaintext)));
  return `v1.${toBase64(iv)}.${toBase64(ct)}`;
}

/** Returns the plaintext, or null if the value was altered, is malformed, or was sealed for another purpose. */
export async function open(secret: string, purpose: string, sealed: string): Promise<string | null> {
  const parts = sealed.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const iv = fromBase64(parts[1]!);
    const ct = fromBase64(parts[2]!);
    if (iv.length !== 12) return null;
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(purpose) }, await key(secret, purpose), ct);
    return dec.decode(pt);
  } catch {
    return null;
  }
}
