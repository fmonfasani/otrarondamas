import { Link, useLocation } from 'react-router';
import { Home, LayoutGrid, MessageCircle, ShoppingBag, ShoppingCart, Store, UserRound } from 'lucide-react';
import { useCartSummary } from '~/hooks/useCartSummary';

/**
 * App Cliente — root destinations, decision D01 of Wapsell_Cliente_02_Pantallas_UX_UI_v2 (Owner,
 * 2026-12-10): «Inicio · Compras · Tiendas · Chat · Carrito». Mi perfil opens from the header (D07);
 * Ofertas, Mapa and Favoritos from inside the destinations (D08). Bottom bar on the phone, side rail
 * on wider screens.
 */
export type CustomerTab = 'inicio' | 'compras' | 'tiendas' | 'chat' | 'carrito';

export const CUSTOMER_TABS: ReadonlyArray<{ id: CustomerTab; to: string; label: string; icon: typeof Home }> = [
  { id: 'inicio', to: '/explorar', label: 'Inicio', icon: Home },
  { id: 'compras', to: '/compras', label: 'Compras', icon: ShoppingBag },
  { id: 'tiendas', to: '/tiendas', label: 'Tiendas', icon: Store },
  { id: 'chat', to: '/chats', label: 'Chat', icon: MessageCircle },
  { id: 'carrito', to: '/carrito', label: 'Carrito', icon: ShoppingCart },
];

/** Which destination a path belongs to; null where the bar steps aside (payment, checkout). */
export function customerTabOf(pathname: string): CustomerTab | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  // P04 (mockups V02–V04, 2026-12-10): inside a store's chat the bar stays, with Chat marked.
  if (/^\/tienda\/[^/]+\/chat\/?$/.test(path)) return 'chat';
  if (/^\/tienda\/[^/]+\/(chat|pagar|envio)(\/|$)/.test(path)) return null;
  if (/^\/tienda\/[^/]+\/pedido\//.test(path) || path.startsWith('/compras')) return 'compras';
  if (path.startsWith('/chats')) return 'chat';
  if (path.startsWith('/carrito')) return 'carrito';
  // Ofertas is reached from Tiendas (banner, «Ofertas destacadas»).
  if (path.startsWith('/ofertas')) return 'tiendas';
  // P02-02/03: search and results belong to Tiendas.
  if (path.startsWith('/buscar')) return 'tiendas';
  if (path.startsWith('/tiendas') || path.startsWith('/tienda/') || path.startsWith('/mapa')) return 'tiendas';
  // Mi perfil (and the Carrito and Favoritos inside it) belongs to Inicio.
  if (['/explorar', '/para-vos', '/cuenta', '/favoritos'].some((p) => path === p || path.startsWith(`${p}/`))) {
    return 'inicio';
  }
  return null;
}

export type CreatorTab = 'perfil' | 'vidriera' | 'chats' | 'comprar';

/** «Modo creador» (Owner, 2026-12-23): the creator's space in the App Cliente has its own bar. */
export const CREATOR_TABS: ReadonlyArray<{ id: CreatorTab; to: string; label: string; icon: typeof Home }> = [
  { id: 'perfil', to: '/cuenta/red', label: 'Mi perfil', icon: UserRound },
  { id: 'vidriera', to: '/cuenta/red/vidriera', label: 'Vidriera', icon: LayoutGrid },
  { id: 'chats', to: '/cuenta/red/chats', label: 'Chats', icon: MessageCircle },
  { id: 'comprar', to: '/explorar', label: 'Comprar', icon: ShoppingBag },
];

export function creatorTabOf(pathname: string): CreatorTab | null {
  if (!/^\/cuenta\/red(\/|$)/.test(pathname)) return null;
  if (pathname.startsWith('/cuenta/red/vidriera')) return 'vidriera';
  return pathname.startsWith('/cuenta/red/chats') ? 'chats' : 'perfil';
}

export function CustomerNav() {
  const { pathname } = useLocation();
  const { count } = useCartSummary();
  const creator = creatorTabOf(pathname);
  const active = creator ?? customerTabOf(pathname);
  if (!active) return null;
  const tabs = creator ? CREATOR_TABS : CUSTOMER_TABS;
  return (
    <nav className="wc-nav" aria-label="Navegación principal">
      <ul className={creator ? 'is-creator' : undefined}>
        {tabs.map(({ id, to, label, icon: Icon }) => (
          <li key={id}>
            <Link
              to={to}
              prefetch="intent"
              className={id === active ? 'wc-nav__item is-active' : 'wc-nav__item'}
              aria-current={id === active ? 'page' : undefined}
            >
              <Icon size={22} strokeWidth={id === active ? 2.4 : 1.8} aria-hidden="true" />
              {id === 'carrito' && count > 0 ? <CartCount count={count} /> : null}
              <span>{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** How many products the cart has, from any store (OR-B4-063). */
function CartCount({ count }: Readonly<{ count: number }>) {
  return (
    <span className="wc-nav__count">
      {count > 99 ? '99+' : count}
      <span className="wk-hidden"> {count === 1 ? 'producto' : 'productos'} en el</span>
    </span>
  );
}
