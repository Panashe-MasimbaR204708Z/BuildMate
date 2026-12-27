import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { markCardPaid } from '../../../lib/db/orders';
import { verifyStripeSignature } from '../../../lib/stripe-signature';

export const prerender = false;

interface StripeEvent {
  type: string;
  data: { object: { client_reference_id?: string | null; payment_status?: string } };
}

// Optional. The success page also confirms payment with Stripe, so the demo works without a webhook.
export const POST: APIRoute = async ({ request }) => {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response('Webhook not configured.', { status: 501 });

  const payload = await request.text();
  if (payload.length > 200_000) return new Response('Too large.', { status: 413 });
  const valid = await verifyStripeSignature(payload, request.headers.get('stripe-signature'), secret);
  if (!valid) return new Response('Invalid signature.', { status: 400 });

  let event: StripeEvent;
  try {
    event = JSON.parse(payload) as StripeEvent;
  } catch {
    return new Response('Invalid payload.', { status: 400 });
  }

  const object = event.data.object;
  const paid =
    (event.type === 'checkout.session.completed' && object.payment_status === 'paid') ||
    event.type === 'checkout.session.async_payment_succeeded';
  if (paid && object.client_reference_id) await markCardPaid(object.client_reference_id);

  return new Response('ok');
};
