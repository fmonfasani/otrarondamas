import type { Reading } from '../../purchases/document-reading';

/**
 * Plan v2 stage I «Juego de prueba»: a reading checked against what a person wrote down from the
 * same photo, line by line. Pure and offline: it scores saved answers, it never calls the AI.
 */
export interface ExpectedLine {
  codigo: string | null;
  /** Quantity in the unit the line bills, as a person reads it (3.000 of Fargo is 3). */
  cantidad: number;
  precioUnitario: number | null;
}

export interface ExpectedDocument {
  encabezado: Partial<Record<HeaderField, string | number | null>>;
  total: number | null;
  renglones: ExpectedLine[];
}

const HEADER_FIELDS = [
  'tipo',
  'letra',
  'puntoVenta',
  'numero',
  'fecha',
  'cuitEmisor',
  'cae',
] as const;
type HeaderField = (typeof HEADER_FIELDS)[number];

export interface DocumentScore {
  /** Header fields right / written down. */
  encabezado: [number, number];
  /** Expected lines found, with quantity right and with price right. */
  renglones: { esperados: number; encontrados: number; cantidad: number; precio: number };
  /** Lines read that the person did not write down. */
  sobrantes: number;
  totalBien: boolean;
  /** What was wrong, to look at next to the photo. */
  errores: string[];
}

const near = (a: number | null, b: number | null, tolerance: number) =>
  a !== null && b !== null && Math.abs(a - b) <= tolerance;

const normCode = (code: string | null) => (code ?? '').replace(/\s+/g, '').toUpperCase();

export function scoreReading(expected: ExpectedDocument, reading: Reading): DocumentScore {
  const errores: string[] = [];
  let right = 0;
  let written = 0;
  for (const field of HEADER_FIELDS) {
    if (!(field in expected.encabezado)) continue;
    written += 1;
    const want = expected.encabezado[field];
    const got = reading.encabezado[field];
    if (want === got) right += 1;
    else errores.push(`encabezado.${field}: leyó ${String(got)}, es ${String(want)}`);
  }

  const pending = [...reading.renglones];
  let found = 0;
  let quantity = 0;
  let price = 0;
  expected.renglones.forEach((line, index) => {
    const at = line.codigo
      ? pending.findIndex((r) => normCode(r.codigo) === normCode(line.codigo))
      : pending.findIndex((r) => near(r.cantidad, line.cantidad, 0.001));
    if (at < 0) {
      errores.push(`renglón ${index + 1} (${line.codigo ?? 'sin código'}): no lo leyó`);
      return;
    }
    const [read] = pending.splice(at, 1);
    found += 1;
    if (near(read.cantidad, line.cantidad, 0.001)) quantity += 1;
    else
      errores.push(
        `renglón ${index + 1} (${line.codigo ?? 'sin código'}): cantidad ${String(read.cantidad)}, es ${line.cantidad}`,
      );
    if (line.precioUnitario === null || near(read.precioUnitario, line.precioUnitario, 0.01))
      price += 1;
    else
      errores.push(
        `renglón ${index + 1} (${line.codigo ?? 'sin código'}): precio ${String(read.precioUnitario)}, es ${line.precioUnitario}`,
      );
  });
  const totalBien = expected.total === null || near(reading.total, expected.total, 0.01);
  if (!totalBien) errores.push(`total: leyó ${String(reading.total)}, es ${expected.total}`);
  return {
    encabezado: [right, written],
    renglones: {
      esperados: expected.renglones.length,
      encontrados: found,
      cantidad: quantity,
      precio: price,
    },
    sobrantes: pending.length,
    totalBien,
    errores,
  };
}

/** One line per document and model, to read in the console. */
export function scoreLine(model: string, photo: string, s: DocumentScore): string {
  const r = s.renglones;
  return `${model} · ${photo}: encabezado ${s.encabezado[0]}/${s.encabezado[1]}, renglones ${r.encontrados}/${r.esperados}, cantidades ${r.cantidad}/${r.esperados}, precios ${r.precio}/${r.esperados}, sobran ${s.sobrantes}, total ${s.totalBien ? 'bien' : 'mal'}`;
}
