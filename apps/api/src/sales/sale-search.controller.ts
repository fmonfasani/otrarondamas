import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { SaleSearchService } from './sale-search.service';

/** SSD-SRC-001 stage 3 — «buscar» for the sales history. */
@ApiTags('ventas')
@ApiBearerAuth()
@Controller('ventas')
@UseGuards(ApprovedDossierGuard)
export class SaleSearchController {
  constructor(
    private readonly sales: SaleSearchService,
    private readonly businessContext: BusinessContextService,
  ) {}

  @CanonicalPermission('SALES_VIEW')
  @Get('buscar')
  async search(@Query() query: Record<string, unknown>, @CurrentUser() user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.sales.search(
      await this.businessContext.resolveCompanyId(context.businessId),
      query,
    );
  }
}
