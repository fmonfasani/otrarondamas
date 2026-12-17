import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';

/** One row of the refunds tray, whatever table it lives in (D-PAY-05 A: one view, two tables). */
export interface RefundTrayRow {
  /** `devolucion`: a customer's return (Reembolso); `pedido`: a paid order not taken (ReembolsoPedido). */
  origen: 'devolucion' | 'pedido';
  id: string;
  monto: string;
  medio: string | null;
  estado: string;
  /** `manual`: to give back by hand; `reintentar`: Mercado Pago failed every attempt. */
  accion: 'manual' | 'reintentar' | null;
  motivo: string | null;
  intentos: number;
  referencia: string | null;
  numero: number | null;
  /** The return or order it belongs to, for the link. */
  origenId: string;
  createdAt: Date;
  resueltoAt: Date | null;
}

const PENDING_RETURN = ['PENDIENTE_MANUAL', 'FALLIDO'] as const;
const DONE_RETURN = ['EXITO'] as const;

/**
 * D-PAY-05 A + D-PAY-13 A — the refunds tray: refunds left to do by hand and the automatic
 * ones that failed, so none is forgotten, and the confirmation that the money was given back.
 * Who confirmed goes to the audit log; the operation number stays on the refund.
 */
@Injectable()
export class RefundsTrayService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async list(
    companyId: string,
    vista: 'pendientes' | 'hechos' = 'pendientes',
  ): Promise<RefundTrayRow[]> {
    const db = this.prismaFactory.forCompany(companyId);
    const done = vista === 'hechos';
    const [returns, orders] = await db.$transaction(async (tx) =>
      Promise.all([
        tx.reembolso.findMany({
          where: {
            businessId: companyId,
            estado: { in: done ? [...DONE_RETURN] : [...PENDING_RETURN] },
            // Done: only the ones not given back from the register (those never needed the tray).
            ...(done ? { metodoReembolso: { not: 'efectivo' } } : {}),
          },
          select: {
            id: true,
            montoActual: true,
            metodoReembolso: true,
            estado: true,
            resultado: true,
            motivoFalla: true,
            intentos: true,
            referenceId: true,
            createdAt: true,
            procesadoEn: true,
            devolucionClienteId: true,
            DevolucionCliente: { select: { numeroDevolucion: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
        tx.reembolsoPedido.findMany({
          where: { businessId: companyId, estado: done ? 'REALIZADO' : 'FALLIDO' },
          select: {
            id: true,
            monto: true,
            estado: true,
            motivo: true,
            ultimoError: true,
            intentos: true,
            referenciaMp: true,
            createdAt: true,
            realizadoAt: true,
            pedidoId: true,
            Pedido: { select: { numero: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
      ]),
    );
    const rows: RefundTrayRow[] = [
      ...returns.map((r) => ({
        origen: 'devolucion' as const,
        id: r.id,
        monto: r.montoActual.toFixed(2),
        medio: r.metodoReembolso,
        estado: r.estado,
        accion: r.estado === 'EXITO' ? null : ('manual' as const),
        motivo: r.motivoFalla ?? r.resultado,
        intentos: r.intentos,
        referencia: r.referenceId,
        numero: r.DevolucionCliente.numeroDevolucion,
        origenId: r.devolucionClienteId,
        createdAt: r.createdAt,
        resueltoAt: r.procesadoEn,
      })),
      ...orders.map((r) => ({
        origen: 'pedido' as const,
        id: r.id,
        monto: r.monto.toFixed(2),
        medio: 'MERCADOPAGO',
        estado: r.estado,
        accion: r.estado === 'FALLIDO' ? ('reintentar' as const) : null,
        motivo: r.ultimoError ?? r.motivo,
        intentos: r.intentos,
        referencia: r.referenciaMp,
        numero: r.Pedido.numero,
        origenId: r.pedidoId,
        createdAt: r.createdAt,
        resueltoAt: r.realizadoAt,
      })),
    ];
    return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /** A return's refund given back by hand (transfer, QR…): PENDIENTE_MANUAL or FALLIDO → EXITO. */
  async confirmReturn(
    companyId: string,
    userId: string,
    id: string,
    referencia: string,
    nota?: string,
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      const refund = await tx.reembolso.findFirst({
        where: { id, businessId: companyId },
        select: { id: true, estado: true, montoActual: true },
      });
      if (!refund) throw new NotFoundException('REEMBOLSO_NO_ENCONTRADO');
      const now = new Date();
      const updated = await tx.reembolso.updateMany({
        where: { id, businessId: companyId, estado: { in: [...PENDING_RETURN] } },
        data: {
          estado: 'EXITO',
          referenceId: referencia,
          procesadoEn: now,
          resultado: `Devuelto a mano · N.º de operación ${referencia}${nota ? ` · ${nota}` : ''}`,
        },
      });
      if (updated.count === 0) throw new ConflictException('REEMBOLSO_YA_RESUELTO');
      await tx.auditLog.create({
        data: {
          businessId: companyId,
          usuarioId: userId,
          accion: 'REEMBOLSO_CONFIRMADO',
          entidadAfectada: 'Reembolso',
          entidadId: id,
          valoresAnteriores: { estado: refund.estado },
          valoresPosteriores: { estado: 'EXITO', referencia, monto: refund.montoActual.toFixed(2) },
        },
      });
      return { id, origen: 'devolucion', estado: 'EXITO', referencia, resueltoAt: now };
    });
  }

  /**
   * A paid order's refund that Mercado Pago could not make, given back by hand: FALLIDO → REALIZADO,
   * and the payment marked refunded, as the automatic refund does.
   */
  async confirmOrder(
    companyId: string,
    userId: string,
    id: string,
    referencia: string,
    nota?: string,
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      const refund = await tx.reembolsoPedido.findFirst({
        where: { id, businessId: companyId },
        select: {
          id: true,
          estado: true,
          monto: true,
          pagoId: true,
          Pago: { select: { monto: true } },
        },
      });
      if (!refund) throw new NotFoundException('REEMBOLSO_NO_ENCONTRADO');
      const now = new Date();
      const updated = await tx.reembolsoPedido.updateMany({
        where: { id, businessId: companyId, estado: 'FALLIDO' },
        data: { estado: 'REALIZADO', referenciaMp: `manual:${referencia}`, realizadoAt: now },
      });
      if (updated.count === 0) throw new ConflictException('REEMBOLSO_YA_RESUELTO');
      const partial = refund.monto.lessThan(refund.Pago.monto);
      await tx.pago.updateMany({
        where: { id: refund.pagoId, businessId: companyId },
        data: { estado: partial ? 'REEMBOLSADO_PARCIAL' : 'REEMBOLSADO_TOTAL' },
      });
      await tx.auditLog.create({
        data: {
          businessId: companyId,
          usuarioId: userId,
          accion: 'REEMBOLSO_CONFIRMADO',
          entidadAfectada: 'ReembolsoPedido',
          entidadId: id,
          valoresAnteriores: { estado: refund.estado },
          valoresPosteriores: {
            estado: 'REALIZADO',
            referencia,
            nota: nota ?? null,
            monto: refund.monto.toFixed(2),
          },
        },
      });
      return { id, origen: 'pedido', estado: 'REALIZADO', referencia, resueltoAt: now };
    });
  }

  /** One more automatic attempt for a failed order refund: FALLIDO → PENDIENTE, due now. */
  async retryOrder(companyId: string, userId: string, id: string) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      const exists = await tx.reembolsoPedido.findFirst({
        where: { id, businessId: companyId },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('REEMBOLSO_NO_ENCONTRADO');
      // `intentos` is kept: the sweep makes one more attempt and, if it fails, leaves it FALLIDO again.
      const updated = await tx.reembolsoPedido.updateMany({
        where: { id, businessId: companyId, estado: 'FALLIDO' },
        data: { estado: 'PENDIENTE', proximoIntento: new Date() },
      });
      if (updated.count === 0) throw new ConflictException('REEMBOLSO_YA_RESUELTO');
      await tx.auditLog.create({
        data: {
          businessId: companyId,
          usuarioId: userId,
          accion: 'REEMBOLSO_REINTENTADO',
          entidadAfectada: 'ReembolsoPedido',
          entidadId: id,
          valoresPosteriores: { estado: 'PENDIENTE' },
        },
      });
      return { id, origen: 'pedido', estado: 'PENDIENTE' };
    });
  }
}
