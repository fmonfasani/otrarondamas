import type { Prisma } from '@prisma/client';

export type CashTx = object;

/**
 * RF-09 — every write that changes a Business's cash (manual movements, cash sale collections,
 * cash refunds, the shift count, opening and closing) takes the same row lock on its Caja inside
 * its transaction, then reads the register state and the current opening under that lock. So a
 * movement either lands before the count snapshot (and is counted) or sees the register EN_ARQUEO
 * or closed (and is refused) — never in between.
 *
 * Lock order: Caja is the only row these paths lock explicitly, so no lock cycle is introduced.
 *
 * `client` is any transaction client: the plain one or the Business-scoped one (forCompany),
 * whose extended type TypeScript cannot relate to Prisma.TransactionClient although both are the
 * same at runtime.
 */
export async function lockCashRegister(client: CashTx, companyId: string) {
  const tx = client as Prisma.TransactionClient;
  await tx.$queryRaw`SELECT "id" FROM "Caja" WHERE "businessId" = ${companyId} FOR UPDATE`;
  const register = await tx.caja.findUnique({ where: { businessId: companyId } });
  const opening = register
    ? await tx.aperturaCaja.findFirst({
        where: { cajaId: register.id, fechaCierre: null },
        orderBy: { fechaApertura: 'desc' },
      })
    : null;
  return { register, opening };
}

/**
 * For cash coming in or going out outside the Caja screen (sales, refunds): there must be a
 * current opening. After the shift count (EN_ARQUEO) it only accepts the closing, as Caja already shows.
 */
export async function lockOpenRegisterForCash(tx: CashTx, companyId: string) {
  const { register, opening } = await lockCashRegister(tx, companyId);
  // Only the state the Caja screen documents as closed to movements is refused; a current
  // opening is what makes the register usable (as before this lock existed).
  if (!register || !opening || register.estado === 'EN_ARQUEO') return null;
  return { cajaId: register.id, aperturaCajaId: opening.id };
}
