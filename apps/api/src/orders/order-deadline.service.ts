import {
  Injectable,
  Logger,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OrderNoticeService } from '../customer-notices/order-notice.service';
import { OrderRefundsService } from '../payments/mercadopago/order-refunds.service';
import { OrdersService } from './orders.service';

/** OR-B4-055 — what the store and the customer read when nobody accepted the order in time. */
export const LATE_REJECTION = 'El negocio no lo aceptó a tiempo';
/** P04-V03: the customer did not answer the store's change within 24 hours. */
export const LATE_CHANGE_ANSWER = 'No respondiste el cambio que pidió el negocio en 24 horas';
const SWEEP_MS = 15_000;

/**
 * OR-B4-055 (Owner, 2026-11-27) — a paid order the store does not accept within 3 minutes is
 * rejected automatically and its money goes back. The deadline is the order's own column
 * (aceptarAntes), so a restart never forgets it: a sweep finds the late ones in every business
 * (system client, ADR-DAT-019), cancels each through the usual cancellation (audited, no user)
 * and queues its refund.
 */
@Injectable()
export class OrderDeadlineService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderDeadlineService.name);
  private sweep?: ReturnType<typeof setInterval>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly refunds: OrderRefundsService,
    @Optional() private readonly notices?: OrderNoticeService,
  ) {}

  onModuleInit() {
    this.sweep = setInterval(() => {
      void this.rejectLate().catch((error: unknown) =>
        this.logger.warn(
          JSON.stringify({ event: 'order.deadline.failed', error: String(error).slice(0, 200) }),
        ),
      );
    }, SWEEP_MS);
    this.sweep.unref?.();
  }

  onModuleDestroy() {
    if (this.sweep) clearInterval(this.sweep);
  }

  /**
   * Paid orders still waiting past their deadline — the store's 3 minutes, or the customer's 24
   * hours to answer a change (P04-V03): cancelled and refunded.
   */
  async rejectLate(now = new Date()) {
    const late = await this.prisma.pedido.findMany({
      where: { estado: { in: ['RECIBIDO', 'REQUIERE_MODIFICACION'] }, aceptarAntes: { lt: now } },
      select: { id: true, empresaId: true, estado: true },
      take: 50,
    });
    for (const order of late) {
      try {
        // NOSONAR: one after another, each in its own transaction
        const reason = order.estado === 'RECIBIDO' ? LATE_REJECTION : LATE_CHANGE_ANSWER;
        const cancelled = await this.orders.cancelOrder(order.id, order.empresaId, null, reason);
        await this.refunds.enqueueForOrder(order.empresaId, order.id, reason);
        await this.notices?.cancelled(order.empresaId, cancelled, reason);
      } catch (error) {
        this.logger.warn(
          JSON.stringify({
            event: 'order.deadline.reject_failed',
            orderId: order.id,
            error: String(error).slice(0, 200),
          }),
        );
      }
    }
    return late.length;
  }
}
