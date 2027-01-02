import {
  WITHOUT,
  amountOf,
  byText,
  chosenLists,
  finder,
  oneOf,
  pageOf,
  searchList,
  suggestions,
  typedText,
  type ListField,
} from '../search/list-search';
import { plain, wordMatcher, type Searchable } from '../search/search-text';
import { plainOf, textOf } from '../search/text-cache';
import type { ProductAttribute } from './product-attributes';

export { WITHOUT, type SearchOption } from '../search/list-search';

/**
 * SSD-SRC-001 — the search of the Business's own products: pure rules, no I/O. Every screen of
 * products uses it; each one (a «view») adds its own filters, orders and number cards.
 */

export const PRODUCTS_PAGE = 50;
/** The most products one bulk action takes (the same limit as PublishProductsDto). */
export const MAX_IDS = 500;

const DAY = 86_400_000;

/** The screens that list products. */
export const PRODUCT_VIEWS = ['productos', 'stock', 'etiquetas', 'ofertas', 'precios'] as const;
export type ProductView = (typeof PRODUCT_VIEWS)[number];

export const PRODUCT_ORDERS = [
  'relevancia',
  'nombre',
  'precio-asc',
  'precio-desc',
  'stock',
  'nuevos',
  'vencimiento',
  'ganancia',
] as const;
export type ProductOrder = (typeof PRODUCT_ORDERS)[number];

export const STATUSES = ['activos', 'inactivos', 'todos', 'por-revisar'] as const;
export type ProductStatus = (typeof STATUSES)[number];

/** The filters every screen of products has. */
const COMMON_FILTERS = [
  'categoria',
  'subcategoria',
  'tipo',
  'subtipo',
  'marca',
  'proveedor',
  'atributo',
  'unidad',
  'tienda',
  'stock',
] as const;
export type ListFilter =
  | (typeof COMMON_FILTERS)[number]
  | 'foto'
  | 'codigo'
  | 'iva'
  | 'vencimiento'
  | 'inventario'
  | 'qr'
  | 'impresa'
  | 'oferta'
  | 'tipo_oferta'
  | 'ganancia'
  | 'costo';

export const VIEW_FILTERS: Record<ProductView, readonly ListFilter[]> = {
  productos: [...COMMON_FILTERS, 'foto', 'codigo', 'iva'],
  stock: [...COMMON_FILTERS, 'vencimiento', 'inventario'],
  etiquetas: [...COMMON_FILTERS, 'qr', 'codigo', 'impresa'],
  ofertas: [...COMMON_FILTERS, 'oferta', 'tipo_oferta'],
  precios: [...COMMON_FILTERS, 'ganancia', 'costo'],
};

/** Under this markup over the cost, in percent, «Precios» points the product out. */
export const LOW_MARKUP = 10;

export const PERIOD_DAYS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90 };

export type ProductSearchParams = {
  q: string;
  lists: Partial<Record<ListFilter, string[]>>;
  estado: ProductStatus;
  /** Only the ones that entered with another cost and nobody reviewed (D10). */
  precioARevisar: boolean;
  precioMin: number | null;
  precioMax: number | null;
  alta: string | null;
  modificado: string | null;
  orden: ProductOrder;
  pagina: number;
};

export type OfferInView = {
  nombre: string;
  estado: 'vigente' | 'programada' | 'terminada';
  tipo: 'PORCENTAJE' | 'PRECIO';
  descuentoPorcentaje: number | null;
  precioOferta: number | null;
};

/** What only some screens need; each view reads its own part (product-search.service.ts). */
export type ProductViewData = {
  /** Stock: the expiry of each lot with units, and its last approved inventory. */
  vencimientos?: number[];
  contado?: number | null;
  /** Labels. */
  conQr?: boolean;
  impresa?: boolean;
  /** Offers: the ones that take this product, by itself or by its category. */
  ofertas?: OfferInView[];
  /** Prices: the last cost, only for who may see it. */
  costo?: number;
};

export type ProductSearchRow = ProductViewData & {
  id: string;
  nombre: string;
  codigoInterno: string;
  /** Barcodes, the ones of its presentations and its Wapsell QR. */
  codigos: string[];
  marca: string | null;
  familiaId: string;
  subfamiliaId: string;
  tipoId: string;
  subtipoId: string;
  unidadBase: string;
  precio: number;
  activo: boolean;
  publicado: boolean;
  destacado: boolean;
  suspendido: boolean;
  porRevisar: boolean;
  precioARevisar: boolean;
  tieneCodigoBarras: boolean;
  /** D-CAT-01: the IVA rate, and whether a person chose or confirmed it. */
  alicuotaIva: string;
  ivaRevisado: boolean;
  fotos: number;
  /** What can be sold: the lots minus what confirmed orders hold (OR-B4-049). */
  disponible: number;
  stockMinimo: number;
  atributos: ProductAttribute[];
  proveedores: string[];
  codigosProveedor: string[];
  creado: number;
  modificado: number;
};

/** The names of what a product points to, by id. */
export type ProductSearchNames = {
  categoria: Map<string, string>;
  subcategoria: Map<string, string>;
  tipo: Map<string, string>;
  subtipo: Map<string, string>;
  proveedor: Map<string, string>;
};

/** What the rules need to know besides the rows. */
export type ProductSearchContext = {
  view?: ProductView;
  now?: number;
  /** How many days ahead «vence pronto» looks (D-INV-06: each Business sets it). */
  noticeDays?: number;
};

const UNIT_LABELS: Record<string, string> = {
  UNIDAD: 'Unidad',
  KILOGRAMO: 'Kilogramo',
  LITRO: 'Litro',
  METRO: 'Metro',
  PACK: 'Pack',
  CAJA: 'Caja',
};

/** Filters with a fixed list of options, in the order they are read. */
const FIXED: Partial<Record<ListFilter, ReadonlyArray<readonly [string, string]>>> = {
  tienda: [
    ['publicados', 'En la tienda'],
    ['sin-publicar', 'Sin publicar'],
    ['destacados', 'Destacados'],
    ['falta-foto', 'Publicados sin foto'],
    ['suspendidos', 'Suspendidos por Wapsell'],
  ],
  stock: [
    ['sin', 'Sin stock'],
    ['bajo', 'Bajo mínimo'],
    ['con', 'Con stock'],
  ],
  foto: [
    ['con', 'Con foto'],
    ['sin', 'Sin foto'],
  ],
  codigo: [
    ['con', 'Con código de barras'],
    ['sin', 'Sin código de barras'],
  ],
  iva: [
    ['sin-revisar', 'Sin revisar'],
    ['IVA_21', '21 %'],
    ['IVA_10_5', '10,5 %'],
    ['IVA_27', '27 %'],
    ['IVA_5', '5 %'],
    ['IVA_2_5', '2,5 %'],
    ['IVA_0', '0 %'],
    ['EXENTO', 'Exento'],
    ['NO_GRAVADO', 'No gravado'],
  ],
  vencimiento: [
    ['vencido', 'Ya venció'],
    ['pronto', 'Vence pronto'],
    ['despues', 'Vence más adelante'],
    ['sin-fecha', 'Sin fecha'],
  ],
  inventario: [
    ['30d', 'En los últimos 30 días'],
    ['antes', 'Hace más de 30 días'],
    ['nunca', 'Nunca'],
  ],
  qr: [
    ['con', 'Con QR de Wapsell'],
    ['sin', 'Sin QR de Wapsell'],
  ],
  impresa: [
    ['si', 'Etiqueta ya pedida'],
    ['no', 'Nunca se imprimió'],
  ],
  oferta: [
    ['vigente', 'En oferta'],
    ['programada', 'Oferta programada'],
    ['terminada', 'Tuvo una oferta'],
    ['sin', 'Sin oferta'],
  ],
  tipo_oferta: [
    ['PORCENTAJE', 'Porcentaje de descuento'],
    ['PRECIO', 'Precio de oferta'],
  ],
  ganancia: [
    ['perdida', 'Se vende a pérdida'],
    ['baja', `Menos de ${LOW_MARKUP} %`],
    ['media', `De ${LOW_MARKUP} a 30 %`],
    ['alta', 'Más de 30 %'],
  ],
  costo: [
    ['cambio', 'Cambió el costo'],
    ['sin', 'Sin costo cargado'],
  ],
};

const WITHOUT_LABEL: Partial<Record<ListFilter, string>> = {
  marca: 'Sin marca',
  proveedor: 'Sin proveedor',
};

/** Reads the query string. What it does not know, or has a wrong value, is left out. */
export function productSearchParams(
  query: Record<string, unknown>,
  view: ProductView = 'productos',
): ProductSearchParams {
  const estado = oneOf(query.estado) as ProductStatus;
  const orden = oneOf(query.orden) as ProductOrder;
  const q = typedText(query.q);
  const period = (value: unknown) => {
    const text = oneOf(value);
    return Object.prototype.hasOwnProperty.call(PERIOD_DAYS, text) ? text : null;
  };
  return {
    q,
    lists: chosenLists(
      query,
      VIEW_FILTERS[view].map((key) => ({ key, fixed: FIXED[key] })),
    ),
    // Only Productos lists what is not active: the rest works with what is being sold.
    estado: view === 'productos' && STATUSES.includes(estado) ? estado : 'activos',
    precioARevisar: oneOf(query.precio) === 'revisar',
    precioMin: amountOf(query.precio_min),
    precioMax: amountOf(query.precio_max),
    alta: period(query.alta),
    modificado: period(query.modificado),
    orden: PRODUCT_ORDERS.includes(orden) ? orden : q ? 'relevancia' : 'nombre',
    pagina: pageOf(query.pagina),
  };
}

/** «Bajo mínimo» keeps the rule of the stock alerts (INV-AL-01); what is at zero is «Sin stock». */
export function stockLevel(row: Pick<ProductSearchRow, 'disponible' | 'stockMinimo'>) {
  if (row.disponible <= 0) return 'sin';
  return row.stockMinimo > 0 && row.disponible <= row.stockMinimo ? 'bajo' : 'con';
}

function storeValues(row: ProductSearchRow): string[] {
  const values = [row.publicado ? 'publicados' : 'sin-publicar'];
  if (row.destacado) values.push('destacados');
  if (row.suspendido) values.push('suspendidos');
  if (row.activo && row.publicado && !row.suspendido && row.fotos === 0) values.push('falta-foto');
  return values;
}

/** «Vence pronto» is from now to the days of notice. */
export function expiryOf(date: number, now: number, noticeDays: number) {
  // Dates are whole days kept at midnight UTC: today's still counts as soon, not as expired.
  if (date < Math.floor(now / DAY) * DAY) return 'vencido';
  return date <= now + noticeDays * DAY ? 'pronto' : 'despues';
}

/** A product can have lots of each kind. */
function expiryValues(row: ProductSearchRow, now: number, noticeDays: number): string[] {
  const dates = row.vencimientos ?? [];
  if (dates.length === 0) return ['sin-fecha'];
  return [...new Set(dates.map((date) => expiryOf(date, now, noticeDays)))];
}

function countedValue(row: ProductSearchRow, now: number): string {
  if (!row.contado) return 'nunca';
  return now - row.contado <= 30 * DAY ? '30d' : 'antes';
}

function offerValues(row: ProductSearchRow): string[] {
  const states = [...new Set((row.ofertas ?? []).map((o) => o.estado))];
  return states.some((s) => s !== 'terminada') ? states : [...states, 'sin'];
}

/** What is earned over the cost, in percent; null without a cost or a price. */
export function markupOf(row: Pick<ProductSearchRow, 'precio' | 'costo'>): number | null {
  if (!row.costo || row.costo <= 0) return null;
  return ((row.precio - row.costo) / row.costo) * 100;
}

function markupValues(row: ProductSearchRow): string[] {
  const markup = markupOf(row);
  if (markup === null) return [];
  if (markup < 0) return ['perdida', 'baja'];
  if (markup < LOW_MARKUP) return ['baja'];
  return [markup <= 30 ? 'media' : 'alta'];
}

/** «envase:lata»: a feature as the `atributo` filter takes it. */
export const attributeValue = (a: ProductAttribute) => `${plainOf(a.nombre)}:${plainOf(a.valor)}`;

/** The values of a product in a filter; «sin-dato» when it can be missing and it is. */
function valuesOf(row: ProductSearchRow, key: ListFilter, now: number, noticeDays: number) {
  switch (key) {
    case 'categoria':
      return [row.familiaId];
    case 'subcategoria':
      return [row.subfamiliaId];
    case 'tipo':
      return [row.tipoId];
    case 'subtipo':
      return [row.subtipoId];
    case 'marca':
      return [(row.marca && plainOf(row.marca)) || WITHOUT];
    case 'proveedor':
      return row.proveedores.length ? row.proveedores : [WITHOUT];
    case 'atributo':
      return row.atributos.map(attributeValue);
    case 'unidad':
      return [row.unidadBase];
    case 'tienda':
      return storeValues(row);
    case 'stock':
      return [stockLevel(row)];
    case 'foto':
      return [row.fotos > 0 ? 'con' : 'sin'];
    case 'codigo':
      return [row.tieneCodigoBarras ? 'con' : 'sin'];
    case 'iva':
      return row.ivaRevisado ? [row.alicuotaIva] : [row.alicuotaIva, 'sin-revisar'];
    case 'vencimiento':
      return expiryValues(row, now, noticeDays);
    case 'inventario':
      return [countedValue(row, now)];
    case 'qr':
      return [row.conQr ? 'con' : 'sin'];
    case 'impresa':
      return [row.impresa ? 'si' : 'no'];
    case 'oferta':
      return offerValues(row);
    case 'tipo_oferta':
      return [
        ...new Set((row.ofertas ?? []).filter((o) => o.estado !== 'terminada').map((o) => o.tipo)),
      ];
    case 'ganancia':
      return markupValues(row);
    case 'costo':
      return [
        ...(row.precioARevisar ? ['cambio'] : []),
        ...(row.costo !== undefined && row.costo <= 0 ? ['sin'] : []),
      ];
  }
}

/** What the typed text is looked for in. */
export type SearchedTexts = Pick<
  ProductSearchRow,
  | 'nombre'
  | 'marca'
  | 'codigoInterno'
  | 'codigos'
  | 'codigosProveedor'
  | 'familiaId'
  | 'subfamiliaId'
  | 'tipoId'
  | 'subtipoId'
  | 'atributos'
  | 'proveedores'
>;

/** The score of a whole code. */
const EXACT_CODE = 1_000_000;

export const codeOf = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The texts of a product ready to be compared: the same for every search until it changes. */
export type ReadyTexts = { codes: string[]; name: Searchable; others: Searchable[] };

export const readyTexts = (row: SearchedTexts, names: ProductSearchNames): ReadyTexts => ({
  codes: [row.codigoInterno, ...row.codigos, ...row.codigosProveedor].map(codeOf),
  name: textOf(row.nombre),
  others: [
    row.marca,
    names.categoria.get(row.familiaId),
    names.subcategoria.get(row.subfamiliaId),
    names.tipo.get(row.tipoId),
    names.subtipo.get(row.subtipoId),
    ...row.atributos.map((a) => a.valor),
    ...row.proveedores.map((id) => names.proveedor.get(id)),
    row.codigoInterno,
  ].flatMap((text) => (text ? [textOf(text)] : [])),
});

export function textScorer(q: string, names: ProductSearchNames) {
  const score = readyScorer(q);
  return (row: SearchedTexts): number => score(readyTexts(row, names));
}

/** How well the typed text finds a product: 0 not found; an exact code always goes first. */
export function readyScorer(q: string): (texts: ReadyTexts) => number {
  const typed = plain(q).split(' ').filter(Boolean);
  const code = codeOf(q);
  if (typed.length === 0) return () => 1;
  // The same brand, category or supplier repeats in many products: each is scored once per word.
  const find = typed.map(finder);
  const scored = typed.map(() => new Map<Searchable, number>());
  const scoreOnce = (i: number, text: Searchable) => {
    let score = scored[i].get(text);
    if (score === undefined) scored[i].set(text, (score = find[i](text, false)));
    return score;
  };
  const matchTogether = typed.length > 1 && !/\d/.test(code) ? wordMatcher(typed.join('')) : null;
  return ({ codes, name, others }) => {
    if (code.length >= 3 && codes.includes(code)) return EXACT_CODE;
    if (code.length >= 4 && /\d/.test(code) && codes.some((c) => c.startsWith(code))) {
      return 100_000;
    }
    let total = 0;
    let inName = 0;
    for (let i = 0; i < typed.length; i += 1) {
      const here = find[i](name, true);
      let best = here;
      for (const text of others) {
        if (best === 4) break;
        best = Math.max(best, scoreOnce(i, text));
      }
      if (best === 0) {
        const joined = matchTogether?.(name) ?? 0;
        return joined > 0 ? 100 + joined * typed.length : 0;
      }
      if (here >= 1) inName += 1;
      total += best;
    }
    // Found in its name goes before found only by its category or supplier.
    return (inName === typed.length ? 100 : 0) + total;
  };
}

type Found = { row: ProductSearchRow; score: number };

/** The soonest date of its lots; without one it goes last. */
const firstExpiry = (row: ProductSearchRow) =>
  (row.vencimientos ?? []).reduce((min, date) => Math.min(min, date), Number.MAX_SAFE_INTEGER);

const ORDER: Record<ProductOrder, (a: Found, b: Found) => number> = {
  relevancia: (a, b) => b.score - a.score,
  nombre: () => 0,
  'precio-asc': (a, b) => a.row.precio - b.row.precio,
  'precio-desc': (a, b) => b.row.precio - a.row.precio,
  stock: (a, b) => a.row.disponible - b.row.disponible,
  nuevos: (a, b) => b.row.creado - a.row.creado,
  vencimiento: (a, b) => firstExpiry(a.row) - firstExpiry(b.row),
  ganancia: (a, b) =>
    (markupOf(a.row) ?? Number.MAX_SAFE_INTEGER) - (markupOf(b.row) ?? Number.MAX_SAFE_INTEGER),
};

/** Labels of the options, taken from the products themselves for brands and attributes. */
function labelOf(key: ListFilter, value: string, row: ProductSearchRow, names: ProductSearchNames) {
  if (value === WITHOUT) return WITHOUT_LABEL[key] ?? 'Sin dato';
  switch (key) {
    case 'categoria':
    case 'subcategoria':
    case 'tipo':
    case 'subtipo':
    case 'proveedor':
      return names[key].get(value) ?? '';
    case 'marca':
      return row.marca?.trim() ?? value;
    case 'atributo': {
      const found = row.atributos.find((a) => attributeValue(a) === value);
      return found ? `${found.nombre}: ${found.valor}` : value;
    }
    case 'unidad':
      return UNIT_LABELS[value] ?? value;
    default:
      return value;
  }
}

function priceOk(row: ProductSearchRow, params: ProductSearchParams) {
  return (
    (params.precioMin === null || row.precio >= params.precioMin) &&
    (params.precioMax === null || row.precio <= params.precioMax)
  );
}

function statusOk(row: ProductSearchRow, estado: ProductStatus) {
  if (estado === 'todos') return true;
  if (estado === 'inactivos') return !row.activo;
  return row.activo && (estado === 'activos' || row.porRevisar);
}

/** The totals of the Business, whatever the filters (the cards on top of the list). */
export function productCards(rows: ProductSearchRow[]) {
  const active = rows.filter((r) => r.activo);
  const count = (is: (r: ProductSearchRow) => boolean) => active.filter(is).length;
  return {
    activos: active.length,
    enTienda: count((r) => r.publicado),
    sinPublicar: count((r) => !r.publicado),
    sinFoto: count((r) => r.fotos === 0),
    faltaFoto: count((r) => storeValues(r).includes('falta-foto')),
    precioARevisar: count((r) => r.precioARevisar),
    ivaSinRevisar: count((r) => !r.ivaRevisado),
  };
}

/** The filters whose numbers are cards on each screen, as «filtro:valor». */
const VIEW_CARDS: Record<ProductView, ReadonlyArray<readonly [ListFilter, string]>> = {
  productos: [],
  stock: [
    ['stock', 'sin'],
    ['stock', 'bajo'],
    ['vencimiento', 'vencido'],
    ['vencimiento', 'pronto'],
  ],
  etiquetas: [
    ['qr', 'con'],
    ['qr', 'sin'],
    ['codigo', 'sin'],
  ],
  ofertas: [
    ['oferta', 'vigente'],
    ['oferta', 'programada'],
    ['oferta', 'sin'],
    ['tienda', 'publicados'],
  ],
  precios: [
    ['costo', 'cambio'],
    ['ganancia', 'baja'],
    ['tienda', 'publicados'],
  ],
};

/** «{"stock:sin": 4}»: the cards of a screen, over every active product (BR-SRC: never filtered). */
function viewCards(
  rows: ProductSearchRow[],
  { view, now, noticeDays }: Required<ProductSearchContext>,
) {
  const active = rows.filter((r) => r.activo);
  return {
    activos: active.length,
    ...Object.fromEntries(
      VIEW_CARDS[view].map(([key, value]) => [
        `${key}:${value}`,
        active.filter((r) => valuesOf(r, key, now, noticeDays).includes(value)).length,
      ]),
    ),
  } as Record<string, number>;
}

const SUGGESTED: readonly ListFilter[] = ['marca', 'categoria', 'subcategoria', 'proveedor'];

export function searchProducts(
  rows: ProductSearchRow[],
  names: ProductSearchNames,
  params: ProductSearchParams,
  context: ProductSearchContext = {},
) {
  const { view = 'productos', now = Date.now(), noticeDays = 7 } = context;
  const since = (period: string | null) =>
    period === null ? -Infinity : now - PERIOD_DAYS[period] * DAY;
  const createdSince = since(params.alta);
  const changedSince = since(params.modificado);
  const fields = VIEW_FILTERS[view].map((key): ListField<ProductSearchRow, ListFilter> => ({
    key,
    fixed: FIXED[key],
    values: (row) => valuesOf(row, key, now, noticeDays),
    label: (value, row) => labelOf(key, value, row, names),
  }));
  const found = searchList<ProductSearchRow, ListFilter>({
    rows,
    fields,
    chosen: params.lists,
    keep: (row) =>
      statusOk(row, params.estado) &&
      (!params.precioARevisar || (row.activo && row.precioARevisar)) &&
      priceOk(row, params) &&
      row.creado >= createdSince &&
      row.modificado >= changedSince,
    score: textScorer(params.q, names),
    compare: (a, b) => ORDER[params.orden](a, b) || byText(a.row.nombre, b.row.nombre),
    page: params.pagina,
    pageSize: PRODUCTS_PAGE,
  });
  return {
    ids: found.ordered.map((r) => r.id),
    pageIds: found.rows.map((r) => r.id),
    total: found.total,
    pagina: found.pagina,
    paginas: found.paginas,
    porPagina: found.porPagina,
    tarjetas: productCards(rows),
    tarjetasVista: viewCards(rows, { view, now, noticeDays }),
    opciones: found.opciones,
    sugerencias: params.q ? suggestions(params.q, found.opciones, SUGGESTED) : [],
  };
}
