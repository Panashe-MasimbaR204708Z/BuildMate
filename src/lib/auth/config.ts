import { env } from 'cloudflare:workers';
import { parseIterations } from './password-core';

/** Account sign-in needs a long random AUTH_SECRET. Without one, only the demo login is offered. */
export function authConfigured(): boolean {
  return typeof env.AUTH_SECRET === 'string' && env.AUTH_SECRET.length >= 32;
}

export function authSecret(): string {
  if (!authConfigured()) throw new Error('AUTH_SECRET is not set or is shorter than 32 characters.');
  return env.AUTH_SECRET!;
}

export function passwordIterations(): number {
  return parseIterations(env.PASSWORD_ITERATIONS);
}

/** The code needed to claim a brand-new site as its owner. Unset means owner signup is closed. */
export function ownerSetupCode(): string | null {
  return env.OWNER_SETUP_CODE && env.OWNER_SETUP_CODE.length >= 8 ? env.OWNER_SETUP_CODE : null;
}

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

export function normaliseEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  return email.length <= 120 && EMAIL_RE.test(email) ? email : null;
}
