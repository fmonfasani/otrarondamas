/**
 * Login por rol (Owner, 2026-11-26) — where each person goes after signing in.
 * Pure, so it is tested without a browser.
 */

/** The customer app's own places (App Cliente): signing in brings the buyer back to any of them. */
const CUSTOMER_PATH =
  /^\/(inicio|cuenta|tienda|tiendas|explorar|buscar|favoritos|mapa|chats|compras|carrito|ofertas|para-vos|zona|reportar|bloquear)(\/|\?|$)/;

/** Whether a path is one of the customer app's own places. */
export const isCustomerPlace = (path: string) => CUSTOMER_PATH.test(path);

/** What the person chose the first time in the App Cliente (/inicio), and where each choice opens. */
export const START_PLACES = {
  comprar: '/explorar',
  creador: '/cuenta/red',
  mirar: '/explorar',
} as const;
export type StartChoice = keyof typeof START_PLACES;
const START_COOKIE = 'wapsell_inicio';

export const isStartChoice = (value: unknown): value is StartChoice =>
  value === 'comprar' || value === 'creador' || value === 'mirar';

export function startChoiceOf(cookieHeader: string | null): StartChoice | null {
  const value = /(?:^|;\s*)wapsell_inicio=([a-z]+)/.exec(cookieHeader ?? '')?.[1];
  return isStartChoice(value) ? value : null;
}

/** A preference, not a credential. Null forgets it (signing out: the next person chooses). */
export const startChoiceCookie = (choice: StartChoice | null) =>
  `${START_COOKIE}=${choice ?? ''}; Path=/; Max-Age=${choice ? 60 * 60 * 24 * 365 : 0}; SameSite=Lax; Secure; HttpOnly`;

/**
 * OR-B4-063 — the customer place someone was going to when asked to sign in. Google, Facebook and
 * the link of the email come back without it, so it waits half an hour in this browser, and
 * /inicio, where they all end, goes on to it. Null (or any other place) forgets it.
 */
const RETURN_COOKIE = 'wapsell_volver';
const isReturnPlace = (value: string) => CUSTOMER_PATH.test(value) && !value.startsWith('/inicio');

export function returnPlaceCookie(place: string | null) {
  const kept = place && isReturnPlace(place) ? encodeURIComponent(place) : '';
  return `${RETURN_COOKIE}=${kept}; Path=/; Max-Age=${kept ? 60 * 30 : 0}; SameSite=Lax; Secure; HttpOnly`;
}

export function returnPlaceOf(cookieHeader: string | null): string | null {
  const value = /(?:^|;\s*)wapsell_volver=([^;]+)/.exec(cookieHeader ?? '')?.[1] ?? '';
  try {
    const place = decodeURIComponent(value);
    return isReturnPlace(place) ? place : null;
  } catch {
    return null;
  }
}

/** Where a customer goes after choosing «Comprar» (only their home or a store, nothing else). */
export const buyerHome = (value: string | null | undefined) =>
  value && CUSTOMER_PATH.test(value) ? value : '/explorar';

/**
 * After the work key: to a store or the customer home as a customer when that is where the person
 * was going; to the place they asked for; to the panel or the stores if that was their last
 * choice; otherwise «¿Cómo querés entrar?».
 */
export function workDestination(redirectTo: string | null, cookieHeader: string | null): string {
  if (redirectTo && CUSTOMER_PATH.test(redirectTo)) {
    return `/entrar?como=cliente&volver=${encodeURIComponent(redirectTo)}`;
  }
  if (redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//')) return redirectTo;
  const last = /(?:^|;\s*)wapsell_entrada=(cliente|negocio)/.exec(cookieHeader ?? '')?.[1];
  if (last === 'negocio') return '/panel';
  if (last === 'cliente') return '/entrar?como=cliente';
  return '/entrar';
}
