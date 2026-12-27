import { useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { ArrowRightIcon } from '@phosphor-icons/react';
import { $cart, $cartReady, $count, $subtotal, clearCart, hydrateCart } from '../../lib/cart';
import { formatPrice } from '../../lib/format';
import { useMounted } from '../../lib/useMounted';
import CartLines from './CartLines';

export default function CartPage() {
  const mounted = useMounted();
  const items = useStore($cart);
  const ready = useStore($cartReady);
  const count = useStore($count);
  const subtotal = useStore($subtotal);

  useEffect(() => {
    hydrateCart();
  }, []);

  if (!mounted || !ready) {
    return <p className="py-16 text-muted" role="status">Loading your cart.</p>;
  }

  if (items.length === 0) {
    return (
      <div className="border-y border-line py-16 md:py-24">
        <p className="font-heading text-h2">Your cart is empty.</p>
        <p className="mt-4 max-w-[48ch] text-muted">
          Browse the sample range, or pick a paint colour and order a sample pot.
        </p>
        <div className="mt-8 flex flex-wrap gap-4">
          <a href="/products" className="btn btn-primary">
            Browse products
          </a>
          <a href="/colours" className="btn btn-outline">
            Colour picker
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
      <div className="lg:col-span-7">
        <CartLines />
        <button
          type="button"
          onClick={clearCart}
          className="mt-6 inline-flex min-h-11 items-center text-sm underline decoration-ember decoration-2 underline-offset-4 hover:decoration-4"
        >
          Empty cart
        </button>
      </div>

      <aside aria-labelledby="summary-title" className="lg:col-span-4 lg:col-start-9">
        <div className="lg:sticky lg:top-8">
          <h2 id="summary-title" className="label">
            Summary
          </h2>
          <dl className="mt-6 space-y-3 border-t border-charcoal pt-6">
            <div className="flex justify-between">
              <dt className="text-muted">Items</dt>
              <dd className="tabular-nums">{count}</dd>
            </div>
            <div className="flex items-baseline justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="font-heading text-h2 tabular-nums">{formatPrice(subtotal)}</dd>
            </div>
          </dl>
          <p className="mt-4 text-sm text-muted">
            Prices are sample data. Tax and delivery are not calculated in this demo.
          </p>
          <button type="button" className="btn btn-primary mt-8 w-full" disabled aria-describedby="checkout-note">
            Checkout
            <ArrowRightIcon size={22} aria-hidden="true" />
          </button>
          <p id="checkout-note" className="mt-3 text-sm text-muted">
            Test checkout arrives in the next phase of this build.
          </p>
        </div>
      </aside>
    </div>
  );
}
