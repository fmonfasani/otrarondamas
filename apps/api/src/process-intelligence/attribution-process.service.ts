import { Injectable } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  AttributionEvent,
  buildAttributionEventLog,
  buildCodeEventLog,
} from './attribution-event-log';

/**
 * SSD-ATR-001 §28: the process logs of Attribution of one Business, read-only through the
 * RLS-scoped client. Nothing here writes.
 */
@Injectable()
export class AttributionProcessService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  /** One case per code. */
  async codeLog(businessId: string): Promise<AttributionEvent[]> {
    return buildCodeEventLog(
      await this.prismaFactory.forCompany(businessId).auditLog.findMany({
        where: { businessId, entidadAfectada: 'AttributionCode' },
        select: { id: true, entidadId: true, accion: true, fechaHora: true },
      }),
    );
  }

  /** One case per sale that came with a code. */
  async eventLog(businessId: string, now = new Date()): Promise<AttributionEvent[]> {
    const db = this.prismaFactory.forCompany(businessId);
    const captures = await db.attributionCapture.findMany({
      where: { businessId },
      select: {
        id: true,
        origenTipo: true,
        origenId: true,
        codeId: true,
        via: true,
        capturadoAt: true,
      },
      orderBy: [{ capturadoAt: 'asc' }, { id: 'asc' }],
    });
    if (captures.length === 0) return [];
    // All the sales, as the other logs do: a list of ids would have a size limit.
    const [sales, records, checkouts] = await Promise.all([
      db.venta.findMany({
        where: { businessId },
        select: { id: true, pedidoId: true, createdAt: true },
      }),
      db.attributionRecord.findMany({
        where: { businessId },
        select: {
          id: true,
          ventaId: true,
          codeId: true,
          montoAtribuido: true,
          estado: true,
          createdAt: true,
          AttributionAdjustment: { select: { id: true, monto: true, createdAt: true } },
        },
      }),
      db.checkoutPedido.findMany({
        where: { businessId, pedidoId: { not: null } },
        select: { id: true, pedidoId: true },
      }),
    ]);
    const orders = new Map(checkouts.map((c) => [c.id, c.pedidoId as string]));
    return buildAttributionEventLog(captures, sales, records, orders, now);
  }
}
