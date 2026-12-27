import type { APIRoute } from 'astro';
import { ADMIN_COOKIE, createDemoSession, demoModeEnabled, destroySession, setSessionCookie } from '../../../lib/auth/admin';
import { allow, hashClient } from '../../../lib/ratelimit';

export const prerender = false;

// One-click demo login. It grants access to sample data only, and is on only when DEMO_MODE is "true".
// The demo session belongs to no account, so it cannot open the account, security or user pages.
export const POST: APIRoute = async ({ request, cookies, url, redirect }) => {
  if (!demoModeEnabled()) return new Response('Not found.', { status: 404 });

  const client = await hashClient(request);
  if (!(await allow({ scope: 'admin-login', per: 'hour', max: 30 }, client))) {
    return new Response('Too many sign-ins. Please try again later.', { status: 429, headers: { 'Retry-After': '3600' } });
  }

  // A fresh session id on every sign-in, and the old one is ended, so a planted cookie cannot be reused.
  await destroySession(cookies.get(ADMIN_COOKIE)?.value);
  const { token, maxAgeSeconds } = await createDemoSession();
  setSessionCookie(cookies, url, token, maxAgeSeconds);
  return redirect('/admin', 303);
};
