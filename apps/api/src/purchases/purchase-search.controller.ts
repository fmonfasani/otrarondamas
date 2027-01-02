import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { PurchaseSearchService } from './purchase-search.service';

type SearchQuery = Record<string, unknown>;

/**
 * SSD-SRC-001 stage 3 — «buscar» for each list of Compras: one page, its number cards and its
 * options. Registered before the other purchase controllers: `compras/buscar` is not an order id.
 */
@ApiTags('compras')
@ApiBearerAuth()
@Controller()
@UseGuards(ApprovedDossierGuard)
@CanonicalPermission('PURCHASES_VIEW')
export class PurchaseSearchController {
  constructor(
    private readonly lists: PurchaseSearchService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async companyOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @Get('compras/buscar')
  async purchases(@Query() query: SearchQuery, @CurrentUser() user: AuthenticatedUser) {
    return this.lists.purchases(await this.companyOf(user), query);
  }

  @Get('proveedores/buscar')
  async suppliers(@Query() query: SearchQuery, @CurrentUser() user: AuthenticatedUser) {
    return this.lists.suppliers(await this.companyOf(user), query);
  }

  @Get('compras/documentos/buscar')
  async documents(@Query() query: SearchQuery, @CurrentUser() user: AuthenticatedUser) {
    return this.lists.supplierDocuments(await this.companyOf(user), query);
  }

  @Get('compras/a-pagar/buscar')
  async payables(@Query() query: SearchQuery, @CurrentUser() user: AuthenticatedUser) {
    return this.lists.payables(await this.companyOf(user), query);
  }
}
