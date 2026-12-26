/**
 * Marketplace, step 2 (Owner, 2026-11-26) — what GET /explorar answers and the explorer's pure
 * helpers (filter by rubro and text, the store's cover photo).
 */

import type { BrandLogo, Palette } from './marca';

export type ExplorerStore = {
  nombre: string;
  slug: string;
  rubro: string | null;
  ciudad: string | null;
  provincia: string | null;
  descripcion: string | null;
  abiertoAhora: boolean | null;
  portada: { productoId: string; fotoId: string } | null;
  ofertas: number;
  /** Step 4: the confirmed place (rounded to the zone when the Owner chose so); null = not on the map. */
  ubicacion?: { lat: number; lng: number; zona: boolean } | null;
  /** OR-B4-064: how it delivers and what its customers said, only when the API says so. */
  entrega?: { envio: boolean; retiro: boolean };
  valoracion?: { promedio: number; opiniones: number } | null;
  /** Owner 2026-12-25: the store's brand, so its cards show its own logo. */
  marca?: { paleta: Palette; logo: BrandLogo | null };
};

export type ExplorerProduct = {
  productoId: string;
  nombre: string;
  marca: string | null;
  precio: string;
  precioSinDescuento: string | null;
  descuentoPorcentaje: number | null;
  foto: string | null;
  tienda: { nombre: string; slug: string };
};

export type Explorer = {
  negocios: ExplorerStore[];
  rubros: string[];
  carruseles: {
    ofertas: ExplorerProduct[];
    masVendidos: ExplorerProduct[];
    masPedidos: ExplorerStore[];
    nuevos: ExplorerStore[];
  };
  /** Step 3b — «Lo que más se busca»: words and products, never how many times. */
  tendencias?: { terminos: string[]; productos: ExplorerProduct[] };
};

export const EMPTY_EXPLORER: Explorer = {
  negocios: [],
  rubros: [],
  carruseles: { ofertas: [], masVendidos: [], masPedidos: [], nuevos: [] },
};

/** Lower case, no accents: «Almacén» and «almacen» are the same word. */
export const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** What a store's card says under its name: «Almacén · Rosario». */
export const storeLine = (s: Pick<ExplorerStore, 'rubro' | 'ciudad' | 'provincia'>) =>
  [s.rubro, s.ciudad ?? s.provincia].filter(Boolean).join(' · ') || 'Tienda en Wapsell';

/** Stores of a rubro whose name, rubro, place or description has every word typed. */
export function filterStores(stores: ExplorerStore[], options: { rubro?: string | null; q?: string }): ExplorerStore[] {
  const words = fold(options.q ?? '').split(/\s+/).filter(Boolean);
  return stores.filter((s) => {
    if (options.rubro && s.rubro !== options.rubro) return false;
    if (words.length === 0) return true;
    const text = fold([s.nombre, s.rubro, s.ciudad, s.provincia, s.descripcion].filter(Boolean).join(' '));
    return words.every((w) => text.includes(w));
  });
}

export const storeCover = (s: ExplorerStore) =>
  s.portada ? `/tienda/${s.slug}/foto/${encodeURIComponent(s.portada.productoId)}/${encodeURIComponent(s.portada.fotoId)}` : null;

export const productPhoto = (p: ExplorerProduct) =>
  p.foto ? `/tienda/${p.tienda.slug}/foto/${encodeURIComponent(p.productoId)}/${encodeURIComponent(p.foto)}` : null;

/** Marketplace, step 3 — what GET /explorar/buscar answers. */
export type ExplorerFound = ExplorerProduct & { abiertoAhora: boolean | null };

export type ExplorerSearchResult = {
  q: string;
  productos: ExplorerFound[];
  total: number;
  pagina: number;
  paginas: number;
  negocios: ExplorerStore[];
  facetas: {
    /** The categories of every store, joined by their name. */
    categorias: Array<{ nombre: string; cantidad: number }>;
    marcas: Array<{ nombre: string; cantidad: number }>;
    precio: { min: number; max: number } | null;
    rubros: string[];
  };
  /** «¿Quisiste decir…?» when a word was only found by sound or with a slip. */
  sugerencia: string | null;
};

export const EMPTY_SEARCH: ExplorerSearchResult = {
  q: '',
  productos: [],
  total: 0,
  pagina: 1,
  paginas: 1,
  negocios: [],
  facetas: { categorias: [], marcas: [], precio: null, rubros: [] },
  sugerencia: null,
};

/** While the customer types (GET /explorar/sugerencias). */
export type ExplorerSuggestions = {
  q: string;
  productos: Array<{ productoId: string; nombre: string; precio: string; tienda: { nombre: string; slug: string } }>;
  negocios: Array<{ nombre: string; slug: string; rubro: string | null }>;
  marcas: string[];
};

export const SEARCH_ORDERS = [
  ['relevancia', 'Más relevantes'],
  ['vendidos', 'Más vendidos'],
  ['buscados', 'Más buscados'],
  ['precio-asc', 'Menor precio'],
  ['precio-desc', 'Mayor precio'],
  ['nuevos', 'Más nuevos'],
] as const;

/** The filters the search page passes on to the API, and nothing else. */
export const SEARCH_KEYS = ['q', 'rubro', 'categoria', 'marca', 'min', 'max', 'oferta', 'abierto', 'orden', 'pagina'] as const;

export function searchParamsOf(url: URL): URLSearchParams {
  const out = new URLSearchParams();
  for (const key of SEARCH_KEYS) {
    for (const value of url.searchParams.getAll(key)) {
      const v = value.trim().slice(0, 100);
      if (v) out.append(key, v);
    }
  }
  return out;
}

/**
 * The link of the search with one thing changed: `null` removes it, an array sets every value.
 * Changing a filter goes back to page 1.
 */
export function searchHref(current: URLSearchParams, change: Record<string, string | string[] | null>): string {
  const next = new URLSearchParams(current);
  for (const [key, value] of Object.entries(change)) {
    next.delete(key);
    if (Array.isArray(value)) value.forEach((v) => next.append(key, v));
    else if (value !== null && value !== '') next.set(key, value);
  }
  if (!('pagina' in change)) next.delete('pagina');
  const text = next.toString();
  return text ? `/buscar?${text}` : '/buscar';
}

/** Step 3b — a buyer's ♥ product (GET /auth/comprador/favoritos). */
export type FavoriteProduct = Omit<ExplorerProduct, 'precio'> & { precio: string | null; disponible: boolean };

/** Where a visitor goes to sign in and come back to the same page. */
export const loginTo = (path: string) => `/es/auth/login?redirectTo=${encodeURIComponent(path)}`;

/** P02-03 — the result tabs: everything, only stores, only products, or only products on offer. */
export const RESULT_TABS = [
  ['todo', 'Todo'],
  ['tiendas', 'Tiendas'],
  ['productos', 'Productos'],
  ['ofertas', 'Ofertas'],
] as const;
export type ResultTab = (typeof RESULT_TABS)[number][0];

export function resultTabOf(raw: string | null): ResultTab {
  return RESULT_TABS.some(([key]) => key === raw) ? (raw as ResultTab) : 'todo';
}

/** What goes to the API for a tab: «Ofertas» is the product search with the offer filter on. */
export function apiParamsFor(params: URLSearchParams, tab: ResultTab): URLSearchParams {
  const out = new URLSearchParams(params);
  if (tab === 'ofertas') out.set('oferta', '1');
  return out;
}

/** The link to a tab, keeping the query and filters (and going back to page 1). */
export function tabHref(params: URLSearchParams, tab: ResultTab): string {
  const next = new URLSearchParams(params);
  next.delete('pagina');
  next.delete('tipo');
  if (tab === 'ofertas') next.delete('oferta');
  if (tab !== 'todo') next.set('tipo', tab);
  const s = next.toString();
  return s ? `/buscar?${s}` : '/buscar';
}

/** P02-04/P02-V09 — how many filters the customer chose (the «Ofertas» tab itself is not one). */
export function activeFilterCount(params: URLSearchParams): number {
  const tab = resultTabOf(params.get('tipo'));
  return (
    (params.get('rubro') ? 1 : 0) +
    (params.get('categoria') ? 1 : 0) +
    params.getAll('marca').length +
    (params.get('min') || params.get('max') ? 1 : 0) +
    (params.has('abierto') ? 1 : 0) +
    (params.has('oferta') && tab !== 'ofertas' ? 1 : 0)
  );
}

/**
 * Filters of the Excel v2 catalog (Catalogo_filtros_Tiendas) that Wapsell cannot apply yet: shown
 * disabled with «Próximamente», never pretending to filter.
 */
export const UPCOMING_FILTERS = [
  ['F04', 'Distancia máxima', ['1 km', '3 km', '5 km', '10 km']],
  ['F10', 'Tiempo de entrega', ['15 min', '30 min', '45 min', '60 min']],
  ['F12', 'Puntuación mínima', ['3+', '4+', '4,5+']],
  ['F09', 'Modalidad', ['Envío', 'Retiro', 'Programada']],
] as const;
