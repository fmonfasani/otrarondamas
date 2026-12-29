import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../../business-context/business-context.service';
import { CreateBaseProposalDto } from './base-catalog-proposals.dto';
import { BaseCatalogProposalsService } from './base-catalog-proposals.service';

/** F1e E5 — a business proposes its products for the base catalogs and follows them. */
@Controller('catalogo/base-propuestas')
export class BaseCatalogProposalsController {
  constructor(
    private readonly proposals: BaseCatalogProposalsService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async companyOf(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get()
  async mine(@CurrentUser() user: AuthenticatedUser) {
    return this.proposals.mine(await this.companyOf(user));
  }

  @CanonicalPermission('CATALOG_MANAGE')
  @Post()
  async propose(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBaseProposalDto) {
    return this.proposals.propose(
      await this.companyOf(user),
      user.id,
      dto.productoId,
      dto.comentario,
    );
  }
}
