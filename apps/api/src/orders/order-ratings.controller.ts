import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AllowCustomer } from '../auth/decorators/allow-customer.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  CanonicalPermission,
  CUSTOMER_POLICY,
} from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { RateOrderDto } from './dto/rate-order.dto';
import { OrderRatingsService } from './order-ratings.service';

/** P04-V05 — ratings of delivered orders: the customer rates theirs; anyone reads the store's. */
@ApiTags('store')
@Controller(':businessSlug/tienda')
export class OrderRatingsController {
  constructor(
    private readonly ratings: OrderRatingsService,
    private readonly businessContext: BusinessContextService,
  ) {}

  /** The customer of this store, or 403 for an account of another store. */
  private async customerOf(user: AuthenticatedUser, businessSlug: string) {
    const { businessId } = await this.businessContext.resolveForAnonymous(businessSlug);
    const context = await this.businessContext.resolveForCustomer(user);
    if (context.businessId !== businessId)
      throw new ForbiddenException('Tu cuenta es de otra tienda');
    return { businessId, customerId: context.customerId as string };
  }

  /** GET /:slug/tienda/valoraciones — the store's average and latest comments. */
  @Public()
  @Get('valoraciones')
  async summary(@Param('businessSlug') businessSlug: string) {
    const { businessId } = await this.businessContext.resolveForAnonymous(businessSlug);
    return this.ratings.summary(businessId);
  }

  /** GET /:slug/tienda/mis-pedidos/:id/valoracion — the customer's rating of their order, or null. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('mis-pedidos/:id/valoracion')
  async mine(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    return { valoracion: await this.ratings.mine(businessId, customerId, orderId) };
  }

  /** POST /:slug/tienda/mis-pedidos/:id/valoracion — rate a delivered order, once. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Post('mis-pedidos/:id/valoracion')
  async rate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
    @Body() body: RateOrderDto,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    return { valoracion: await this.ratings.rate(businessId, customerId, orderId, body) };
  }
}
