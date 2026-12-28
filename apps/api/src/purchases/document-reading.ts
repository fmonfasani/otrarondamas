/**
 * SSD-PROC-DOC-001 D-DOC-05 (E2): what the AI is asked when it reads the lines of a supplier's
 * invoice or delivery note, and how its answer is checked before anyone sees it. Pure functions:
 * the service sends them through the shared AI (src/ai).
 */

export const MAX_READ_LINES = 120;

/** The JSON the provider must answer (structured outputs: no numeric limits, nullable by anyOf). */
export const READING_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['legible', 'preciosSinIva', 'total', 'renglones'],
  properties: {
    legible: { type: 'boolean' },
    preciosSinIva: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
    total: { anyOf: [{ type: 'number' }, { type: 'null' }] },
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
        ],
        properties: {
          codigo: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          descripcion: { type: 'string' },
          cantidadTexto: { type: 'string' },
          cantidad: { anyOf: [{ type: 'number' }, { type: 'null' }] },
          precioUnitario: { anyOf: [{ type: 'number' }, { type: 'null' }] },
          alicuotaIva: { anyOf: [{ type: 'number' }, { type: 'null' }] },
          importe: { anyOf: [{ type: 'number' }, { type: 'null' }] },
        },
      },
    },
  },
};

/** The instructions: the document only, never the Business's name or data (SSD-PROC-DOC-001 §22). */
export const READING_INSTRUCTIONS = `Sos un lector de comprobantes de proveedores de Argentina (facturas A, B o C, remitos y remitos X).
Las imágenes son las hojas de un mismo comprobante, en orden. Leé SOLO los renglones de mercadería.

Para cada renglón devolvé:
- codigo: el código o artículo del proveedor tal como está impreso, o null si no tiene.
- descripcion: la descripción tal como está impresa.
- cantidadTexto: la cantidad exactamente como está impresa (por ejemplo "0.003", "2,00", "1 x 12").
- cantidad: cuántas unidades entraron, como número, solo si es claro; si la cantidad está en bultos o el formato es dudoso, null.
- precioUnitario: el precio unitario impreso, como número.
- alicuotaIva: la alícuota de IVA del renglón si está impresa (21, 10.5, 27, 5, 2.5 o 0), si no null.
- importe: el importe del renglón impreso, como número.

Además:
- total: el total del comprobante, como número, o null si no se ve.
- preciosSinIva: true si los precios de los renglones son sin IVA (factura A o columna "neto"), false si incluyen IVA, null si no se sabe.
- legible: false si la imagen no es un comprobante o no se pueden leer los renglones.

Los números en Argentina usan coma decimal y punto de miles ("1.234,50" es 1234.5): devolvelos como número JSON.
No inventes renglones ni valores: si algo no se lee, usá null. No incluyas subtotales, percepciones, descuentos generales ni el total como renglones.`;

export interface ReadLine {
  codigo: string | null;
  descripcion: string;
  cantidadTexto: string;
  cantidad: number | null;
  precioUnitario: number | null;
  alicuotaIva: number | null;
  importe: number | null;
}

export interface Reading {
  legible: boolean;
  preciosSinIva: boolean | null;
  total: number | null;
  renglones: ReadLine[];
}

const IVA_RATES = new Set([0, 2.5, 5, 10.5, 21, 27]);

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
    });
  }
  return {
    legible: raw.legible !== false && renglones.length > 0,
    preciosSinIva: typeof raw.preciosSinIva === 'boolean' ? raw.preciosSinIva : null,
    total: amount(raw.total, 2),
    renglones,
  };
}
