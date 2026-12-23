import { UnidadBase } from '@prisma/client';
import { gtinProblem, normalizeGtin } from '../gtin';
import type { SheetCells } from '../import/xlsx';

/**
 * F1e E1 — the Excel Wapsell loads a base catalog from. First sheet, first row = headers, in any
 * order (case and accents do not matter):
 *
 * | GTIN | Nombre* | Marca | Unidad | Contenido | Categoría* | Subcategoría | Presentaciones |
 * | Fabricante | Código fabricante | Categoría proveedor | Subcategoría proveedor |
 *
 * «Categoría»/«Subcategoría» are the Wapsell standard ones; «Categoría proveedor» is the maker's own,
 * kept next to it (D-CATB-02). «Fabricante» and its code say who makes it (D-CATB-01).
 *
 * «Presentaciones»: «Pack x6 (6) 7790000000014; Caja x12 (12)» — name, units in brackets and,
 * optionally, its own GTIN. No prices: each business puts its own.
 */
export const BASE_SHEET_MAX_ROWS = 20_000;

export type BasePresentation = { nombre: string; factor: number; gtin: string | null };
export type BaseItemRow = {
  gtin: string | null;
  nombre: string;
  marca: string | null;
  unidadBase: UnidadBase;
  contenido: string | null;
  categoria: string;
  subcategoria: string | null;
  fabricante: string | null;
  codigoFabricante: string | null;
  categoriaProveedor: string | null;
  subcategoriaProveedor: string | null;
  presentaciones: BasePresentation[];
  orden: number;
};
export type BaseSheetResult = {
  items: BaseItemRow[];
  errores: Array<{ fila: number; motivo: string }>;
};

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

const HEADERS: Record<string, keyof Omit<BaseItemRow, 'orden'>> = {
  gtin: 'gtin',
  'codigo de barras': 'gtin',
  ean: 'gtin',
  nombre: 'nombre',
  marca: 'marca',
  unidad: 'unidadBase',
  contenido: 'contenido',
  categoria: 'categoria',
  subcategoria: 'subcategoria',
  presentaciones: 'presentaciones',
  fabricante: 'fabricante',
  'codigo fabricante': 'codigoFabricante',
  'codigo del fabricante': 'codigoFabricante',
  'categoria proveedor': 'categoriaProveedor',
  'categoria del proveedor': 'categoriaProveedor',
  'subcategoria proveedor': 'subcategoriaProveedor',
  'subcategoria del proveedor': 'subcategoriaProveedor',
};

const UNITS: Record<string, UnidadBase> = {
  '': 'UNIDAD',
  unidad: 'UNIDAD',
  u: 'UNIDAD',
  kg: 'KILOGRAMO',
  kilo: 'KILOGRAMO',
  kilogramo: 'KILOGRAMO',
  l: 'LITRO',
  litro: 'LITRO',
  m: 'METRO',
  metro: 'METRO',
};

const PRESENTATION = /^(.+?)\s*\(\s*(\d+(?:[.,]\d{1,3})?)\s*\)\s*([\d\s-]*)$/;

/** «Pack x6 (6) 779…; Caja x12 (12)» → presentations; a message instead when one does not fit. */
export function parsePresentations(text: string): BasePresentation[] | string {
  const result: BasePresentation[] = [];
  for (const part of text
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean)) {
    const match = PRESENTATION.exec(part);
    if (!match) return `«${part}»: escribila como «Pack x6 (6)» y, si tiene, su código de barras.`;
    const factor = Number(match[2].replace(',', '.'));
    if (!(factor > 1)) return `«${part}»: una presentación trae más de una unidad.`;
    const code = match[3].trim();
    let gtin: string | null = null;
    if (code) {
      const problem = gtinProblem(code);
      if (problem) return `«${part}»: ${problem}`;
      gtin = normalizeGtin(code);
    }
    result.push({ nombre: match[1].trim(), factor, gtin });
  }
  return result;
}

export function parseBaseSheet(sheet: SheetCells | undefined): BaseSheetResult {
  if (!sheet || sheet.lastRow < 2)
    return { items: [], errores: [{ fila: 1, motivo: 'El archivo no tiene productos.' }] };
  if (sheet.lastRow - 1 > BASE_SHEET_MAX_ROWS) {
    return {
      items: [],
      errores: [{ fila: 1, motivo: `Hasta ${BASE_SHEET_MAX_ROWS} productos por archivo.` }],
    };
  }
  const columns = new Map<keyof Omit<BaseItemRow, 'orden'>, number>();
  for (const [col, text] of sheet.rows.get(1) ?? []) {
    const field = HEADERS[plain(text)];
    if (field && !columns.has(field)) columns.set(field, col);
  }
  if (!columns.has('nombre') || !columns.has('categoria')) {
    return {
      items: [],
      errores: [{ fila: 1, motivo: 'Faltan las columnas «Nombre» y «Categoría».' }],
    };
  }
  const items: BaseItemRow[] = [];
  const errores: BaseSheetResult['errores'] = [];
  const seen = new Map<string, number>();
  for (let fila = 2; fila <= sheet.lastRow; fila++) {
    const row = sheet.rows.get(fila);
    const cell = (field: keyof Omit<BaseItemRow, 'orden'>) => {
      const col = columns.get(field);
      return col === undefined ? '' : (row?.get(col) ?? '').trim();
    };
    const nombre = cell('nombre');
    const categoria = cell('categoria');
    if (!row || [...row.values()].every((v) => !v.trim())) continue;
    if (!nombre) {
      errores.push({ fila, motivo: 'Falta el nombre.' });
      continue;
    }
    if (!categoria) {
      errores.push({ fila, motivo: 'Falta la categoría.' });
      continue;
    }
    let gtin: string | null = null;
    const code = cell('gtin');
    if (code) {
      const problem = gtinProblem(code);
      if (problem) {
        errores.push({ fila, motivo: problem });
        continue;
      }
      gtin = normalizeGtin(code);
      const first = gtin ? seen.get(gtin) : undefined;
      if (first) {
        errores.push({ fila, motivo: `El código de barras ya está en la fila ${first}.` });
        continue;
      }
      if (gtin) seen.set(gtin, fila);
    }
    const unidadBase = UNITS[plain(cell('unidadBase'))];
    if (!unidadBase) {
      errores.push({ fila, motivo: 'Unidad: unidad, kg, litro o metro.' });
      continue;
    }
    const presentaciones = parsePresentations(cell('presentaciones'));
    if (typeof presentaciones === 'string') {
      errores.push({ fila, motivo: presentaciones });
      continue;
    }
    items.push({
      gtin,
      nombre: nombre.slice(0, 200),
      marca: cell('marca').slice(0, 120) || null,
      unidadBase,
      contenido: cell('contenido').slice(0, 60) || null,
      categoria: categoria.slice(0, 80),
      subcategoria: cell('subcategoria').slice(0, 80) || null,
      fabricante: cell('fabricante').slice(0, 120) || null,
      codigoFabricante: cell('codigoFabricante').slice(0, 60) || null,
      categoriaProveedor: cell('categoriaProveedor').slice(0, 120) || null,
      subcategoriaProveedor: cell('subcategoriaProveedor').slice(0, 120) || null,
      presentaciones,
      orden: items.length,
    });
  }
  if (items.length === 0 && errores.length === 0)
    errores.push({ fila: 1, motivo: 'El archivo no tiene productos.' });
  return { items, errores };
}

/**
 * F1e E4 — what identifies a base product across loads of the Excel: its barcode, or else its
 * name and brand (case and accents do not matter).
 */
export function baseItemKey(item: { gtin: string | null; nombre: string; marca: string | null }) {
  return item.gtin ? `g:${item.gtin}` : `n:${plain(item.nombre)}|${plain(item.marca ?? '')}`;
}

/** What a business would copy again: name, brand, barcode, unit, content, packs. */
export function baseItemChanged(
  before: {
    gtin: string | null;
    nombre: string;
    marca: string | null;
    unidadBase: string;
    contenido: string | null;
    presentaciones: unknown;
  },
  after: BaseItemRow,
) {
  return (
    before.gtin !== after.gtin ||
    before.nombre !== after.nombre ||
    before.marca !== after.marca ||
    before.unidadBase !== after.unidadBase ||
    before.contenido !== after.contenido ||
    JSON.stringify(before.presentaciones ?? []) !== JSON.stringify(after.presentaciones)
  );
}
