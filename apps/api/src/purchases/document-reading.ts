import { isValidCuit } from './cuit';

/**
 * SSD-PROC-DOC-001 D-DOC-05 (E2): what the AI is asked when it reads the lines of a supplier's
 * invoice or delivery note, and how its answer is checked before anyone sees it. Pure functions:
 * the service sends them through the shared AI (src/ai).
 */

export const MAX_READ_LINES = 120;

/**
 * The JSON the provider must answer. Every property is required, and only a value whose 0 or ""
 * would mean something else may be null: Haiku 5.5 and earlier accept at most 16 parameters with
 * union types (anyOf) in a request, or the call is rejected (structured outputs, «Complexity
 * limits»). A text that is not printed comes as "", a document number as 0; cleanReading turns
 * both into null. `UNION_PARAMS_LIMIT` keeps it in check.
 */
export const UNION_PARAMS_LIMIT = 16;

const NULLABLE_NUMBER = { anyOf: [{ type: 'number' }, { type: 'null' }] };
const TEXT = { type: 'string' };

export const READING_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'legible',
    'preciosSinIva',
    'total',
    'impuestosInternos',
    'percepciones',
    'netoNoGravado',
    'exento',
    'ivas',
    'percepcionesDetalle',
    'encabezado',
    'renglones',
  ],
  properties: {
    legible: { type: 'boolean' },
    encabezado: {
      type: 'object',
      additionalProperties: false,
      required: [
        'tipo',
        'letra',
        'puntoVenta',
        'numero',
        'fecha',
        'vencimiento',
        'cuitEmisor',
        'nombreEmisor',
        'cuitReceptor',
        'cae',
        'caeVencimiento',
        'notaRecepcion',
        'fechaRecepcion',
      ],
      properties: {
        tipo: {
          type: 'string',
          enum: ['FACTURA', 'REMITO', 'NOTA_CREDITO', 'NOTA_DEBITO', 'NO_SE'],
        },
        letra: TEXT,
        puntoVenta: { type: 'integer' },
        numero: { type: 'integer' },
        fecha: TEXT,
        vencimiento: TEXT,
        cuitEmisor: TEXT,
        nombreEmisor: TEXT,
        cuitReceptor: TEXT,
        cae: TEXT,
        caeVencimiento: TEXT,
        notaRecepcion: TEXT,
        fechaRecepcion: TEXT,
      },
    },
    preciosSinIva: { type: 'string', enum: ['SIN_IVA', 'CON_IVA', 'NO_SE'] },
    // 0 printed and not printed are different here: these stay nullable.
    total: NULLABLE_NUMBER,
    impuestosInternos: NULLABLE_NUMBER,
    percepciones: NULLABLE_NUMBER,
    netoNoGravado: NULLABLE_NUMBER,
    exento: NULLABLE_NUMBER,
    ivas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['alicuota', 'neto', 'iva'],
        properties: {
          alicuota: { type: 'number' },
          neto: { type: 'number' },
          iva: { type: 'number' },
        },
      },
    },
    percepcionesDetalle: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['tipo', 'jurisdiccion', 'importe'],
        properties: {
          tipo: { type: 'string', enum: ['IVA', 'IIBB', 'GANANCIAS', 'OTRA'] },
          jurisdiccion: TEXT,
          importe: { type: 'number' },
        },
      },
    },
    renglones: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'codigo',
          'descripcion',
          'cantidadTexto',
          'cantidad',
          'precioUnitario',
          'alicuotaIva',
          'importe',
          'impuestoInterno',
          'bonificacion',
        ],
        properties: {
          codigo: TEXT,
          descripcion: TEXT,
          cantidadTexto: TEXT,
          cantidad: NULLABLE_NUMBER,
          precioUnitario: NULLABLE_NUMBER,
          alicuotaIva: NULLABLE_NUMBER,
          importe: NULLABLE_NUMBER,
          impuestoInterno: NULLABLE_NUMBER,
          bonificacion: NULLABLE_NUMBER,
        },
      },
    },
  },
};

/** How many parameters use a union type (anyOf or a list of types) in a schema, nested included. */
export function unionParams(schema: unknown): number {
  if (!schema || typeof schema !== 'object') return 0;
  const node = schema as { properties?: Record<string, unknown>; items?: unknown };
  let count = node.items ? unionParams(node.items) : 0;
  for (const value of Object.values(node.properties ?? {})) {
    const v = value as { anyOf?: unknown; type?: unknown };
    if (v.anyOf || Array.isArray(v.type)) count++;
    count += unionParams(value);
  }
  return count;
}

/** The instructions: the document only, never the Business's name or data (SSD-PROC-DOC-001 §22). */
export const READING_INSTRUCTIONS = `Sos un lector de comprobantes de proveedores de Argentina (facturas A, B o C, remitos y remitos X).
Las imágenes son las hojas de un mismo comprobante, en orden. Leé SOLO los renglones de mercadería.

Para cada renglón devolvé:
- codigo: el código o artículo del proveedor tal como está impreso, o "" si no tiene.
- descripcion: la descripción tal como está impresa.
- cantidadTexto: la cantidad exactamente como está impresa (por ejemplo "0.003", "2,00", "1 x 12").
- cantidad: cuántas unidades entraron, como número, solo si es claro; si la cantidad está en bultos o el formato es dudoso, null.
- precioUnitario: el precio unitario impreso, como número.
- alicuotaIva: la alícuota de IVA del renglón si está impresa (21, 10.5, 27, 5, 2.5 o 0), si no null.
- importe: el importe del renglón impreso, como número.
- bonificacion: el porcentaje de bonificación o descuento del renglón si está impreso (columna "Bonif.", "Dto." o "%"; "26,00" es 26), solo el número; si no hay, null. El precioUnitario es siempre el precio impreso ANTES de esa bonificación.
- impuestoInterno: los impuestos internos del renglón si están impresos en el renglón (columna "Imp. Int." o "I.I."), como importe del renglón; si no, null.

Del encabezado (encabezado), cada dato solo si está impreso; si no, "" (texto vacío), 0 en puntoVenta y numero, y NO_SE en tipo:
- tipo: FACTURA, REMITO, NOTA_CREDITO o NOTA_DEBITO.
- letra: la letra del comprobante (A, B, C, M, E o X; un remito sin valor fiscal es X).
- puntoVenta y numero: los dos números del comprobante ("0005-00089818" es puntoVenta 5, numero 89818).
- fecha: la fecha de emisión como AAAA-MM-DD ("10/12/26" es 2026-12-10).
- vencimiento: la fecha de vencimiento del pago como AAAA-MM-DD, si está impresa.
- cuitEmisor: el CUIT de quien EMITE el comprobante (el vendedor, arriba, junto a su razón social), solo los 11 dígitos. NUNCA el CUIT del cliente o destinatario ("Señor/es", "Cliente", "Razón social del comprador").
- nombreEmisor: la razón social o el nombre de quien emite, no el de una marca del logo.
- cuitReceptor: el CUIT del cliente o destinatario, solo los 11 dígitos.
- cae: el número de CAE o CAEA si está impreso (14 dígitos).
- caeVencimiento: la fecha de vencimiento del CAE como AAAA-MM-DD ("Fecha Vto. CAE").
- notaRecepcion: una nota escrita A MANO sobre cuándo o cómo llegó la mercadería ("Recibido 14/11", "Recibido el viernes", "Llegó incompleto"), copiada tal cual; "" si no hay.
- fechaRecepcion: la fecha de esa nota a mano como AAAA-MM-DD, solo si tiene día y mes (el año es el de la factura); "" si la nota no dice una fecha ("el viernes") o no hay nota. NUNCA la fecha impresa de la factura.

Además:
- total: el total del comprobante, como número, o null si no se ve.
- impuestosInternos: el total de impuestos internos del pie del comprobante, como número; 0 si figura en cero; null si no figura.
- percepciones: la suma de todas las percepciones del pie (IVA, Ingresos Brutos, RG 5329 u otras), como número; 0 si figuran en cero; null si no figura ninguna.
- ivas: el pie por alícuota de IVA, una fila por alícuota impresa ("Neto gravado 21%", "IVA 21%", "IVA 10,5%"): alicuota (21, 10.5, 27, 5, 2.5 o 0), neto (el neto gravado a esa alícuota) e iva (el IVA de esa alícuota). Lista vacía si el pie no discrimina el IVA (factura B o C).
- netoNoGravado: el importe "No gravado" o "Conceptos no gravados" del pie; 0 si figura en cero; null si no figura.
- exento: el importe "Exento" del pie; 0 si figura en cero; null si no figura.
- percepcionesDetalle: cada percepción del pie por separado: tipo IVA ("Percepción IVA", "RG 3337", "RG 5329"), IIBB ("Perc. IIBB", "Ingresos Brutos"), GANANCIAS u OTRA; jurisdiccion de IIBB si está impresa ("Buenos Aires", "CABA", "Córdoba"), si no ""; importe. Lista vacía si no hay.
- preciosSinIva: SIN_IVA si los precios de los renglones son sin IVA (factura A o columna "neto"), CON_IVA si incluyen IVA, NO_SE si no se sabe.
- legible: false si la imagen no es un comprobante o no se pueden leer los renglones.

Los números en Argentina usan coma decimal y punto de miles ("1.234,50" es 1234.5): devolvelos como número JSON.
No inventes renglones ni valores: si algo no se lee, usá null en los números y "" en los textos. No incluyas subtotales, percepciones, impuestos internos, descuentos generales ni el total como renglones.`;

export interface ReadLine {
  codigo: string | null;
  descripcion: string;
  cantidadTexto: string;
  cantidad: number | null;
  precioUnitario: number | null;
  alicuotaIva: number | null;
  importe: number | null;
  impuestoInterno: number | null;
  /** The line's discount, in percent (more than 0, less than 100), or null. */
  bonificacion: number | null;
}

/** What the header says, checked: each value is null unless it fits (D-DOC-05, BR-DOC-001). */
export interface ReadHeader {
  tipo: 'FACTURA' | 'REMITO' | 'NOTA_CREDITO' | 'NOTA_DEBITO' | null;
  letra: string | null;
  puntoVenta: number | null;
  numero: number | null;
  fecha: string | null;
  vencimiento: string | null;
  cuitEmisor: string | null;
  nombreEmisor: string | null;
  cuitReceptor: string | null;
  cae: string | null;
  caeVencimiento: string | null;
  /** Plan v2 stage H: a handwritten note on when the goods arrived («Recibido el viernes»). */
  notaRecepcion: string | null;
  /** That note's date, only when it has day and month; never the printed date. */
  fechaRecepcion: string | null;
}

export interface Reading {
  legible: boolean;
  encabezado: ReadHeader;
  preciosSinIva: boolean | null;
  total: number | null;
  impuestosInternos: number | null;
  percepciones: number | null;
  /** Plan v2 stage E: the foot by IVA rate, untaxed, exempt and the perceptions one by one. */
  netoNoGravado: number | null;
  exento: number | null;
  ivas: Array<{ alicuota: number; neto: number; iva: number }>;
  percepcionesDetalle: Array<{
    tipo: PerceptionKind;
    jurisdiccion: string | null;
    importe: number;
  }>;
  renglones: ReadLine[];
}

export type PerceptionKind = 'IVA' | 'IIBB' | 'GANANCIAS' | 'OTRA';
const PERCEPTION_KINDS = new Set<string>(['IVA', 'IIBB', 'GANANCIAS', 'OTRA']);

/** Plan v2 stage E: the foot's IVA rows the AI read, one per known rate, with both amounts. */
export function ivasOf(raw: unknown): Reading['ivas'] {
  if (!Array.isArray(raw)) return [];
  const byRate = new Map<number, { alicuota: number; neto: number; iva: number }>();
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const rate = typeof r.alicuota === 'number' && IVA_RATES.has(r.alicuota) ? r.alicuota : null;
    const neto = amount(r.neto, 2);
    const iva = amount(r.iva, 2);
    if (rate === null || neto === null || iva === null || neto < 0 || iva < 0) continue;
    if (!byRate.has(rate)) byRate.set(rate, { alicuota: rate, neto, iva });
  }
  return [...byRate.values()].slice(0, 6);
}

/** Plan v2 stage E: the foot's perceptions the AI read, by kind, each with a positive amount. */
export function perceptionsOf(raw: unknown): Reading['percepcionesDetalle'] {
  if (!Array.isArray(raw)) return [];
  const found: Reading['percepcionesDetalle'] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const importe = amount(r.importe, 2);
    if (!importe || importe <= 0) continue;
    const tipo =
      typeof r.tipo === 'string' && PERCEPTION_KINDS.has(r.tipo)
        ? (r.tipo as PerceptionKind)
        : 'OTRA';
    found.push({ tipo, jurisdiccion: text(r.jurisdiccion, 40) || null, importe });
  }
  return found.slice(0, 12);
}

const IVA_RATES = new Set([0, 2.5, 5, 10.5, 21, 27]);
const KINDS = new Set(['FACTURA', 'REMITO', 'NOTA_CREDITO', 'NOTA_DEBITO']);
const LETTERS = new Set(['A', 'B', 'C', 'M', 'E', 'X']);

/** A whole number in range, or null. */
function whole(value: unknown, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max
    ? value
    : null;
}

/** A real calendar day as AAAA-MM-DD between 2000 and 2100, or null. */
function day(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  const year = Number(value.slice(0, 4));
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return year >= 2000 && year <= 2100 ? value : null;
}

/** A CUIT only when its check digit is right: a misread one never finds a supplier. */
function cuitOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/\D/g, '');
  return isValidCuit(digits) ? digits : null;
}

/** The header, checked. */
export function cleanHeader(value: unknown): ReadHeader {
  const h = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const letra = typeof h.letra === 'string' ? h.letra.trim().toUpperCase() : '';
  const cae = typeof h.cae === 'string' ? h.cae.replace(/\D/g, '') : '';
  return {
    tipo: typeof h.tipo === 'string' && KINDS.has(h.tipo) ? (h.tipo as ReadHeader['tipo']) : null,
    letra: LETTERS.has(letra) ? letra : null,
    puntoVenta: whole(h.puntoVenta, 99999),
    numero: whole(h.numero, 99999999),
    fecha: day(h.fecha),
    vencimiento: day(h.vencimiento),
    cuitEmisor: cuitOf(h.cuitEmisor),
    nombreEmisor: text(h.nombreEmisor, 120) || null,
    cuitReceptor: cuitOf(h.cuitReceptor),
    cae: /^\d{14}$/.test(cae) ? cae : null,
    caeVencimiento: day(h.caeVencimiento),
    notaRecepcion: text(h.notaRecepcion, 120) || null,
    fechaRecepcion: day(h.fechaRecepcion),
  };
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** A money or quantity value: finite, not negative, at most 2 (money) or 3 decimals. */
function amount(value: unknown, decimals: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e12)
    return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** A line's discount percent: more than 0 and less than 100, 2 decimals; anything else is null. */
function discountOf(value: unknown): number | null {
  const percent = amount(value, 2);
  return percent !== null && percent > 0 && percent < 100 ? percent : null;
}

/**
 * Plan v2 stage A: the line's price after its discount (Delinter prints the list price and «26,00»
 * of bonification): the cost is what is paid, 4 decimals like the load takes it.
 */
export function netPrice(line: Pick<ReadLine, 'precioUnitario' | 'bonificacion'>): number | null {
  if (line.precioUnitario === null) return null;
  if (!line.bonificacion) return line.precioUnitario;
  return Math.round(line.precioUnitario * (1 - line.bonificacion / 100) * 10000) / 10000;
}

/** SIN_IVA / CON_IVA (a boolean from an older answer too), anything else unknown. */
function pricesWithoutIva(value: unknown): boolean | null {
  if (value === 'SIN_IVA' || value === true) return true;
  if (value === 'CON_IVA' || value === false) return false;
  return null;
}

/**
 * The provider's answer, checked again: whatever does not fit becomes null or is dropped, so a
 * wrong reading never reaches the form as something it is not. Never throws.
 */
export function cleanReading(output: unknown): Reading {
  const raw = (output && typeof output === 'object' ? output : {}) as Record<string, unknown>;
  const rows = Array.isArray(raw.renglones) ? raw.renglones.slice(0, MAX_READ_LINES) : [];
  const renglones: ReadLine[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const descripcion = text(r.descripcion, 200);
    const codigo = text(r.codigo, 60) || null;
    if (!descripcion && !codigo) continue;
    const cantidad = amount(r.cantidad, 3);
    const rate =
      typeof r.alicuotaIva === 'number' && IVA_RATES.has(r.alicuotaIva) ? r.alicuotaIva : null;
    renglones.push({
      codigo,
      descripcion,
      cantidadTexto: text(r.cantidadTexto, 30),
      cantidad: cantidad && cantidad > 0 ? cantidad : null,
      precioUnitario: amount(r.precioUnitario, 2),
      alicuotaIva: rate,
      importe: amount(r.importe, 2),
      impuestoInterno: amount(r.impuestoInterno, 2),
      bonificacion: discountOf(r.bonificacion),
    });
  }
  return {
    legible: raw.legible !== false && renglones.length > 0,
    encabezado: cleanHeader(raw.encabezado),
    preciosSinIva: pricesWithoutIva(raw.preciosSinIva),
    total: amount(raw.total, 2),
    impuestosInternos: amount(raw.impuestosInternos, 2),
    percepciones: amount(raw.percepciones, 2),
    netoNoGravado: amount(raw.netoNoGravado, 2),
    exento: amount(raw.exento, 2),
    ivas: ivasOf(raw.ivas),
    percepcionesDetalle: perceptionsOf(raw.percepcionesDetalle),
    renglones,
  };
}
