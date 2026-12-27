import { env } from 'cloudflare:workers';
import type { PricedLine } from './checkout-core';

const API = 'https://api.stripe.com/v1';

/** Card payments are available only with a Stripe TEST secret key. Live keys are refused. */
export function stripeConfigured(): boolean {
  return typeof env.STRIPE_SECRET_KEY === 'string' && env.STRIPE_SECRET_KEY.startsWith('sk_test_');
}

function key(): string {
  const k = env.STRIPE_SECRET_KEY;
  if (!k || !k.startsWith('sk_test_')) throw new Error('Stripe is not configured with a test key.');
  return k;
}

export interface StripeSession {
  id: string;
  url: string | null;
  payment_status: 'paid' | 'unpaid' | 'no_payment_required';
  client_reference_id: string | null;
  status: 'open' | 'complete' | 'expired';
}

async function call<T>(path: string, init: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key()}`, ...(init.headers ?? {}) },
  });
  const body = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) {
    // Log the Stripe message on the server only. Callers show a generic error.
    console.error('Stripe API error', res.status, body.error?.message);
    throw new Error('Stripe request failed.');
  }
  return body;
}

export async function createCheckoutSession(input: {
  publicId: string;
  orderNumber: string;
  email: string;
  lines: PricedLine[];
  origin: string;
}): Promise<StripeSession> {
  const form = new URLSearchParams();
  form.set('mode', 'payment');
  form.set('client_reference_id', input.publicId);
  form.set('customer_email', input.email);
  form.set('success_url', `${input.origin}/checkout/success?order=${input.publicId}`);
  form.set('cancel_url', `${input.origin}/checkout/cancelled?order=${input.publicId}`);
  form.set('metadata[order_number]', input.orderNumber);
  input.lines.forEach((line, i) => {
    form.set(`line_items[${i}][quantity]`, String(line.qty));
    form.set(`line_items[${i}][price_data][currency]`, 'usd');
    form.set(`line_items[${i}][price_data][unit_amount]`, String(line.priceCents));
    form.set(`line_items[${i}][price_data][product_data][name]`, line.name.slice(0, 200));
  });
  return call<StripeSession>('/checkout/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': `order-${input.publicId}` },
    body: form,
  });
}

export async function retrieveCheckoutSession(id: string): Promise<StripeSession> {
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) throw new Error('Invalid session id.');
  return call<StripeSession>(`/checkout/sessions/${id}`, { method: 'GET' });
}
