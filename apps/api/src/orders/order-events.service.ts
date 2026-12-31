import { Global, Injectable, Logger, Module } from '@nestjs/common';

/** What changed: a new paid order arrived, or an order the team sees moved. */
export interface OrderChanged {
  businessId: string;
  /** The order's id; for a transfer, the checkout's (D-PAY-24). */
  orderId: string;
  /** D-PAY-24: a transfer the customer said they made (`nuevo`), or one the team answered. */
  transferencia?: boolean;
  nuevo: boolean;
  /** Fase 4: the customer whose order it is (their tracking screen hears it too). */
  customerId: string | null;
  /** Fase 5: false when only the customer needs it (the courier moved). */
  team: boolean;
}

/**
 * Fase 3 (OR-B4-054) — «pedidos en vivo»: whoever creates or moves an order says so here, and the
 * realtime gateway tells the team's open screens. Ids only: the screen reloads through HTTP,
 * which stays the authority on what each person may see. Best-effort, in this process.
 */
@Injectable()
export class OrderEventsService {
  private readonly logger = new Logger(OrderEventsService.name);
  private readonly listeners = new Set<(event: OrderChanged) => void>();

  onChanged(listener: (event: OrderChanged) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * D-PAY-24 — a customer said «Ya transferí» (`nuevo`: the team's screens ring and the phones of
   * who can confirm it hear it), or the team answered it (it leaves the board). Team only.
   */
  transfer(businessId: string, checkoutId: string, nuevo: boolean): void {
    this.emit({
      businessId,
      orderId: checkoutId,
      nuevo,
      customerId: null,
      team: true,
      transferencia: true,
    });
  }

  /** `team` false: only the customer's screen (a courier's position, every few seconds). */
  changed(
    businessId: string,
    orderId: string,
    customerId: string | null,
    nuevo = false,
    team = true,
  ): void {
    this.emit({ businessId, orderId, nuevo, customerId, team });
  }

  private emit(event: OrderChanged): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        this.logger.warn(
          JSON.stringify({ event: 'orders.changed.failed', error: String(error).slice(0, 200) }),
        );
      }
    }
  }
}

/** Global, so the store (a new order), the orders and the gateway share the same one. */
@Global()
@Module({
  providers: [OrderEventsService],
  exports: [OrderEventsService],
})
export class OrderEventsModule {}
