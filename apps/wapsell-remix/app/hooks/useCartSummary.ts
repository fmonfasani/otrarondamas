import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { accountCounts, cartSummary, EMPTY_SUMMARY, knowsAccount, onCartChange, rememberAccount, setCartOwner } from '~/utils/cart-storage';

const nothingYet = () => EMPTY_SUMMARY;

/** What is in the cart, on any screen. It lives in the browser: the server always paints it empty. */
export const useCartSummary = () => useSyncExternalStore(onCartChange, cartSummary, nothingYet);

/**
 * Says whose cart this browser counts. As a layout effect it runs before any screen reads or saves
 * a cart. In a browser that never saw this account's carts, it asks for them once.
 */
export function useCartOwner(quien: string | null) {
  useLayoutEffect(() => setCartOwner(quien), [quien]);
  useEffect(() => {
    if (!quien || knowsAccount()) return undefined;
    const request = new AbortController();
    void askAccount(request.signal);
    return () => request.abort();
  }, [quien]);
}

async function askAccount(signal: AbortSignal) {
  const before = accountCounts();
  const answer = await fetch('/carrito/datos', { signal })
    .then((response) => (response.ok ? (response.json() as Promise<{ tiendas: Parameters<typeof rememberAccount>[0] }>) : null))
    .catch(() => null);
  if (answer && !knowsAccount()) rememberAccount(answer.tiendas, before);
}
