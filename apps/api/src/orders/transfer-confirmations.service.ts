import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import { checkoutUnits } from '../inventory/reservations';
import { photoPath } from '../catalog/product-photos';
import { StoreService } from '../store/store.service';
import { receiptStorageDir } from '../store/store-transfer.service';
import { OrderEventsService } from './order-events.service';
import { OrderNoticeService } from '../customer-notices/order-notice.service';
import { OrdersService } from './orders.service';

/**
 * D-PAY-24/27 (SPEC-PAY-001 §37.5) — the business's side of a checkout paid by transfer. The team
 * sees the transfers customers said they made, still within their 30 minutes, checks its own bank
 * account and answers: «Me llegó» turns the checkout into the order, with the transfer as its
 * approved payment, and accepts it at once; «No me llegó» closes it without an order. Every read
 * and write goes through the Business's scoped client.
 */
@Injectable()
export class TransferConfirmationsService {
  private readonly logger = new Logger(TransferConfirmationsService.name);

  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly moduleRef: ModuleRef,
    private readonly orders: OrdersService,
    @Optional() private readonly notices?: OrderNoticeService,
    @Optional() private readonly orderEvents?: OrderEventsService,
  ) {}

  /** Transfers waiting for this business, oldest first, with what each one asks for. */
  async pending(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const waiting = await db.checkoutPedido.findMany({
      where: { estado: 'ESPERA_TRANSFERENCIA', confirmarAntes: { gt: new Date() } },
      orderBy: { transferenciaAvisadaAt: 'asc' },
      select: {
        id: true,
        total: true,
        costoEnvio: true,
        tipoEntrega: true,
        lineas: true,
        transferenciaAvisadaAt: true,
        confirmarAntes: true,
        referenciaTransferencia: true,
        comprobanteKey: true,
        Cliente: { select: { nombre: true } },
      },
    });
    const productIds = [
      ...new Set(waiting.flatMap((checkout) => [...checkoutUnits(checkout.lineas).keys()])),
    ];
    const products = productIds.length
      ? await db.producto.findMany({
          where: { id: { in: productIds } },
          select: { id: true, nombre: true },
        })
      : [];
    const names = new Map(products.map((p) => [p.id, p.nombre]));
    return waiting.map((checkout) => ({
      id: checkout.id,
      cliente: checkout.Cliente.nombre,
      monto: Number(checkout.total.add(checkout.costoEnvio)),
      tipoEntrega: checkout.tipoEntrega,
      productos: [...checkoutUnits(checkout.lineas)].map(([productoId, cantidad]) => ({
        nombre: names.get(productoId) ?? 'Producto',
        cantidad,
      })),
      avisadaAt: checkout.transferenciaAvisadaAt,
      confirmarAntes: checkout.confirmarAntes,
      referencia: checkout.referenciaTransferencia,
      conComprobante: checkout.comprobanteKey !== null,
    }));
  }

  /**
   * «Me llegó» (BR-PAY-039): the checkout becomes the order once, with the transfer recorded, and
   * the order is accepted right away (CONFIRMADO, holding its stock). If accepting fails (its stock
   * changed in between), the paid order stays received for the team to accept from Pedidos.
   */
  async confirm(
    companyId: string,
    checkoutId: string,
    userId: string,
    minutosPreparacion?: 10 | 20 | 30,
  ) {
    const store = this.moduleRef.get(StoreService, { strict: false });
    const { order, created } = await store.closeCheckout(companyId, checkoutId, {
      transfer: { userId },
    });
    if (!order || !created) {
      throw new ConflictException(
        'Esta transferencia ya no está esperando: venció, la confirmaron o dijeron que no llegó.',
      );
    }
    try {
      const accepted = await this.orders.updateStatus(
        order.id,
        companyId,
        { estado: 'CONFIRMADO', ...(minutosPreparacion ? { minutosPreparacion } : {}) },
        userId,
      );
      // OR-B4-037: the customer reads it in their chat; it is already paid.
      await this.notices?.confirmed(companyId, accepted, false);
      return { pedidoId: order.id, numero: order.numero, aceptado: true };
    } catch (error) {
      if (!(error instanceof HttpException)) throw error;
      this.logger.warn(
        JSON.stringify({ event: 'transfer.accept_failed', companyId, orderId: order.id }),
      );
      return {
        pedidoId: order.id,
        numero: order.numero,
        aceptado: false,
        motivo: `${error.message} El pedido quedó recibido y pagado: aceptalo desde Pedidos.`,
      };
    }
  }

  /** «No me llegó» (BR-PAY-039): the checkout closes without an order and frees its units. */
  async reject(companyId: string, checkoutId: string, userId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const done = await db.$transaction(async (tx) => {
      const closed = await tx.checkoutPedido.updateMany({
        where: { id: checkoutId, estado: 'ESPERA_TRANSFERENCIA' },
        data: { estado: 'TRANSFERENCIA_RECHAZADA' },
      });
      if (closed.count !== 1) {
        throw new ConflictException(
          'Esta transferencia ya no está esperando: venció, la confirmaron o dijeron que no llegó.',
        );
      }
      await recordAudit(tx, companyId, userId, {
        accion: 'TRANSFERENCIA_RECHAZADA',
        entidad: 'CheckoutPedido',
        entidadId: checkoutId,
        despues: { estado: 'TRANSFERENCIA_RECHAZADA' },
      });
      return { id: checkoutId, estado: 'TRANSFERENCIA_RECHAZADA' as const };
    });
    // It leaves the team's live board.
    this.orderEvents?.transfer(companyId, checkoutId, false);
    return done;
  }

  /** The receipt photo the customer sent with a transfer of this business. */
  async receipt(companyId: string, checkoutId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const checkout = await db.checkoutPedido.findFirst({
      where: { id: checkoutId },
      select: { comprobanteKey: true, comprobanteMime: true },
    });
    if (!checkout?.comprobanteKey || !checkout.comprobanteMime) {
      throw new NotFoundException('Esta transferencia no tiene comprobante');
    }
    const dir = receiptStorageDir();
    const file = dir ? photoPath(dir, checkout.comprobanteKey) : null;
    if (!file) throw new BadRequestException('Comprobante no disponible');
    return { path: file, mimeType: checkout.comprobanteMime };
  }
}
