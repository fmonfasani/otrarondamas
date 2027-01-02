import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { hasCanonicalRole } from '../authorization/canonical-permissions';
import { BusinessContextService } from '../business-context/business-context.service';
import { ProfitabilityService } from './profitability.service';

/**
 * Rentabilidad (SSD-RNT-001). GET /reportes/rentabilidad?desde=AAAA-MM-DD&hasta=AAAA-MM-DD.
 * What the Business earns is the Owner's alone (D-FIN-16 C: no new permission), so besides
 * REPORTS_VIEW the role itself is checked: an Admin reads Reportes and not this.
 */
@ApiTags('reportes')
@ApiBearerAuth()
@Controller('reportes/rentabilidad')
export class ProfitabilityController {
  constructor(
    private readonly profitability: ProfitabilityService,
    private readonly businessContext: BusinessContextService,
  ) {}

  @CanonicalPermission('REPORTS_VIEW')
  @Get()
  @ApiOperation({ summary: 'Gross profit by product and category, and money in stock' })
  async report(
    @CurrentUser() user: AuthenticatedUser,
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
  ) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!hasCanonicalRole(context.role, ['OWNER'])) {
      throw new ForbiddenException('La rentabilidad es solo para el Owner del negocio');
    }
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    return this.profitability.report(companyId, String(desde ?? ''), String(hasta ?? ''));
  }
}
