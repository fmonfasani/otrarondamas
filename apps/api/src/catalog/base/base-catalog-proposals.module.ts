import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { BusinessContextModule } from '../../business-context/business-context.module';
import { PlatformAdminGuard } from '../../platform-admin/platform-admin.guard';
import {
  BaseCatalogProposalsAdminController,
  BaseCatalogProposalsController,
} from './base-catalog-proposals.controller';
import { BaseCatalogProposalsAdminService } from './base-catalog-proposals-admin.service';
import { BaseCatalogProposalsService } from './base-catalog-proposals.service';

/** F1e E5 — proposals of the businesses for the base catalogs. */
@Module({
  imports: [PrismaModule, BusinessContextModule],
  controllers: [BaseCatalogProposalsController, BaseCatalogProposalsAdminController],
  providers: [BaseCatalogProposalsService, BaseCatalogProposalsAdminService, PlatformAdminGuard],
})
export class BaseCatalogProposalsModule {}
