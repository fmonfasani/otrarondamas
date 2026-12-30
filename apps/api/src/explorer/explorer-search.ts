import { distanceKm } from '../negocio/ubicacion';
import { distance, plain, queryScore, slipsFor, sound, wordScore } from '../search/search-text';
import type { Searchable } from '../search/search-text';

// SSD-SRC-001: the text rules are shared with the panel; the marketplace keeps importing them here.
export { distance, plain, queryScore, searchable, sound, wordScore } from '../search/search-text';
export type { Searchable } from '../search/search-text';

/**
 * Marketplace, step 3 (Owner, 2026-11-26) — Wapsell's search across every store: the pure rules.
 *
 * It forgives how people type: no accents or capitals («Almacén» = «almacen»), words written
 * together or apart («cocacola» = «Coca-Cola»), how they sound in Spanish («koka» = «coca»,
 * «sapatilla» = «zapatilla», «vino» = «bino») and one or two slips in longer words («fideso»).
 * Every word typed has to be found; a closer match ranks higher.
 */

export const SEARCH_PAGE = 24;
/** «Ver más» of Inicio brings the pages before it too: at most this many together. */
export const PAGES_TOGETHER = 10;
/** Stores this close to the customer's zone go first in the «variado» order. */
export const NEAR_KM = 15;
export const SEARCH_ORDERS = [
  'relevancia',
  'variado',
  'vendidos',
  'buscados',
  'precio-asc',
  'precio-desc',
  'nuevos',
] as const;
export type SearchOrder = (typeof SEARCH_ORDERS)[number];

export type SearchRow = {
  productoId: string;
  nombre: string;
  marca: string | null;
  /** The name its store gives the category: each store has its own (OR-B4-062). */
  categoria: string | null;
  foto: string | null;
  precioCentavos: number;
  vendidos: number;
  /** Step 3b: how many searches of the last 30 days find it (never shown, only orders). */
  buscados: number;
  destacado: boolean;
  createdAt: Date;
  enOferta: boolean;
  tienda: {
    slug: string;
    rubro: string | null;
    abiertoAhora: boolean | null;
    ubicacion: Point | null;
  };
  text: Searchable;
};

type Point = { lat: number; lng: number };

export type SearchParams = {
  q?: string;
  rubro?: string;
  /** A category by its name, in any store («Bebidas» = «BEBIDAS»). */
  categoria?: string;
  marcas?: string[];
  min?: number;
  max?: number;
  enOferta?: boolean;
  abierto?: boolean;
  orden?: SearchOrder;
  pagina?: number;
  /** Pages 1 to `pagina` in one answer, so «Ver más» keeps what was on the screen. */
  acumular?: boolean;
  /** The customer's zone: in «variado», the stores nearby go first. */
  cerca?: Point;
  /** Which store starts in «variado» (it changes every day). */
  turno?: number;
};

const byName = (a: SearchRow, b: SearchRow) => a.nombre.localeCompare(b.nombre, 'es');

/** One of each list in turn, so the stores mix. */
export function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i += 1) for (const list of lists) if (list[i]) out.push(list[i]);
  return out;
}

/** One product of each store in turn; in each store, the featured ones, what sells more, the newest. */
function inTurns<T extends SearchRow>(rows: T[], turno: number): T[] {
  const best = [...rows].sort(
    (a, b) =>
      Number(b.destacado) - Number(a.destacado) ||
      b.vendidos - a.vendidos ||
      b.createdAt.getTime() - a.createdAt.getTime() ||
      byName(a, b),
  );
  const byStore = new Map<string, T[]>();
  for (const r of best) {
    const own = byStore.get(r.tienda.slug);
    if (own) own.push(r);
    else byStore.set(r.tienda.slug, [r]);
  }
  const stores = [...byStore.keys()].sort((a, b) => a.localeCompare(b));
  const first = turno % Math.max(1, stores.length);
  return interleave(
    [...stores.slice(first), ...stores.slice(0, first)].map((slug) => byStore.get(slug) ?? []),
  );
}

/**
 * «Variado», the order of Inicio (OR-B4-062): the stores take turns, so none fills the screen, and
 * another one starts each day. The stores near the customer's zone go first, and what has a photo
 * goes before what has none.
 */
export function mixed<T extends SearchRow>(
  rows: T[],
  { cerca, turno = 0 }: Pick<SearchParams, 'cerca' | 'turno'> = {},
): T[] {
  const near = ({ tienda }: T) =>
    !cerca || (tienda.ubicacion !== null && distanceKm(cerca, tienda.ubicacion) <= NEAR_KM);
  const groups: T[][] = [[], [], [], []];
  for (const r of rows) groups[(near(r) ? 0 : 2) + (r.foto ? 0 : 1)].push(r);
  return groups.flatMap((group) => inTurns(group, turno));
}

/** How many products each name has, accents and capitals aside; the most used first. */
function countNames(names: Array<string | null>) {
  const counted = new Map<string, { nombre: string; cantidad: number }>();
  for (const name of names) {
    const nombre = name?.trim();
    if (!nombre) continue;
    const known = counted.get(plain(nombre));
    if (known) known.cantidad += 1;
    else counted.set(plain(nombre), { nombre, cantidad: 1 });
  }
  return [...counted.values()]
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, 'es'))
    .slice(0, 30);
}

/**
 * The search: what matches the words and the rubro, the categories left to choose; in the category,
 * the brands and price range left to choose (facets); then brand, price, «en oferta» and «abierto
 * ahora» narrow, the order applies and one page is cut. Relevance first means closer matches, then
 * what sells more, then featured.
 */
export function search<T extends SearchRow>(rows: T[], params: SearchParams) {
  const asked = rows
    .filter((r) => !params.rubro || r.tienda.rubro === params.rubro)
    .map((r) => ({ r, score: params.q ? queryScore(params.q, r.text) : 1 }))
    .filter((x) => x.score > 0);
  const category = plain(params.categoria ?? '');
  const scored = category ? asked.filter(({ r }) => plain(r.categoria ?? '') === category) : asked;
  const brands = new Set((params.marcas ?? []).map(plain));
  const minCents = params.min === undefined ? undefined : Math.round(params.min * 100);
  const maxCents = params.max === undefined ? undefined : Math.round(params.max * 100);
  const filtered = scored.filter(
    ({ r }) =>
      (brands.size === 0 || brands.has(plain(r.marca ?? ''))) &&
      (minCents === undefined || r.precioCentavos >= minCents) &&
      (maxCents === undefined || r.precioCentavos <= maxCents) &&
      (!params.enOferta || r.enOferta) &&
      (!params.abierto || r.tienda.abiertoAhora === true),
  );
  type Scored = (typeof filtered)[number];
  const compare: Record<Exclude<SearchOrder, 'variado'>, (a: Scored, b: Scored) => number> = {
    relevancia: (a, b) =>
      b.score - a.score ||
      b.r.vendidos - a.r.vendidos ||
      Number(b.r.destacado) - Number(a.r.destacado) ||
      byName(a.r, b.r),
    vendidos: (a, b) => b.r.vendidos - a.r.vendidos || b.score - a.score || byName(a.r, b.r),
    buscados: (a, b) => b.r.buscados - a.r.buscados || b.score - a.score || byName(a.r, b.r),
    'precio-asc': (a, b) => a.r.precioCentavos - b.r.precioCentavos || byName(a.r, b.r),
    'precio-desc': (a, b) => b.r.precioCentavos - a.r.precioCentavos || byName(a.r, b.r),
    nuevos: (a, b) => b.r.createdAt.getTime() - a.r.createdAt.getTime() || byName(a.r, b.r),
  };
  const orden = params.orden ?? 'relevancia';
  const sorted =
    orden === 'variado'
      ? mixed(
          filtered.map((x) => x.r),
          params,
        )
      : [...filtered].sort(compare[orden]).map((x) => x.r);
  const paginas = Math.max(1, Math.ceil(sorted.length / SEARCH_PAGE));
  const last = params.acumular ? Math.min(paginas, PAGES_TOGETHER) : paginas;
  const pagina = Math.min(Math.max(1, params.pagina ?? 1), last);
  const prices = scored.map(({ r }) => r.precioCentavos);
  return {
    productos: sorted.slice(params.acumular ? 0 : (pagina - 1) * SEARCH_PAGE, pagina * SEARCH_PAGE),
    total: sorted.length,
    pagina,
    paginas,
    facetas: {
      categorias: countNames(asked.map(({ r }) => r.categoria)),
      marcas: countNames(scored.map(({ r }) => r.marca)),
      precio: prices.length
        ? { min: Math.min(...prices) / 100, max: Math.max(...prices) / 100 }
        : null,
    },
  };
}

/**
 * «¿Quisiste decir…?»: when a typed word is only found by sound or with slips, the closest word
 * that is really in the products. Null when every word was found as typed.
 */
export function didYouMean(query: string, texts: Searchable[]): string | null {
  const typed = plain(query).split(' ').filter(Boolean);
  if (typed.length === 0) return null;
  let changed = false;
  const fixed = typed.map((word) => {
    if (texts.some((t) => wordScore(word, t) >= 2)) return word;
    const said = sound(word);
    const slips = Math.max(1, slipsFor(word));
    let best: { w: string; d: number; n: number } | null = null;
    const seen = new Map<string, number>();
    for (const t of texts) for (const w of t.words) seen.set(w, (seen.get(w) ?? 0) + 1);
    for (const [w, n] of seen) {
      if (w.length < 3) continue;
      const d = sound(w) === said ? 0 : distance(said, sound(w), slips);
      if (d > slips) continue;
      if (!best || d < best.d || (d === best.d && n > best.n)) best = { w, d, n };
    }
    if (!best) return word;
    changed = true;
    return best.w;
  });
  return changed ? fixed.join(' ') : null;
}

/**
 * Step 3b — a counted search word finds the text as typed (whole, start or inside, words together
 * or apart), without the sound and slip allowances: cheap enough to try every popular word
 * against every product each minute.
 */
export function strictlyFound(term: string, text: Searchable): boolean {
  const words = term.split(' ').filter(Boolean);
  return words.length > 0 && words.every((w) => text.joined.includes(w));
}
