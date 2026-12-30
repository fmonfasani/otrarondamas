import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { IsIn, IsOptional } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { hasCanonicalPermission, type Permission } from '../authorization/canonical-permissions';
import { BusinessContextService } from '../business-context/business-context.service';
import { sendPhoto } from '../catalog/product-photos.service';
import { PREPARATION_MINUTES } from './dto/update-order-status.dto';
import { TransferConfirmationsService } from './transfer-confirmations.service';

/* eslint-disable indent */
export class ConfirmTransferDto {
  /** Fase 3: the minutes to have it ready, as when accepting any order. */
  @IsOptional()
  @IsIn(PREPARATION_MINUTES)
  minutosPreparacion?: (typeof PREPARATION_MINUTES)[number];
}
/* eslint-enable indent */

/**
 * D-PAY-24/27 (SPEC-PAY-001 §37.5) — transfers customers said they made, for the team to confirm.
 *   GET  /cobros/transferencias                  waiting ones, within their 30 minutes
 *   GET  /cobros/transferencias/:id/comprobante  the receipt photo, if the customer sent one
 *   POST /cobros/transferencias/:id/confirmar    «Me llegó»: the order, paid and accepted
 *   POST /cobros/transferencias/:id/rechazar     «No me llegó»: closed without an order
 * Seeing them is ORDERS_VIEW; answering is accepting an order (ORDER_CONFIRM). Both are checked
 * here too, so they hold in every authorization mode (OR-B4-027 pattern).
 */
@ApiTags('pedidos')
@ApiBearerAuth()
@Controller('cobros/transferencias')
export class TransferConfirmationsController {
  constructor(
    private readonly transfers: TransferConfirmationsService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async companyFor(user: AuthenticatedUser, permission: Permission) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!hasCanonicalPermission(context.role, permission)) {
      throw new ForbiddenException('No tenés permiso para las transferencias de los pedidos');
    }
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('ORDERS_VIEW')
  @Get()
  async pending(@CurrentUser() user: AuthenticatedUser) {
    return this.transfers.pending(await this.companyFor(user, 'ORDERS_VIEW'));
  }

  @CanonicalPermission('ORDERS_VIEW')
  @Get(':id/comprobante')
  async receipt(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const file = await this.transfers.receipt(await this.companyFor(user, 'ORDERS_VIEW'), id);
    sendPhoto(res, file, 'private');
  }

  @CanonicalPermission('ORDER_CONFIRM')
  @Post(':id/confirmar')
  @HttpCode(200)
  async confirm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ConfirmTransferDto,
  ) {
    const companyId = await this.companyFor(user, 'ORDER_CONFIRM');
    return this.transfers.confirm(companyId, id, user.id, dto.minutosPreparacion);
  }

  @CanonicalPermission('ORDER_CONFIRM')
  @Post(':id/rechazar')
  @HttpCode(200)
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.transfers.reject(await this.companyFor(user, 'ORDER_CONFIRM'), id, user.id);
  }
}
