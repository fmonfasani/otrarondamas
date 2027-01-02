import { Body, Controller, ForbiddenException, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';
import { BusinessContextService } from '../business-context/business-context.service';
import { NegocioService } from './negocio.service';
import { teamContext } from './team-context';

/* eslint-disable indent */
export class SetTransferDto {
  @IsBoolean()
  activo: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  alias?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  cbu?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  titular?: string;
}
/* eslint-enable indent */

/**
 * D-PAY-21 (Owner, 2026-12-30) — the account the store's customers transfer to, in Cobros. Only
 * whoever configures the Business's payments (PAYMENTS_CONFIGURE: the Owner) sees or changes it,
 * checked here too so it holds in every authorization mode (OR-B4-027 pattern).
 *   GET /negocio/transferencia  the account and whether transfers are on
 *   PUT /negocio/transferencia  set it (alias and CBU/CVU checked, BR-PAY-034)
 */
@ApiTags('negocio')
@ApiBearerAuth()
@Controller('negocio/transferencia')
export class TransferenciaController {
  constructor(
    private readonly negocio: NegocioService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async ownerCompany(user: AuthenticatedUser) {
    const { companyId, holder } = await teamContext(this.businessContext, user);
    if (!hasCanonicalPermission(holder, 'PAYMENTS_CONFIGURE')) {
      throw new ForbiddenException(
        'Solo el Owner del negocio configura el cobro por transferencia',
      );
    }
    return companyId;
  }

  @CanonicalPermission('PAYMENTS_CONFIGURE')
  @Get()
  @ApiOperation({ summary: 'Transfer account of the store (Owner)' })
  async get(@CurrentUser() user: AuthenticatedUser) {
    return this.negocio.transfer(await this.ownerCompany(user));
  }

  @CanonicalPermission('PAYMENTS_CONFIGURE')
  @Put()
  @ApiOperation({ summary: 'Set the transfer account and turn transfers on or off (Owner)' })
  async set(@CurrentUser() user: AuthenticatedUser, @Body() dto: SetTransferDto) {
    const companyId = await this.ownerCompany(user);
    return this.negocio.setTransfer(companyId, user.id, dto);
  }
}
