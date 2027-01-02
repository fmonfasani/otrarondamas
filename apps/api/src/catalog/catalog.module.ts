import { BaseCatalogUpdatesService } from './base/base-catalog-updates.service';
import { BaseCatalogAdoptService } from './base/base-catalog-adopt.service';
import { BaseCatalogController } from './base/base-catalog.controller';
import { BaseCatalogService } from './base/base-catalog.service';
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
import { ProductSearchModule } from './product-search.module';
import { CategorySearchService } from './category-search.service';
import { PhotoGalleryController } from './photo-gallery.controller';
import { PhotoGalleryService } from './photo-gallery.service';
import { PhotoAdjustController } from './photo-adjust.controller';
import { PhotoAdjustService } from './photo-adjust.service';
import { AiModule } from '../ai/ai.module';
import { LabelPrintService } from './label-print.service';
import { PrismaModule } from '../prisma/prisma.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { StyledPhotoModule } from './styled-photo.module';
import { StyledPhotoController } from './styled-photo.controller';

// S-V1-04: imports BusinessContextModule so both controllers can resolve the
// actor's context at the boundary. BusinessContextModule also brings
// MembershipModule + PrismaModule transitively; PrismaModule is still
// imported explicitly because the controllers use it directly.
@Module({
  imports: [PrismaModule, BusinessContextModule, AiModule, StyledPhotoModule, ProductSearchModule],
  controllers: [
    CatalogController,
    CatalogHierarchyController,
    CatalogPricesController,
    CatalogImportController,
    PresentationsController,
    ProductIdentificationController,
    BaseCatalogController,
    PhotoGalleryController,
    PhotoAdjustController,
    StyledPhotoController,
  ],
  providers: [
    CatalogStructureService,
    ProductPhotosService,
    CatalogImportService,
    PresentationsService,
    BaseCatalogService,
    BaseCatalogAdoptService,
    BaseCatalogUpdatesService,
    ProductIdentificationService,
    LabelPrintService,
    CategorySearchService,
    PhotoGalleryService,
    PhotoAdjustService,
  ],
  // SSD-INV-QR-001: the store resolves the public QR URL with it.
  exports: [ProductIdentificationService],
})
export class CatalogModule {}
