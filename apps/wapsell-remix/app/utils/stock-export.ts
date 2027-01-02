import { withValue, type SearchOptions, type SearchSuggestion, searchQuery } from './list-search';
import { STOCK_SEARCH } from './product-views';

/** SSD-PINV-001 INV-V07 — GET /inventario/stock/exportar/vista-previa. */
export interface StockExportRow {
  productoId: string;
  codigoInterno: string;
  nombre: string;
  categoria: string;
  unidadBase: string;
  stock: number;
  reservado: number;
  disponible: number;
  estado: string;
  /** Only with a row per lot; null in a product without lots. */
  numeroLote?: string | null;
  vencimiento?: string | null;
  ubicacion?: string | null;
  cantidadLote?: number | null;
  /** Only for who may see what the products cost. */
  costoPromedio?: number;
  valor?: number;
}

export interface StockExportPreview {
  total: number;
  opciones: SearchOptions;
  sugerencias: SearchSuggestion[];
  porLote: boolean;
  tarjetas: { productos: number; bajoMinimo: number; lotesPorVencer: number; valor?: number };
  diasAnticipacion: number;
  columnas: string[];
  filasArchivo: number;
  /** The most rows one file takes. */
  maximo: number;
  /** The first rows of the file. */
  filas: StockExportRow[];
}

/** The filters of Stock and whether it goes by lot: the same for the preview and for the file. */
export function exportQuery(params: URLSearchParams): string {
  const query = new URLSearchParams(searchQuery(params, STOCK_SEARCH));
  query.delete('pagina');
  if (params.get('porLote') === 'true') query.set('porLote', 'true');
  return query.toString();
}

/** From Stock to Exportar with what is filtered there (INV-V01). */
export function exportHref(params: URLSearchParams): string {
  const query = exportQuery(params);
  return query ? `/panel/inventario/exportar?${query}` : '/panel/inventario/exportar';
}

export const byLotHref = (params: URLSearchParams, on: boolean) => withValue(params, 'porLote', on ? 'true' : null);

/** Why it cannot be downloaded as it is; null when it can. */
export function exportProblem({ filasArchivo, maximo }: Pick<StockExportPreview, 'filasArchivo' | 'maximo'>): string | null {
  if (filasArchivo <= maximo) return null;
  const n = (value: number) => value.toLocaleString('es-AR');
  return `El archivo tendría ${n(filasArchivo)} filas y el máximo es ${n(maximo)}. Filtrá, por ejemplo, por categoría y bajalo por partes.`;
}
