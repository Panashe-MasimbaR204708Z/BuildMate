import type { APIRoute } from 'astro';
import { denyUnlessAdmin } from '../../../lib/auth/admin';
import { resetDemoData } from '../../../lib/seed';

export const prerender = false;

export const POST: APIRoute = async ({ locals, redirect }) => {
  const denied = denyUnlessAdmin(locals, 'api');
  if (denied) return denied;
  await resetDemoData();
  return redirect('/admin?reset=1', 303);
};
