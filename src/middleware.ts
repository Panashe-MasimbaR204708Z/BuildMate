import { defineMiddleware } from 'astro:middleware';
import { ADMIN_COOKIE, isValidSession } from './lib/auth/admin';

const OPEN_ADMIN_PATHS = new Set(['/admin/login', '/api/admin/demo-login']);

function isAdminArea(path: string) {
  return path === '/admin' || path.startsWith('/admin/') || path.startsWith('/api/admin/');
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  const adminArea = isAdminArea(pathname);
  // Pages that show one customer's order are never cached or indexed.
  const privatePage = adminArea || pathname.startsWith('/invoice/') || pathname.startsWith('/checkout/');
  context.locals.admin = false;

  // Block cross-site writes to JSON endpoints. (Astro already checks form posts.)
  const method = context.request.method;
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && pathname.startsWith('/api/')) {
    const origin = context.request.headers.get('origin');
    if (origin && origin !== context.url.origin && pathname !== '/api/stripe/webhook') {
      return new Response(JSON.stringify({ error: 'Forbidden.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  }

  if (adminArea) {
    context.locals.admin = await isValidSession(context.cookies.get(ADMIN_COOKIE)?.value);
    if (!context.locals.admin && !OPEN_ADMIN_PATHS.has(pathname)) {
      const response = pathname.startsWith('/api/')
        ? new Response(JSON.stringify({ error: 'Unauthorised.' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          })
        : new Response(null, { status: 303, headers: { Location: '/admin/login' } });
      response.headers.set('Cache-Control', 'no-store');
      return response;
    }
  }

  const response = await next();

  const apply = (headers: Headers) => {
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Frame-Options', 'DENY');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (privatePage) {
      headers.set('Cache-Control', 'no-store');
      headers.set('X-Robots-Tag', 'noindex, nofollow');
    }
  };

  try {
    // Mutating in place keeps cookies that Astro attached to this response.
    apply(response.headers);
    return response;
  } catch {
    // Some responses (for example redirects) have immutable headers. Copy them, and the cookies.
    const copy = new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers });
    apply(copy.headers);
    for (const cookie of context.cookies.headers()) copy.headers.append('Set-Cookie', cookie);
    return copy;
  }
});