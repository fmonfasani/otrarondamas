import { type SheetCells } from '../catalog/import/xlsx';

/**
 * D-PROC-11 (Owner, 2026-12-19) / PROC-V08: the pure rules of loading a supplier's price list from
 * a spreadsheet (CSV or Excel). Which columns hold what, reading each row, and what applying a row
 * will do. Nothing here touches the database.
 */

/** §27.10: at most this many rows, and a file of at most this size. */
export const PRICE_LIST_MAX_ROWS = 5000;
export const PRICE_LIST_MAX_BYTES = 5 * 1024 * 1024;

/** The fields a list can carry; `codigo` and `costo` are required. */
export const PRICE_LIST_FIELDS = ['codigo', 'descripcion', 'gtin', 'caja', 'costo'] as const;
export type PriceListField = (typeof PRICE_LIST_FIELDS)[number];

/** Which column (0-based) holds each field; null when the list does not have it. */
export type ColumnMap = Record<PriceListField, number | null>;

/** A table read from the file: the header row and the data rows, as text. */
export interface PriceTable {
  headers: string[];
  rows: string[][];
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Header words that usually name each field, in the lists Argentine suppliers send. */
const HEADER_HINTS: Record<PriceListField, string[]> = {
  codigo: ['codigo', 'cod', 'articulo', 'art', 'sku', 'item', 'codigo proveedor', 'cod art'],
  descripcion: ['descripcion', 'detalle', 'producto', 'nombre', 'articulo descripcion', 'desc'],
  gtin: ['ean', 'gtin', 'codigo de barras', 'cod barras', 'barras', 'upc', 'ean13'],
  caja: ['caja', 'bulto', 'presentacion', 'unidad', 'pack', 'x caja', 'unidades'],
  costo: [
    'costo',
    'precio',
    'precio unitario',
    'precio lista',
    'p unit',
    'importe',
    'neto',
    'precio neto',
    'valor',
  ],
};

/** The likely column of each field from the header row; a column serves one field only. */
export function detectColumns(headers: readonly string[]): ColumnMap {
  const map: ColumnMap = { codigo: null, descripcion: null, gtin: null, caja: null, costo: null };
  const taken = new Set<number>();
  const normalized = headers.map(plain);
  // The barcode first: «código de barras» must not be taken as the supplier's code.
  for (const field of ['gtin', 'costo', 'descripcion', 'caja', 'codigo'] as const) {
    const exact = normalized.findIndex((h, i) => !taken.has(i) && HEADER_HINTS[field].includes(h));
    const partial =
      exact >= 0
        ? exact
        : normalized.findIndex(
            (h, i) =>
              !taken.has(i) && h !== '' && HEADER_HINTS[field].some((hint) => h.startsWith(hint)),
          );
    if (partial >= 0) {
      map[field] = partial;
      taken.add(partial);
    }
  }
  return map;
}

/** Why a column map cannot be used, or null. */
export function columnProblem(map: ColumnMap, width: number): string | null {
  if (map.codigo === null) return 'Elegí la columna del código del proveedor.';
  if (map.costo === null) return 'Elegí la columna del costo.';
  const used = Object.values(map).filter((c): c is number => c !== null);
  if (used.some((c) => c < 0 || c >= width))
    return 'Una de las columnas elegidas no está en la planilla.';
  if (new Set(used).size !== used.length) return 'Elegiste la misma columna para dos datos.';
  return null;
}

/**
 * A CSV as the spreadsheets of Argentina save it: separated by `;` (or `,`, or a tab), with fields
 * in double quotes when they hold the separator. The separator is the one the header row uses most.
 */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const separator = [';', ',', '\t'].reduce(
    (best, s) => (firstLine.split(s).length > firstLine.split(best).length ? s : best),
    ';',
  );
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
      continue;
    }
    if (ch === '"' && field === '') quoted = true;
    else if (ch === separator) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
}

/** The first sheet of an Excel file as rows of text (empty rows left out). */
export function sheetRows(sheet: SheetCells): string[][] {
  const rows: string[][] = [];
  for (let r = 1; r <= sheet.lastRow; r++) {
    const cells = sheet.rows.get(r);
    if (!cells || cells.size === 0) continue;
    const width = Math.max(...cells.keys());
    const row = Array.from({ length: width }, (_, i) => (cells.get(i + 1) ?? '').trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

/** The header row and the data rows; the header is the first row. */
export function tableFrom(rows: string[][]): PriceTable {
  const [headers = [], ...data] = rows;
  const width = Math.max(headers.length, ...data.map((r) => r.length), 0);
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? '');
  return { headers: pad(headers), rows: data.map(pad) };
}

/**
 * A price as suppliers write it: «$ 1.234,56», «1234.56», «1.234». Null when it is not a number or
 * is negative.
 */
export function parsePrice(raw: string): number | null {
  const text = raw.replace(/[$\s]/g, '').replace(/^ARS/i, '');
  if (!text) return null;
  let normalized: string;
  if (text.includes(',') && text.includes('.')) {
    normalized =
      text.lastIndexOf(',') > text.lastIndexOf('.')
        ? text.replace(/\./g, '').replace(',', '.')
        : text.replace(/,/g, '');
  } else if (text.includes(',')) {
    normalized = text.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    normalized = text.replace(/\./g, '');
  } else {
    normalized = text;
  }
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 10_000) / 10_000;
}

/** One row of the list as read, before matching. */
export interface ReadRow {
  fila: number;
  codigo: string;
  descripcion: string | null;
  gtin: string | null;
  caja: string | null;
  costo: number;
}

/** The rows that can be read, and the ones that cannot with why (row numbers as in the file). */
export function readRows(
  table: PriceTable,
  map: ColumnMap,
): { rows: ReadRow[]; skipped: Array<{ fila: number; motivo: string }> } {
  const rows: ReadRow[] = [];
  const skipped: Array<{ fila: number; motivo: string }> = [];
  const seen = new Set<string>();
  const cell = (row: string[], field: PriceListField) =>
    map[field] === null ? '' : (row[map[field] as number] ?? '').trim();
  table.rows.forEach((row, index) => {
    const fila = index + 2; // the header is row 1
    const codigo = cell(row, 'codigo');
    const costText = cell(row, 'costo');
    if (!codigo && !costText) return;
    if (!codigo) return skipped.push({ fila, motivo: 'Sin código' });
    const costo = parsePrice(costText);
    if (costo === null) return skipped.push({ fila, motivo: 'El costo no es un número' });
    const key = codigo.toUpperCase();
    if (seen.has(key)) return skipped.push({ fila, motivo: 'El código ya está en otra fila' });
    seen.add(key);
    rows.push({
      fila,
      codigo,
      costo,
      descripcion: cell(row, 'descripcion') || null,
      gtin: cell(row, 'gtin') || null,
      caja: cell(row, 'caja') || null,
    });
  });
  return { rows, skipped };
}

/**
 * What applying a row will do.
 * - ACTUALIZAR: the supplier already sells it under this code; its cost changes.
 * - VINCULAR: a product of the business is added to the supplier, with this code and cost.
 * - SUGERIDO: a product with a similar name; it waits for a person to confirm or ignore it.
 * - SIN_EMPAREJAR: no product; it waits for a person to choose one or ignore it.
 * - IGNORAR: left out by a person.
 */
export type RowAction = 'ACTUALIZAR' | 'VINCULAR' | 'SUGERIDO' | 'SIN_EMPAREJAR' | 'IGNORAR';
/** How the product was found: the supplier's code, a barcode, a name, or a person. */
export type RowVia = 'CODIGO_PROVEEDOR' | 'CODIGO_BARRAS' | 'NOMBRE' | 'PERSONA' | null;

export interface ListRow extends ReadRow {
  productoId: string | null;
  producto: string | null;
  via: RowVia;
  accion: RowAction;
  /**
   * The supplier's unit of the link (its box, or the base unit): the list's cost is read per that
   * unit, as the panel shows and types the supplier's cost. New links are per base unit.
   */
  factor: number;
  unidad: string | null;
  /** The cost the supplier had for it, per the same unit (ACTUALIZAR), to show the change. */
  costoAnterior: number | null;
  sugerencias: Array<{ id: string; nombre: string }>;
}

/** §27.10: a change of more than this, up or down, is highlighted. */
export const BIG_CHANGE_PERCENT = 20;

/** The change of a cost in percent, rounded to one decimal; null without a previous cost. */
export function costChange(before: number | null, after: number): number | null {
  if (before === null || before <= 0) return null;
  return Math.round(((after - before) / before) * 1000) / 10;
}

/** BR-PROC-040: a list can be applied once no suggested-by-name row waits for a person. */
export function pendingRows(rows: readonly ListRow[]): number {
  return rows.filter((r) => r.accion === 'SUGERIDO').length;
}

/** What applying the list did, in numbers (the summary the person reads). */
export function summaryOf(rows: readonly ListRow[]) {
  return {
    actualizados: rows.filter((r) => r.accion === 'ACTUALIZAR').length,
    vinculados: rows.filter((r) => r.accion === 'VINCULAR').length,
    sinEmparejar: rows.filter((r) => r.accion === 'SIN_EMPAREJAR').length,
    ignorados: rows.filter((r) => r.accion === 'IGNORAR').length,
  };
}
