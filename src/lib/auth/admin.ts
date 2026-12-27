import { env } from 'cloudflare:workers';

export const ADMIN_COOKIE = 'bm_admin';
export const SESSION_HOURS = 2;

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function demoModeEnabled(): boolean {
  return env.DEMO_MODE === 'true';
}

/** Creates a session and returns the raw token. Only its hash is stored. */
export async function createSession(): Promise<{ token: string; maxAgeSeconds: number }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const maxAgeSeconds = SESSION_HOURS * 3600;
  const hash = await sha256Hex(token);
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM admin_sessions WHERE expires_at <= datetime('now')`),
    env.DB.prepare(`INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?1, datetime('now', ?2))`).bind(
      hash,
      `+${maxAgeSeconds} seconds`,
    ),
  ]);
  return { token, maxAgeSeconds };
}

export async function isValidSession(token: string | undefined): Promise<boolean> {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return false;
  const row = await env.DB.prepare(`SELECT 1 AS ok FROM admin_sessions WHERE token_hash = ?1 AND expires_at > datetime('now')`)
    .bind(await sha256Hex(token))
    .first();
  return !!row;
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (!token) return;
  await env.DB.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?1`).bind(await sha256Hex(token)).run();
}

/**
 * Returns a denial response unless the middleware authenticated this request, otherwise null.
 * Every admin page and API route calls this itself, so a mistake in the middleware's path
 * matching cannot expose a route.
 */
export function denyUnlessAdmin(locals: App.Locals, kind: 'page' | 'api'): Response | null {
  if (locals.admin) return null;
  if (kind === 'api') {
    return new Response(JSON.stringify({ error: 'Unauthorised.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  return new Response(null, { status: 303, headers: { Location: '/admin/login', 'Cache-Control': 'no-store' } });
}