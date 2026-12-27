import { useEffect } from 'react';
import { clearCart, hydrateCart } from '../../lib/cart';

/** Empties the saved cart once an order has been placed. Renders nothing. */
export default function ClearCart() {
  useEffect(() => {
    hydrateCart();
    clearCart();
  }, []);
  return null;
}
