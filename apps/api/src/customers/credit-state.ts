import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { behaviourOf, creditDebts, creditOf } from './credit-rules';
import { allDebts, dayInArgentina, onlyOpen, sumBalances } from './open-debts';

export type CreditReader = Pick<
  ReturnType<CompanyScopedPrismaService['forCompany']>,
  'venta' | 'deudaAnterior' | 'creditoCliente' | 'empresa'
>;

/** Empresa.configuracion.cuentaCorriente: whether the automatic rules stop a sale. Off by default. */
export function creditSettingsOf(configuracion: unknown): { reglas: boolean } {
  const raw = (configuracion ?? {}) as { cuentaCorriente?: { reglas?: unknown } };
  return { reglas: raw.cuentaCorriente?.reglas === true };
}

export async function creditSettings(db: CreditReader, companyId: string) {
  const business = await db.empresa.findUnique({
    where: { id: companyId },
    select: { configuracion: true },
  });
  return creditSettingsOf(business?.configuracion);
}

/** OR-B4-082: one customer's debts, how they pay and what they may still take. */
export async function creditStateOf(db: CreditReader, companyId: string, clienteId: string) {
  const [all, marca, { reglas }] = await Promise.all([
    allDebts(db, { clienteId }),
    db.creditoCliente.findFirst({ where: { clienteId } }),
    creditSettings(db, companyId),
  ]);
  const abiertas = onlyOpen(all);
  const deuda = sumBalances([...abiertas.ventas, ...abiertas.anteriores]);
  const debts = creditDebts(all);
  const behaviour = behaviourOf(debts, dayInArgentina(new Date()));
  const credito = creditOf({
    marca: marca && { suspendido: marca.suspendidoAt !== null, limite: marca.limite },
    debts,
    behaviour,
    deuda,
    reglas,
  });
  return { deuda, debts, behaviour, credito, marca, reglas };
}

type Db = ReturnType<CompanyScopedPrismaService['forCompany']>;
export type CreditTx = Parameters<Parameters<Db['$transaction']>[0]>[0];

/** One change at a time per customer. FOR NO KEY UPDATE: rows that only point to them do not wait. */
export async function lockCustomer(tx: CreditTx, companyId: string, clienteId: string) {
  const rows = await tx.$queryRaw<
    Array<{ id: string }>
  >`SELECT "id" FROM "Cliente" WHERE "businessId" = ${companyId} AND "id" = ${clienteId} FOR NO KEY UPDATE`;
  if (rows.length === 0) throw new NotFoundException('Cliente no encontrado');
}

/**
 * Stops a sale that leaves more owed than the customer's rule allows. When whoever may authorize it
 * does so, answers what was exceeded, for the audit; null when the rule allows it.
 */
export async function assertMayOwe(
  tx: CreditTx,
  companyId: string,
  clienteId: string,
  monto: Prisma.Decimal,
  { autorizado }: { autorizado: boolean },
) {
  await lockCustomer(tx, companyId, clienteId);
  const { credito } = await creditStateOf(tx, companyId, clienteId);
  if (!credito.aplica || !credito.disponible || monto.lessThanOrEqualTo(credito.disponible)) {
    return null;
  }
  const disponible = credito.disponible.toFixed(2);
  if (autorizado) return { motivo: credito.motivo, disponible };
  throw new UnprocessableEntityException(
    credito.motivo === 'SUSPENDIDO' ? 'FIADO_SUSPENDIDO' : `FIADO_SUPERA_DISPONIBLE:${disponible}`,
  );
}
