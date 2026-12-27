import type { APIRoute } from 'astro';
import { ADMIN_COOKIE, denyUnlessAdmin, destroySession } from '../../../lib/auth/admin';

export const prerender = false;

export const POST: APIRoute = async ({ locals, cookies, redirect }) => {
  const denied = denyUnlessAdmin(locals, 'api');
  if (denied) return denied;
  await destroySession(cookies.get(ADMIN_COOKIE)?.value);
  cookies.delete(ADMIN_COOKIE, { path: '/' });
  return redirect('/admin/login', 303);
};
