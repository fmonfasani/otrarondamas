import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { getBuyer } from '~/services/buyer-session.server';
import { keepCarts, savedCarts, storeAccountCart } from '~/services/cart.server';
import { readPicks } from '~/utils/cart';

/**
 * OR-B4-063 — /carrito/datos, the cart without a page around it.
 *   GET   what the account has saved, for a browser that never saw it (the number on the bar)
 *   POST  the lines of the screen: today's price of each and, in the account, saved (askCart)
 */
const PRIVATE = { 'Cache-Control': 'private, no-store' };

export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) {
    const own = await storeAccountCart(request);
    return Response.json({ tiendas: own ? [own] : [] }, { headers: PRIVATE });
  }
  const saved = await savedCarts(buyer);
  return Response.json(saved.ok ? saved.data : { tiendas: [] }, { status: saved.ok ? 200 : saved.status, headers: PRIVATE });
}

export async function action({ request }: ActionFunctionArgs) {
  const picks = readPicks(await request.json().catch(() => null));
  if (picks.length === 0) return Response.json({ message: 'El carrito no es válido.' }, { status: 400 });
  const kept = await keepCarts(request, picks);
  return Response.json(kept.ok ? kept.data : { message: kept.message }, { status: kept.ok ? 200 : kept.status, headers: PRIVATE });
}
