import {
  Injectable,
  Logger,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { CompanyScopedPrismaService } from '../../prisma/company-scoped-prisma.service';
import { OrderNoticeService } from '../../customer-notices/order-notice.service';
import { MercadoPagoAccountService } from './mercadopago-account.service';

type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];

/** BR-PAY-040: payments refunded by Wapsell (Mercado Pago) or by the store, by hand. */
const REFUNDABLE_MEDIOS = ['MERCADOPAGO', 'transferencia'];

/** Minutes to wait after each failed attempt; after the last one the refund is FALLIDO. */
export const REFUND_BACKOFF_MINUTES = [1, 5, 15, 60, 180, 720];
const SWEEP_MS = 20_000;
/** While one attempt runs, no other sweep takes the same refund. */
const LEASE_MS = 120_000;

/**
 * OR-B4-055 (Owner, 2026-11-27) — every paid order the store does not take is refunded by
 * Mercado Pago, without anyone doing anything: rejected because nobody accepted it within 3
 * minutes, cancelled by the store, or cancelled by the customer before it was accepted. Each
 * refund is a row (ReembolsoPedido) with its attempts, so a restart loses nothing; a sweep asks
 * Mercado Pago again with a growing wait. Uses the system client (ADR-DAT-019): the sweep spans
 * every business, and each row carries its business.
 */
@Injectable()
export class OrderRefundsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderRefundsService.name);
  private sweep?: ReturnType<typeof setInterval>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: MercadoPagoAccountService,
    @Optional() private readonly notices?: OrderNoticeService,
  ) {}

  onModuleInit() {
    this.sweep = setInterval(() => {
      void this.processDue().catch((error: unknown) =>
        this.logger.warn(
          JSON.stringify({ event: 'refund.sweep.failed', error: String(error).slice(0, 200) }),
        ),
      );
    }, SWEEP_MS);
    this.sweep.unref?.();
  }

  onModuleDestroy() {
    if (this.sweep) clearInterval(this.sweep);
  }

  private apiUrl() {
    return (process.env.MERCADOPAGO_API_URL || 'https://api.mercadopago.com').replace(/\/+$/, '');
  }

  /**
   * Every approved Mercado Pago payment of the order becomes a pending refund, once each; BR-PAY-040:
   * a transfer becomes one the store gives back by hand (PENDIENTE_MANUAL), which the sweep skips. Fase 5
   * (OR-B4-054): once the courier went out (a failed delivery, then cancelled) the delivery fee
   * stays with the courier, so only the products go back.
   */
  async enqueueForOrderInTransaction(
    tx: CompanyScopedTx,
    companyId: string,
    pedidoId: string,
    motivo: string,
  ) {
    const [pagos, order] = await Promise.all([
      tx.pago.findMany({
        where: {
          businessId: companyId,
          pedidoId,
          estado: 'APROBADO',
          medio: { in: REFUNDABLE_MEDIOS },
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true, monto: true, medio: true },
      }),
      tx.pedido.findFirst({
        where: { id: pedidoId, businessId: companyId },
        select: { salioAt: true, costoEnvio: true },
      }),
    ]);
    if (pagos.length === 0) return 0;
    const paid = pagos.reduce((sum, pago) => sum.add(pago.monto), new Prisma.Decimal(0));
    const kept = order?.salioAt ? order.costoEnvio : new Prisma.Decimal(0);
    let left = Prisma.Decimal.max(paid.sub(kept), 0);
    const refunds: Array<{ pagoId: string; monto: Prisma.Decimal; manual: boolean }> = [];
    for (const pago of pagos) {
      const monto = Prisma.Decimal.min(pago.monto, left);
      if (monto.gt(0))
        refunds.push({ pagoId: pago.id, monto, manual: pago.medio !== 'MERCADOPAGO' });
      left = left.sub(monto);
    }
    if (refunds.length === 0) return 0;
    const created = await tx.reembolsoPedido.createMany({
      data: refunds.map((refund) => ({
        businessId: companyId,
        pedidoId,
        pagoId: refund.pagoId,
        monto: refund.monto,
        motivo,
        ...(refund.manual ? { estado: 'PENDIENTE_MANUAL' as const } : {}),
      })),
      skipDuplicates: true,
    });
    return created.count;
  }

  /** Refunds due now: each one claimed (so a parallel sweep skips it) and attempted. */
  async processDue(now = new Date()) {
    const due = await this.prisma.reembolsoPedido.findMany({
      where: { estado: 'PENDIENTE', proximoIntento: { lte: now } },
      orderBy: { proximoIntento: 'asc' },
      take: 10,
    });
    for (const refund of due) {
      const claimed = await this.prisma.reembolsoPedido.updateMany({
        where: { id: refund.id, estado: 'PENDIENTE', proximoIntento: refund.proximoIntento },
        data: { proximoIntento: new Date(now.getTime() + LEASE_MS) },
      });
      if (claimed.count === 1) await this.attempt(refund); // NOSONAR: one after another
    }
  }

  private async attempt(refund: {
    id: string;
    businessId: string;
    pedidoId: string;
    pagoId: string;
    monto: unknown;
    intentos: number;
  }) {
    try {
      const pago = await this.prisma.pago.findFirst({
        where: { id: refund.pagoId, businessId: refund.businessId },
        select: { referencia: true, monto: true },
      });
      // Part of the payment (Fase 5: the courier keeps the fee): Mercado Pago refunds that amount.
      const partial = pago ? new Prisma.Decimal(String(refund.monto)).lt(pago.monto) : false;
      const paymentId = pago?.referencia?.startsWith('mercadopago:')
        ? pago.referencia.slice('mercadopago:'.length)
        : null;
      if (!paymentId) throw new Error('El pago no tiene referencia de Mercado Pago');
      const token = await this.accounts.accessTokenFor(refund.businessId);
      const response = await fetch(
        `${this.apiUrl()}/v1/payments/${encodeURIComponent(paymentId)}/refunds`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            // Asking again for the same refund never returns money twice.
            'X-Idempotency-Key': `refund-${refund.id}`,
          },
          body: partial ? JSON.stringify({ amount: Number(refund.monto) }) : '{}',
          signal: AbortSignal.timeout(15000),
        },
      );
      const body = (await response.json().catch(() => ({}))) as { id?: unknown; message?: string };
      if (!response.ok) {
        throw new Error(
          `Mercado Pago respondió ${response.status}${body.message ? `: ${body.message}` : ''}`,
        );
      }
      await this.prisma.$transaction([
        this.prisma.reembolsoPedido.update({
          where: { id: refund.id },
          data: {
            estado: 'REALIZADO',
            intentos: refund.intentos + 1,
            referenciaMp: body.id === undefined ? null : String(body.id),
            realizadoAt: new Date(),
            ultimoError: null,
          },
        }),
        this.prisma.pago.update({
          where: { id: refund.pagoId },
          data: { estado: partial ? 'REEMBOLSADO_PARCIAL' : 'REEMBOLSADO_TOTAL' },
        }),
      ]);
      const order = await this.prisma.pedido.findFirst({
        where: { id: refund.pedidoId, businessId: refund.businessId },
        select: { id: true, clienteId: true, total: true, numero: true },
      });
      if (order)
        await this.notices?.refunded(refund.businessId, order, refund.id, {
          monto: String(refund.monto),
          medio: 'MERCADOPAGO',
        });
    } catch (error) {
      const intentos = refund.intentos + 1;
      const wait = REFUND_BACKOFF_MINUTES[intentos - 1];
      const ultimoError = (error instanceof Error ? error.message : String(error)).slice(0, 300);
      await this.prisma.reembolsoPedido.update({
        where: { id: refund.id },
        data:
          wait === undefined
            ? { estado: 'FALLIDO', intentos, ultimoError }
            : { intentos, ultimoError, proximoIntento: new Date(Date.now() + wait * 60_000) },
      });
      this.logger.warn(
        JSON.stringify({
          event: wait === undefined ? 'refund.failed' : 'refund.retry',
          refundId: refund.id,
          businessId: refund.businessId,
          intentos,
        }),
      );
    }
  }
}
