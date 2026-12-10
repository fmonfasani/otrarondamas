import type { ExplorerProduct, ExplorerStore } from '~/utils/explorer';

/** I01 — the icon family for a rubro, by its name (rubros are free text, so match words). */
export type RubroIcon = 'super' | 'resto' | 'panaderia' | 'farmacia' | 'kiosco' | 'carne' | 'verdura' | 'tienda';

const RUBRO_WORDS: Array<[RubroIcon, RegExp]> = [
  ['super', /super|almac|mercad/i],
  ['resto', /rest|comida|pizz|bar|caf|resto|rotis|empan/i],
  ['panaderia', /pan|confit|pastel/i],
  ['farmacia', /farma|perfum|salud/i],
  ['kiosco', /kiosc|polirr/i],
  ['carne', /carn|pollo|pesc/i],
  ['verdura', /verd|frut/i],
];

export function rubroIcon(rubro: string): RubroIcon {
  return RUBRO_WORDS.find(([, re]) => re.test(rubro))?.[0] ?? 'tienda';
}

/** The first name only, for the greeting; null when we do not know who it is. */
export function firstName(nombre: string | null | undefined): string | null {
  const first = nombre?.trim().split(/\s+/)[0];
  return first ? first : null;
}

export function initials(nombre: string): string {
  const parts = nombre.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || 'W';
}

/**
 * I01 banner — built only from real offers. No percentage is shown unless the products carry one,
 * and with no offers there is no banner at all (a promotion that is not there is never advertised).
 */
export function offersBanner(ofertas: ExplorerProduct[]): { title: string; detail: string } | null {
  if (ofertas.length === 0) return null;
  const stores = new Set(ofertas.map((p) => p.tienda.slug)).size;
  return {
    title: 'Ofertas de hoy',
    detail: `${ofertas.length} ${ofertas.length === 1 ? 'producto' : 'productos'} con descuento en ${stores} ${stores === 1 ? 'negocio' : 'negocios'}`,
  };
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
