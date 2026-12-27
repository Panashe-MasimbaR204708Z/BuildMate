import { useStore } from '@nanostores/react';
import { MinusIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { $cart, MAX_QTY, removeItem, setQty, type CartItem } from '../../lib/cart';
import { formatPrice } from '../../lib/format';
import { photoSrc } from '../../lib/photos';

function Line({ item, onNavigate }: { item: CartItem; onNavigate?: () => void }) {
  const lineTotal = item.priceCents * item.qty;
  return (
    <li className="grid grid-cols-[4.5rem_1fr] gap-4 py-6 sm:grid-cols-[6rem_1fr] sm:gap-6">
      <a href={item.href} onClick={onNavigate} className="block aspect-square overflow-hidden bg-wash" tabIndex={-1} aria-hidden="true">
        {item.kind === 'sample' && item.hex ? (
          <span className="block h-full w-full" style={{ backgroundColor: item.hex }} />
        ) : (
          <img src={photoSrc(item.imageKey, 480)} alt="" className="h-full w-full object-cover" width={96} height={96} loading="lazy" />
        )}
      </a>
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <a href={item.href} onClick={onNavigate} className="font-heading text-lg font-semibold leading-tight hover:underline">
              {item.name}
            </a>
            <p className="mt-1 text-sm text-muted">
              {formatPrice(item.priceCents)} {item.unit}
            </p>
          </div>
          <p className="shrink-0 font-semibold tabular-nums">{formatPrice(lineTotal)}</p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-4">
          <div className="inline-flex items-center border border-charcoal" role="group" aria-label={`Quantity for ${item.name}`}>
            <button
              type="button"
              className="qty-btn"
              onClick={() => setQty(item.id, item.qty - 1)}
              aria-label={`Decrease quantity of ${item.name}`}
            >
              <MinusIcon size={18} aria-hidden="true" />
            </button>
            <span className="min-w-10 text-center tabular-nums" aria-live="polite">
              {item.qty}
            </span>
            <button
              type="button"
              className="qty-btn"
              onClick={() => setQty(item.id, item.qty + 1)}
              disabled={item.qty >= MAX_QTY}
              aria-label={`Increase quantity of ${item.name}`}
            >
              <PlusIcon size={18} aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => removeItem(item.id)}
            className="inline-flex min-h-11 items-center gap-2 px-1 text-sm underline decoration-ember decoration-2 underline-offset-4 hover:decoration-4"
          >
            <TrashIcon size={18} aria-hidden="true" />
            Remove<span className="sr-only"> {item.name}</span>
          </button>
        </div>
      </div>
    </li>
  );
}

export default function CartLines({ onNavigate }: { onNavigate?: () => void }) {
  const items = useStore($cart);
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((item) => (
        <Line key={item.id} item={item} {...(onNavigate ? { onNavigate } : {})} />
      ))}
    </ul>
  );
}
