import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
  Optional,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { OrderNoticeService } from '../customer-notices/order-notice.service';
import { MercadoPagoAccountService } from '../payments/mercadopago/mercadopago-account.service';
import { OrderRefundsService } from '../payments/mercadopago/order-refunds.service';
import { PauseOrdersDto, UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { AssignCourierDto } from './dto/assign-courier.dto';
import { DeliveriesService } from './deliveries.service';
import { CancelOrderDto, RequestOrderChangeDto } from './dto/cancel-order.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';
import { BusinessContextService } from '../business-context/business-context.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  CanonicalPermission,
  ORDER_STATUS_CHANGE,
} from '../authorization/canonical-permission.decorator';

/**
 * PRIVATE surface (pos-admin) — counterpart of store.controller.ts.
 *
 * Unlike Purchases/Cash register (where GET stays open to any logged-in
 * user and only mutations require a permission), here EVERYTHING —
 * including GETs — requires pedidos.gestionar: a Pedido exposes the
 * customer's personal data (name, email, phone) that are not in a
 * purchases listing or the cash register status, so viewing the inbox
 * itself is already the sensitive operation, not just confirming/cancelling.
 */
@ApiTags('pedidos')
@ApiBearerAuth()
@Controller('pedidos')
@UseGuards(ApprovedDossierGuard) // RF-17: real business operation, see cash-register.controller.ts
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly businessContext: BusinessContextService,
    @Optional() private readonly orderNotices?: OrderNoticeService,
    @Optional() private readonly mercadoPago?: MercadoPagoAccountService,
    // OR-B4-055: a paid order the store cancels is refunded by itself.
    @Optional() private readonly refunds?: OrderRefundsService,
    // Fase 5: couriers.
    @Optional() private readonly deliveries?: DeliveriesService,
  ) {}

  private couriers(): DeliveriesService {
    if (!this.deliveries) throw new Error('DeliveriesService is not available');
    return this.deliveries;
  }

  /** OR-B4-037 — the store takes online payments (same rule as the store's own header). */
  private async takesOnlinePayments(companyId: string) {
    if (!this.mercadoPago) return false;
    const mp = await this.mercadoPago.status(companyId);
    return mp.available && mp.connected && Boolean(process.env.MERCADOPAGO_NOTIFICATION_URL);
  }

  private async resolveCompanyIdFromContext(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission('ORDERS_VIEW')
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query('estado') status?: string) {
    return this.ordersService.list(await this.resolveCompanyIdFromContext(user), status);
  }

  /** Fase 3 — Pedidos en vivo: what is still to be accepted, made or delivered. */
  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission('ORDERS_VIEW')
  @Get('tablero')
  async board(@CurrentUser() user: AuthenticatedUser) {
    return this.ordersService.board(await this.resolveCompanyIdFromContext(user));
  }

  /** Entregas (panel) — the Business's home deliveries: courier, address, departure and arrival. */
  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission('ORDERS_VIEW')
  @Get('entregas')
  async deliveriesList(@CurrentUser() user: AuthenticatedUser) {
    return this.ordersService.deliveries(await this.resolveCompanyIdFromContext(user));
  }

  /** Fase 5 — who can carry an order (couriers first), and how many each is carrying now. */
  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission('ORDERS_MANAGE')
  @Get('repartidores')
  async couriersList(@CurrentUser() user: AuthenticatedUser) {
    return this.couriers().couriers(await this.resolveCompanyIdFromContext(user));
  }

  /** Fase 5 — «A pagar a cada repartidor»: the delivery fees earned and not yet paid. */
  // Both checks, like every order endpoint: legacy in `shadow`, the role matrix in `enforce`.
  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission('COURIER_PAYOUTS')
  @Get('repartidores/a-pagar')
  async owed(@CurrentUser() user: AuthenticatedUser) {
    return this.couriers().owed(await this.resolveCompanyIdFromContext(user));
  }

  /** Fase 5 — the store paid a courier everything owed to them. */
  // Both checks, like every order endpoint: legacy in `shadow`, the role matrix in `enforce`.
  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission('COURIER_PAYOUTS')
  @Post('repartidores/:usuarioId/pagar')
  @HttpCode(HttpStatus.OK)
  async payCourier(
    @Param('usuarioId', new ParseUUIDPipe()) courierId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.couriers().pay(await this.resolveCompanyIdFromContext(user), courierId, user.id);
  }

  /** Fase 3 — stop taking new orders for 30 minutes ({ minutos: 30 }), or take them again (0). */
  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission(ORDER_STATUS_CHANGE)
  @Put('pausa')
  async pause(@Body() dto: PauseOrdersDto, @CurrentUser() user: AuthenticatedUser) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    return this.ordersService.pauseOrders(companyId, dto.minutos, user.id);
  }

  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission('ORDERS_VIEW')
  @Get(':id')
  async get(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.ordersService.get(id, await this.resolveCompanyIdFromContext(user));
  }

  // SSD-ORD-001 D-ORD-06 A: the order's steps, read from the audit trail; who made each step
  // follows the audit rule (every name with AUDIT_VIEW_ALL, otherwise only one's own).
  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission('ORDERS_VIEW')
  @Get(':id/historial')
  async history(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    return this.ordersService.history(id, companyId, {
      usuarioId: user.id,
      todo: hasCanonicalPermission(context.role, 'AUDIT_VIEW_ALL'),
    });
  }

  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission(ORDER_STATUS_CHANGE)
  @Patch(':id/estado')
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    const order = await this.ordersService.updateStatus(id, companyId, dto, user.id);
    // OR-B4-037: tell the customer in their chat.
    if (order.estado === 'CONFIRMADO') {
      await this.orderNotices?.confirmed(
        companyId,
        order,
        await this.takesOnlinePayments(companyId),
      );
    } else if (order.estado === 'CANCELADO') {
      void this.refunds?.processDue().catch(() => undefined);
      await this.orderNotices?.cancelled(companyId, order);
    } else {
      // #168: preparation, ready, on the way, delivered, failed delivery.
      await this.orderNotices?.status(companyId, order, order.estado);
    }
    return order;
  }

  /** Fase 5 — the store gives a ready delivery to a team member. */
  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission('ORDERS_MANAGE')
  @Put(':id/repartidor')
  async assign(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignCourierDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    return this.couriers().assign(companyId, id, dto.usuarioId, user.id);
  }

  /**
   * P04-V03 (Owner, 2026-12-10) — before accepting, ask the customer to change the order. The
   * customer accepts it as it is or cancels it (refunded) within 24 hours.
   */
  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission(ORDER_STATUS_CHANGE)
  @Post(':id/pedir-cambio')
  @HttpCode(HttpStatus.OK)
  async requestChange(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RequestOrderChangeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    const motivo = dto.motivo.trim();
    const order = await this.ordersService.requestChange(id, companyId, user.id, motivo);
    await this.orderNotices?.changeRequested(companyId, order, motivo);
    return order;
  }

  /** P04-V03 — reject the order before accepting it; the money goes back to the customer. */
  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission('ORDER_CANCEL')
  @Post(':id/rechazar')
  @HttpCode(HttpStatus.OK)
  async reject(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelOrderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    const motivo = dto.motivo?.trim() || undefined;
    const order = await this.ordersService.reject(id, companyId, user.id, motivo);
    void this.refunds?.processDue().catch(() => undefined);
    await this.orderNotices?.rejected(companyId, order, motivo);
    return order;
  }

  /**
   * P2-3: Cancel an order with optional reason.
   *
   * OR-B4-049: allowed before the stock leaves (RECIBIDO, CONFIRMADO, EN_PREPARACION, LISTO) or
   * after a failed delivery; once the order is on its way or delivered, 409 Conflict.
   * It releases the reservation; anything of the order still out of the business comes back once
   * Audit: Full event logging with actor, timestamp, stock status
   * Idempotency: Cancelling twice is safe (no double-reversal)
   * Concurrency: SERIALIZABLE isolation prevents race conditions
   */
  @RequirePermission('pedidos.gestionar')
  @CanonicalPermission('ORDER_CANCEL')
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Param('id') id: string,
    @Body() dto: CancelOrderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    const order = await this.ordersService.cancelOrder(id, companyId, user.id, dto.motivo);
    void this.refunds?.processDue().catch(() => undefined);
    await this.orderNotices?.cancelled(companyId, order, dto.motivo);
    return order;
  }
}
