import { Prisma } from '@prisma/client';
import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { acrossBranches } from '../branches/branch-scope';

/** What reading the debts touches: the scoped client or its transaction. */
export type DebtReader = Pick<
  ReturnType<CompanyScopedPrismaService['forCompany']>,
  'venta' | 'deudaAnterior'
>;

/** The calendar day in Argentina, YYYY-MM-DD. */
export const dayInArgentina = (at: Date) =>
  at.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

const decimal = (value: { toString(): string }) => new Prisma.Decimal(value.toString());

const minus = (total: Prisma.Decimal, paid: Array<{ monto: { toString(): string } }>) =>
  paid.reduce((left, p) => left.minus(decimal(p.monto)), total).toDecimalPlaces(2);

export const sumBalances = (debts: Array<{ saldo: Prisma.Decimal }>) =>
  debts.reduce((sum, { saldo }) => sum.plus(saldo), new Prisma.Decimal(0));

type Who = { clienteId: string } | { clienteId: { not: null } };

/**
 * What is still owed, oldest first: confirmed sales with a balance (total + delivery fee − approved
 * payments, BR-ACC-007) and prior debts not voided (amount − collections, OR-B4-081).
 */
export async function openDebts(db: DebtReader, who: Who) {
  return onlyOpen(await allDebts(db, who));
}

export const onlyOpen = ({ ventas, anteriores }: Awaited<ReturnType<typeof allDebts>>) => ({
  ventas: ventas.filter(({ saldo }) => saldo.greaterThan(0)),
  anteriores: anteriores.filter(({ saldo }) => saldo.greaterThan(0)),
});

/** The same debts, also the ones already paid, each with its payments (OR-B4-082 reads them). */
export async function allDebts(db: DebtReader, who: Who) {
  // SSD-SUC-001: a customer's debt is one for the whole business, wherever they bought.
  const [sales, prior] = await acrossBranches(() =>
    Promise.all([
      db.venta.findMany({
        where: { ...who, estado: 'CONFIRMADA' },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          clienteId: true,
          numero: true,
          createdAt: true,
          total: true,
          costoEnvio: true,
          medioPagoDescuento: true,
          Pago: {
            where: { estado: 'APROBADO' },
            select: { monto: true, createdAt: true, medio: true, idempotencyKey: true },
          },
        },
      }),
      db.deudaAnterior.findMany({
        where: {
          anuladaAt: null,
          ...(typeof who.clienteId === 'string' ? { clienteId: who.clienteId } : {}),
        },
        orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          clienteId: true,
          fecha: true,
          nota: true,
          monto: true,
          Cobros: { select: { monto: true, createdAt: true, medio: true, idempotencyKey: true } },
        },
      }),
    ]),
  );
  return {
    ventas: sales.map((sale) => {
      const total = decimal(sale.total).plus(decimal(sale.costoEnvio));
      return {
        id: sale.id,
        clienteId: sale.clienteId,
        numero: sale.numero,
        fecha: sale.createdAt,
        dia: dayInArgentina(sale.createdAt),
        medioPagoDescuento: sale.medioPagoDescuento ?? null,
        total,
        saldo: minus(total, sale.Pago),
        cobros: sale.Pago,
      };
    }),
    anteriores: prior.map((debt) => ({
      id: debt.id,
      clienteId: debt.clienteId,
      // A DATE column: midnight UTC of that day.
      dia: debt.fecha.toISOString().slice(0, 10),
      nota: debt.nota,
      monto: decimal(debt.monto),
      saldo: minus(decimal(debt.monto), debt.Cobros),
      cobros: debt.Cobros,
    })),
  };
}
