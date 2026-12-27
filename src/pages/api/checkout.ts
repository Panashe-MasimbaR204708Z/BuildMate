import type { APIRoute } from 'astro';
import { COLOURS, SAMPLE_POT_PRICE_CENTS } from '../../data/colours';
import { parseCartInput, priceCart, type CatalogueEntry } from '../../lib/checkout-core';
import { getProductsByIds } from '../../lib/db/products';
import { attachStripeSession, cancelPendingCard, createOrder } from '../../lib/db/orders';
import { allow, hashClient } from '../../lib/ratelimit';
import { createCheckoutSession, stripeConfigured } from '../../lib/stripe';
import { checkoutSchema } from '../../lib/validation/checkout';

export const prerender = false;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });

export const POST: APIRoute = async ({ request, url }) => {
  if (!request.headers.get('content-type')?.includes('application/json')) return json({ error: 'Unsupported request.' }, 415);
  const raw = await request.text();
  if (raw.length > 20_000) return json({ error: 'Request too large.' }, 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }

  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? 'form')] ??= issue.message;
    return json({ errors }, 422);
  }
  const { name, email, paymentMethod } = parsed.data;

  const cart = parseCartInput(parsed.data.items);
  if (!cart.ok) return json({ error: cart.error }, 422);

  if (paymentMethod === 'card' && !stripeConfigured()) {
    return json({ error: 'Card payment is not set up on this demo. Choose pay on collection.' }, 503);
  }

  // Limits: orders per visitor per hour, and per day for the whole site.
  const client = await hashClient(request);
  const [perClient, global] = await Promise.all([
    allow({ scope: 'checkout', per: 'hour', max: 10 }, client),
    allow({ scope: 'checkout-all', per: 'day', max: 300 }, 'all'),
  ]);
  if (!perClient || !global) return json({ error: 'Too many orders. Please try again later.' }, 429, { 'Retry-After': '3600' });

  // Price from the database. Anything the browser says about prices is ignored.
  const productIds = cart.items.filter((i) => !i.id.startsWith('sample:')).map((i) => i.id);
  const catalogue = new Map<string, CatalogueEntry>();
  for (const p of await getProductsByIds(productIds)) {
    catalogue.set(p.id, {
      kind: 'product',
      productId: p.id,
      name: p.name,
      unit: p.unit,
      priceCents: p.priceCents,
      volumeCuft: p.volumeCuft,
    });
  }
  for (const c of COLOURS) {
    catalogue.set(`sample:${c.id}`, {
      kind: 'sample',
      productId: null,
      name: `${c.name} sample pot`,
      unit: 'per 2 fl oz pot',
      priceCents: SAMPLE_POT_PRICE_CENTS,
      volumeCuft: null,
    });
  }

  const priced = priceCart(cart.items, catalogue);
  if (!priced.ok) return json({ error: priced.error, missing: priced.missing }, 409);

  const order = await createOrder({ name, email, method: paymentMethod, lines: priced.lines, totalCents: priced.totalCents });

  if (paymentMethod === 'cash') {
    return json({ ok: true, redirect: `/checkout/success?order=${order.publicId}` });
  }

  try {
    const session = await createCheckoutSession({
      publicId: order.publicId,
      orderNumber: order.number,
      email,
      lines: priced.lines,
      origin: url.origin,
    });
    if (!session.url) throw new Error('Stripe returned no checkout URL.');
    await attachStripeSession(order.publicId, session.id);
    return json({ ok: true, redirect: session.url });
  } catch (error) {
    console.error('Checkout session failed', error);
    // Do not leave an unpayable order sitting as pending.
    await cancelPendingCard(order.publicId);
    return json({ error: 'The card payment page could not be opened. Please try again or pay on collection.' }, 502);
  }
};
