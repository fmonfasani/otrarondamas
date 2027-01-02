import { Prisma } from '@prisma/client';
import { recordAudit, type AuditAction } from '../auditoria/audit-catalog';
import { toDate } from '../collaborations/collaboration-rules';
import type { Tx } from '../collaborations/collaboration-tx';
import { firstDay, monthName, monthOf, nextMonth, type Month } from './settlement-rules';

export type Pair = { businessId: string; creadorUserId: string };
export type NewLine = {
  tipo: 'FIJO' | 'PORCENTAJE' | 'REVERSION' | 'AJUSTE' | 'SALDO';
  /** BR-STL-006: what it comes from, once per business. */
  origenClave: string;
  agreementId?: string;
  /** The day it happened, in Argentina. */
  fecha: string;
  monto: Prisma.Decimal | null;
  motivo?: string;
};
type Account = Pair & Month & { id: string; total: Prisma.Decimal };

export const audit = (
  tx: Tx,
  businessId: string,
  usuarioId: string | null,
  id: string,
  accion: AuditAction,
  despues?: object,
  motivo?: string,
) =>
  recordAudit(tx, businessId, usuarioId, {
    accion,
    entidad: 'Settlement',
    entidadId: id,
    despues,
    motivo,
  });

/** The account of a month where something can still be written; null if that month closed. */
async function openAccount(tx: Tx, { businessId, creadorUserId }: Pair, month: Month) {
  const found = await tx.settlement.findFirst({
    where: { creadorUserId, ...month },
    select: { id: true, estado: true },
  });
  if (found) return found.estado === 'ABIERTA' ? found.id : null;
  const made = await tx.settlement.create({
    data: { businessId, creadorUserId, ...month },
    select: { id: true },
  });
  return made.id;
}

/**
 * Writes one line in its month or, if that month closed, in the current one (BR-STL-005), with the
 * total. To be run in a serializable transaction. Null if its origin already had a line.
 */
export async function addLine(tx: Tx, pair: Pair, line: NewLine, today: string) {
  if (await tx.settlementLine.count({ where: { origenClave: line.origenClave } })) return null;
  const settlementId =
    (await openAccount(tx, pair, monthOf(line.fecha))) ??
    (await openAccount(tx, pair, monthOf(today)));
  // Only in the hour between the end of a month and its closing could both be closed: tried later.
  if (!settlementId) throw new Error('no open settlement');
  await tx.settlementLine.create({
    data: {
      ...line,
      businessId: pair.businessId,
      settlementId,
      fecha: toDate(line.fecha),
    },
  });
  if (line.monto && !line.monto.isZero()) {
    await tx.settlement.updateMany({
      where: { id: settlementId },
      data: { total: { increment: line.monto } },
    });
  }
  return settlementId;
}

/** Owner, 2027-01-02: what a closed month leaves over goes on to the next one, in sight of both. */
export const carry = (tx: Tx, from: Account, left: Prisma.Decimal, today: string) => {
  const next = firstDay(nextMonth(from));
  return addLine(
    tx,
    from,
    {
      tipo: 'SALDO',
      origenClave: `SALDO:${from.id}`,
      fecha: next < today ? next : today,
      monto: left,
      motivo: `Saldo de ${monthName(from)}`,
    },
    today,
  );
};

/**
 * P-STL-02. With something to pay it waits for the payment, and so it does while a fee «a convenir»
 * has no amount; otherwise there is nothing to pay and what is against the creator goes on.
 */
export async function closeMonth(tx: Tx, account: Account, today: string) {
  const unpriced = await tx.settlementLine.count({
    where: { settlementId: account.id, monto: null },
  });
  const estado = unpriced || account.total.gt(0) ? 'A_PAGAR' : 'SIN_PAGO';
  await tx.settlement.updateMany({ where: { id: account.id }, data: { estado } });
  if (estado === 'SIN_PAGO' && account.total.lt(0)) await carry(tx, account, account.total, today);
  return estado;
}
