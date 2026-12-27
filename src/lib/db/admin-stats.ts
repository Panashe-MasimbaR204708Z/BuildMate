import { env } from 'cloudflare:workers';

export interface DashboardStats {
  products: number;
  activeProducts: number;
  orders: number;
  openCashOrders: number;
  messages: number;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const row = await env.DB.prepare(
    `SELECT
       (SELECT count(*) FROM products) AS products,
       (SELECT count(*) FROM products WHERE is_active = 1) AS active_products,
       (SELECT count(*) FROM orders) AS orders,
       (SELECT count(*) FROM orders WHERE status = 'awaiting_collection') AS open_cash,
       (SELECT count(*) FROM contact_messages) AS messages`,
  ).first<{ products: number; active_products: number; orders: number; open_cash: number; messages: number }>();
  return {
    products: row?.products ?? 0,
    activeProducts: row?.active_products ?? 0,
    orders: row?.orders ?? 0,
    openCashOrders: row?.open_cash ?? 0,
    messages: row?.messages ?? 0,
  };
}

export interface Message {
  id: number;
  name: string;
  email: string;
  topic: string;
  message: string;
  createdAt: string;
}

export async function listMessages(limit = 100): Promise<Message[]> {
  const { results } = await env.DB.prepare(
    'SELECT id, name, email, topic, message, created_at FROM contact_messages ORDER BY id DESC LIMIT ?1',
  )
    .bind(limit)
    .all<{ id: number; name: string; email: string; topic: string; message: string; created_at: string }>();
  return results.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    topic: r.topic,
    message: r.message,
    createdAt: r.created_at,
  }));
}
