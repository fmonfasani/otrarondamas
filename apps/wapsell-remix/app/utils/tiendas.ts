/**
 * P02 — Descubrimiento de tiendas (Wapsell_Cliente_02_Pantallas_UX_UI_v2): pure helpers.
 *
 * Everything shown about a store is real (OR-B4-064): what it did not publish, or nobody rated yet,
 * is left out instead of filled in.
 */
import { distanceKm, type LatLng } from '~/utils/map';
import type { ExplorerStore } from '~/utils/explorer';

/** Stores of the explorer with the distance to the customer (null without a location or a pin). */
export type NearStore = ExplorerStore & { km: number | null };

/**
 * Every store with its distance: closest first when the customer shared a location (stores without
 * a pin go last, never hidden); otherwise as the explorer sent them.
 */
export function nearStores(stores: ExplorerStore[], me: LatLng | null): NearStore[] {
  const withKm = stores.map((s) => ({ ...s, km: me && s.ubicacion ? distanceKm(me, s.ubicacion) : null }));
  if (!me) return withKm;
  return withKm.sort((a, b) => (a.km ?? Number.POSITIVE_INFINITY) - (b.km ?? Number.POSITIVE_INFINITY));
}

/** Stores the customer marked a product of as favourite (real data, derived; no store favourite yet). */
export function favouriteStores(
  stores: ExplorerStore[],
  favourites: ReadonlyArray<{ tienda: { slug: string } }>,
): ExplorerStore[] {
  const slugs = new Set(favourites.map((f) => f.tienda.slug));
  return stores.filter((s) => slugs.has(s.slug));
}

/** P02 observability (prompt §11): event names, kept in one place. */
export const P02_EVENTS = [
  'stores_home_viewed',
  'search_started',
  'search_submitted',
  'search_suggestion_selected',
  'search_history_cleared',
  'search_results_tab',
  'search_filter_opened',
  'search_filters_applied',
  'store_card_viewed',
  'store_profile_viewed',
  'store_favorite_toggled',
  'chat_opened',
  'conversation_selected',
  'chat_quick_action',
  'order_tracking_opened',
  'home_viewed',
  'home_category_selected',
  'home_banner_clicked',
  'home_module_opened',
  'home_content_load_failed',
  'home_location_changed',
  'home_recent_purchase_selected',
  // OR-B4-063: the cart that joins every store.
  'cart_product_added',
  'cart_checkout_started',
] as const;
export type P02Event = (typeof P02_EVENTS)[number];

/**
 * Records a P02 event in the page (window.wapsellEvents + a `wapsell:event` DOM event). No data
 * leaves the browser: the server sink is a pending decision. Only ids and kinds, never personal data.
 */
export function trackP02(name: P02Event, props: Readonly<Record<string, string | number | boolean | null>> = {}) {
  if (typeof window === 'undefined') return;
  const event = { name, schema: 1, at: new Date().toISOString(), ...props };
  const w = window as unknown as { wapsellEvents?: unknown[] };
  w.wapsellEvents = [...(w.wapsellEvents ?? []).slice(-99), event];
  window.dispatchEvent(new CustomEvent('wapsell:event', { detail: event }));
}
