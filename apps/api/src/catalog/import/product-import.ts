import { AlicuotaIva, UnidadBase } from '@prisma/client';
import { gtinProblem, normalizeGtin } from '../gtin';

/**
 * Bulk load of goods from a spreadsheet (stage 1: the PRODUCTOS sheet). Pure rules: which columns,
 * how each cell is read, and what makes a row valid. Nothing here touches the database: the caller
 * passes what it already knows (existing codes, the business's category tree).
 */

/** The columns of the PRODUCTOS sheet, in template order. */
export const PRODUCT_COLUMNS = [
  'accion',
  'codigo_interno',
  'codigo_barras',
  'nombre',
  'marca',
  'familia',
  'subfamilia',
  'tipo',
  'subtipo',
  'unidad_base',
  'costo',
  'precio_minorista',
  'precio_mayorista',
  'alicuota_iva',
  'stock_minimo',
  'controla_vencimiento',
  'descripcion',
  'activo',
  'publicado',
] as const;

export type ProductColumn = (typeof PRODUCT_COLUMNS)[number];

/** The columns a CREAR row cannot leave empty. ACTUALIZAR only needs the code. */
const REQUIRED_TO_CREATE: ProductColumn[] = [
  'codigo_interno',
  'nombre',
  'familia',
  'subfamilia',
  'tipo',
  'subtipo',
  'unidad_base',
  'costo',
  'precio_minorista',
];

/** Rows per file: enough for a whole catalog (the real one has about 4,400 products). */
export const MAX_IMPORT_ROWS = 10_000;
/** The spreadsheet itself. */
export const IMPORT_MAX_BYTES = 10 * 1024 * 1024;

export type ImportAction = 'CREAR' | 'ACTUALIZAR';

export type RowIssue = { campo: string; motivo: string; sugerencia: string };

/** What a valid row changes. Undefined means «leave as it is» (only on ACTUALIZAR). */
export type ProductChange = {
  codigoInterno: string;
  codigoBarras?: string | null;
  nombre?: string;
  marca?: string | null;
  familiaId?: string;
  subfamiliaId?: string;
  tipoId?: string;
  subtipoId?: string;
  unidadBase?: UnidadBase;
  costo?: string;
  precioMinorista?: string;
  precioMayorista?: string | null;
  /** D-CAT-01: a rate written in the file counts as reviewed by a person. */
  alicuotaIva?: AlicuotaIva;
  stockMinimo?: string;
  controlaVencimiento?: boolean;
  descripcion?: string | null;
  activo?: boolean;
  publicado?: boolean;
};

export type AnalyzedRow = {
  fila: number;
  accion: ImportAction | null;
  codigo: string;
  nombre: string;
  estado: 'VALIDO' | 'ERROR';
  errores: RowIssue[];
  cambio: ProductChange | null;
};

/** The business's category tree, by name, to turn the four names of a row into ids. */
export type CategoryTree = Array<{
  id: string;
  nombre: string;
  subfamilias: Array<{
    id: string;
    nombre: string;
    tipos: Array<{ id: string; nombre: string; subtipos: Array<{ id: string; nombre: string }> }>;
  }>;
}>;

/** Names compare without case, accents or surrounding/double blanks: «Bebidas » = «bebidas». */
export function sameName(a: string, b: string): boolean {
  return normalizeName(a) === normalizeName(b);
}

export function normalizeName(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** A header as typed («Código interno», «codigo_interno») to its column, or null when unknown. */
export function columnOf(header: string): ProductColumn | null {
  const key = normalizeName(header).replace(/[\s-]+/g, '_');
  return (PRODUCT_COLUMNS as readonly string[]).includes(key) ? (key as ProductColumn) : null;
}

/** A cell as text: numbers and dates as Excel shows them, blanks as empty. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object' && 'text' in value)
    return cellText((value as { text: unknown }).text);
  if (typeof value === 'object' && 'result' in value)
    return cellText((value as { result: unknown }).result);
  if (typeof value === 'object' && 'richText' in value) {
    const parts = (value as { richText: Array<{ text: string }> }).richText;
    return parts
      .map((part) => part.text)
      .join('')
      .trim();
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

/** Sí/No as people type it; null when it is neither. */
export function yesNo(text: string): boolean | null {
  const value = normalizeName(text);
  if (['si', 's', 'true', 'verdadero', '1', 'x'].includes(value)) return true;
  if (['no', 'n', 'false', 'falso', '0'].includes(value)) return false;
  return null;
}

/**
 * An amount as people type it in Argentina («1.234,50», «1234.5», «$ 1.200»), to a plain decimal
 * string. Null when it is not a number.
 */
export function amount(text: string): string | null {
  let value = text.replace(/[$\s]/g, '');
  if (!value) return null;
  const lastComma = value.lastIndexOf(',');
  const lastDot = value.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    // The last separator is the decimal one; the other groups thousands.
    value =
      lastComma > lastDot ? value.replace(/\./g, '').replace(',', '.') : value.replace(/,/g, '');
  } else if (lastComma > -1) {
    value = value.replace(',', '.');
  } else if (lastDot > -1 && /^\d{1,3}(\.\d{3})+$/.test(value)) {
    // «1.200» is twelve hundred, not one point two.
    value = value.replace(/\./g, '');
  }
  return /^-?\d+(\.\d+)?$/.test(value) ? value : null;
}

const UNITS: Record<string, UnidadBase> = {
  unidad: UnidadBase.UNIDAD,
  un: UnidadBase.UNIDAD,
  u: UnidadBase.UNIDAD,
  kilogramo: UnidadBase.KILOGRAMO,
  kg: UnidadBase.KILOGRAMO,
  kilo: UnidadBase.KILOGRAMO,
  litro: UnidadBase.LITRO,
  lt: UnidadBase.LITRO,
  l: UnidadBase.LITRO,
  metro: UnidadBase.METRO,
  m: UnidadBase.METRO,
  pack: UnidadBase.PACK,
  caja: UnidadBase.CAJA,
};

export function unitOf(text: string): UnidadBase | null {
  return UNITS[normalizeName(text)] ?? null;
}

const IVA_BY_NUMBER: Record<string, AlicuotaIva> = {
  '0': AlicuotaIva.IVA_0,
  '2.5': AlicuotaIva.IVA_2_5,
  '5': AlicuotaIva.IVA_5,
  '10.5': AlicuotaIva.IVA_10_5,
  '21': AlicuotaIva.IVA_21,
  '27': AlicuotaIva.IVA_27,
};

/** How the export and the template write each rate; the import reads these back. */
export const IVA_TEXT: Record<AlicuotaIva, string> = {
  IVA_0: '0',
  IVA_2_5: '2,5',
  IVA_5: '5',
  IVA_10_5: '10,5',
  IVA_21: '21',
  IVA_27: '27',
  EXENTO: 'Exento',
  NO_GRAVADO: 'No gravado',
};

/**
 * D-CAT-01: the IVA rate as people type it («21», «21 %», «10,5», «0.105», «IVA_21», «Exento»,
 * «No gravado»). Null when it is none of the rates of ARCA's invoices.
 */
export function ivaRateOf(text: string): AlicuotaIva | null {
  const name = normalizeName(text).replace(/[\s_-]+/g, ' ');
  if (name === 'exento' || name === 'exenta') return AlicuotaIva.EXENTO;
  if (name === 'no gravado' || name === 'no gravada') return AlicuotaIva.NO_GRAVADO;
  const digits = name
    .replace(/^iva ?/, '')
    .replace(/ ?%$/, '')
    .replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(digits)) return null;
  const value = Number(digits);
  // Excel shows a cell formatted as percentage as 0.21: the fraction of the rate.
  const percent = value > 0 && value < 1 ? value * 100 : value;
  return IVA_BY_NUMBER[String(Math.round(percent * 10) / 10)] ?? null;
}

/**
 * F1 (Owner 2026-12-11, D5): the barcode is a GTIN, checked like on the product screen — valid
 * check digit, stored as digits only, not repeated in the file and not used by another product
 * or presentation of the business. `barcodeOwners` maps each GTIN the business uses to the
 * product code that has it (lower case), or null when a presentation has it.
 */
function barcode(
  value: string,
  productKey: string,
  fila: number,
  seenCodes: Map<string, number>,
  barcodeOwners: Map<string, string | null>,
  issue: (campo: string, motivo: string, sugerencia: string) => void,
  cambio: ProductChange,
) {
  if (!value) return;
  const problem = gtinProblem(value);
  if (problem) {
    issue('codigo_barras', problem, 'Copiá el código tal como figura debajo de las barras.');
    return;
  }
  const gtin = normalizeGtin(value) as string;
  const earlier = seenCodes.get(`gtin:${gtin}`);
  if (earlier !== undefined) {
    issue(
      'codigo_barras',
      `El código de barras ya aparece en la fila ${earlier}.`,
      'Cada producto tiene su propio código.',
    );
    return;
  }
  seenCodes.set(`gtin:${gtin}`, fila);
  if (barcodeOwners.has(gtin)) {
    const owner = barcodeOwners.get(gtin);
    if (owner === null) {
      issue(
        'codigo_barras',
        'Ese código de barras ya lo usa una presentación (pack o caja).',
        'Revisá el código.',
      );
      return;
    }
    if (owner !== productKey) {
      issue(
        'codigo_barras',
        'Ese código de barras ya lo usa otro producto tuyo.',
        'Revisá el código.',
      );
      return;
    }
  }
  cambio.codigoBarras = gtin;
}

type CellReader = (column: ProductColumn) => string;

/**
 * Checks one row. `existingCodes` are the codes the business already has (lower case);
 * `seenCodes` collects the codes of earlier rows of the same file, to refuse a repeated one.
 */
export function analyzeRow(
  fila: number,
  read: CellReader,
  tree: CategoryTree,
  existingCodes: Set<string>,
  seenCodes: Map<string, number>,
  barcodeOwners: Map<string, string | null> = new Map(),
): AnalyzedRow {
  const errores: RowIssue[] = [];
  const issue = (campo: string, motivo: string, sugerencia: string) =>
    errores.push({ campo, motivo, sugerencia });

  const accionText = normalizeName(read('accion')).toUpperCase();
  const accion: ImportAction | null =
    accionText === 'CREAR' || accionText === 'ACTUALIZAR' ? accionText : null;
  if (!accion)
    issue('accion', 'La acción no es CREAR ni ACTUALIZAR.', 'Escribí CREAR o ACTUALIZAR.');

  const codigo = read('codigo_interno');
  const nombre = read('nombre');
  const key = codigo.toLowerCase();
  if (!codigo) {
    issue(
      'codigo_interno',
      'Falta el código interno.',
      'Cada fila necesita el código del producto.',
    );
  } else {
    const earlier = seenCodes.get(key);
    if (earlier !== undefined) {
      issue(
        'codigo_interno',
        `El código ya aparece en la fila ${earlier}.`,
        'Dejá una sola fila por producto.',
      );
    } else {
      seenCodes.set(key, fila);
    }
    if (accion === 'CREAR' && existingCodes.has(key)) {
      issue(
        'codigo_interno',
        'Ya existe un producto con ese código.',
        'Usá ACTUALIZAR o cambiá el código.',
      );
    }
    if (accion === 'ACTUALIZAR' && !existingCodes.has(key)) {
      issue(
        'codigo_interno',
        'No existe un producto con ese código.',
        'Usá CREAR o revisá el código.',
      );
    }
  }

  const creating = accion === 'CREAR';
  if (creating) {
    for (const column of REQUIRED_TO_CREATE) {
      if (column !== 'codigo_interno' && !read(column)) {
        issue(column, 'Falta este dato para crear el producto.', 'Completá la celda.');
      }
    }
  }

  const cambio: ProductChange = { codigoInterno: codigo };
  const text = (column: ProductColumn, field: keyof ProductChange, max: number) => {
    const value = read(column);
    if (!value) return;
    if (value.length > max) {
      issue(column, `Tiene más de ${max} caracteres.`, 'Acortá el texto.');
      return;
    }
    (cambio as Record<string, unknown>)[field] = value;
  };
  text('nombre', 'nombre', 200);
  barcode(read('codigo_barras'), key, fila, seenCodes, barcodeOwners, issue, cambio);
  text('marca', 'marca', 100);
  text('descripcion', 'descripcion', 2000);

  const unidad = read('unidad_base');
  if (unidad) {
    const unit = unitOf(unidad);
    if (unit) cambio.unidadBase = unit;
    else
      issue(
        'unidad_base',
        `«${unidad}» no es una unidad.`,
        'Usá UNIDAD, KILOGRAMO, LITRO, METRO, PACK o CAJA.',
      );
  }

  const money = (column: ProductColumn, field: keyof ProductChange, positive: boolean) => {
    const raw = read(column);
    if (!raw) return;
    const value = amount(raw);
    if (value === null) {
      issue(column, `«${raw}» no es un número.`, 'Escribí solo el número, por ejemplo 1234,50.');
    } else if (positive ? Number(value) <= 0 : Number(value) < 0) {
      issue(
        column,
        positive ? 'Tiene que ser mayor que cero.' : 'No puede ser negativo.',
        'Revisá el valor.',
      );
    } else {
      (cambio as Record<string, unknown>)[field] = value;
    }
  };
  money('costo', 'costo', true);
  money('precio_minorista', 'precioMinorista', true);
  money('precio_mayorista', 'precioMayorista', true);
  money('stock_minimo', 'stockMinimo', false);

  const iva = read('alicuota_iva');
  if (iva) {
    const rate = ivaRateOf(iva);
    if (rate) cambio.alicuotaIva = rate;
    else
      issue(
        'alicuota_iva',
        `«${iva}» no es una alícuota de IVA.`,
        'Usá 21, 10,5, 27, 5, 2,5, 0, Exento o No gravado.',
      );
  }

  const flag = (column: ProductColumn, field: keyof ProductChange) => {
    const raw = read(column);
    if (!raw) return;
    const value = yesNo(raw);
    if (value === null) issue(column, `«${raw}» no es Sí ni No.`, 'Escribí Sí o No.');
    else (cambio as Record<string, unknown>)[field] = value;
  };
  flag('controla_vencimiento', 'controlaVencimiento');
  flag('activo', 'activo');
  flag('publicado', 'publicado');
  if (cambio.activo === false && cambio.publicado === true) {
    issue(
      'publicado',
      'Un producto inactivo no se publica en la tienda.',
      'Activalo o dejalo sin publicar.',
    );
  }

  resolveCategories(read, tree, cambio, issue, creating);

  return {
    fila,
    accion,
    codigo,
    nombre,
    estado: errores.length ? 'ERROR' : 'VALIDO',
    errores,
    cambio: errores.length ? null : cambio,
  };
}

/**
 * The four category names to ids, walking the business's tree. A name that does not exist is an
 * error (Owner, 2026-12-10: the import never creates categories). On ACTUALIZAR the four are
 * optional, but all or none: a partial chain would be ambiguous.
 */
function resolveCategories(
  read: CellReader,
  tree: CategoryTree,
  cambio: ProductChange,
  issue: (campo: string, motivo: string, sugerencia: string) => void,
  creating: boolean,
) {
  const names = {
    familia: read('familia'),
    subfamilia: read('subfamilia'),
    tipo: read('tipo'),
    subtipo: read('subtipo'),
  };
  const given = Object.values(names).filter(Boolean).length;
  if (given === 0) return;
  if (given < 4) {
    if (!creating) {
      issue(
        'familia',
        'Para cambiar la categoría hacen falta las cuatro: familia, subfamilia, tipo y subtipo.',
        'Completá las cuatro o dejalas vacías.',
      );
    }
    return;
  }
  const hint = 'Elegí una de la hoja CATEGORIAS de la plantilla.';
  const family = tree.find((f) => sameName(f.nombre, names.familia));
  if (!family) return issue('familia', `La familia «${names.familia}» no existe.`, hint);
  const subfamily = family.subfamilias.find((s) => sameName(s.nombre, names.subfamilia));
  if (!subfamily) {
    return issue(
      'subfamilia',
      `La subfamilia «${names.subfamilia}» no existe en ${family.nombre}.`,
      hint,
    );
  }
  const type = subfamily.tipos.find((t) => sameName(t.nombre, names.tipo));
  if (!type)
    return issue('tipo', `El tipo «${names.tipo}» no existe en ${subfamily.nombre}.`, hint);
  const subtype = type.subtipos.find((s) => sameName(s.nombre, names.subtipo));
  if (!subtype)
    return issue('subtipo', `El subtipo «${names.subtipo}» no existe en ${type.nombre}.`, hint);
  cambio.familiaId = family.id;
  cambio.subfamiliaId = subfamily.id;
  cambio.tipoId = type.id;
  cambio.subtipoId = subtype.id;
}

export type ImportSummary = {
  total: number;
  validas: number;
  conError: number;
  crear: number;
  actualizar: number;
};

export function summarize(rows: AnalyzedRow[]): ImportSummary {
  const valid = rows.filter((row) => row.estado === 'VALIDO');
  return {
    total: rows.length,
    validas: valid.length,
    conError: rows.length - valid.length,
    crear: valid.filter((row) => row.accion === 'CREAR').length,
    actualizar: valid.filter((row) => row.accion === 'ACTUALIZAR').length,
  };
}
