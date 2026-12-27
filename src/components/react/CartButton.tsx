import { useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { ArrowRightIcon, HandbagIcon, XIcon } from '@phosphor-icons/react';
import {
  $cart,
  $cartReady,
  $count,
  $drawerOpen,
  $subtotal,
  closeDrawer,
  hydrateCart,
  openDrawer,
} from '../../lib/cart';
import { formatPrice } from '../../lib/format';
import { useMounted } from '../../lib/useMounted';
import CartLines from './CartLines';

export default function CartButton() {
  const mounted = useMounted();
  const count = useStore($count);
  const ready = useStore($cartReady);
  const open = useStore($drawerOpen);
  const items = useStore($cart);
  const subtotal = useStore($subtotal);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    hydrateCart();
  }, []);

  // Close the drawer after a page navigation.
  useEffect(() => {
    const onLoad = () => closeDrawer();
    document.addEventListener('astro:after-swap', onLoad);
    return () => document.removeEventListener('astro:after-swap', onLoad);
  }, []);

  // Focus management, scroll lock, Escape and a simple focus trap while open.
  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    closeRef.current?.focus();
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeDrawer();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = previousOverflow;
      trigger?.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <MotionConfig reducedMotion="user">
      <button
        ref={triggerRef}
        type="button"
        onClick={openDrawer}
        className="group inline-flex min-h-11 items-center gap-2.5 px-1 label"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <HandbagIcon size={26} aria-hidden="true" />
        <span>
          Cart
          <span className="sr-only">, </span>
          <span
            className="ml-2 inline-flex min-w-6 items-center justify-center bg-charcoal px-1.5 py-0.5 text-paper tabular-nums"
            aria-live="polite"
          >
            {mounted && ready ? count : 0}
            <span className="sr-only"> items</span>
          </span>
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-40">
            <motion.div
              className="absolute inset-0 bg-charcoal/50"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              onClick={closeDrawer}
              aria-hidden="true"
            />
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-label="Shopping cart"
              className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-paper text-charcoal"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.4, ease: [0.25, 1, 0.5, 1] }}
            >
              <div className="flex items-center justify-between border-b border-line px-6 py-5">
                <h2 className="font-heading text-h3">Your cart</h2>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={closeDrawer}
                  className="inline-flex size-11 items-center justify-center hover:bg-wash"
                  aria-label="Close cart"
                >
                  <XIcon size={24} aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6">
                {items.length === 0 ? (
                  <div className="py-16">
                    <p className="font-heading text-h3">Nothing here yet.</p>
                    <p className="mt-3 text-muted">Add a product or a paint sample to see it here.</p>
                    <a href="/products" onClick={closeDrawer} className="link mt-6 inline-block font-semibold">
                      Browse products
                    </a>
                  </div>
                ) : (
                  <CartLines onNavigate={closeDrawer} />
                )}
              </div>

              {items.length > 0 && (
                <div className="border-t border-line px-6 py-6">
                  <p className="flex items-baseline justify-between">
                    <span className="label">Subtotal</span>
                    <span className="font-heading text-h3 tabular-nums">{formatPrice(subtotal)}</span>
                  </p>
                  <p className="mt-2 text-sm text-muted">Demo prices. No real payment is taken.</p>
                  <a href="/cart" onClick={closeDrawer} className="btn btn-primary mt-5 w-full">
                    View cart
                    <ArrowRightIcon size={22} aria-hidden="true" />
                  </a>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
