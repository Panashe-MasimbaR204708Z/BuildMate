import { env } from 'cloudflare:workers';

/** Hash the client IP with a secret salt so raw addresses are never stored. */
export async function hashClient(request: Request): Promise<string> {
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const data = new TextEncoder().encode(`${env.IP_HASH_SALT}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)]
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface Limit {
  scope: string;
  /** Window length. Windows are aligned to UTC. */
  per: 'hour' | 'day';
  max: number;
}

function windowId(per: 'hour' | 'day', now = new Date()): string {
  const iso = now.toISOString();
  return per === 'hour' ? iso.slice(0, 13) : iso.slice(0, 10);
}

/**
 * Counts one hit against a fixed window. Returns true when the request is allowed.
 * `subject` is a client hash for per-visitor limits, or "all" for a global cap.
 */
export async function allow(limit: Limit, subject: string): Promise<boolean> {
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, window, count) VALUES (?1, ?2, 1)
     ON CONFLICT (key, window) DO UPDATE SET count = count + 1
     RETURNING count`,
  )
    .bind(`${limit.scope}:${subject}`, windowId(limit.per))
    .first<{ count: number }>();
  return (row?.count ?? Infinity) <= limit.max;
}
