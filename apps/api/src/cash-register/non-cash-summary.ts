import { Prisma } from '@prisma/client';
import { CARD_METHODS } from '../payments/payment-methods';
import { totalsByMethod } from '../payments/payments-query.service';

/**
 * BR-CASH-045 / D-CASH-27 (Owner, 2026-12-17): the non-cash methods taken at the counter. What
 * the shift collected with them is shown at the count and the closing for information only: the
 * register holds only cash (D-CASH-12), so it never adds to the expected cash or the difference.
 * D-CASH-28: debit and credit card count here too, each on its own line.
 */
export const NON_CASH_METHODS = ['transferencia', 'QR', ...CARD_METHODS] as const;

/** Approved non-cash payments of one shift: total and one line per method. */
export function nonCashSummary(rows: ReadonlyArray<{ medio: string; monto: Prisma.Decimal }>) {
  const total = rows.reduce((sum, row) => sum.plus(row.monto), new Prisma.Decimal(0));
  return { medios: totalsByMethod([...rows]), total: total.toFixed(2) };
}

/** Prisma filter for the approved non-cash payments made between opening and closing. */
export function nonCashWhere(
  companyId: string,
  from: Date,
  to: Date | null,
): Prisma.PagoWhereInput {
  return {
    businessId: companyId,
    estado: 'APROBADO',
    medio: { in: [...NON_CASH_METHODS] },
    createdAt: { gte: from, ...(to ? { lt: to } : {}) },
  };
}
