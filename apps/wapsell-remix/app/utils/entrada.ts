/**
 * Where each person goes after signing in (one app, one session: SSD-IAM-003).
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
 * SSD-IAM-003 PR 3 (D-IAM3-04) — after the work key, always the team's side: the place they asked
 * for in the panel, else the panel. A customer place is not opened with the work key (the person
 * enters Wapsell with its own sign-in), so it goes to the panel too.
 */
export function workDestination(redirectTo: string | null): string {
  const place = redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//') ? redirectTo : '/panel';
  return CUSTOMER_PATH.test(place) ? '/panel' : place;
}
