/**
 * OR-B4-065 «Bloquear» — the store and the place it was asked from travel in the address of
 * /bloquear, so any screen offers it with a plain link and gets the person back.
 */
export type BlockPlace = 'tienda' | 'chat' | 'cuenta' | 'carrito';
/** `desde` also takes the id of a creator's chat with that business. */
export type BlockTarget = { tienda: string; desde?: string };

const SLUG = /^[a-z0-9-]{1,80}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLACES: readonly string[] = ['chat', 'cuenta', 'carrito'] satisfies BlockPlace[];

export function blockHref({ tienda, desde }: BlockTarget): string {
  const query = new URLSearchParams({ tienda });
  if (desde && desde !== 'tienda') query.set('desde', desde);
  return `/bloquear?${query}`;
}

/** What an address of /bloquear is about; null when it names no store. */
export function blockTargetOf(query: URLSearchParams): Required<BlockTarget> | null {
  const tienda = query.get('tienda') ?? '';
  const desde = query.get('desde') ?? '';
  if (!SLUG.test(tienda)) return null;
  return { tienda, desde: PLACES.includes(desde) || UUID.test(desde) ? desde : 'tienda' };
}

/** Only the Wapsell account gets there, never someone with an account of one store alone. */
export const isBuyerPlace = (desde: string) => desde !== 'tienda' && desde !== 'chat';

/** Where the person was, and how that place is called. */
export function blockPlace({ tienda, desde = 'tienda' }: BlockTarget): { href: string; back: string } {
  if (desde === 'cuenta') return { href: '/cuenta/bloqueadas', back: 'Tiendas bloqueadas' };
  if (desde === 'carrito') return { href: '/carrito', back: 'Volver al carrito' };
  if (desde === 'chat') return { href: `/tienda/${tienda}/chat`, back: 'Volver al chat' };
  if (UUID.test(desde)) return { href: `/cuenta/red/chats/${desde}`, back: 'Volver al chat' };
  return { href: `/tienda/${tienda}`, back: 'Volver a la tienda' };
}
