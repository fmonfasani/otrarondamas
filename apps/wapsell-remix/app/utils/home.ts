import type { ExplorerProduct, ExplorerStore } from '~/utils/explorer';
import type { Zone } from '~/utils/zone';

/**
 * OR-B4-062 — what Inicio shows, all of it in its link: every product, one category or the offers,
 * and how many pages «Ver más» opened (so coming back from a product finds the list as it was).
 */
export type Showing = { categoria: string | null; oferta: boolean; pagina: number };

/** The API brings at most this many pages together; with so many products, searching is faster. */
export const MAX_PAGES = 10;

export function showingOf(params: URLSearchParams): Showing {
  const categoria = params.get('categoria')?.trim().slice(0, 80) || null;
  const pagina = Math.trunc(Number(params.get('pagina'))) || 1;
  return { categoria, oferta: !categoria && params.has('oferta'), pagina: Math.min(Math.max(1, pagina), MAX_PAGES) };
}

export function showingHref({ categoria, oferta, pagina = 1 }: Partial<Showing> = {}): string {
  const params = new URLSearchParams();
  if (categoria) params.set('categoria', categoria);
  if (oferta) params.set('oferta', '1');
  if (pagina > 1) params.set('pagina', String(pagina));
  const text = params.toString();
  return text ? `/explorar?${text}` : '/explorar';
}

/** What Inicio asks the search: the stores mixed, the ones in the customer's zone first. */
export function showingQuery({ categoria, oferta, pagina }: Showing, zone: Zone | null): URLSearchParams {
  const params = new URLSearchParams({ orden: 'variado', acumular: '1', pagina: String(pagina) });
  if (categoria) params.set('categoria', categoria);
  if (oferta) params.set('oferta', '1');
  if (zone) params.set('cerca', `${zone.centro.lat.toFixed(2)},${zone.centro.lng.toFixed(2)}`);
  return params;
}

/** The offers get a row of their own only when there is plenty more; otherwise the list shows them. */
export const offersApart = (ofertas: number, total: number) => ofertas > 0 && total >= ofertas * 2;

export function initials(nombre: string): string {
  const parts = nombre.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || 'W';
}

/** Stores the explorer marks as most ordered first, then the rest, without repeats. */
export function suggestedStores(masPedidos: ExplorerStore[], todos: ExplorerStore[], limit = 4): ExplorerStore[] {
  const seen = new Set<string>();
  const out: ExplorerStore[] = [];
  for (const s of [...masPedidos, ...todos]) {
    if (seen.has(s.slug)) continue;
    seen.add(s.slug);
    out.push(s);
    if (out.length === limit) break;
  }
  return out;
}

/**
 * I02 «Para vos» — progressive and honest. With saved favorites, products and stores from those
 * stores go first and the page says so; without them it is general content and labelled as such.
 * No recommendation engine is claimed: this only reorders what the explorer already shows.
 */
export type ForYou = { personal: boolean; reason: string; products: ExplorerProduct[]; stores: ExplorerStore[] };

export function forYou(
  explorer: { negocios: ExplorerStore[]; carruseles: { ofertas: ExplorerProduct[]; masVendidos: ExplorerProduct[]; masPedidos: ExplorerStore[] } },
  favorites: Array<{ productoId: string; tienda: { slug: string } }>,
  limit = 12,
): ForYou {
  const favStores = new Set(favorites.map((f) => f.tienda.slug));
  const favIds = new Set(favorites.map((f) => f.productoId));
  const personal = favStores.size > 0;
  const pool = [...explorer.carruseles.masVendidos, ...explorer.carruseles.ofertas];
  const seen = new Set<string>();
  const unique = pool.filter((p) => {
    const key = `${p.tienda.slug}:${p.productoId}`;
    if (seen.has(key) || favIds.has(p.productoId)) return false;
    seen.add(key);
    return true;
  });
  const products = personal
    ? [...unique.filter((p) => favStores.has(p.tienda.slug)), ...unique.filter((p) => !favStores.has(p.tienda.slug))]
    : unique;
  const ranked = suggestedStores(explorer.carruseles.masPedidos, explorer.negocios, explorer.negocios.length || 1);
  const stores = personal ? [...ranked.filter((s) => favStores.has(s.slug)), ...ranked.filter((s) => !favStores.has(s.slug))] : ranked;
  return {
    personal,
    reason: personal ? 'Según los productos que guardaste' : 'Lo más elegido en Wapsell',
    products: products.slice(0, limit),
    stores: stores.slice(0, 6),
  };
}

/** I04 banner: the real best discount of today's offers; null when none carries a percentage. */
export function bestDiscount(products: Array<{ descuentoPorcentaje?: number | null }>): number | null {
  const best = Math.max(0, ...products.map((p) => p.descuentoPorcentaje ?? 0));
  return best > 0 ? Math.round(best) : null;
}
