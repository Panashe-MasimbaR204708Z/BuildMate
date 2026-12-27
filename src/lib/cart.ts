import { atom, computed } from 'nanostores';

export interface CartItem {
  /** Product id, or `sample:<colour id>` for paint samples. */
  id: string;
  kind: 'product' | 'sample';
  name: string;
  unit: string;
  priceCents: number;
  qty: number;
  imageKey: string;
  href: string;
  /** Swatch colour for samples. */
  hex?: string;
}

const STORAGE_KEY = 'buildmate-cart-v1';
export const MAX_QTY = 99;

export const $cart = atom<CartItem[]>([]);
/** False until the browser copy of the cart has been read. */
export const $cartReady = atom(false);
export const $drawerOpen = atom(false);

export const $count = computed($cart, (items) => items.reduce((n, i) => n + i.qty, 0));
export const $subtotal = computed($cart, (items) => items.reduce((n, i) => n + i.qty * i.priceCents, 0));

function isCartItem(value: unknown): value is CartItem {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    (v.kind === 'product' || v.kind === 'sample') &&
    typeof v.name === 'string' &&
    typeof v.unit === 'string' &&
    Number.isInteger(v.priceCents) &&
    Number.isInteger(v.qty) &&
    typeof v.imageKey === 'string' &&
    typeof v.href === 'string'
  );
}

function read(): CartItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isCartItem).map((i) => ({ ...i, qty: clamp(i.qty) })) : [];
  } catch {
    return [];
  }
}

function write(items: CartItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage can be blocked. The cart still works for this page view.
  }
}

function clamp(qty: number) {
  return Math.min(MAX_QTY, Math.max(1, Math.floor(qty)));
}

let hydrated = false;

/** Reads the saved cart once and keeps tabs in sync. Safe to call from every island. */
export function hydrateCart() {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  $cart.set(read());
  $cartReady.set(true);
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) $cart.set(read());
  });
}

function commit(items: CartItem[]) {
  $cart.set(items);
  write(items);
}

export function addItem(item: Omit<CartItem, 'qty'>, qty = 1) {
  const items = $cart.get();
  const existing = items.find((i) => i.id === item.id);
  commit(
    existing
      ? items.map((i) => (i.id === item.id ? { ...i, qty: clamp(i.qty + qty) } : i))
      : [...items, { ...item, qty: clamp(qty) }],
  );
}

export function setQty(id: string, qty: number) {
  if (qty < 1) return removeItem(id);
  commit($cart.get().map((i) => (i.id === id ? { ...i, qty: clamp(qty) } : i)));
}

export function removeItem(id: string) {
  commit($cart.get().filter((i) => i.id !== id));
}

export function clearCart() {
  commit([]);
}

export function openDrawer() {
  $drawerOpen.set(true);
}
export function closeDrawer() {
  $drawerOpen.set(false);
}
