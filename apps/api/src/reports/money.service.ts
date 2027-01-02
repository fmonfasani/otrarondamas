import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { recordAudit } from '../auditoria/audit-catalog';
import { dayInArgentina } from '../customers/open-debts';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import type { CreateExpenseDto } from './dto/money.dto';
import {
  moneyFlow,
  type ExpenseCategory,
  type ExpenseConcept,
  type Income,
  type Outgoing,
} from './money-flow';
import { EXCHANGE_METHOD, ReportsService } from './reports.service';

/** Collections copied from the paper notebooks, not charged in Wapsell: the daily sheets have them. */
const NOTEBOOK_KEY = 'cc:cuaderno';

/** A DATE column as YYYY-MM-DD. */
const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Ingresos y gastos (OR-B4-083): the money that came in and went out in a period, whichever module
 * recorded it. It reads what each one wrote, so nothing is typed twice; only expenses that belong to
 * no module are written here.
 */
@Injectable()
export class MoneyService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly reports: ReportsService,
  ) {}

  async flow(companyId: string, desde: string, hasta: string) {
    const { from, to } = this.reports.range(desde, hasta);
    const at = { gte: from, lt: to };
    const day = { gte: new Date(`${desde}T00:00:00Z`), lte: new Date(`${hasta}T00:00:00Z`) };
    const db = this.prismaFactory.forCompany(companyId);
    const businessId = companyId;

    const [
      payments,
      collections,
      refunds,
      orderRefunds,
      paper,
      supplierPayments,
      payouts,
      cash,
      expenses,
      unpaid,
    ] = await Promise.all([
      // A payment given back later still came in; its refund goes out on its own day.
      db.pago.findMany({
        where: {
          businessId,
          estado: { in: ['APROBADO', 'REEMBOLSADO_PARCIAL', 'REEMBOLSADO_TOTAL'] },
          createdAt: at,
        },
        select: { monto: true, medio: true, createdAt: true },
      }),
      db.cobroDeudaAnterior.findMany({
        where: {
          businessId,
          createdAt: at,
          OR: [{ idempotencyKey: null }, { NOT: { idempotencyKey: { startsWith: NOTEBOOK_KEY } } }],
        },
        select: { monto: true, createdAt: true },
      }),
      db.reembolso.findMany({
        where: { businessId, estado: { in: ['EXITO', 'PENDIENTE_MANUAL'] }, createdAt: at },
        select: { montoActual: true, createdAt: true },
      }),
      db.reembolsoPedido.findMany({
        where: { businessId, estado: 'REALIZADO', realizadoAt: at },
        select: { monto: true, realizadoAt: true },
      }),
      db.ingresoAnotado.findMany({
        where: { businessId, fecha: day },
        select: { fecha: true, rubro: true, monto: true },
      }),
      db.pagoProveedor.findMany({
        where: { businessId, fecha: at },
        select: {
          id: true,
          monto: true,
          fecha: true,
          Proveedor: { select: { nombre: true } },
          Compra: { select: { numeroFactura: true } },
        },
      }),
      db.pagoRepartidor.findMany({
        where: { businessId, createdAt: at },
        select: { id: true, monto: true, envios: true, createdAt: true },
      }),
      // By hand in Caja. What was reversed, and its reversal, cancel out.
      db.movimientoCaja.findMany({
        where: {
          businessId,
          createdAt: at,
          tipo: { in: ['Ingreso', 'Egreso', 'Gasto', 'Retiro'] },
          revierteMovimientoId: null,
          RevertidoPor: { is: null },
        },
        select: { id: true, tipo: true, monto: true, descripcion: true, createdAt: true },
      }),
      db.gasto.findMany({
        where: { businessId, fecha: day, anuladoAt: null },
        select: { id: true, fecha: true, categoria: true, monto: true, nota: true },
      }),
      db.compra.aggregate({
        where: { businessId, estado: { notIn: ['BORRADOR', 'CANCELADA'] }, saldo: { gt: 0 } },
        _sum: { saldo: true },
      }),
    ]);

    const incomes: Income[] = [
      // The credit of an exchange is not money: it takes off the part of the return that was not given back.
      ...payments.map((row) => ({
        dia: dayInArgentina(row.createdAt),
        concepto: row.medio === EXCHANGE_METHOD ? ('DEVOLUCIONES' as const) : ('VENTAS' as const),
        monto: row.monto,
      })),
      ...collections.map((row) => ({
        dia: dayInArgentina(row.createdAt),
        concepto: 'DEUDAS' as const,
        monto: row.monto,
      })),
      ...refunds.map((row) => ({
        dia: dayInArgentina(row.createdAt),
        concepto: 'DEVOLUCIONES' as const,
        monto: row.montoActual.negated(),
      })),
      ...orderRefunds.map((row) => ({
        dia: dayInArgentina(row.realizadoAt as Date),
        concepto: 'DEVOLUCIONES' as const,
        monto: row.monto.negated(),
      })),
    ];
    const outgoings: Outgoing[] = [
      ...supplierPayments.map((row) => ({
        id: row.id,
        dia: dayInArgentina(row.fecha),
        concepto: 'PROVEEDORES' as const,
        detalle:
          row.Proveedor.nombre +
          (row.Compra.numeroFactura ? `, factura ${row.Compra.numeroFactura}` : ''),
        monto: row.monto,
      })),
      ...payouts.map((row) => ({
        id: row.id,
        dia: dayInArgentina(row.createdAt),
        concepto: 'REPARTIDORES' as const,
        detalle: row.envios === 1 ? '1 envío' : `${row.envios} envíos`,
        monto: row.monto,
      })),
      ...cash
        .filter((row) => row.tipo === 'Egreso' || row.tipo === 'Gasto')
        .map((row) => ({
          id: row.id,
          dia: dayInArgentina(row.createdAt),
          concepto: 'CAJA' as const,
          detalle: row.descripcion,
          monto: row.monto,
        })),
      ...expenses.map((row) => ({
        id: row.id,
        dia: dateOnly(row.fecha),
        concepto: row.categoria as ExpenseConcept,
        detalle: row.nota,
        monto: row.monto,
      })),
    ];
    const byHand = (tipo: string) =>
      cash
        .filter((row) => row.tipo === tipo)
        .reduce((total, row) => total.plus(row.monto), new Prisma.Decimal(0))
        .toNumber();

    return {
      desde,
      hasta,
      ...moneyFlow(
        incomes,
        paper.map((row) => ({ dia: dateOnly(row.fecha), rubro: row.rubro, monto: row.monto })),
        outgoings,
      ),
      /** Put in or taken out of the register by hand: neither income nor an expense. */
      aparte: { puesto: byHand('Ingreso'), retirado: byHand('Retiro') },
      /** What is owed to suppliers today, whatever the period: an expense once it is paid. */
      comprasSinPagar: unpaid._sum.saldo?.toNumber() ?? 0,
    };
  }

  async addExpense(companyId: string, dto: CreateExpenseDto, userId: string) {
    const today = dayInArgentina(new Date());
    const day = dto.fecha ?? today;
    const fecha = new Date(`${day}T00:00:00.000Z`);
    if (Number.isNaN(fecha.getTime()) || dateOnly(fecha) !== day) {
      throw new BadRequestException('FECHA_INVALIDA');
    }
    if (day > today) throw new BadRequestException('FECHA_FUTURA');
    const categoria: ExpenseCategory = dto.categoria;
    const nota = dto.nota?.trim() || null;
    const db = this.prismaFactory.forCompany(companyId);
    const idempotencyKey = dto.idempotencyKey ?? null;
    const first = () => db.gasto.findFirst({ where: { businessId: companyId, idempotencyKey } });

    const replay = idempotencyKey ? await first() : null;
    if (replay) return { id: replay.id };
    try {
      return await db.$transaction(async (tx) => {
        const expense = await tx.gasto.create({
          data: {
            businessId: companyId,
            usuarioId: userId,
            fecha,
            categoria,
            monto: new Prisma.Decimal(dto.monto),
            nota,
            idempotencyKey,
          },
        });
        await recordAudit(tx, companyId, userId, {
          accion: 'GASTO_ANOTADO',
          entidad: 'Gasto',
          entidadId: expense.id,
          despues: { categoria, monto: expense.monto.toString(), fecha: day, nota },
        });
        return { id: expense.id };
      });
    } catch (error) {
      // Two clicks at once: the second finds the first one's expense.
      const repeated =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
      const winner = repeated && idempotencyKey ? await first() : null;
      if (winner) return { id: winner.id };
      throw error;
    }
  }

  async voidExpense(companyId: string, id: string, motivo: string, userId: string) {
    await this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      const expense = await tx.gasto.findFirst({ where: { id, businessId: companyId } });
      if (!expense) throw new NotFoundException('GASTO_NO_ENCONTRADO');
      const voided = await tx.gasto.updateMany({
        where: { id, businessId: companyId, anuladoAt: null },
        data: { anuladoAt: new Date(), anuladoPorId: userId, motivoAnulacion: motivo },
      });
      if (voided.count === 0) throw new ConflictException('GASTO_YA_ANULADO');
      await recordAudit(tx, companyId, userId, {
        accion: 'GASTO_ANULADO',
        entidad: 'Gasto',
        entidadId: id,
        antes: { categoria: expense.categoria, monto: expense.monto.toString() },
        motivo,
      });
    });
    return { id };
  }
}
