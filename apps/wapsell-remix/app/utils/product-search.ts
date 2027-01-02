import type { ListSearchDefinition, SearchOptions, SearchSuggestion } from './list-search';
import type { Product } from './catalog';

/** SSD-SRC-001 §7: the search of Productos. */
export const PRODUCT_SEARCH: ListSearchDefinition = {
  placeholder: 'Nombre, código, marca, proveedor…',
  noun: ['producto', 'productos'],
  quick: [
    { key: 'stock', value: 'sin', label: 'Sin stock' },
    { key: 'foto', value: 'sin', label: 'Sin foto' },
    { key: 'codigo', value: 'sin', label: 'Sin código de barras' },
    { key: 'marca', value: 'sin-dato', label: 'Sin marca' },
    // D10: the ones that entered with another cost and nobody reviewed.
    { key: 'precio', value: 'revisar', label: 'Precio a revisar' },
    // D-CAT-01: the rate nobody chose yet (it stays at 21 % until someone does).
    { key: 'iva', value: 'sin-revisar', label: 'IVA sin revisar' },
  ],
  buttons: ['categoria', 'subcategoria', 'marca', 'proveedor'],
  filters: [
    { key: 'stock', label: 'Stock' },
    { key: 'foto', label: 'Foto' },
    { key: 'codigo', label: 'Código de barras' },
    { key: 'tienda', label: 'Tienda' },
    { key: 'categoria', label: 'Categoría' },
    { key: 'subcategoria', label: 'Subcategoría' },
    { key: 'tipo', label: 'Tipo' },
    { key: 'subtipo', label: 'Subtipo' },
    { key: 'marca', label: 'Marca' },
    { key: 'proveedor', label: 'Proveedor' },
    { key: 'atributo', label: 'Característica' },
    { key: 'unidad', label: 'Unidad' },
    { key: 'iva', label: 'IVA' },
  ],
  choices: [
    {
      key: 'estado',
      label: 'Situación',
      fallback: 'activos',
      options: [
        { value: 'activos', label: 'Activos' },
        { value: 'inactivos', label: 'Inactivos' },
        { value: 'por-revisar', label: 'Nuevos para revisar' },
        { value: 'todos', label: 'Todos' },
      ],
    },
    ...(
      [
        ['alta', 'Cargado'],
        ['modificado', 'Modificado'],
      ] as const
    ).map(([key, label]) => ({
      key,
      label,
      fallback: '',
      options: [
        { value: '', label: 'Cuando sea' },
        { value: '7d', label: 'Últimos 7 días' },
        { value: '30d', label: 'Últimos 30 días' },
        { value: '90d', label: 'Últimos 90 días' },
      ],
    })),
  ],
  ranges: [{ label: 'Precio', min: 'precio_min', max: 'precio_max' }],
  orders: [
    { value: 'relevancia', label: 'Más parecidos', onlyWithText: true },
    { value: 'nombre', label: 'Nombre' },
    { value: 'precio-asc', label: 'Precio: menor primero' },
    { value: 'precio-desc', label: 'Precio: mayor primero' },
    { value: 'stock', label: 'Menos stock' },
    { value: 'nuevos', label: 'Más nuevos' },
  ],
};

/** A row of the list: the product with what the search adds to it. */
export type FoundProduct = Product & {
  disponible: number;
  atributos: Array<{ nombre: string; valor: string; filtro: string }>;
  /** Only for who may see purchases. */
  proveedores: string[];
};

/** GET /catalogo/productos/buscar. */
export interface ProductResults {
  filas: FoundProduct[];
  total: number;
  pagina: number;
  paginas: number;
  porPagina: number;
  /** Of the whole Business, whatever the filters. */
  tarjetas: {
    activos: number;
    enTienda: number;
    sinPublicar: number;
    sinFoto: number;
    faltaFoto: number;
    precioARevisar: number;
    ivaSinRevisar: number;
  };
  opciones: SearchOptions;
  sugerencias: SearchSuggestion[];
}

/** Names the address had before: `?cat=` is `?categoria=` (BR-SRC-015). Null when there is nothing to change. */
export function currentAddress(url: URL): string | null {
  const category = url.searchParams.get('cat');
  if (category === null) return null;
  const next = new URLSearchParams(url.searchParams);
  next.delete('cat');
  if (category && !next.has('categoria')) next.set('categoria', category);
  const query = next.toString();
  return query ? `${url.pathname}?${query}` : url.pathname;
}

const UNIT: Record<string, string> = { UNIDAD: 'u.', KILOGRAMO: 'kg', LITRO: 'l', METRO: 'm', PACK: 'packs', CAJA: 'cajas' };
const QUANTITY = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });

/** «40 u.», «1,5 kg», «Sin stock». */
export const stockText = (available: number, unit: string) =>
  available <= 0 ? 'Sin stock' : `${QUANTITY.format(available)} ${UNIT[unit] ?? 'u.'}`;
