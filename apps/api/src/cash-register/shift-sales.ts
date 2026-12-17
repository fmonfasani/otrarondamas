import { Prisma } from '@prisma/client';

/**
 * KPI «Ventas del turno» (Owner, 2026-12-17: in-person and online sales). No sale is tied to a
 * shift, so, like the transfer and QR summary (D-CASH-27), it takes the sales made while the shift
 * was open. A voided sale doesn't count; the sale born from a delivered order counts once.
 */
export function shiftSalesWhere(
  companyId: string,
  from: Date,
  to: Date | null,
): Prisma.VentaWhereInput {
  return {
    businessId: companyId,
    estado: { not: 'ANULADA' },
    createdAt: { gte: from, ...(to ? { lt: to } : {}) },
  };
}

/** How many sales and for how much, in total and by channel (presencial, online). */
export function shiftSalesSummary(rows: ReadonlyArray<{ canal: string; total: Prisma.Decimal }>) {
  const zero = new Prisma.Decimal(0);
  const byChannel = new Map<string, { cantidad: number; total: Prisma.Decimal }>();
  for (const row of rows) {
    const line = byChannel.get(row.canal) ?? { cantidad: 0, total: zero };
    byChannel.set(row.canal, { cantidad: line.cantidad + 1, total: line.total.plus(row.total) });
  }
  const total = rows.reduce((sum, row) => sum.plus(row.total), zero);
  return {
    cantidad: rows.length,
    total: total.toFixed(2),
    canales: [...byChannel]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([canal, line]) => ({ canal, cantidad: line.cantidad, total: line.total.toFixed(2) })),
  };
}
