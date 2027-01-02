import type { ListFilter, ListSearchDefinition, OldName } from './list-search';
import { PRODUCT_SEARCH } from './product-search';

/**
 * SSD-SRC-001 §7.2 — the other screens of products: Stock, Etiquetas y QR, Ofertas and Precios.
 * Each one puts its own filters first; the rest are the ones of Productos, with the same names, so
 * they go from one tab to the next (BR-SRC-008).
 */

const SHARED: readonly ListFilter[] = [
  { key: 'stock', label: 'Stock' },
  ...PRODUCT_SEARCH.filters.filter((f) => !['stock', 'foto', 'codigo', 'iva'].includes(f.key)),
];

/** What goes along when changing tab: the common filters, never the own ones of a screen. */
const CARRIED = ['q', ...SHARED.map((f) => f.key), ...PRODUCT_SEARCH.ranges.flatMap((r) => [r.min, r.max])];

const PRODUCT_TABS = [
  '/panel/mercaderia',
  '/panel/inventario',
  '/panel/inventario/exportar',
  '/panel/inventario/etiquetas',
  '/panel/mercaderia/ofertas',
  '/panel/mercaderia/precios',
  '/panel/mercaderia/fotos',
];

/** The address of a tab, with the filters both screens have. */
export function tabHref(to: string, here: { pathname: string; search: string }): string {
  const from = here.pathname.replace(/\/+$/, '');
  if (to === from || !PRODUCT_TABS.includes(to) || !PRODUCT_TABS.includes(from)) return to;
  const params = new URLSearchParams(here.search);
  const next = new URLSearchParams();
  for (const key of CARRIED) for (const value of params.getAll(key)) if (value.trim()) next.append(key, value);
  const query = next.toString();
  return query ? `${to}?${query}` : to;
}

const base = {
  placeholder: PRODUCT_SEARCH.placeholder,
  noun: PRODUCT_SEARCH.noun,
  // These screens work with what is being sold: there is no «Situación» to choose.
  choices: PRODUCT_SEARCH.choices.filter((c) => c.key !== 'estado'),
  ranges: PRODUCT_SEARCH.ranges,
} satisfies Partial<ListSearchDefinition>;

const MOST_ALIKE = { value: 'relevancia', label: 'Más parecidos', onlyWithText: true };
const BY_NAME = { value: 'nombre', label: 'Nombre' };

export const STOCK_SEARCH: ListSearchDefinition = {
  ...base,
  quick: [
    { key: 'stock', value: 'sin', label: 'Sin stock' },
    { key: 'stock', value: 'bajo', label: 'Bajo mínimo' },
    { key: 'vencimiento', value: 'pronto', label: 'Vence pronto' },
    { key: 'vencimiento', value: 'vencido', label: 'Ya venció' },
    { key: 'inventario', value: 'nunca', label: 'Nunca contado' },
  ],
  buttons: ['categoria', 'subcategoria', 'marca', 'proveedor'],
  filters: [SHARED[0], { key: 'vencimiento', label: 'Vencimiento' }, { key: 'inventario', label: 'Último inventario' }, ...SHARED.slice(1)],
  orders: [MOST_ALIKE, BY_NAME, { value: 'stock', label: 'Menos stock' }, { value: 'vencimiento', label: 'Vence primero' }],
};

export const LABEL_SEARCH: ListSearchDefinition = {
  ...base,
  quick: [
    { key: 'qr', value: 'sin', label: 'Sin QR' },
    { key: 'codigo', value: 'sin', label: 'Sin código de barras' },
    { key: 'impresa', value: 'no', label: 'Nunca se imprimió' },
  ],
  buttons: ['categoria', 'subcategoria', 'marca', 'proveedor'],
  filters: [{ key: 'qr', label: 'QR de Wapsell' }, { key: 'codigo', label: 'Código de barras' }, { key: 'impresa', label: 'Etiqueta' }, ...SHARED],
  orders: [MOST_ALIKE, BY_NAME, { value: 'nuevos', label: 'Más nuevos' }],
};

export const OFFER_SEARCH: ListSearchDefinition = {
  ...base,
  quick: [
    { key: 'oferta', value: 'vigente', label: 'En oferta' },
    { key: 'oferta', value: 'programada', label: 'Oferta programada' },
    { key: 'oferta', value: 'sin', label: 'Sin oferta' },
  ],
  buttons: ['categoria', 'subcategoria', 'marca', 'proveedor'],
  filters: [{ key: 'oferta', label: 'Oferta' }, { key: 'tipo_oferta', label: 'Tipo de oferta' }, ...SHARED],
  orders: PRODUCT_SEARCH.orders.filter((o) => o.value !== 'stock'),
};

export const PRICE_SEARCH: ListSearchDefinition = {
  ...base,
  quick: [
    { key: 'costo', value: 'cambio', label: 'Cambió el costo' },
    { key: 'ganancia', value: 'perdida', label: 'Se vende a pérdida' },
    { key: 'ganancia', value: 'baja', label: 'Ganancia baja' },
    { key: 'costo', value: 'sin', label: 'Sin costo' },
  ],
  buttons: ['categoria', 'subcategoria', 'marca', 'proveedor'],
  filters: [{ key: 'ganancia', label: 'Ganancia' }, { key: 'costo', label: 'Costo' }, ...SHARED],
  orders: [
    MOST_ALIKE,
    BY_NAME,
    { value: 'ganancia', label: 'Menos ganancia' },
    { value: 'precio-asc', label: 'Precio: menor primero' },
    { value: 'precio-desc', label: 'Precio: mayor primero' },
  ],
};

/** BR-SRC-015: what these screens called their filters before. */
export const OLD_STOCK_NAMES: readonly OldName[] = [{ from: 'bajo', to: 'stock', values: { '1': ['stock', 'bajo'] } }];
export const OLD_LABEL_NAMES: readonly OldName[] = [
  { from: 'filtro', to: 'qr', values: { 'con-qr': ['qr', 'con'], 'sin-qr': ['qr', 'sin'], 'sin-codigo': ['codigo', 'sin'] } },
];
export const OLD_PRICE_NAMES: readonly OldName[] = [{ from: 'cat', to: 'categoria' }];

/** GET /inventario/stock/buscar. */
export interface FoundStock {
  productoId: string;
  nombre: string;
  codigoInterno: string;
  marca: string | null;
  unidadBase: string;
  stockTotal: number;
  /** OR-B4-049: held by confirmed orders that have not left the business. */
  reservado: number;
  disponible: number;
  stockMinimo: number;
  nivel: 'sin' | 'bajo' | 'con';
  /** The soonest one of its lots with units. */
  vencimiento: string | null;
}

/** GET /ofertas/productos. */
export interface OfferProduct {
  id: string;
  nombre: string;
  codigoInterno: string;
  marca: string | null;
  precio: number;
  publicado: boolean;
  ofertas: Array<{
    nombre: string;
    estado: 'vigente' | 'programada';
    tipo: 'PORCENTAJE' | 'PRECIO';
    descuentoPorcentaje: number | null;
    precioOferta: number | null;
  }>;
}

/** GET /catalogo/precios/productos. */
export interface PricedProduct {
  id: string;
  nombre: string;
  codigoInterno: string;
  marca: string | null;
  costo: number;
  precio: number;
  /** What it earns over the cost, in percent; null without a cost. */
  ganancia: number | null;
  precioARevisar: boolean;
}
