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

/** §28.D (Owner 2027-01-02): a code is worth a look from this many sales and this share taken back. */
export const REVIEW = { ventas: 10, porcentaje: 30 } as const;

/** What a code brought in, if enough of it was voided or returned whole; null when all is well. */
export function toReview(rows: readonly { estado: string }[]) {
  const ventas = rows.length;
  const revertidas = rows.filter((r) => r.estado === 'REVERTIDA').length;
  // Compared without rounding: 29.6% is not 30%.
  if (ventas < REVIEW.ventas || revertidas * 100 < ventas * REVIEW.porcentaje) return null;
  return { ventas, revertidas, porcentaje: Math.round((revertidas / ventas) * 100) };
}
