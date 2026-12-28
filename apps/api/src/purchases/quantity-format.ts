/**
 * SSD-PROC-DOC-001 D-DOC-07: how a supplier writes the quantity of a line, and what it means in
 * base units. Pure functions, with the cases seen on real documents (catalog of formats):
 * - UNIDADES: `3.000` (Fargo) is 3, `2.00` (Don Bosco) is 2, `5 Und` (Impersur) is 5.
 * - BULTOS_PUNTO_UNIDADES: `0.003` (Junival) is 3 units and `1.000` is 1 box; `0.006` (Delinter) is 6.
 * - COLUMNA_UNIDAD: boxes and units in two columns, `0 14` (DSP) is 14 units.
 * A pack written out, `3 Caja x 12` (Córdobadrinks), is 36 whatever the format.
 */

export const QUANTITY_FORMATS = ['UNIDADES', 'BULTOS_PUNTO_UNIDADES', 'COLUMNA_UNIDAD'] as const;
export type QuantityFormat = (typeof QUANTITY_FORMATS)[number];

/** What a printed quantity means: boxes and loose units, and their total when the box is known. */
export interface QuantityMeaning {
  bultos: number;
  sueltas: number;
  /** In base units; null when it has boxes and nobody knows how many units a box holds. */
  unidades: number | null;
}

export type QuantityMeanings = Record<QuantityFormat, QuantityMeaning | null>;

/** A learned example: the printed quantity and the units the person confirmed. */
export interface QuantityExample {
  texto: string;
  unidades: number;
  porBulto: number | null;
}

const NUMBER = /\d+(?:[.,]\d+)*/g;
const PACK = /^(\d+(?:[.,]\d+)?)\s*[a-záéíóúñ.]*\s*x\s*(\d{1,4})$/;

/** An Argentine or plain number: the last separator is the decimal one («1.234,50», «3.000», «2,00»). */
function decimalOf(token: string): number | null {
  const last = Math.max(token.lastIndexOf('.'), token.lastIndexOf(','));
  const whole = last < 0 ? token : token.slice(0, last).replace(/[.,]/g, '');
  const fraction = last < 0 ? '' : token.slice(last + 1);
  const value = Number(fraction ? `${whole}.${fraction}` : whole);
  return Number.isFinite(value) ? value : null;
}

const round = (value: number) => Math.round(value * 10000) / 10000;

function meaning(bultos: number, sueltas: number, porBulto: number | null): QuantityMeaning | null {
  if (bultos < 0 || sueltas < 0 || bultos + sueltas === 0) return null;
  const unidades = bultos === 0 ? sueltas : porBulto ? bultos * porBulto + sueltas : null;
  return { bultos, sueltas, unidades: unidades === null ? null : round(unidades) };
}

/** The printed quantity read in each of the three formats (`porBulto`: units in the supplier's box). */
export function quantityMeanings(text: string, porBulto: number | null): QuantityMeanings {
  const none: QuantityMeanings = {
    UNIDADES: null,
    BULTOS_PUNTO_UNIDADES: null,
    COLUMNA_UNIDAD: null,
  };
  const clean = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!clean || clean.startsWith('-')) return none;
  const box = porBulto && porBulto > 0 ? porBulto : null;

  const pack = PACK.exec(clean);
  if (pack) {
    const count = decimalOf(pack[1]);
    const size = Number(pack[2]);
    const written = count && size ? meaning(count, 0, size) : null;
    return { UNIDADES: written, BULTOS_PUNTO_UNIDADES: written, COLUMNA_UNIDAD: written };
  }

  const tokens = clean.match(NUMBER) ?? [];
  if (tokens.length === 2) {
    const [boxes, loose] = tokens.map(decimalOf);
    const integers =
      boxes !== null && loose !== null && Number.isInteger(boxes) && Number.isInteger(loose);
    return { ...none, COLUMNA_UNIDAD: integers ? meaning(boxes, loose, box) : null };
  }
  if (tokens.length !== 1) return none;

  const token = tokens[0];
  const value = decimalOf(token);
  const units = value === null ? null : meaning(0, round(value), box);
  const split = /^(\d+)[.,](\d{1,3})$/.exec(token);
  const boxes = split
    ? meaning(Number(split[1]), Number(split[2]), box)
    : /^\d+$/.test(token)
      ? meaning(Number(token), 0, box)
      : null;
  return { UNIDADES: units, BULTOS_PUNTO_UNIDADES: boxes, COLUMNA_UNIDAD: units };
}

/**
 * The units in the supplier's box from the line's description («ANDES ORIG ROJA 1L X12» → 12),
 * never a weight or a volume («TAKIS INTENSE X 85G» → null).
 */
export function boxSizeFromDescription(description: string): number | null {
  const found =
    /\bx\s?(\d{1,3})(?![\d.,]*\s*(?:g|gr|grs|kg|ml|cc|l|lt|lts|cm|mm|m|mts|un\.?\s*\d))\b/i.exec(
      description,
    );
  const size = found ? Number(found[1]) : 0;
  return size >= 2 ? size : null;
}

const same = (a: number | null | undefined, b: number) => a != null && Math.abs(a - b) < 0.0001;

/**
 * D-DOC-07, learned at the first confirmed load: the format that explains every confirmed
 * quantity, when at least one line reads differently in another format. Null when the lines
 * cannot tell (`20` is 20 in all of them) or when none explains them all.
 */
export function learnFormat(examples: readonly QuantityExample[]): QuantityFormat | null {
  const read = examples.map((e) => ({ e, m: quantityMeanings(e.texto, e.porBulto) }));
  const telling = read.some(({ e, m }) =>
    QUANTITY_FORMATS.some((f) => m[f]?.unidades != null && !same(m[f]?.unidades, e.unidades)),
  );
  if (!telling) return null;
  const fits = QUANTITY_FORMATS.filter((f) =>
    read.every(({ e, m }) => same(m[f]?.unidades, e.unidades)),
  );
  if (fits.length === 1) return fits[0];
  // One number per line reads the same as units or as a units column: units is the plain one.
  const plain = fits.length === 2 && fits.includes('UNIDADES') && fits.includes('COLUMNA_UNIDAD');
  return plain ? 'UNIDADES' : null;
}

/**
 * The units a line enters with: the supplier's format when it is known; otherwise what all three
 * formats agree on; otherwise what the AI read when sure (`fallback`), or nothing.
 */
export function unitsOf(
  meanings: QuantityMeanings,
  format: QuantityFormat | null,
  fallback: number | null,
): number | null {
  if (format) return meanings[format]?.unidades ?? null;
  const values = QUANTITY_FORMATS.map((f) => meanings[f]?.unidades);
  const first = values[0];
  if (first != null && values.every((v) => same(v, first))) return first;
  return fallback;
}

/** What a read line costs per base unit, and whether its printed price was for the whole box. */
export interface UnitCost {
  costo: number;
  precioPorBulto: boolean;
}

/**
 * The cost per base unit of a read line. Some suppliers print the price of the box and count loose
 * units (Delinter: 6 units of «X12» at 38.164,04 make 19.082,02): when the line's amount only adds
 * up with the price split by the box, that split is the cost. Otherwise the printed price is
 * already per unit. Null without a price.
 */
export function unitCostOf(
  units: number | null,
  price: number | null,
  amount: number | null,
  porBulto: number | null,
): UnitCost | null {
  if (price === null) return null;
  const perUnit = { costo: price, precioPorBulto: false };
  if (!units || amount === null || !porBulto || porBulto < 2) return perUnit;
  const close = (value: number) => Math.abs(value - amount) <= Math.max(1, amount * 0.01);
  if (close(units * price)) return perUnit;
  const split = price / porBulto;
  return close(units * split)
    ? { costo: Math.round(split * 10000) / 10000, precioPorBulto: true }
    : perUnit;
}
