import { env } from 'cloudflare:workers';
import type { AstroCookies } from 'astro';
import { sha256Hex } from './totp-core';

export const ADMIN_COOKIE = 'bm_admin';

export const DEMO_SESSION_HOURS = 2;
export const USER_SESSION_HOURS = 8;
export const MFA_PENDING_MINUTES = 5;
export const MAX_MFA_ATTEMPTS = 5;

export type Role = 'owner' | 'admin';

export interface AdminUser {
  id: number;
  email: string;
  role: Role;
}

export interface SessionInfo {
  /** `demo` is the one-click session. It belongs to no account. */
  kind: 'demo' | 'user';
  /** `mfa` means the password was right and a two-factor code is still needed. */
  stage: 'active' | 'mfa';
  user: AdminUser | null;
  attempts: number;
}

export function demoModeEnabled(): boolean {
  return env.DEMO_MODE === 'true';
}

function newToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function insertSession(opts: { userId: number | null; stage: 'active' | 'mfa'; seconds: number }): Promise<{ token: string; maxAgeSeconds: number }> {
  const token = newToken();
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM admin_sessions WHERE expires_at <= datetime('now')`),
    env.DB.prepare(`INSERT INTO admin_sessions (token_hash, expires_at, user_id, stage) VALUES (?1, datetime('now', ?2), ?3, ?4)`).bind(
      await sha256Hex(token),
      `+${opts.seconds} seconds`,
      opts.userId,
      opts.stage,
    ),
  ]);
  return { token, maxAgeSeconds: opts.seconds };
}

export const createDemoSession = () => insertSession({ userId: null, stage: 'active', seconds: DEMO_SESSION_HOURS * 3600 });

export const createUserSession = (userId: number, stage: 'active' | 'mfa') =>
  insertSession({ userId, stage, seconds: stage === 'mfa' ? MFA_PENDING_MINUTES * 60 : USER_SESSION_HOURS * 3600 });

/** Looks up a session cookie. Returns null if it is unknown, expired, or its account is disabled. */
export async function getSession(token: string | undefined): Promise<SessionInfo | null> {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await env.DB.prepare(
    `SELECT s.user_id, s.stage, s.attempts, u.email, u.role, u.disabled
     FROM admin_sessions s LEFT JOIN admin_users u ON u.id = s.user_id
     WHERE s.token_hash = ?1 AND s.expires_at > datetime('now')`,
  )
    .bind(await sha256Hex(token))
    .first<{ user_id: number | null; stage: 'active' | 'mfa'; attempts: number; email: string | null; role: Role | null; disabled: number | null }>();
  if (!row) return null;
  if (row.user_id === null) return { kind: 'demo', stage: 'active', user: null, attempts: row.attempts };
  if (!row.email || !row.role || row.disabled === 1) return null;
  return { kind: 'user', stage: row.stage, user: { id: row.user_id, email: row.email, role: row.role }, attempts: row.attempts };
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (!token) return;
  await env.DB.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?1`).bind(await sha256Hex(token)).run();
}

/** Ends every session of an account, optionally keeping one. */
export async function destroyUserSessions(userId: number, keepToken?: string): Promise<void> {
  if (keepToken) {
    await env.DB.prepare(`DELETE FROM admin_sessions WHERE user_id = ?1 AND token_hash != ?2`).bind(userId, await sha256Hex(keepToken)).run();
  } else {
    await env.DB.prepare(`DELETE FROM admin_sessions WHERE user_id = ?1`).bind(userId).run();
  }
}

/** Counts a wrong two-factor attempt. Returns the new total. */
export async function addMfaAttempt(token: string): Promise<number> {
  const row = await env.DB.prepare(`UPDATE admin_sessions SET attempts = attempts + 1 WHERE token_hash = ?1 RETURNING attempts`)
    .bind(await sha256Hex(token))
    .first<{ attempts: number }>();
  return row?.attempts ?? MAX_MFA_ATTEMPTS;
}

export function setSessionCookie(cookies: AstroCookies, url: URL, token: string, maxAgeSeconds: number): void {
  cookies.set(ADMIN_COOKIE, token, { httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax', path: '/', maxAge: maxAgeSeconds });
}

export function clearSessionCookie(cookies: AstroCookies): void {
  cookies.delete(ADMIN_COOKIE, { path: '/' });
}

// ---- Route guards --------------------------------------------------------------------------------

const json = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const redirect = (to: string) => new Response(null, { status: 303, headers: { Location: to, 'Cache-Control': 'no-store' } });

/**
 * Returns a denial response unless the middleware authenticated this request (a demo session or a
 * fully signed-in account), otherwise null. Every admin page and API route calls this itself, so a
 * mistake in the middleware's path matching cannot expose a route.
 */
export function denyUnlessAdmin(locals: App.Locals, kind: 'page' | 'api'): Response | null {
  if (locals.admin) return null;
  return kind === 'api' ? json(401, 'Unauthorised.') : redirect('/admin/login');
}

/** For pages about the signed-in account itself. The shared demo session has no account. */
export function denyUnlessAccount(locals: App.Locals, kind: 'page' | 'api'): Response | null {
  const denied = denyUnlessAdmin(locals, kind);
  if (denied) return denied;
  if (locals.adminUser) return null;
  return kind === 'api' ? json(403, 'Accounts are not available in the demo session.') : redirect('/admin?notice=account');
}

/** For actions only the owner may take, such as inviting people. */
export function denyUnlessOwner(locals: App.Locals, kind: 'page' | 'api'): Response | null {
  const denied = denyUnlessAccount(locals, kind);
  if (denied) return denied;
  if (locals.adminUser?.role === 'owner') return null;
  return kind === 'api' ? json(403, 'Only the owner can do this.') : redirect('/admin?notice=owner');
}
