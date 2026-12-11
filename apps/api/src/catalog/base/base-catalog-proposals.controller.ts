import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { BusinessContextService } from '../../business-context/business-context.service';
import { PlatformAdminGuard } from '../../platform-admin/platform-admin.guard';
import {
  ApproveBaseProposalDto,
  CreateBaseProposalDto,
  ListBaseProposalsDto,
  RejectBaseProposalDto,
} from './base-catalog-proposals.dto';
import { BaseCatalogProposalsAdminService } from './base-catalog-proposals-admin.service';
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

  @RequirePermission('productos.gestionar')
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

/** F1e E5 — Wapsell approves (into a base catalog) or rejects the proposals. */
@Controller('platform-admin/catalogos-base-propuestas')
@UseGuards(PlatformAdminGuard)
export class BaseCatalogProposalsAdminController {
  constructor(private readonly proposals: BaseCatalogProposalsAdminService) {}

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get()
  list(@Query() query: ListBaseProposalsDto) {
    return this.proposals.list(query.estado);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post(':id/aprobar')
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ApproveBaseProposalDto) {
    return this.proposals.approve(id, dto.catalogoId);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post(':id/rechazar')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectBaseProposalDto) {
    return this.proposals.reject(id, dto.motivo);
  }
}
