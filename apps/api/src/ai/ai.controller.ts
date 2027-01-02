import { Body, Controller, ForbiddenException, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { BusinessContextService } from '../business-context/business-context.service';
import {
  AUTHENTICATED,
  CanonicalPermission,
} from '../authorization/canonical-permission.decorator';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';
import { AiReadingsService } from './ai-readings.service';

/* eslint-disable indent */
export class UpdateAiDto {
  @IsBoolean()
  habilitada: boolean;
}
/* eslint-enable indent */

/**
 * D-ALTA-08 «Sugerencias con IA» and D-ALTA-07 its monthly quota. The whole team reads it (to
 * show the button or not); only the Owner turns it on or off (BRAND_MANAGE, like the Business's
 * own data), because it sends the Business's photos to a third party.
 */
@ApiTags('negocio')
@ApiBearerAuth()
@Controller('negocio/ia')
export class AiController {
  constructor(
    private readonly readings: AiReadingsService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async context(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!context.role) throw new ForbiddenException('Solo el equipo del negocio');
    return {
      holder: context,
      companyId: await this.businessContext.resolveCompanyId(context.businessId),
    };
  }

  @CanonicalPermission(AUTHENTICATED)
  @Get()
  @ApiOperation({ summary: 'Whether AI suggestions are available and on, and the monthly quota' })
  async get(@CurrentUser() user: AuthenticatedUser) {
    const { companyId, holder } = await this.context(user);
    return {
      ...(await this.readings.status(companyId)),
      puedeCambiar: hasCanonicalPermission(holder, 'BRAND_MANAGE'),
    };
  }

  @CanonicalPermission('BRAND_MANAGE')
  @Put()
  @ApiOperation({ summary: 'Turn AI suggestions on or off (Owner)' })
  async update(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateAiDto) {
    const { companyId, holder } = await this.context(user);
    if (!hasCanonicalPermission(holder, 'BRAND_MANAGE')) {
      throw new ForbiddenException('Solo el Owner activa las Sugerencias con IA');
    }
    return {
      ...(await this.readings.setEnabled(companyId, user.id, dto.habilitada)),
      puedeCambiar: true,
    };
  }
}
