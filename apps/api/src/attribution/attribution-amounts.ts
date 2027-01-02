import { Prisma } from '@prisma/client';

const ZERO = new Prisma.Decimal(0);

/** What is left of an attribution after its adjustments (which are negative). */
export function balanceOf(
  monto: Prisma.Decimal,
  adjustments: readonly { monto: Prisma.Decimal }[],
): Prisma.Decimal {
  return adjustments.reduce((left, a) => left.plus(a.monto), monto);
}

/**
 * BR-ATR-010/011 — what a voided sale or a return takes off: all that is left when nothing of the
 * sale stands any more, otherwise the products returned, never more than what is left.
 */
export function takenOff(
  left: Prisma.Decimal,
  change: { todo: boolean; devuelto: Prisma.Decimal },
): Prisma.Decimal {
  if (left.lte(ZERO)) return ZERO;
  return change.todo ? left : Prisma.Decimal.min(left, change.devuelto);
}

export type RecordRow = {
  codeId: string;
  montoAtribuido: Prisma.Decimal;
  estado: string;
  AttributionAdjustment: readonly { monto: Prisma.Decimal }[];
};

export type Totals = { ventas: number; montoNeto: string; reversiones: number };

/** Sales that stand, their net amount and how many were reverted whole. Summed here: the
 * company-scope extension has no groupBy. */
export function totalsOf(rows: readonly RecordRow[]): Totals {
  const standing = rows.filter((r) => r.estado === 'VIGENTE');
  return {
    ventas: standing.length,
    montoNeto: standing
      .reduce((sum, r) => sum.plus(balanceOf(r.montoAtribuido, r.AttributionAdjustment)), ZERO)
      .toFixed(2),
    reversiones: rows.length - standing.length,
  };
}
