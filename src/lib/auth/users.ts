import { env } from 'cloudflare:workers';
import type { Role } from './admin';
import { sha256Hex } from './totp-core';

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;
export const INVITE_HOURS = 48;

export interface UserRecord {
  id: number;
  email: string;
  role: Role;
  passwordHash: string;
  disabled: boolean;
  failedAttempts: number;
  lockedUntil: string | null;
  totpSecretSealed: string | null;
  totpEnabled: boolean;
  totpLastStep: number;
  createdAt: string;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
}

interface UserRow {
  id: number;
  email: string;
  role: Role;
  password_hash: string;
  disabled: number;
  failed_attempts: number;
  locked_until: string | null;
  totp_secret_sealed: string | null;
  totp_enabled: number;
  totp_last_step: number;
  created_at: string;
  last_login_at: string | null;
  password_changed_at: string | null;
}

const COLUMNS =
  'id, email, role, password_hash, disabled, failed_attempts, locked_until, totp_secret_sealed, totp_enabled, totp_last_step, created_at, last_login_at, password_changed_at';

const toUser = (r: UserRow): UserRecord => ({
  id: r.id,
  email: r.email,
  role: r.role,
  passwordHash: r.password_hash,
  disabled: r.disabled === 1,
  failedAttempts: r.failed_attempts,
  lockedUntil: r.locked_until,
  totpSecretSealed: r.totp_secret_sealed,
  totpEnabled: r.totp_enabled === 1,
  totpLastStep: r.totp_last_step,
  createdAt: r.created_at,
  lastLoginAt: r.last_login_at,
  passwordChangedAt: r.password_changed_at,
});

export async function countUsers(): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM admin_users').first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findUserByEmail(email: string): Promise<UserRecord | null> {
  const row = await env.DB.prepare(`SELECT ${COLUMNS} FROM admin_users WHERE email = ?1`).bind(email).first<UserRow>();
  return row ? toUser(row) : null;
}

export async function findUserById(id: number): Promise<UserRecord | null> {
  const row = await env.DB.prepare(`SELECT ${COLUMNS} FROM admin_users WHERE id = ?1`).bind(id).first<UserRow>();
  return row ? toUser(row) : null;
}

export async function listUsers(): Promise<UserRecord[]> {
  const { results } = await env.DB.prepare(`SELECT ${COLUMNS} FROM admin_users ORDER BY id`).all<UserRow>();
  return results.map(toUser);
}

/**
 * Creates the owner, but only if no account exists yet. The check and the insert are one statement, so
 * two people submitting the signup form at the same moment cannot both become the owner.
 */
export async function createFirstOwner(email: string, passwordHash: string): Promise<number | null> {
  const res = await env.DB.prepare(
    `INSERT INTO admin_users (email, password_hash, role, password_changed_at)
     SELECT ?1, ?2, 'owner', datetime('now') WHERE NOT EXISTS (SELECT 1 FROM admin_users)`,
  )
    .bind(email, passwordHash)
    .run();
  if ((res.meta.changes ?? 0) === 0) return null;
  return (await findUserByEmail(email))?.id ?? null;
}

export async function createAdminUser(email: string, passwordHash: string): Promise<number | null> {
  try {
    await env.DB.prepare(`INSERT INTO admin_users (email, password_hash, role, password_changed_at) VALUES (?1, ?2, 'admin', datetime('now'))`)
      .bind(email, passwordHash)
      .run();
  } catch {
    return null; // The email is already registered.
  }
  return (await findUserByEmail(email))?.id ?? null;
}

export function isLocked(user: Pick<UserRecord, 'lockedUntil'>, now: Date = new Date()): boolean {
  if (!user.lockedUntil) return false;
  return new Date(`${user.lockedUntil.replace(' ', 'T')}Z`).getTime() > now.getTime();
}

/** Counts a wrong password. After MAX_FAILED_ATTEMPTS in a row the account is locked for LOCK_MINUTES. */
export async function recordLoginFailure(userId: number): Promise<{ failedAttempts: number; locked: boolean }> {
  const row = await env.DB.prepare(
    `UPDATE admin_users
     SET failed_attempts = failed_attempts + 1,
         locked_until = CASE WHEN failed_attempts + 1 >= ?2 THEN datetime('now', ?3) ELSE locked_until END
     WHERE id = ?1
     RETURNING failed_attempts, locked_until`,
  )
    .bind(userId, MAX_FAILED_ATTEMPTS, `+${LOCK_MINUTES} minutes`)
    .first<{ failed_attempts: number; locked_until: string | null }>();
  return { failedAttempts: row?.failed_attempts ?? 0, locked: isLocked({ lockedUntil: row?.locked_until ?? null }) };
}

export async function recordLoginSuccess(userId: number): Promise<void> {
  await env.DB.prepare(`UPDATE admin_users SET failed_attempts = 0, locked_until = NULL, last_login_at = datetime('now') WHERE id = ?1`).bind(userId).run();
}

export async function setPasswordHash(userId: number, hash: string): Promise<void> {
  await env.DB.prepare(`UPDATE admin_users SET password_hash = ?2, password_changed_at = datetime('now'), failed_attempts = 0, locked_until = NULL WHERE id = ?1`)
    .bind(userId, hash)
    .run();
}

/** Replaces a hash with a stronger one for the same password. Leaves the changed-on date alone. */
export async function upgradePasswordHash(userId: number, hash: string): Promise<void> {
  await env.DB.prepare(`UPDATE admin_users SET password_hash = ?2 WHERE id = ?1`).bind(userId, hash).run();
}

export async function setUserDisabled(userId: number, disabled: boolean): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(`UPDATE admin_users SET disabled = ?2 WHERE id = ?1 AND role != 'owner'`).bind(userId, disabled ? 1 : 0),
    ...(disabled ? [env.DB.prepare(`DELETE FROM admin_sessions WHERE user_id = ?1 AND ?1 IN (SELECT id FROM admin_users WHERE role != 'owner')`).bind(userId)] : []),
  ]);
}

// ---- Two-factor ---------------------------------------------------------------------------------

export async function enableTotp(userId: number, sealedSecret: string, step: number, recoveryHashes: string[]): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(`UPDATE admin_users SET totp_secret_sealed = ?2, totp_enabled = 1, totp_last_step = ?3 WHERE id = ?1`).bind(userId, sealedSecret, step),
    env.DB.prepare(`DELETE FROM admin_recovery_codes WHERE user_id = ?1`).bind(userId),
    ...recoveryHashes.map((h) => env.DB.prepare(`INSERT INTO admin_recovery_codes (user_id, code_hash) VALUES (?1, ?2)`).bind(userId, h)),
  ]);
}

export async function disableTotp(userId: number): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(`UPDATE admin_users SET totp_secret_sealed = NULL, totp_enabled = 0, totp_last_step = 0 WHERE id = ?1`).bind(userId),
    env.DB.prepare(`DELETE FROM admin_recovery_codes WHERE user_id = ?1`).bind(userId),
  ]);
}

/** Records that a step was used. Fails (returns false) if it was already used, which blocks replay. */
export async function claimTotpStep(userId: number, step: number): Promise<boolean> {
  const res = await env.DB.prepare(`UPDATE admin_users SET totp_last_step = ?2 WHERE id = ?1 AND totp_last_step < ?2`).bind(userId, step).run();
  return (res.meta.changes ?? 0) > 0;
}

export async function consumeRecoveryCode(userId: number, codeHash: string): Promise<boolean> {
  const res = await env.DB.prepare(`UPDATE admin_recovery_codes SET used_at = datetime('now') WHERE user_id = ?1 AND code_hash = ?2 AND used_at IS NULL`)
    .bind(userId, codeHash)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

export async function countRecoveryCodes(userId: number): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM admin_recovery_codes WHERE user_id = ?1 AND used_at IS NULL`).bind(userId).first<{ n: number }>();
  return row?.n ?? 0;
}

// ---- Invitations --------------------------------------------------------------------------------

export interface Invite {
  id: number;
  email: string;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
}

export async function createInvite(email: string, createdBy: number): Promise<string> {
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare(`INSERT INTO admin_invites (email, token_hash, created_by, expires_at) VALUES (?1, ?2, ?3, datetime('now', ?4))`)
    .bind(email, await sha256Hex(token), createdBy, `+${INVITE_HOURS} hours`)
    .run();
  return token;
}

/** Finds an invitation that is still open: not used, not expired. */
export async function findOpenInvite(token: string): Promise<{ id: number; email: string } | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  return env.DB.prepare(`SELECT id, email FROM admin_invites WHERE token_hash = ?1 AND used_at IS NULL AND expires_at > datetime('now')`)
    .bind(await sha256Hex(token))
    .first<{ id: number; email: string }>();
}

/** Marks an invitation used. Returns false if someone else used it first. */
export async function useInvite(id: number): Promise<boolean> {
  const res = await env.DB.prepare(`UPDATE admin_invites SET used_at = datetime('now') WHERE id = ?1 AND used_at IS NULL AND expires_at > datetime('now')`).bind(id).run();
  return (res.meta.changes ?? 0) > 0;
}

export async function reopenInvite(id: number): Promise<void> {
  await env.DB.prepare(`UPDATE admin_invites SET used_at = NULL WHERE id = ?1`).bind(id).run();
}

export async function revokeInvite(id: number): Promise<void> {
  await env.DB.prepare(`DELETE FROM admin_invites WHERE id = ?1 AND used_at IS NULL`).bind(id).run();
}

export async function listOpenInvites(): Promise<Invite[]> {
  const { results } = await env.DB.prepare(
    `SELECT id, email, created_at, expires_at, used_at FROM admin_invites WHERE used_at IS NULL AND expires_at > datetime('now') ORDER BY id DESC`,
  ).all<{ id: number; email: string; created_at: string; expires_at: string; used_at: string | null }>();
  return results.map((r) => ({ id: r.id, email: r.email, createdAt: r.created_at, expiresAt: r.expires_at, usedAt: r.used_at }));
}

// ---- Audit trail --------------------------------------------------------------------------------

export interface AuditEntry {
  at: string;
  email: string | null;
  event: string;
  detail: string | null;
}

/** Writes one line to the audit trail. Never put a password, token or code in `detail`. */
export async function audit(event: string, who: { userId?: number | null; email?: string | null }, detail?: string): Promise<void> {
  await env.DB.prepare(`INSERT INTO admin_audit (user_id, email, event, detail) VALUES (?1, ?2, ?3, ?4)`)
    .bind(who.userId ?? null, who.email ?? null, event, detail ? detail.slice(0, 200) : null)
    .run();
}

export async function listAudit(opts: { userId?: number; limit?: number } = {}): Promise<AuditEntry[]> {
  const limit = opts.limit ?? 30;
  const stmt =
    opts.userId === undefined
      ? env.DB.prepare(`SELECT at, email, event, detail FROM admin_audit ORDER BY id DESC LIMIT ?1`).bind(limit)
      : env.DB.prepare(`SELECT at, email, event, detail FROM admin_audit WHERE user_id = ?1 ORDER BY id DESC LIMIT ?2`).bind(opts.userId, limit);
  const { results } = await stmt.all<AuditEntry>();
  return results;
}

export const EVENT_LABELS: Record<string, string> = {
  owner_created: 'Owner account created',
  invite_created: 'Invitation created',
  invite_revoked: 'Invitation revoked',
  invite_accepted: 'Invitation accepted',
  login_success: 'Signed in',
  logout: 'Signed out',
  login_failed: 'Wrong password',
  login_locked: 'Account locked after repeated failures',
  mfa_failed: 'Wrong two-factor code',
  mfa_recovery_used: 'Recovery code used',
  logout_everywhere: 'Signed out of all sessions',
  password_changed: 'Password changed',
  totp_enabled: 'Two-factor turned on',
  totp_disabled: 'Two-factor turned off',
  user_disabled: 'Account disabled',
  user_enabled: 'Account enabled',
};
