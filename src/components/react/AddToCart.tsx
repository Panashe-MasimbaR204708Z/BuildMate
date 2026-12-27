import { useEffect, useState } from 'react';
import { MotionConfig, motion, AnimatePresence } from 'motion/react';
import { CheckIcon, MinusIcon, PlusIcon } from '@phosphor-icons/react';
import { MAX_QTY, addItem, hydrateCart, openDrawer } from '../../lib/cart';

interface Props {
  id: string;
  name: string;
  unit: string;
  priceCents: number;
  imageKey: string;
  href: string;
}

export default function AddToCart({ id, name, unit, priceCents, imageKey, href }: Props) {
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    hydrateCart();
  }, []);

  function add() {
    addItem({ id, kind: 'product', name, unit, priceCents, imageKey, href }, qty);
    setAdded(true);
    openDrawer();
    window.setTimeout(() => setAdded(false), 2200);
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-wrap items-stretch gap-4">
        <div className="inline-flex items-center border border-charcoal" role="group" aria-label="Quantity">
          <button type="button" className="qty-btn" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">
            <MinusIcon size={20} aria-hidden="true" />
          </button>
          <span className="min-w-12 text-center text-lg tabular-nums" aria-live="polite">
            {qty}
          </span>
          <button
            type="button"
            className="qty-btn"
            onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))}
            disabled={qty >= MAX_QTY}
            aria-label="Increase quantity"
          >
            <PlusIcon size={20} aria-hidden="true" />
          </button>
        </div>

        <button type="button" onClick={add} className="btn btn-primary flex-1 sm:flex-none sm:min-w-56">
          Add to cart
        </button>
      </div>
      <p className="mt-3 h-6 text-sm" role="status" aria-live="polite">
        <AnimatePresence>
          {added && (
            <motion.span
              className="inline-flex items-center gap-2"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <CheckIcon size={18} aria-hidden="true" />
              Added to your cart.
            </motion.span>
          )}
        </AnimatePresence>
      </p>
    </MotionConfig>
  );
}
