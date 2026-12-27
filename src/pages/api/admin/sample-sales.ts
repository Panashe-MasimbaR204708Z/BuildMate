import type { APIRoute } from 'astro';
import { denyUnlessAdmin } from '../../../lib/auth/admin';
import { applySampleSales } from '../../../lib/db/sales';
import { todayUtc } from '../../../lib/dates';

export const prerender = false;

export const POST: APIRoute = async ({ locals, redirect }) => {
  const denied = denyUnlessAdmin(locals, 'api');
  if (denied) return denied;
  await applySampleSales();
  return redirect(`/admin/sales?date=${todayUtc()}&sample=1`, 303);
};
