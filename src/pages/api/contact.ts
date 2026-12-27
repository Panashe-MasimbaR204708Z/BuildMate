import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { allow, hashClient } from '../../lib/ratelimit';
import { contactSchema } from '../../lib/validation/contact';

export const prerender = false;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });

export const POST: APIRoute = async ({ request }) => {
  // Same-origin requests only.
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Forbidden.' }, 403);
  if (!request.headers.get('content-type')?.includes('application/json')) return json({ error: 'Unsupported request.' }, 415);

  const raw = await request.text();
  if (raw.length > 10_000) return json({ error: 'Message too large.' }, 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }

  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      errors[key] ??= issue.message;
    }
    return json({ errors }, 422);
  }

  // Rate limits: per visitor per hour, and a global daily cap.
  const client = await hashClient(request);
  const [perClient, global] = await Promise.all([
    allow({ scope: 'contact', per: 'hour', max: 5 }, client),
    allow({ scope: 'contact-all', per: 'day', max: 200 }, 'all'),
  ]);
  if (!perClient || !global) return json({ error: 'Too many messages. Please try again later.' }, 429, { 'Retry-After': '3600' });

  // A filled honeypot gets a normal-looking reply without storing anything.
  if (parsed.data.website) return json({ ok: true });

  const { name, email, topic, message } = parsed.data;
  await env.DB.prepare('INSERT INTO contact_messages (name, email, topic, message) VALUES (?1, ?2, ?3, ?4)')
    .bind(name, email, topic, message)
    .run();

  return json({ ok: true });
};
