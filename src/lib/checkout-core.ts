// Pure checkout logic with no runtime dependencies, so it can be unit tested with `npm test`.
// The server prices every order itself. Prices sent by the browser are never used.

export const MAX_LINES = 30;
export const MAX_QTY = 99;

export interface CartInputItem {
  id: string;
  qty: number;
}

export interface CatalogueEntry {
  kind: 'product' | 'sample';
  productId: string | null;
  name: string;
  unit: string;
  priceCents: number;
  volumeCuft: number | null;
}

export interface PricedLine extends CatalogueEntry {
  /** Catalogue key the line came from. */
  id: string;
  qty: number;
}

export type ParseResult = { ok: true; items: CartInputItem[] } | { ok: false; error: string };

/** Validates the shape of the cart sent by the browser and merges duplicate ids. */
export function parseCartInput(raw: unknown): ParseResult {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: 'Your cart is empty.' };
  if (raw.length > MAX_LINES) return { ok: false, error: 'The cart has too many lines.' };
  const merged = new Map<string, number>();
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) return { ok: false, error: 'The cart is not valid.' };
    const { id, qty } = entry as Record<string, unknown>;
    if (typeof id !== 'string' || id.length === 0 || id.length > 80) return { ok: false, error: 'The cart is not valid.' };
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
      return { ok: false, error: 'A quantity is not valid.' };
    }
    merged.set(id, Math.min(MAX_QTY, (merged.get(id) ?? 0) + qty));
  }
  return { ok: true, items: [...merged].map(([id, qty]) => ({ id, qty })) };
}

export type PriceResult =
  | { ok: true; lines: PricedLine[]; totalCents: number }
  | { ok: false; error: string; missing: string[] };

/** Prices cart items from the catalogue. Fails if any item is no longer available. */
export function priceCart(items: CartInputItem[], catalogue: ReadonlyMap<string, CatalogueEntry>): PriceResult {
  const missing = items.filter((i) => !catalogue.has(i.id)).map((i) => i.id);
  if (missing.length) {
    return { ok: false, error: 'Some items in your cart are no longer available.', missing };
  }
  const lines: PricedLine[] = items.map((i) => ({ ...catalogue.get(i.id)!, id: i.id, qty: i.qty }));
  const totalCents = lines.reduce((sum, l) => sum + l.priceCents * l.qty, 0);
  return { ok: true, lines, totalCents };
}
