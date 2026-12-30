import { describeAction } from '../auditoria/audit-catalog';
import { COST_FIELDS } from './cost-visibility';

/**
 * SSD-CAT-001 D-CAT-04 A (Owner, 2026-12-21): the price history of a product is read from the
 * audit trail, with no table of its own. Every price and cost change is already recorded there
 * (OR-B4-041): edits, bulk updates, imports, an applied suggestion and the cost a purchase or the
 * opening stock leaves.
 */

/** The price fields a history line shows, in the order a person reads them. */
export const PRICE_HISTORY_FIELDS = [
  'precioMinorista',
  'precioMayorista',
  'descuentoPorcentaje',
  'costo',
  'costoPromedio',
  'precioSugerido',
] as const;

export type PriceHistoryField = (typeof PRICE_HISTORY_FIELDS)[number];

/** How many audit rows are read, and how many history lines go back at most. */
export const PRICE_HISTORY_READ = 200;
export const PRICE_HISTORY_LIMIT = 50;

export type PriceHistoryRow = {
  id: string;
  fechaHora: Date;
  accion: string;
  entidadAfectada: string;
  usuarioId: string | null;
  valoresAnteriores: unknown;
  valoresPosteriores: unknown;
  motivo: string | null;
  Usuario: { id: string; nombre: string } | null;
};

export type PriceHistoryLine = {
  id: string;
  fecha: Date;
  accion: string;
  nombre: string;
  cambios: Array<{ campo: PriceHistoryField; antes: number | null; despues: number | null }>;
  motivo: string | null;
  persona: { id: string; nombre: string } | null;
};

const asObject = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Audit values are stored as numbers (or Decimals serialized as strings); empty is null. */
function amount(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * The price changes of one audit row. A creation (no «before») shows the prices it started
 * with. Any other row compares only the fields it recorded on both sides: a cost entry records
 * the retail price only after the change, as context, and that is not a price change.
 */
export function priceChangesOf(antes: unknown, despues: unknown): PriceHistoryLine['cambios'] {
  const before = asObject(antes);
  const after = asObject(despues);
  if (!after) return [];
  return PRICE_HISTORY_FIELDS.flatMap((campo) => {
    if (!(campo in after)) return [];
    const now = amount(after[campo]);
    if (!before) return now === null ? [] : [{ campo, antes: null, despues: now }];
    if (!(campo in before)) return [];
    const was = amount(before[campo]);
    return was === now ? [] : [{ campo, antes: was, despues: now }];
  });
}

/**
 * The history lines of a product, newest first. Who made each change follows the audit rule
 * (OR-B4-041): whoever sees the whole trail (AUDIT_VIEW_ALL) sees every name; anyone else sees
 * only their own and the rest without a name. Prices are not hidden: whoever sees the catalog
 * already sees them. Costs are, from who may not see them (SSD-SRC-001 D-SRC-05 A).
 */
export function priceHistory(
  rows: readonly PriceHistoryRow[],
  viewer: { usuarioId: string; todo: boolean; costos?: boolean },
): PriceHistoryLine[] {
  const lines: PriceHistoryLine[] = [];
  for (const row of rows) {
    const cambios = priceChangesOf(row.valoresAnteriores, row.valoresPosteriores).filter(
      (c) => viewer.costos !== false || !(COST_FIELDS as readonly string[]).includes(c.campo),
    );
    if (cambios.length === 0) continue;
    const visible = viewer.todo || (row.usuarioId !== null && row.usuarioId === viewer.usuarioId);
    lines.push({
      id: row.id,
      fecha: row.fechaHora,
      accion: row.accion,
      nombre: describeAction(row.accion, row.entidadAfectada).nombre,
      cambios,
      motivo: row.motivo,
      persona: visible && row.Usuario ? { id: row.Usuario.id, nombre: row.Usuario.nombre } : null,
    });
    if (lines.length === PRICE_HISTORY_LIMIT) break;
  }
  return lines;
}
