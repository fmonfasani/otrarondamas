import { Injectable } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { buildSalesEventLog, SalesEvent } from './sales-event-log';

/**
 * SSD-SAL-001 / D-SAL-11 (A, step 1): the sale process log of one Business, read-only through
 * the RLS-scoped client. Nothing here writes.
 */
@Injectable()
export class SalesProcessService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async eventLog(companyId: string): Promise<SalesEvent[]> {
    const db = this.prismaFactory.forCompany(companyId);
    const [sales, payments, returns] = await Promise.all([
      db.venta.findMany({
        where: { businessId: companyId },
        select: {
          id: true,
          usuarioId: true,
          createdAt: true,
          pedidoId: true,
          total: true,
          costoEnvio: true,
          anuladaAt: true,
          anuladaPorId: true,
        },
      }),
      db.pago.findMany({
        where: { businessId: companyId, ventaId: { not: null } },
        select: {
          id: true,
          ventaId: true,
          usuarioId: true,
          medio: true,
          monto: true,
          estado: true,
          createdAt: true,
        },
      }),
      db.devolucionCliente.findMany({
        where: { businessId: companyId, estado: 'PROCESADA' },
        select: { id: true, ventaId: true, estado: true, fechaProcesada: true, creadoPorId: true },
      }),
    ]);
    return buildSalesEventLog(sales, payments, returns);
  }
}
