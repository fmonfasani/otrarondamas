import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsLatitude, IsLongitude, IsString, Length, Matches } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { DeliveriesService } from './deliveries.service';

/* eslint-disable indent */
export class CourierPositionDto {
  @IsLatitude()
  lat: number;

  @IsLongitude()
  lng: number;
}

export class DeliveryCodeDto {
  @IsString()
  @Matches(/^\d{4}$/, { message: 'El código tiene 4 números.' })
  codigo: string;
}

export class FailedDeliveryDto {
  @IsString()
  @Length(3, 200)
  motivo: string;
}
/* eslint-enable indent */

/**
 * Fase 5 (OR-B4-054) — the courier's own deliveries. DELIVERIES_OWN, and each call checks the
 * order was given to this person (404 otherwise): a courier never reaches another order.
 */
@ApiTags('entregas')
@ApiBearerAuth()
@Controller('entregas')
@UseGuards(ApprovedDossierGuard) // RF-17: a courier works with an approved dossier
export class DeliveriesController {
  constructor(
    private readonly deliveries: DeliveriesService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async companyOf(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('DELIVERIES_OWN')
  @Get('mias')
  async mine(@CurrentUser() user: AuthenticatedUser) {
    return this.deliveries.mine(await this.companyOf(user), user.id);
  }

  @CanonicalPermission('DELIVERIES_OWN')
  @Post(':id/salgo')
  @HttpCode(200)
  async depart(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.deliveries.depart(await this.companyOf(user), user.id, id);
  }

  @CanonicalPermission('DELIVERIES_OWN')
  @Post(':id/posicion')
  @HttpCode(200)
  async position(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CourierPositionDto,
  ) {
    return this.deliveries.position(await this.companyOf(user), user.id, id, dto.lat, dto.lng);
  }

  @CanonicalPermission('DELIVERIES_OWN')
  @Post(':id/entregar')
  @HttpCode(200)
  async deliver(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: DeliveryCodeDto,
  ) {
    return this.deliveries.deliver(await this.companyOf(user), user.id, id, dto.codigo);
  }

  @CanonicalPermission('DELIVERIES_OWN')
  @Post(':id/no-entregado')
  @HttpCode(200)
  async failed(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: FailedDeliveryDto,
  ) {
    return this.deliveries.failed(await this.companyOf(user), user.id, id, dto.motivo.trim());
  }
}
