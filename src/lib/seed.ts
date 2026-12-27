import { env } from 'cloudflare:workers';
import products from '../../seed/products.json';

/**
 * Restores the demo to its sample state: products, content, orders and messages.
 * Runs as one batch, so it either applies fully or not at all. Admin sessions and rate-limit
 * counters are kept, so the reset button cannot be used to clear abuse limits.
 */
export async function resetDemoData(): Promise<{ products: number }> {
  const insert = env.DB.prepare(
    `INSERT INTO products (id, slug, name, category, summary, description, price_cents, unit, specs_json, image_key, volume_cuft, is_featured, is_active, sort_order)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 1, ?13)`,
  );
  await env.DB.batch([
    env.DB.prepare('DELETE FROM order_items'),
    env.DB.prepare('DELETE FROM orders'),
    env.DB.prepare('DELETE FROM contact_messages'),
    env.DB.prepare('DELETE FROM site_content'),
    env.DB.prepare('DELETE FROM products'),
    env.DB.prepare(`DELETE FROM sqlite_sequence WHERE name IN ('orders', 'order_items', 'contact_messages')`),
    ...products.map((p) =>
      insert.bind(
        p.id,
        p.slug,
        p.name,
        p.category,
        p.summary,
        p.description,
        p.price_cents,
        p.unit,
        JSON.stringify(p.specs),
        p.image_key,
        p.volume_cuft,
        p.is_featured,
        p.sort_order,
      ),
    ),
  ]);
  return { products: products.length };
}
