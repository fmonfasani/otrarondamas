import {
  plain,
  searchable,
  slipsFor,
  sound,
  wordMatcher,
  type Searchable,
} from '../search/search-text';
import type { ProductAttribute } from './product-attributes';

/**
 * SSD-SRC-001 stage 1 — the search of the Business's own products: pure rules, no I/O.
 *
 * Every filter applies before the page is cut (BR-SRC-001), so the total, the cards and the
 * number beside each option always come from the same products.
 */

export const PRODUCTS_PAGE = 50;
/** The most products one bulk action takes (the same limit as PublishProductsDto). */
export const MAX_IDS = 500;
/** The most options a filter lists; the most used ones stay. */
export const MAX_OPTIONS = 200;
/** The option for a product without that value. Codes and brands never contain this text. */
export const WITHOUT = 'sin-dato';

export const PRODUCT_ORDERS = [
  'relevancia',
  'nombre',
  'precio-asc',
  'precio-desc',
  'stock',
  'nuevos',
] as const;
export type ProductOrder = (typeof PRODUCT_ORDERS)[number];

export const STATUSES = ['activos', 'inactivos', 'todos', 'por-revisar'] as const;
export type ProductStatus = (typeof STATUSES)[number];

/** The filters that take several values. */
export const LIST_FILTERS = [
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
  'foto',
  'codigo',
  'iva',
] as const;
export type ListFilter = (typeof LIST_FILTERS)[number];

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

export type ProductSearchRow = {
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

export type SearchOption = { valor: string; etiqueta: string; cantidad: number };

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
};

const WITHOUT_LABEL: Partial<Record<ListFilter, string>> = {
  marca: 'Sin marca',
  proveedor: 'Sin proveedor',
};

const listOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (v): v is string => typeof v === 'string' && v.trim() !== '',
  );
const oneOf = (value: unknown): string => listOf(value)[0]?.trim() ?? '';

function amountOf(value: unknown): number | null {
  const text = oneOf(value);
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Reads the query string. What it does not know, or has a wrong value, is left out. */
export function productSearchParams(query: Record<string, unknown>): ProductSearchParams {
  const lists: ProductSearchParams['lists'] = {};
  for (const key of LIST_FILTERS) {
    const known = FIXED[key]?.map(([value]) => value);
    const values = [...new Set(listOf(query[key]))]
      .filter((v) => !known || known.includes(v))
      .slice(0, 50);
    if (values.length) lists[key] = values;
  }
  const estado = oneOf(query.estado) as ProductStatus;
  const orden = oneOf(query.orden) as ProductOrder;
  const q = oneOf(query.q).slice(0, 100);
  const period = (value: unknown) => {
    const text = oneOf(value);
    return Object.prototype.hasOwnProperty.call(PERIOD_DAYS, text) ? text : null;
  };
  return {
    q,
    lists,
    estado: STATUSES.includes(estado) ? estado : 'activos',
    precioARevisar: oneOf(query.precio) === 'revisar',
    precioMin: amountOf(query.precio_min),
    precioMax: amountOf(query.precio_max),
    alta: period(query.alta),
    modificado: period(query.modificado),
    orden: PRODUCT_ORDERS.includes(orden) ? orden : q ? 'relevancia' : 'nombre',
    pagina: Math.max(1, Math.trunc(Number(oneOf(query.pagina))) || 1),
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

/** «envase:lata»: a feature as the `atributo` filter takes it. */
export const attributeValue = (a: ProductAttribute) => `${plainOf(a.nombre)}:${plainOf(a.valor)}`;

/** The values of a product in a filter; «sin-dato» when it can be missing and it is. */
export function valuesOf(row: ProductSearchRow, key: ListFilter): string[] {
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
  }
}

const codeOf = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

const MAX_PREPARED = 20_000;
const prepared = new Map<string, Searchable>();

/**
 * Prepares each text once and keeps it for the next search: preparing thousands of names takes
 * longer than searching them. It only holds the texts themselves, never whose they are.
 */
function textOf(text: string): Searchable {
  let ready = prepared.get(text);
  if (!ready) {
    if (prepared.size >= MAX_PREPARED) prepared.clear();
    prepared.set(text, (ready = searchable(text)));
  }
  return ready;
}
const plainOf = (text: string) => textOf(text).words.join(' ');

/** Finds one typed word in many texts. Numbers have no slips: «108» is not «109» (BR-SRC-006). */
function finder(word: string): (text: Searchable, main: boolean) => number {
  if (/\d/.test(word)) {
    return (text) => {
      if (text.words.includes(word)) return 4;
      return text.words.some((w) => w.startsWith(word)) ? 3 : 0;
    };
  }
  const match = wordMatcher(word);
  return (text, main) => {
    // Outside the name, two letters inside another word say nothing.
    if (!main && word.length < 3) return text.words.some((w) => w.startsWith(word)) ? 3 : 0;
    return match(text);
  };
}

/** How well the typed text finds a product: 0 not found; an exact code always goes first. */
export function textScorer(q: string, names: ProductSearchNames) {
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
  return (row: ProductSearchRow): number => {
    const codes = [row.codigoInterno, ...row.codigos, ...row.codigosProveedor].map(codeOf);
    if (code.length >= 3 && codes.includes(code)) return 1_000_000;
    if (code.length >= 4 && /\d/.test(code) && codes.some((c) => c.startsWith(code))) {
      return 100_000;
    }
    const name = textOf(row.nombre);
    const others = [
      row.marca,
      names.categoria.get(row.familiaId),
      names.subcategoria.get(row.subfamiliaId),
      names.tipo.get(row.tipoId),
      names.subtipo.get(row.subtipoId),
      ...row.atributos.map((a) => a.valor),
      ...row.proveedores.map((id) => names.proveedor.get(id)),
      row.codigoInterno,
    ].flatMap((text) => (text ? [textOf(text)] : []));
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

// One collator for all: `localeCompare` with options builds a new one in every comparison.
const byText = new Intl.Collator('es', { numeric: true }).compare;
const compareNames = (a: ProductSearchRow, b: ProductSearchRow) => byText(a.nombre, b.nombre);

function sorted(found: Array<{ row: ProductSearchRow; score: number }>, orden: ProductOrder) {
  type Found = (typeof found)[number];
  const compare: Record<ProductOrder, (a: Found, b: Found) => number> = {
    relevancia: (a, b) => b.score - a.score,
    nombre: () => 0,
    'precio-asc': (a, b) => a.row.precio - b.row.precio,
    'precio-desc': (a, b) => b.row.precio - a.row.precio,
    stock: (a, b) => a.row.disponible - b.row.disponible,
    nuevos: (a, b) => b.row.creado - a.row.creado,
  };
  return [...found]
    .sort((a, b) => compare[orden](a, b) || compareNames(a.row, b.row))
    .map((f) => f.row);
}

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
      return FIXED[key]?.find(([v]) => v === value)?.[1] ?? value;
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

export function searchProducts(
  rows: ProductSearchRow[],
  names: ProductSearchNames,
  params: ProductSearchParams,
  now = Date.now(),
) {
  const score = textScorer(params.q, names);
  const chosen = LIST_FILTERS.flatMap((key) => {
    const values = params.lists[key];
    return values ? [{ key, values: new Set(values) }] : [];
  });
  const since = (period: string | null) =>
    period === null ? -Infinity : now - PERIOD_DAYS[period] * 86_400_000;
  const createdSince = since(params.alta);
  const changedSince = since(params.modificado);

  const options = new Map<ListFilter, Map<string, SearchOption>>(
    LIST_FILTERS.map((key) => [
      key,
      new Map(
        (FIXED[key] ?? []).map(([valor, etiqueta]) => [valor, { valor, etiqueta, cantidad: 0 }]),
      ),
    ]),
  );
  const found: Array<{ row: ProductSearchRow; score: number }> = [];

  for (const row of rows) {
    const values = new Map(LIST_FILTERS.map((key) => [key, valuesOf(row, key)]));
    const base =
      statusOk(row, params.estado) &&
      (!params.precioARevisar || (row.activo && row.precioARevisar)) &&
      priceOk(row, params) &&
      row.creado >= createdSince &&
      row.modificado >= changedSince;
    const missed = chosen.filter(
      ({ key, values: wanted }) => !values.get(key)!.some((v) => wanted.has(v)),
    );
    const points = base && missed.length <= 1 ? score(row) : 0;
    for (const key of LIST_FILTERS) {
      // An option counts what would stay by choosing it with the other filters on (BR-SRC-003).
      const counts = points > 0 && (missed.length === 0 || missed[0].key === key);
      const known = options.get(key)!;
      for (const valor of values.get(key)!) {
        let option = known.get(valor);
        if (!option) {
          option = { valor, etiqueta: labelOf(key, valor, row, names), cantidad: 0 };
          known.set(valor, option);
        }
        if (counts) option.cantidad += 1;
      }
    }
    if (points > 0 && missed.length === 0) found.push({ row, score: points });
  }

  const ordered = sorted(found, params.orden);
  const paginas = Math.max(1, Math.ceil(ordered.length / PRODUCTS_PAGE));
  const pagina = Math.min(params.pagina, paginas);
  const opciones = Object.fromEntries(
    LIST_FILTERS.map((key) => [
      key,
      optionList(key, [...options.get(key)!.values()], params.lists[key] ?? []),
    ]),
  ) as Record<ListFilter, SearchOption[]>;
  return {
    ids: ordered.map((r) => r.id),
    pageIds: ordered.slice((pagina - 1) * PRODUCTS_PAGE, pagina * PRODUCTS_PAGE).map((r) => r.id),
    total: ordered.length,
    pagina,
    paginas,
    porPagina: PRODUCTS_PAGE,
    tarjetas: productCards(rows),
    opciones,
    sugerencias: params.q ? suggestions(params.q, opciones) : [],
  };
}

/** Fixed lists keep their order; the rest go by name, with what gives nothing at the end. */
function optionList(key: ListFilter, all: SearchOption[], selected: string[]): SearchOption[] {
  if (FIXED[key]) return all;
  const kept =
    all.length <= MAX_OPTIONS
      ? all
      : [...all]
          .sort(
            (a, b) =>
              Number(selected.includes(b.valor)) - Number(selected.includes(a.valor)) ||
              b.cantidad - a.cantidad,
          )
          .slice(0, MAX_OPTIONS);
  return kept
    .filter((o) => o.etiqueta)
    .sort(
      (a, b) =>
        Number(b.cantidad > 0) - Number(a.cantidad > 0) ||
        Number(a.valor === WITHOUT) - Number(b.valor === WITHOUT) ||
        byText(a.etiqueta, b.etiqueta),
    );
}

const SUGGESTED: readonly ListFilter[] = ['marca', 'categoria', 'subcategoria', 'proveedor'];

/** «Coca-Cola · Marca»: the filters whose name is what the person is typing. */
export function suggestions(q: string, opciones: Record<ListFilter, SearchOption[]>) {
  const typed = plain(q);
  if (typed.length < 2) return [];
  const words = typed.split(' ');
  const last = words.join('');
  const matchLast = wordMatcher(last);
  const matchWords = words.map(wordMatcher);
  return SUGGESTED.flatMap((filtro) =>
    opciones[filtro].flatMap((option) => {
      if (option.valor === WITHOUT || option.cantidad === 0) return [];
      const text = textOf(option.etiqueta);
      const near =
        matchWords.every((match) => match(text) >= 3) ||
        text.joined.startsWith(last) ||
        (sound(last).length >= 3 && text.joinedSound.startsWith(sound(last))) ||
        (slipsFor(last) > 0 && matchLast(text) > 0);
      return near ? [{ filtro, ...option }] : [];
    }),
  ).slice(0, 5);
}
