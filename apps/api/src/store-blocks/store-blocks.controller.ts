import { Controller, Delete, ForbiddenException, Get, Headers, Param, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { bearer } from '../auth/comprador/bearer';
import { CompradorService } from '../auth/comprador/comprador.service';
import { AllowCustomer } from '../auth/decorators/allow-customer.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import {
  CanonicalPermission,
  CUSTOMER_POLICY,
} from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { StoreBlocksService } from './store-blocks.service';

/**
 * OR-B4-065 «Bloquear» — the two doors. The store never hears of it.
 *   GET            /auth/comprador/bloqueos          a buyer's blocked stores
 *   GET|PUT|DELETE /auth/comprador/bloqueos/:slug    one of them (a creator is a buyer too)
 *   GET|PUT|DELETE /:slug/tienda/bloqueo             a store's own customer, about that store
 */
@ApiTags('bloqueos')
@Controller()
export class StoreBlocksController {
  constructor(
    private readonly blocks: StoreBlocksService,
    private readonly buyers: CompradorService,
    private readonly businessContext: BusinessContextService,
  ) {}

  @Public()
  @Get('auth/comprador/bloqueos')
  async list(@Headers('authorization') authorization?: string) {
    const { id } = await this.buyers.fromSession(bearer(authorization));
    return this.blocks.list(id);
  }

  @Public()
  @Get('auth/comprador/bloqueos/:slug')
  async buyerStatus(@Param('slug') slug: string, @Headers('authorization') authorization?: string) {
    return this.blocks.status(...(await this.asBuyer(slug, authorization)));
  }

  @Public()
  @Put('auth/comprador/bloqueos/:slug')
  async buyerBlocks(@Param('slug') slug: string, @Headers('authorization') authorization?: string) {
    return this.blocks.block(...(await this.asBuyer(slug, authorization)));
  }

  @Public()
  @Delete('auth/comprador/bloqueos/:slug')
  async buyerUnblocks(
    @Param('slug') slug: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.blocks.unblock(...(await this.asBuyer(slug, authorization)));
  }

  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get(':businessSlug/tienda/bloqueo')
  async customerStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
  ) {
    return this.blocks.status(...(await this.asCustomer(user, businessSlug)));
  }

  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Put(':businessSlug/tienda/bloqueo')
  async customerBlocks(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
  ) {
    return this.blocks.block(...(await this.asCustomer(user, businessSlug)));
  }

  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Delete(':businessSlug/tienda/bloqueo')
  async customerUnblocks(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
  ) {
    return this.blocks.unblock(...(await this.asCustomer(user, businessSlug)));
  }

  private async asBuyer(slug: string, authorization: string | undefined) {
    const { id: compradorId } = await this.buyers.fromSession(bearer(authorization));
    const { businessId } = await this.businessContext.resolveForAnonymous(slug);
    return [{ compradorId }, businessId] as const;
  }

  private async asCustomer(user: AuthenticatedUser, businessSlug: string) {
    const { businessId } = await this.businessContext.resolveForAnonymous(businessSlug);
    const context = await this.businessContext.resolveForCustomer(user);
    if (context.businessId !== businessId)
      throw new ForbiddenException('Tu cuenta es de otra tienda');
    return [{ clienteId: context.customerId as string }, businessId] as const;
  }
}
