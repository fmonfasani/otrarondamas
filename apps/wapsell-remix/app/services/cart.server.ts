import { createHash } from 'node:crypto';
import type { CartPicks, CartStoreToday } from '~/utils/cart';
import { linesFromServer } from '~/utils/store';
import { buyerApi, getBuyer, personCall, type Buyer } from './buyer-session.server';
import { openStoreCustomer } from './customer-session.server';
import { fetchStore, loadServerCart } from './store.server';

/** OR-B4-063 — «Tu carrito»: the API calls of the cart that joins every store. */

type Stores = { tiendas: CartStoreToday[] };

/**
 * Whose cart the browser may count (see cart-storage): a short print of the email, so what one
 * person had saved is not counted for the next one. The email itself does not travel.
 */
export async function cartOwnerOf(request: Request): Promise<string | null> {
  const person = (await getBuyer(request)) ?? (await openStoreCustomer(request));
  if (!person) return null;
  return createHash('sha256').update(`wapsell-cart:${person.email.toLowerCase()}`).digest('base64url').slice(0, 16);
}

/** The carts the buyer left open in every store where they are a customer. */
export const savedCarts = (buyer: Buyer) => buyerApi<Stores>('/carrito', { jwt: buyer.jwt });

/**
 * Today's price of these lines. With a Wapsell account, they are also saved in the stores where the
 * buyer is a customer; the rest, and a visitor's, stay in the browser.
 */
export async function keepCarts(request: Request, tiendas: CartPicks[]) {
  const buyer = await getBuyer(request);
  if (buyer) {
    const saved = await buyerApi<Stores>('/carrito', { method: 'PUT', jwt: buyer.jwt, body: { tiendas } });
    // A session that ended goes on as a visitor: the cart is not lost.
    if (saved.ok || saved.status !== 401) return saved;
  }
  return personCall<Stores>('/explorar/carrito', { method: 'POST', body: { tiendas } });
}

/** What someone with an account of one store only has saved there. */
export async function storeAccountCart(request: Request) {
  const own = await openStoreCustomer(request);
  const cart = own ? await loadServerCart(own.jwt).catch(() => null) : null;
  return own && cart ? { slug: own.slug, lineas: linesFromServer(cart) } : null;
}

/** The same, said on «Tu carrito»: it is not joined with the rest, it is seen and paid in its store. */
export async function cartElsewhere(request: Request): Promise<{ slug: string; nombre: string; productos: number } | null> {
  const own = await storeAccountCart(request);
  const store = own?.lineas.length ? await fetchStore(own.slug).catch(() => null) : null;
  return own && store ? { slug: own.slug, nombre: store.nombre, productos: own.lineas.length } : null;
}
