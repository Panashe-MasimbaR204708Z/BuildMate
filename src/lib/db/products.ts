import { env } from 'cloudflare:workers';
import type { CategorySlug } from '../categories';

export interface Product {
  id: string;
  slug: string;
  name: string;
  category: CategorySlug;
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

interface ProductRow {
  id: string;
  slug: string;
  name: string;
  category: CategorySlug;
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

const COLUMNS =
  'id, slug, name, category, summary, description, price_cents, unit, specs_json, image_key, volume_cuft, is_featured, is_active, sort_order';

function parseSpecs(json: string): Array<[string, string]> {
  try {
    const value: unknown = JSON.parse(json);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (row): row is [string, string] =>
        Array.isArray(row) && row.length === 2 && typeof row[0] === 'string' && typeof row[1] === 'string',
    );
  } catch {
    return [];
  }
}

function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    summary: row.summary,
    description: row.description,
    priceCents: row.price_cents,
    unit: row.unit,
    specs: parseSpecs(row.specs_json),
    imageKey: row.image_key,
    volumeCuft: row.volume_cuft,
    isFeatured: row.is_featured === 1,
    isActive: row.is_active === 1,
    sortOrder: row.sort_order,
  };
}

export async function listProducts(category?: CategorySlug): Promise<Product[]> {
  const stmt = category
    ? env.DB.prepare(`SELECT ${COLUMNS} FROM products WHERE is_active = 1 AND category = ?1 ORDER BY sort_order`).bind(category)
    : env.DB.prepare(`SELECT ${COLUMNS} FROM products WHERE is_active = 1 ORDER BY sort_order`);
  const { results } = await stmt.all<ProductRow>();
  return results.map(toProduct);
}

export async function listFeatured(limit = 4): Promise<Product[]> {
  const { results } = await env.DB.prepare(
    `SELECT ${COLUMNS} FROM products WHERE is_active = 1 AND is_featured = 1 ORDER BY sort_order LIMIT ?1`,
  )
    .bind(limit)
    .all<ProductRow>();
  return results.map(toProduct);
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const row = await env.DB.prepare(`SELECT ${COLUMNS} FROM products WHERE is_active = 1 AND slug = ?1`)
    .bind(slug)
    .first<ProductRow>();
  return row ? toProduct(row) : null;
}

export async function listRelated(product: Product, limit = 3): Promise<Product[]> {
  const { results } = await env.DB.prepare(
    `SELECT ${COLUMNS} FROM products WHERE is_active = 1 AND category = ?1 AND id != ?2 ORDER BY sort_order LIMIT ?3`,
  )
    .bind(product.category, product.id, limit)
    .all<ProductRow>();
  return results.map(toProduct);
}

export async function getProductsByIds(ids: string[]): Promise<Product[]> {
  if (ids.length === 0) return [];
  const marks = ids.map((_, i) => `?${i + 1}`).join(', ');
  const { results } = await env.DB.prepare(`SELECT ${COLUMNS} FROM products WHERE is_active = 1 AND id IN (${marks})`)
    .bind(...ids)
    .all<ProductRow>();
  return results.map(toProduct);
}
