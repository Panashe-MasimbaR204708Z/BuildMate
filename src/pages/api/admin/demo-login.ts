import type { APIRoute } from 'astro';
import { ADMIN_COOKIE, createSession, demoModeEnabled } from '../../../lib/auth/admin';
import { allow, hashClient } from '../../../lib/ratelimit';

export const prerender = false;

// One-click demo login. It grants access to sample data only, and is on only when DEMO_MODE is "true".
export const POST: APIRoute = async ({ request, cookies, url, redirect }) => {
  if (!demoModeEnabled()) return new Response('Not found.', { status: 404 });

  const client = await hashClient(request);
  if (!(await allow({ scope: 'admin-login', per: 'hour', max: 30 }, client))) {
    return new Response('Too many sign-ins. Please try again later.', { status: 429, headers: { 'Retry-After': '3600' } });
  }

  const { token, maxAgeSeconds } = await createSession();
  cookies.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: url.protocol === 'https:',
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSeconds,
  });
  return redirect('/admin', 303);
};
