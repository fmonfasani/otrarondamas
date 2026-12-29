import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { PlatformAdminGuard } from '../platform-admin.guard';
import { BaseCatalogAdminController } from './base-catalog-admin.controller';
import { BaseCatalogAdminService } from './base-catalog-admin.service';
import { BaseCatalogProposalsAdminController } from './base-catalog-proposals-admin.controller';
import { BaseCatalogProposalsAdminService } from './base-catalog-proposals-admin.service';

/**
 * Platform · Catálogos base (F1e E1, E5): Wapsell loads and publishes the base catalogs and
 * decides the businesses' proposals. Platform routes only (`/platform-admin/...`, behind
 * PlatformAdminGuard); the businesses' side stays in CatalogModule and BaseCatalogProposalsModule.
 */
@Module({
  imports: [PrismaModule],
  controllers: [BaseCatalogAdminController, BaseCatalogProposalsAdminController],
  providers: [BaseCatalogAdminService, BaseCatalogProposalsAdminService, PlatformAdminGuard],
})
export class PlatformCatalogModule {}
