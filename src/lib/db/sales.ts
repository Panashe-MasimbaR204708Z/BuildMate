import { env } from 'cloudflare:workers';
import { addDays, dayBounds, todayUtc } from '../dates';
import { planSampleOrders, SAMPLE_EMAIL_DOMAIN, type PlannedOrder } from '../sample-sales-plan';
import { listProducts } from './products';

/**
 * Orders that count as sales: paid by card, or placed for cash (awaiting collection or collected).
 * Cancelled orders and card orders still waiting for payment are left out.
 * The day of an order is the UTC day it was placed.
 */
const COUNTED = `('paid', 'awaiting_collection', 'collected')`;

export interface DaySummary {
  date: string;
  orders: number;
  totalCents: number;
  cardOrders: number;
  cardCents: number;
  cashOrders: number;
  cashCents: number;
  volumeCuft: number;
  excludedCancelled: number;
  excludedPending: number;
}

export interface TopItem {
  name: string;
  unit: string;
  qty: number;
  revenueCents: number;
}

export interface DayTotal {
  date: string;
  orders: number;
  totalCents: number;
}

export async function getDaySummary(date: string): Promise<DaySummary> {
  const { start, end } = dayBounds(date);
  const [counted, volume, excluded] = await env.DB.batch<Record<string, number>>([
    env.DB.prepare(
      `SELECT
         COUNT(*) AS orders,
         COALESCE(SUM(total_cents), 0) AS total,
         COALESCE(SUM(CASE WHEN payment_method = 'card' THEN 1 ELSE 0 END), 0) AS card_orders,
         COALESCE(SUM(CASE WHEN payment_method = 'card' THEN total_cents ELSE 0 END), 0) AS card_cents,
         COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN 1 ELSE 0 END), 0) AS cash_orders,
         COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN total_cents ELSE 0 END), 0) AS cash_cents
       FROM orders
       WHERE status IN ${COUNTED} AND created_at >= ?1 AND created_at < ?2`,
    ).bind(start, end),
    env.DB.prepare(
      `SELECT COALESCE(SUM(oi.qty * oi.volume_cuft), 0) AS cuft
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE o.status IN ${COUNTED} AND o.created_at >= ?1 AND o.created_at < ?2 AND oi.volume_cuft IS NOT NULL`,
    ).bind(start, end),
    env.DB.prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled,
         COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending
       FROM orders WHERE created_at >= ?1 AND created_at < ?2`,
    ).bind(start, end),
  ]);
  const c = counted?.results[0] ?? {};
  return {
    date,
    orders: c.orders ?? 0,
    totalCents: c.total ?? 0,
    cardOrders: c.card_orders ?? 0,
    cardCents: c.card_cents ?? 0,
    cashOrders: c.cash_orders ?? 0,
    cashCents: c.cash_cents ?? 0,
    volumeCuft: volume?.results[0]?.cuft ?? 0,
    excludedCancelled: excluded?.results[0]?.cancelled ?? 0,
    excludedPending: excluded?.results[0]?.pending ?? 0,
  };
}

export async function getTopItems(date: string, limit = 5): Promise<TopItem[]> {
  const { start, end } = dayBounds(date);
  const { results } = await env.DB.prepare(
    `SELECT oi.name AS name, oi.unit AS unit, SUM(oi.qty) AS qty, SUM(oi.qty * oi.unit_price_cents) AS revenue
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.status IN ${COUNTED} AND o.created_at >= ?1 AND o.created_at < ?2
     GROUP BY oi.name, oi.unit
     ORDER BY qty DESC, revenue DESC, name ASC
     LIMIT ?3`,
  )
    .bind(start, end, limit)
    .all<{ name: string; unit: string; qty: number; revenue: number }>();
  return results.map((r) => ({ name: r.name, unit: r.unit, qty: r.qty, revenueCents: r.revenue }));
}

/** Totals for the `days` days ending on `endDate`, oldest first, with empty days filled in. */
export async function getRecentDays(endDate: string, days = 7): Promise<DayTotal[]> {
  const first = addDays(endDate, -(days - 1));
  const { results } = await env.DB.prepare(
    `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS orders, COALESCE(SUM(total_cents), 0) AS total
     FROM orders
     WHERE status IN ${COUNTED} AND created_at >= ?1 AND created_at < ?2
     GROUP BY day`,
  )
    .bind(dayBounds(first).start, dayBounds(endDate).end)
    .all<{ day: string; orders: number; total: number }>();
  const byDay = new Map(results.map((r) => [r.day, r]));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(first, i);
    const row = byDay.get(date);
    return { date, orders: row?.orders ?? 0, totalCents: row?.total ?? 0 };
  });
}

export async function getTodayTotal(): Promise<{ orders: number; totalCents: number }> {
  const s = await getDaySummary(todayUtc());
  return { orders: s.orders, totalCents: s.totalCents };
}

// ---- Sample sales history -------------------------------------------------------------------

const CHUNK_ROWS_ORDERS = 9; // 10 columns each, under D1's limit of 100 bound values per statement
const CHUNK_ROWS_ITEMS = 11; // 8 columns each

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Replaces any earlier sample history with a fresh week of invented orders, as a few multi-row
 * inserts. Sample orders are recognised by their @sample.example email addresses.
 */
export async function applySampleSales(now: Date = new Date()): Promise<{ orders: number }> {
  const products = await listProducts();
  const plan = planSampleOrders(
    products.map((p) => ({ id: p.id, name: p.name, unit: p.unit, priceCents: p.priceCents, volumeCuft: p.volumeCuft })),
    todayUtc(now),
    now.getUTCHours(),
  );
  const like = `%@${SAMPLE_EMAIL_DOMAIN}`;

  await env.DB.batch([
    env.DB.prepare(`DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_email LIKE ?1)`).bind(like),
    env.DB.prepare(`DELETE FROM orders WHERE customer_email LIKE ?1`).bind(like),
  ]);
  if (plan.length === 0) return { orders: 0 };

  const max = await env.DB.prepare(`SELECT COALESCE(MAX(id), 0) AS m FROM orders`).first<{ m: number }>();
  const firstId = (max?.m ?? 0) + 1;
  const withId = plan.map((order, i) => ({ id: firstId + i, order }));

  const statements: D1PreparedStatement[] = [];
  for (const group of chunk(withId, CHUNK_ROWS_ORDERS)) {
    const marks = group.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
    const values = group.flatMap(({ id, order: o }) => [
      id,
      `BM-${String(id).padStart(5, '0')}`,
      `5a${id.toString(16).padStart(22, '0')}`,
      o.customerName,
      o.customerEmail,
      o.method,
      o.status,
      o.totalCents,
      o.createdAt,
      o.paidAt,
    ]);
    statements.push(
      env.DB.prepare(
        `INSERT INTO orders (id, number, public_id, customer_name, customer_email, payment_method, status, total_cents, created_at, paid_at) VALUES ${marks}`,
      ).bind(...values),
    );
  }
  const itemRows = withId.flatMap(({ id, order }) => order.lines.map((l) => ({ orderId: id, line: l })));
  for (const group of chunk(itemRows, CHUNK_ROWS_ITEMS)) {
    const marks = group.map(() => `(?, 'product', ?, ?, ?, ?, ?, ?)`).join(', ');
    const values = group.flatMap(({ orderId, line: l }) => [orderId, l.productId, l.name, l.unit, l.unitPriceCents, l.qty, l.volumeCuft]);
    statements.push(
      env.DB.prepare(
        `INSERT INTO order_items (order_id, kind, product_id, name, unit, unit_price_cents, qty, volume_cuft) VALUES ${marks}`,
      ).bind(...values),
    );
  }
  // Keep the id counter in step so the next real order gets the next number.
  statements.push(env.DB.prepare(`UPDATE sqlite_sequence SET seq = (SELECT MAX(id) FROM orders) WHERE name = 'orders'`));
  await env.DB.batch(statements);
  return { orders: plan.length };
}

export type { PlannedOrder };
