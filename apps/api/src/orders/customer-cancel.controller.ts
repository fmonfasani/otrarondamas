import {
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AllowCustomer } from '../auth/decorators/allow-customer.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  CanonicalPermission,
  CUSTOMER_POLICY,
} from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { OrderNoticeService } from '../customer-notices/order-notice.service';
import { OrderRefundsService } from '../payments/mercadopago/order-refunds.service';
import { OrdersService } from './orders.service';

export const CUSTOMER_CANCELLATION = 'Lo cancelaste antes de que el negocio lo aceptara';

/**
 * OR-B4-054 decision 7 + OR-B4-055 — the customer may cancel their paid order until the store
 * accepts it; the money goes back by itself (a refund kept in the database). Once accepted, it
 * is the store's: the customer writes to it in the chat.
 */
@ApiTags('store')
@Controller(':businessSlug/tienda')
export class CustomerCancelController {
  constructor(
    private readonly orders: OrdersService,
    private readonly refunds: OrderRefundsService,
    private readonly businessContext: BusinessContextService,
    private readonly prismaFactory: CompanyScopedPrismaService,
    @Optional() private readonly notices?: OrderNoticeService,
  ) {}

  /** The customer of this store, or 403 for an account of another store. */
  private async customerOf(user: AuthenticatedUser, businessSlug: string) {
    const { businessId } = await this.businessContext.resolveForAnonymous(businessSlug);
    const context = await this.businessContext.resolveForCustomer(user);
    if (context.businessId !== businessId)
      throw new ForbiddenException('Tu cuenta es de otra tienda');
    return { businessId, customerId: context.customerId as string };
  }

  /** Fase 4 — GET /:slug/tienda/mis-pedidos/:id — the customer follows their own order. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('mis-pedidos/:id')
  async track(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    return this.orders.trackForCustomer(businessId, customerId, orderId);
  }

  /** POST /:slug/tienda/mis-pedidos/:id/cancelar — the customer's own order, before it is accepted. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Post('mis-pedidos/:id/cancelar')
  @HttpCode(200)
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    const order = await this.prismaFactory.forCompany(businessId).pedido.findFirst({
      where: { id: orderId, clienteId: customerId },
      select: { estado: true },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    // P04-V03: also while the store waits for the customer's answer to a change.
    if (order.estado !== 'RECIBIDO' && order.estado !== 'REQUIERE_MODIFICACION') {
      throw new ConflictException(
        order.estado === 'CANCELADO' || order.estado === 'RECHAZADO'
          ? 'El pedido ya está cancelado.'
          : 'El negocio ya aceptó tu pedido: escribile por el chat si necesitás cambiarlo.',
      );
    }
    const cancelled = await this.orders.cancelOrder(
      orderId,
      businessId,
      null,
      CUSTOMER_CANCELLATION,
    );
    await this.refunds.enqueueForOrder(businessId, orderId, CUSTOMER_CANCELLATION);
    await this.notices?.cancelled(businessId, cancelled, CUSTOMER_CANCELLATION);
    return { id: cancelled.id, estado: cancelled.estado };
  }

  /**
   * P04-V03 — POST /:slug/tienda/mis-pedidos/:id/aceptar-cambio — the customer accepts the change
   * the store asked: the order is RECIBIDO again and the store has its 3 minutes to accept it.
   */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Post('mis-pedidos/:id/aceptar-cambio')
  @HttpCode(200)
  async acceptChange(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    const own = await this.prismaFactory.forCompany(businessId).pedido.findFirst({
      where: { id: orderId, clienteId: customerId },
      select: { id: true },
    });
    if (!own) throw new NotFoundException('Pedido no encontrado');
    const order = await this.orders.acceptChange(orderId, businessId);
    return { id: order.id, estado: order.estado };
  }
}
