import { useEffect, useState } from 'react';

/**
 * False during server rendering and the first client render, true afterwards.
 * Use it to show browser-only state (the saved cart) without a hydration mismatch.
 */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}
