import { BaseCatalogUpdatesService } from './base/base-catalog-updates.service';
import { BaseCatalogAdoptService } from './base/base-catalog-adopt.service';
import { BaseCatalogAdminController, BaseCatalogController } from './base/base-catalog.controller';
import { BaseCatalogService } from './base/base-catalog.service';
import { BaseCatalogAdminService } from './base/base-catalog-admin.service';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogHierarchyController } from './catalog-hierarchy.controller';
import { CatalogPricesController } from './catalog-prices.controller';
import { CatalogStructureService } from './catalog-structure.service';
import { ProductPhotosService } from './product-photos.service';
import { CatalogImportController } from './import/catalog-import.controller';
import { CatalogImportService } from './import/catalog-import.service';
import { PresentationsController } from './presentations.controller';
import { PresentationsService } from './presentations.service';
import { ProductIdentificationController } from './product-identification.controller';
import { ProductIdentificationService } from './product-identification.service';
import { LabelPrintService } from './label-print.service';
import { PrismaModule } from '../prisma/prisma.module';
import { BusinessContextModule } from '../business-context/business-context.module';

// S-V1-04: imports BusinessContextModule so both controllers can resolve the
// actor's context at the boundary. BusinessContextModule also brings
// MembershipModule + PrismaModule transitively; PrismaModule is still
// imported explicitly because the controllers use it directly.
@Module({
  imports: [PrismaModule, BusinessContextModule],
  controllers: [
    CatalogController,
    CatalogHierarchyController,
    CatalogPricesController,
    CatalogImportController,
    PresentationsController,
    ProductIdentificationController,
    BaseCatalogAdminController,
    BaseCatalogController,
  ],
  providers: [
    CatalogStructureService,
    ProductPhotosService,
    CatalogImportService,
    PresentationsService,
    BaseCatalogService,
    BaseCatalogAdminService,
    BaseCatalogAdoptService,
    BaseCatalogUpdatesService,
    PlatformAdminGuard,
    ProductIdentificationService,
    LabelPrintService,
  ],
  // SSD-INV-QR-001: the store resolves the public QR URL with it.
  exports: [ProductIdentificationService],
})
export class CatalogModule {}
