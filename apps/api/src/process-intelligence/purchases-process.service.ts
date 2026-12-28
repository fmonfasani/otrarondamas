import { Injectable } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { buildPurchasesEventLog, PurchasesEvent } from './purchases-event-log';

/**
 * SSD-PROC-001 / D-PROC-16 (B): the purchase process log of one Business, read-only through the
 * RLS-scoped client. Nothing here writes.
 */
@Injectable()
export class PurchasesProcessService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async eventLog(companyId: string): Promise<PurchasesEvent[]> {
    const db = this.prismaFactory.forCompany(companyId);
    const [purchases, issued, receptions, links, payments, returns] = await Promise.all([
      db.compra.findMany({
        where: { businessId: companyId },
        select: {
          id: true,
          usuarioId: true,
          createdAt: true,
          fechaOrden: true,
          numero: true,
          canceladaAt: true,
          cerradaAt: true,
        },
      }),
      db.auditLog.findMany({
        where: { businessId: companyId, accion: 'COMPRA_EMITIDA' },
        select: { id: true, entidadId: true, usuarioId: true, fechaHora: true },
      }),
      db.recepcionCompra.findMany({
        where: { businessId: companyId },
        select: { id: true, compraId: true, usuarioId: true, fechaRecepcion: true },
      }),
      db.documentoProveedorCompra.findMany({
        where: { businessId: companyId },
        select: {
          id: true,
          compraId: true,
          createdAt: true,
          DocumentoProveedor: { select: { tipo: true, usuarioId: true } },
        },
      }),
      db.pagoProveedor.findMany({
        where: { businessId: companyId },
        select: { id: true, compraId: true, usuarioId: true, fecha: true, medio: true },
      }),
      db.devolucionProveedor.findMany({
        where: { businessId: companyId },
        select: { id: true, compraId: true, usuarioId: true, fecha: true },
      }),
    ]);
    const documents = links.map((l) => ({
      id: l.id,
      compraId: l.compraId,
      createdAt: l.createdAt,
      tipo: l.DocumentoProveedor.tipo,
      usuarioId: l.DocumentoProveedor.usuarioId,
    }));
    return buildPurchasesEventLog(purchases, issued, receptions, documents, payments, returns);
  }
}
