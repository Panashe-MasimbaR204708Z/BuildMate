import { env } from 'cloudflare:workers';
import type { PricedLine } from '../checkout-core';

export type OrderStatus = 'pending' | 'paid' | 'awaiting_collection' | 'collected' | 'cancelled';
export type PaymentMethod = 'card' | 'cash';

export interface Order {
  id: number;
  number: string;
  publicId: string;
  customerName: string;
  customerEmail: string;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  totalCents: number;
  stripeSessionId: string | null;
  createdAt: string;
  paidAt: string | null;
}

export interface OrderItem {
  kind: 'product' | 'sample';
  productId: string | null;
  name: string;
  unit: string;
  unitPriceCents: number;
  qty: number;
  volumeCuft: number | null;
}

interface OrderRow {
  id: number;
  number: string;
  public_id: string;
  customer_name: string;
  customer_email: string;
  payment_method: PaymentMethod;
  status: OrderStatus;
  total_cents: number;
  stripe_session_id: string | null;
  created_at: string;
  paid_at: string | null;
}

const COLUMNS =
  'id, number, public_id, customer_name, customer_email, payment_method, status, total_cents, stripe_session_id, created_at, paid_at';

const toOrder = (r: OrderRow): Order => ({
  id: r.id,
  number: r.number,
  publicId: r.public_id,
  customerName: r.customer_name,
  customerEmail: r.customer_email,
  paymentMethod: r.payment_method,
  status: r.status,
  totalCents: r.total_cents,
  stripeSessionId: r.stripe_session_id,
  createdAt: r.created_at,
  paidAt: r.paid_at,
});

export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Awaiting card payment',
  paid: 'Paid by card',
  awaiting_collection: 'Awaiting collection',
  collected: 'Collected and paid in cash',
  cancelled: 'Cancelled',
};

function newPublicId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createOrder(input: {
  name: string;
  email: string;
  method: PaymentMethod;
  lines: PricedLine[];
  totalCents: number;
}): Promise<{ publicId: string; number: string }> {
  const publicId = newPublicId();
  const status: OrderStatus = input.method === 'cash' ? 'awaiting_collection' : 'pending';

  const insertOrder = env.DB.prepare(
    `INSERT INTO orders (number, public_id, customer_name, customer_email, payment_method, status, total_cents)
     VALUES ('BM-' || printf('%05d', (SELECT COALESCE(MAX(id), 0) + 1 FROM orders)), ?1, ?2, ?3, ?4, ?5, ?6)`,
  ).bind(publicId, input.name, input.email, input.method, status, input.totalCents);

  const insertItem = env.DB.prepare(
    `INSERT INTO order_items (order_id, kind, product_id, name, unit, unit_price_cents, qty, volume_cuft)
     SELECT id, ?2, ?3, ?4, ?5, ?6, ?7, ?8 FROM orders WHERE public_id = ?1`,
  );

  await env.DB.batch([
    insertOrder,
    ...input.lines.map((l) =>
      insertItem.bind(publicId, l.kind, l.productId, l.name, l.unit, l.priceCents, l.qty, l.volumeCuft),
    ),
  ]);

  const row = await env.DB.prepare('SELECT number FROM orders WHERE public_id = ?1').bind(publicId).first<{ number: string }>();
  if (!row) throw new Error('Order was not saved.');
  return { publicId, number: row.number };
}

export async function getOrderByPublicId(publicId: string): Promise<Order | null> {
  if (!/^[0-9a-f]{24}$/.test(publicId)) return null;
  const row = await env.DB.prepare(`SELECT ${COLUMNS} FROM orders WHERE public_id = ?1`).bind(publicId).first<OrderRow>();
  return row ? toOrder(row) : null;
}

export async function getOrderById(id: number): Promise<Order | null> {
  const row = await env.DB.prepare(`SELECT ${COLUMNS} FROM orders WHERE id = ?1`).bind(id).first<OrderRow>();
  return row ? toOrder(row) : null;
}

export async function listOrders(limit = 100): Promise<Order[]> {
  const { results } = await env.DB.prepare(`SELECT ${COLUMNS} FROM orders ORDER BY created_at DESC, id DESC LIMIT ?1`)
    .bind(limit)
    .all<OrderRow>();
  return results.map(toOrder);
}

export async function listOrderItems(orderId: number): Promise<OrderItem[]> {
  const { results } = await env.DB.prepare(
    `SELECT kind, product_id, name, unit, unit_price_cents, qty, volume_cuft FROM order_items WHERE order_id = ?1 ORDER BY id`,
  )
    .bind(orderId)
    .all<{
      kind: 'product' | 'sample';
      product_id: string | null;
      name: string;
      unit: string;
      unit_price_cents: number;
      qty: number;
      volume_cuft: number | null;
    }>();
  return results.map((r) => ({
    kind: r.kind,
    productId: r.product_id,
    name: r.name,
    unit: r.unit,
    unitPriceCents: r.unit_price_cents,
    qty: r.qty,
    volumeCuft: r.volume_cuft,
  }));
}

export async function attachStripeSession(publicId: string, sessionId: string): Promise<void> {
  await env.DB.prepare('UPDATE orders SET stripe_session_id = ?2 WHERE public_id = ?1').bind(publicId, sessionId).run();
}

/** Marks a pending card order as paid. Returns false if it was not pending. */
export async function markCardPaid(publicId: string): Promise<boolean> {
  const res = await env.DB.prepare(
    `UPDATE orders SET status = 'paid', paid_at = datetime('now')
     WHERE public_id = ?1 AND payment_method = 'card' AND status = 'pending'`,
  )
    .bind(publicId)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

export async function cancelPendingCard(publicId: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE orders SET status = 'cancelled' WHERE public_id = ?1 AND payment_method = 'card' AND status = 'pending'`,
  )
    .bind(publicId)
    .run();
}

/** Allowed admin transitions. Card payment status comes only from Stripe, so admins cannot mark card orders paid, and paid card orders are not cancelled here because a refund would be needed. */
export function allowedTransitions(order: Pick<Order, 'paymentMethod' | 'status'>): OrderStatus[] {
  if (order.paymentMethod === 'cash') {
    if (order.status === 'awaiting_collection') return ['collected', 'cancelled'];
    if (order.status === 'collected' || order.status === 'cancelled') return [];
  }
  if (order.paymentMethod === 'card' && order.status === 'pending') return ['cancelled'];
  return [];
}

export async function setOrderStatus(id: number, status: OrderStatus): Promise<boolean> {
  const order = await getOrderById(id);
  if (!order || !allowedTransitions(order).includes(status)) return false;
  await env.DB.prepare(
    `UPDATE orders SET status = ?2, paid_at = CASE WHEN ?2 = 'collected' THEN datetime('now') ELSE paid_at END WHERE id = ?1`,
  )
    .bind(id, status)
    .run();
  return true;
}
