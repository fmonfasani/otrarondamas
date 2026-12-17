import { Injectable } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { buildPaymentsEventLog, PaymentsEvent } from './payments-event-log';

/**
 * SSD-PAY-001 / D-PAY-12 (A, step 1): the Payments log of one Business, read-only through the
 * RLS-scoped client. Nothing here writes.
 */
@Injectable()
export class PaymentsProcessService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async eventLog(companyId: string): Promise<PaymentsEvent[]> {
    const db = this.prismaFactory.forCompany(companyId);
    const where = { businessId: companyId };
    const [payments, checkouts, orderRefunds, returnRefunds] = await Promise.all([
      db.pago.findMany({
        where,
        select: {
          id: true,
          usuarioId: true,
          ventaId: true,
          pedidoId: true,
          medio: true,
          estado: true,
          createdAt: true,
          updatedAt: true,
          Venta: { select: { createdAt: true } },
        },
      }),
      db.checkoutPedido.findMany({
        where,
        select: { id: true, estado: true, createdAt: true, venceAt: true },
      }),
      db.reembolsoPedido.findMany({
        where,
        select: {
          id: true,
          estado: true,
          referenciaMp: true,
          createdAt: true,
          updatedAt: true,
          realizadoAt: true,
        },
      }),
      db.reembolso.findMany({
        where,
        select: {
          id: true,
          estado: true,
          metodoReembolso: true,
          createdAt: true,
          updatedAt: true,
          procesadoEn: true,
        },
      }),
    ]);
    return buildPaymentsEventLog(
      payments.map(({ Venta, ...p }) => ({ ...p, ventaCreatedAt: Venta?.createdAt ?? null })),
      checkouts,
      orderRefunds,
      returnRefunds,
    );
  }
}
