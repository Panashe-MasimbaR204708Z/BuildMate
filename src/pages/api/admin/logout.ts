import type { APIRoute } from 'astro';
import { ADMIN_COOKIE, clearSessionCookie, destroySession } from '../../../lib/auth/admin';
import { audit } from '../../../lib/auth/users';

export const prerender = false;

// Open to a session that is waiting for its two-factor code as well, so "cancel" works on that page.
export const POST: APIRoute = async ({ locals, cookies, redirect }) => {
  if (!locals.admin && !locals.mfaPending) {
    return new Response(JSON.stringify({ error: 'Unauthorised.' }), { status: 401, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }
  await destroySession(cookies.get(ADMIN_COOKIE)?.value);
  clearSessionCookie(cookies);
  if (locals.adminUser) await audit('logout', { userId: locals.adminUser.id, email: locals.adminUser.email });
  return redirect('/admin/login?signedout=1', 303);
};
