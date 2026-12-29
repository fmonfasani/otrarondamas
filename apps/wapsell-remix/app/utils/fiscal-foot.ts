import { parseArsNumber } from '~/utils/format';

/**
 * Plan v2 stage E (SPEC-ACC-001 §37.3): the foot of a supplier's document as the purchase book
 * needs it: net and IVA by rate, untaxed, exempt, and the perceptions one by one. The screen keeps
 * what is typed as text; the body sends numbers.
 */
export const IVA_RATES = ['21', '10,5', '27', '5', '2,5', '0'] as const;
export const PERCEPTION_KINDS = [
  { value: 'IVA', label: 'IVA' },
  { value: 'IIBB', label: 'Ingresos Brutos' },
  { value: 'GANANCIAS', label: 'Ganancias' },
  { value: 'OTRA', label: 'Otra' },
] as const;
export type PerceptionKind = (typeof PERCEPTION_KINDS)[number]['value'];

export interface FootIva {
  alicuota: string;
  neto: string;
  iva: string;
}

export interface FootPerception {
  tipo: PerceptionKind;
  jurisdiccion: string;
  importe: string;
}

export interface FiscalFoot {
  ivas: FootIva[];
  netoNoGravado: string;
  exento: string;
  percepcionesDetalle: FootPerception[];
}

export const emptyFoot = (): FiscalFoot => ({ ivas: [], netoNoGravado: '', exento: '', percepcionesDetalle: [] });

/** What the AI read of the foot. */
export interface ReadFoot {
  ivas?: Array<{ alicuota: number; neto: number; iva: number }>;
  netoNoGravado?: number | null;
  exento?: number | null;
  percepcionesDetalle?: Array<{ tipo: PerceptionKind; jurisdiccion: string | null; importe: number }>;
}

const decimal = (value: number) => String(value).replace('.', ',');

export function isEmptyFoot(foot: FiscalFoot | undefined): boolean {
  return !foot || (!foot.ivas.length && !foot.percepcionesDetalle.length && !foot.netoNoGravado.trim() && !foot.exento.trim());
}

/** The foot read from the photo, only while the person has not typed one. */
export function footFromReading(foot: FiscalFoot | undefined, read: ReadFoot): FiscalFoot | undefined {
  if (!isEmptyFoot(foot)) return foot;
  const made: FiscalFoot = {
    ivas: (read.ivas ?? []).map((r) => ({ alicuota: decimal(r.alicuota), neto: decimal(r.neto), iva: decimal(r.iva) })),
    netoNoGravado: read.netoNoGravado ? decimal(read.netoNoGravado) : '',
    exento: read.exento ? decimal(read.exento) : '',
    percepcionesDetalle: (read.percepcionesDetalle ?? []).map((p) => ({
      tipo: p.tipo,
      jurisdiccion: p.jurisdiccion ?? '',
      importe: decimal(p.importe),
    })),
  };
  return isEmptyFoot(made) ? foot : made;
}

const money = (value: string) => {
  const n = parseArsNumber(value);
  return n === null || Number.isNaN(n) || n < 0 ? null : Math.round(n * 100) / 100;
};

export type FootBody = {
  ivas?: Array<{ alicuota: number; neto: number; iva: number }>;
  netoNoGravado?: number;
  exento?: number;
  percepcionesDetalle?: Array<{ tipo: PerceptionKind; jurisdiccion?: string; importe: number }>;
};

/**
 * The foot's body, or what to fix. A blank row is left out; the perceptions one by one must add up
 * to the total typed, as the API checks it.
 */
export function footBody(foot: FiscalFoot | undefined, perceptionsTotal: number): { ok: true; body: FootBody } | { ok: false; message: string } {
  if (!foot) return { ok: true, body: {} };
  const ivas: NonNullable<FootBody['ivas']> = [];
  for (const row of foot.ivas) {
    if (!row.neto.trim() && !row.iva.trim()) continue;
    const alicuota = Number(row.alicuota.replace(',', '.'));
    const neto = money(row.neto);
    const iva = money(row.iva);
    if (neto === null || iva === null) return { ok: false, message: `Revisá el neto y el IVA del ${row.alicuota}%.` };
    if (ivas.some((r) => r.alicuota === alicuota)) return { ok: false, message: `El IVA ${row.alicuota}% está dos veces: juntalo en una fila.` };
    ivas.push({ alicuota, neto, iva });
  }
  const detalle: NonNullable<FootBody['percepcionesDetalle']> = [];
  for (const row of foot.percepcionesDetalle) {
    if (!row.importe.trim()) continue;
    const importe = money(row.importe);
    if (!importe) return { ok: false, message: 'Revisá el importe de cada percepción.' };
    const jurisdiccion = row.jurisdiccion.trim().slice(0, 40);
    detalle.push({ tipo: row.tipo, ...(jurisdiccion ? { jurisdiccion } : {}), importe });
  }
  const sum = Math.round(detalle.reduce((acc, p) => acc + p.importe, 0) * 100) / 100;
  if (detalle.length && Math.abs(sum - perceptionsTotal) > 0.01) {
    return {
      ok: false,
      message: `Las percepciones del pie suman ${decimal(sum)} y el total de percepciones dice ${decimal(perceptionsTotal)}. Corregí una de las dos.`,
    };
  }
  const netoNoGravado = foot.netoNoGravado.trim() ? money(foot.netoNoGravado) : 0;
  const exento = foot.exento.trim() ? money(foot.exento) : 0;
  if (netoNoGravado === null) return { ok: false, message: 'Revisá el importe no gravado.' };
  if (exento === null) return { ok: false, message: 'Revisá el importe exento.' };
  return {
    ok: true,
    body: {
      ...(ivas.length ? { ivas } : {}),
      ...(netoNoGravado ? { netoNoGravado } : {}),
      ...(exento ? { exento } : {}),
      ...(detalle.length ? { percepcionesDetalle: detalle } : {}),
    },
  };
}
