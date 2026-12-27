import { COLOURS, FAMILIES } from '../data/colours';
import { getCategory } from './categories';
import type { CatalogueProduct } from './chat-core';
import { listProducts } from './db/products';

/** Visible products in the shape the assistant works with. */
export async function loadCatalogue(): Promise<CatalogueProduct[]> {
  const products = await listProducts();
  return products.map((p) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    category: p.category,
    categoryName: getCategory(p.category)?.name ?? p.category,
    summary: p.summary,
    description: p.description,
    priceCents: p.priceCents,
    unit: p.unit,
    specs: p.specs,
  }));
}

/** One line describing the colour range, added to the prompt only for colour questions. */
export function coloursLine(): string {
  const byFamily = FAMILIES.map((f) => `${f}: ${COLOURS.filter((c) => c.family === f).map((c) => c.name).join(', ')}`).join('; ');
  return `Paint colours in the colour picker (sample pots are $4.50 each): ${byFamily}`;
}

export function mentionsColour(text: string): boolean {
  return /\b(colou?rs?|shades?|swatch(es)?|sample pots?|tint|hue)\b/i.test(text);
}
