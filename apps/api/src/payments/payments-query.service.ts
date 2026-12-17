import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { ListPaymentsDto } from './dto/list-payments.dto';

const MAX_DAYS = 366;
const DAY_MS = 86_400_000;

/** Today in Argentina (UTC-3, no DST) as YYYY-MM-DD. */
export function argentinaToday(now = new Date()): string {
  return new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

/** [from, to) in UTC for Argentina calendar days `desde`..`hasta` inclusive. */
export function periodRange(desde: string, hasta: string): { from: Date; to: Date } {
  const from = new Date(`${desde}T00:00:00-03:00`);
  const to = new Date(new Date(`${hasta}T00:00:00-03:00`).getTime() + DAY_MS);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()))
    throw new BadRequestException('PERIODO_INVALIDO');
  if (to <= from) throw new BadRequestException('PERIODO_INVALIDO');
  if ((to.getTime() - from.getTime()) / DAY_MS > MAX_DAYS)
    throw new BadRequestException('PERIODO_DEMASIADO_LARGO');
  return { from, to };
}

/** Approved amount and count per method, by method name. */
export function totalsByMethod(rows: Array<{ medio: string; monto: Prisma.Decimal }>) {
  const totals = new Map<string, { cantidad: number; monto: Prisma.Decimal }>();
  for (const row of rows) {
    const current = totals.get(row.medio) ?? { cantidad: 0, monto: new Prisma.Decimal(0) };
    totals.set(row.medio, { cantidad: current.cantidad + 1, monto: current.monto.plus(row.monto) });
  }
  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([medio, t]) => ({ medio, cantidad: t.cantidad, monto: t.monto.toFixed(2) }));
}

const listSelect = {
  id: true,
  medio: true,
  monto: true,
  estado: true,
  referencia: true,
  createdAt: true,
  ventaId: true,
  pedidoId: true,
  deudaId: true,
  Venta: { select: { numero: true } },
  Pedido: { select: { numero: true } },
} satisfies Prisma.PagoSelect;

/**
 * D-PAY-11: read-only view of the business's payments. Never groups by person (D-SAL-14)
 * and never returns provider payloads (D-PAY-14).
 */
@Injectable()
export class PaymentsQueryService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async list(companyId: string, query: ListPaymentsDto) {
    const desde = query.desde ?? argentinaToday();
    const hasta = query.hasta ?? desde;
    const { from, to } = periodRange(desde, hasta);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const db = this.prismaFactory.forCompany(companyId);
    const period: Prisma.PagoWhereInput = {
      businessId: companyId,
      createdAt: { gte: from, lt: to },
    };
    const where: Prisma.PagoWhereInput = {
      ...period,
      ...(query.medio ? { medio: query.medio } : {}),
      ...(query.estado ? { estado: query.estado } : {}),
    };
    const [data, total, byMethod] = await db.$transaction(async (tx) =>
      Promise.all([
        tx.pago.findMany({
          where,
          select: listSelect,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.pago.count({ where }),
        // The company-scope extension has no groupBy: the approved rows are summed here.
        tx.pago.findMany({
          where: { ...period, estado: 'APROBADO' },
          select: { medio: true, monto: true },
        }),
      ]),
    );
    return {
      desde,
      hasta,
      page,
      pageSize,
      total,
      data: data.map(({ Venta, Pedido, ...p }) => ({
        ...p,
        ventaNumero: Venta?.numero ?? null,
        pedidoNumero: Pedido?.numero ?? null,
      })),
      totalesPorMedio: totalsByMethod(byMethod),
    };
  }

  async findOne(companyId: string, id: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const pago = await db.pago.findFirst({
      where: { id, businessId: companyId },
      select: {
        ...listSelect,
        montoRecibido: true,
        vuelto: true,
        updatedAt: true,
        ReembolsoPedido: {
          select: { id: true, monto: true, estado: true, motivo: true, createdAt: true },
        },
      },
    });
    if (!pago) throw new NotFoundException('COBRO_NO_ENCONTRADO');
    const { Venta, Pedido, ReembolsoPedido, ...rest } = pago;
    return {
      ...rest,
      ventaNumero: Venta?.numero ?? null,
      pedidoNumero: Pedido?.numero ?? null,
      reembolsos: ReembolsoPedido,
    };
  }
}
