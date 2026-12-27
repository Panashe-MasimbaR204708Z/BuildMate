// Builds a week of invented orders so the sales report has something to show.
// Pure and deterministic: the same products and date always give the same plan.
// No runtime dependencies, so it can be unit tested.

export const SAMPLE_EMAIL_DOMAIN = 'sample.example';

export interface PlanProduct {
  id: string;
  name: string;
  unit: string;
  priceCents: number;
  volumeCuft: number | null;
}

export interface PlannedLine {
  productId: string;
  name: string;
  unit: string;
  unitPriceCents: number;
  qty: number;
  volumeCuft: number | null;
}

export type PlannedStatus = 'paid' | 'awaiting_collection' | 'collected' | 'cancelled';

export interface PlannedOrder {
  customerName: string;
  customerEmail: string;
  method: 'card' | 'cash';
  status: PlannedStatus;
  /** UTC, "YYYY-MM-DD HH:MM:SS" */
  createdAt: string;
  paidAt: string | null;
  lines: PlannedLine[];
  totalCents: number;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shiftDay(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Seven days of orders ending on `today` (a UTC date), oldest first. */
export function planSampleOrders(products: PlanProduct[], today: string, nowHourUtc: number): PlannedOrder[] {
  if (products.length === 0) return [];
  const rand = mulberry32(hash(`buildmate-sample-sales:${today}`));
  const orders: PlannedOrder[] = [];
  let customer = 0;

  for (let back = 6; back >= 0; back--) {
    const day = shiftDay(today, -back);
    const isToday = back === 0;
    const count = 3 + Math.floor(rand() * 5);
    const dayOrders: PlannedOrder[] = [];

    for (let n = 0; n < count; n++) {
      customer++;
      const lineCount = 1 + Math.floor(rand() * 3);
      const picked = new Set<number>();
      while (picked.size < Math.min(lineCount, products.length)) picked.add(Math.floor(rand() * products.length));
      const lines: PlannedLine[] = [...picked].map((i) => {
        const p = products[i]!;
        return {
          productId: p.id,
          name: p.name,
          unit: p.unit,
          unitPriceCents: p.priceCents,
          qty: 1 + Math.floor(rand() * 6),
          volumeCuft: p.volumeCuft,
        };
      });
      const totalCents = lines.reduce((s, l) => s + l.unitPriceCents * l.qty, 0);

      const method: 'card' | 'cash' = rand() < 0.55 ? 'cash' : 'card';
      const cancelled = rand() < 0.08;
      const status: PlannedStatus = cancelled
        ? 'cancelled'
        : method === 'card'
          ? 'paid'
          : isToday
            ? 'awaiting_collection'
            : 'collected';

      let hour = 8 + Math.floor(rand() * 10);
      if (isToday) hour = Math.min(hour, nowHourUtc);
      const createdAt = `${day} ${pad(hour)}:${pad(Math.floor(rand() * 60))}:${pad(Math.floor(rand() * 60))}`;

      dayOrders.push({
        customerName: `Sample customer ${customer}`,
        customerEmail: `customer${customer}@${SAMPLE_EMAIL_DOMAIN}`,
        method,
        status,
        createdAt,
        paidAt: status === 'paid' || status === 'collected' ? createdAt : null,
        lines,
        totalCents,
      });
    }
    dayOrders.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    orders.push(...dayOrders);
  }
  return orders;
}

export const COUNTED_STATUSES: PlannedStatus[] = ['paid', 'awaiting_collection', 'collected'];

/** What the sales report should show for one day, computed independently of the database. */
export function expectedDay(orders: PlannedOrder[], day: string) {
  const counted = orders.filter((o) => o.createdAt.startsWith(day) && COUNTED_STATUSES.includes(o.status));
  const sum = (list: PlannedOrder[]) => list.reduce((s, o) => s + o.totalCents, 0);
  const card = counted.filter((o) => o.method === 'card');
  const cash = counted.filter((o) => o.method === 'cash');
  const items = new Map<string, { qty: number; cents: number }>();
  for (const o of counted) {
    for (const l of o.lines) {
      const cur = items.get(l.name) ?? { qty: 0, cents: 0 };
      cur.qty += l.qty;
      cur.cents += l.qty * l.unitPriceCents;
      items.set(l.name, cur);
    }
  }
  const top = [...items].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.qty - a.qty || b.cents - a.cents || a.name.localeCompare(b.name));
  return {
    orders: counted.length,
    totalCents: sum(counted),
    cardOrders: card.length,
    cardCents: sum(card),
    cashOrders: cash.length,
    cashCents: sum(cash),
    cancelled: orders.filter((o) => o.createdAt.startsWith(day) && o.status === 'cancelled').length,
    volumeCuft: counted.reduce((s, o) => s + o.lines.reduce((t, l) => t + (l.volumeCuft === null ? 0 : l.volumeCuft * l.qty), 0), 0),
    top,
  };
}
