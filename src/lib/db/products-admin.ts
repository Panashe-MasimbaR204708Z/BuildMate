import { env } from 'cloudflare:workers';
import type { Product } from './products';
import { getProductBySlug } from './products';

// Admin-only product queries. Unlike the public queries, these include hidden products.

const COLUMNS =
  'id, slug, name, category, summary, description, price_cents, unit, specs_json, image_key, volume_cuft, is_featured, is_active, sort_order';

interface Row {
  id: string;
  slug: string;
  name: string;
  category: Product['category'];
  summary: string;
  description: string;
  price_cents: number;
  unit: string;
  specs_json: string;
  image_key: string;
  volume_cuft: number | null;
  is_featured: number;
  is_active: number;
  sort_order: number;
}

function specsOf(json: string): Array<[string, string]> {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v)
      ? v.filter((r): r is [string, string] => Array.isArray(r) && typeof r[0] === 'string' && typeof r[1] === 'string')
      : [];
  } catch {
    return [];
  }
}

const toProduct = (r: Row): Product => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  category: r.category,
  summary: r.summary,
  description: r.description,
  priceCents: r.price_cents,
  unit: r.unit,
  specs: specsOf(r.specs_json),
  imageKey: r.image_key,
  volumeCuft: r.volume_cuft,
  isFeatured: r.is_featured === 1,
  isActive: r.is_active === 1,
  sortOrder: r.sort_order,
});

export async function listAllProducts(): Promise<Product[]> {
  const { results } = await env.DB.prepare(`SELECT ${COLUMNS} FROM products ORDER BY sort_order, name`).all<Row>();
  return results.map(toProduct);
}

export async function getProductById(id: string): Promise<Product | null> {
  const row = await env.DB.prepare(`SELECT ${COLUMNS} FROM products WHERE id = ?1`).bind(id).first<Row>();
  return row ? toProduct(row) : null;
}

export interface ProductInput {
  slug: string;
  name: string;
  category: Product['category'];
  summary: string;
  description: string;
  priceCents: number;
  unit: string;
  specs: Array<[string, string]>;
  imageKey: string;
  volumeCuft: number | null;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
}

export async function slugTaken(slug: string, exceptId?: string): Promise<boolean> {
  const existing = await getProductBySlug(slug);
  if (existing && existing.id !== exceptId) return true;
  // getProductBySlug ignores hidden products, so check the table directly as well.
  const row = await env.DB.prepare('SELECT id FROM products WHERE slug = ?1').bind(slug).first<{ id: string }>();
  return !!row && row.id !== exceptId;
}

export async function createProduct(input: ProductInput): Promise<string> {
  const id = `p-${[...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  await env.DB.prepare(
    `INSERT INTO products (id, slug, name, category, summary, description, price_cents, unit, specs_json, image_key, volume_cuft, is_featured, is_active, sort_order)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)`,
  )
    .bind(
      id,
      input.slug,
      input.name,
      input.category,
      input.summary,
      input.description,
      input.priceCents,
      input.unit,
      JSON.stringify(input.specs),
      input.imageKey,
      input.volumeCuft,
      input.isFeatured ? 1 : 0,
      input.isActive ? 1 : 0,
      input.sortOrder,
    )
    .run();
  return id;
}

export async function updateProduct(id: string, input: ProductInput): Promise<boolean> {
  const res = await env.DB.prepare(
    `UPDATE products SET slug = ?2, name = ?3, category = ?4, summary = ?5, description = ?6, price_cents = ?7, unit = ?8,
       specs_json = ?9, image_key = ?10, volume_cuft = ?11, is_featured = ?12, is_active = ?13, sort_order = ?14
     WHERE id = ?1`,
  )
    .bind(
      id,
      input.slug,
      input.name,
      input.category,
      input.summary,
      input.description,
      input.priceCents,
      input.unit,
      JSON.stringify(input.specs),
      input.imageKey,
      input.volumeCuft,
      input.isFeatured ? 1 : 0,
      input.isActive ? 1 : 0,
      input.sortOrder,
    )
    .run();
  return (res.meta.changes ?? 0) > 0;
}

export async function deleteProduct(id: string): Promise<void> {
  // Past orders keep their own copy of the name and price, so deleting a product does not alter them.
  await env.DB.prepare('DELETE FROM products WHERE id = ?1').bind(id).run();
}
