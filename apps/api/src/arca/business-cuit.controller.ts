import { Body, Controller, ForbiddenException, Get, HttpCode, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';
import { BusinessContextService } from '../business-context/business-context.service';
import { BusinessCuitService } from './business-cuit.service';

export class SetCuitDto {
  @IsString()
  @MaxLength(20)
  cuit!: string;
}

/**
 * OR-B4-058 — the Business's CUIT (Owner only, like the Mercado Pago account it must match).
 *   GET  /negocio/cuit            status, days left, whether online orders are limited
 *   PUT  /negocio/cuit            give or change it; checked with ARCA at once
 *   POST /negocio/cuit/verificar  ask ARCA and Mercado Pago again
 */
@ApiTags('negocio')
@Controller('negocio/cuit')
export class BusinessCuitController {
  constructor(
    private readonly cuits: BusinessCuitService,
    private readonly businessContext: BusinessContextService,
  ) {}

  /** PAYMENTS_CONFIGURE checked here too, so it holds in shadow mode (OR-B4-027 pattern). */
  private async ownerBusiness(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!hasCanonicalPermission(context.role, 'PAYMENTS_CONFIGURE')) {
      throw new ForbiddenException('Solo el Owner del negocio puede ver y cargar el CUIT');
    }
    return context;
  }

  @CanonicalPermission('PAYMENTS_CONFIGURE')
  @Get()
  async status(@CurrentUser() user: AuthenticatedUser) {
    const context = await this.ownerBusiness(user);
    return this.cuits.status(context.businessId);
  }

  @CanonicalPermission('PAYMENTS_CONFIGURE')
  @Put()
  async set(@CurrentUser() user: AuthenticatedUser, @Body() body: SetCuitDto) {
    const context = await this.ownerBusiness(user);
    return this.cuits.setCuit(context.businessId, user.id, body.cuit);
  }

  @CanonicalPermission('PAYMENTS_CONFIGURE')
  @Post('verificar')
  @HttpCode(200)
  async verify(@CurrentUser() user: AuthenticatedUser) {
    const context = await this.ownerBusiness(user);
    return this.cuits.verify(context.businessId);
  }
}
