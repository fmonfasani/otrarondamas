/** D-PROC-11 / PROC-V08: the panel's side of loading a supplier's price list. */

export const PRICE_LIST_FIELDS = [
  { key: 'codigo', label: 'Código del proveedor', required: true },
  { key: 'costo', label: 'Costo', required: true },
  { key: 'descripcion', label: 'Descripción', required: false },
  { key: 'gtin', label: 'Código de barras', required: false },
  { key: 'caja', label: 'Caja o bulto', required: false },
] as const;

export type PriceListField = (typeof PRICE_LIST_FIELDS)[number]['key'];
export type ColumnMap = Record<PriceListField, number | null>;

export interface ColumnsPreview {
  archivoNombre: string;
  encabezados: string[];
  muestra: string[][];
  renglones: number;
  columnas: ColumnMap;
}

export type RowAction = 'ACTUALIZAR' | 'VINCULAR' | 'SUGERIDO' | 'SIN_EMPAREJAR' | 'IGNORAR';

export interface PriceListRow {
  fila: number;
  codigo: string;
  descripcion: string | null;
  gtin: string | null;
  caja: string | null;
  costo: number;
  productoId: string | null;
  producto: string | null;
  via: 'CODIGO_PROVEEDOR' | 'CODIGO_BARRAS' | 'NOMBRE' | 'PERSONA' | null;
  accion: RowAction;
  factor: number;
  unidad: string | null;
  costoAnterior: number | null;
  sugerencias: Array<{ id: string; nombre: string }>;
}

export interface PriceList {
  id: string;
  proveedorId: string;
  archivoNombre: string;
  listaFecha: string;
  estado: 'REVISION' | 'APLICADA' | 'DESCARTADA';
  createdAt: string;
  aplicadaAt: string | null;
  omitidas: Array<{ fila: number; motivo: string }>;
  renglones: PriceListRow[];
  pendientes: number;
  resumen: { actualizados: number; vinculados: number; sinEmparejar: number; ignorados: number };
  resultado: { costosActualizados: number; productosSumados: number; sinEmparejar: number } | null;
}

export type PriceListSummary = Omit<PriceList, 'renglones'> & { renglones: number };

/** Spreadsheet column letters, as Excel shows them (A, B, … Z, AA). */
export function columnLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** The column map from the form's selects (`col_<field>`; empty = the list does not have it). */
export function columnMapFrom(form: FormData): ColumnMap {
  const map = {} as ColumnMap;
  for (const field of PRICE_LIST_FIELDS) {
    const raw = String(form.get(`col_${field.key}`) ?? '');
    map[field.key] = raw === '' || Number.isNaN(Number(raw)) ? null : Number(raw);
  }
  return map;
}

/** Why the chosen columns cannot be used (the API checks again), or null. */
export function columnsProblem(map: ColumnMap): string | null {
  if (map.codigo === null) return 'Elegí la columna del código del proveedor.';
  if (map.costo === null) return 'Elegí la columna del costo.';
  const used = Object.values(map).filter((v): v is number => v !== null);
  if (new Set(used).size !== used.length) return 'Elegiste la misma columna para dos datos.';
  return null;
}

/** §27.10: a change of more than this, up or down, is highlighted. */
export const BIG_CHANGE_PERCENT = 20;

/** The change of a row's cost in percent (one decimal); null without a previous cost. */
export function rowChange(row: Pick<PriceListRow, 'costo' | 'costoAnterior'>): number | null {
  if (row.costoAnterior === null || row.costoAnterior <= 0) return null;
  return Math.round(((row.costo - row.costoAnterior) / row.costoAnterior) * 1000) / 10;
}

/** The three groups of the review, as §27.10 lays them out. */
export function reviewGroups(rows: readonly PriceListRow[]) {
  return {
    cambian: rows.filter((r) => r.accion === 'ACTUALIZAR'),
    nuevos: rows.filter((r) => r.accion === 'VINCULAR' || r.accion === 'SUGERIDO'),
    sinEmparejar: rows.filter((r) => r.accion === 'SIN_EMPAREJAR'),
    ignorados: rows.filter((r) => r.accion === 'IGNORAR'),
  };
}

/** What applying did, in words. */
export function appliedMessage(result: { costosActualizados: number; productosSumados: number; sinEmparejar: number }): string {
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  return `Actualizaste ${n(result.costosActualizados, 'costo', 'costos')}, sumaste ${n(result.productosSumados, 'producto', 'productos')} a este proveedor y ${
    result.sinEmparejar === 1 ? 'quedó 1 renglón' : `quedaron ${result.sinEmparejar} renglones`
  } sin emparejar. Los precios de venta no cambiaron.`;
}
