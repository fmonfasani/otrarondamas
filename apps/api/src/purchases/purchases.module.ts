import { Module } from '@nestjs/common';
import { PurchasesController } from './purchases.controller';
import { PurchasesService } from './purchases.service';
import { PrismaModule } from '../prisma/prisma.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SupplierProductsController } from './supplier-products.controller';
import { SupplierProductsService } from './supplier-products.service';
import { SupplierDocumentsController } from './supplier-documents.controller';
import { SupplierDocumentsService } from './supplier-documents.service';
import { DocumentLoadingService } from './document-loading.service';
import { SupplierDocumentArcaService } from './supplier-document-arca.service';
import { SupplierDocumentFilesService } from './supplier-document-files.service';
import { DocumentReadingService } from './document-reading.service';
import { SupplierCombosService } from './supplier-combos.service';
import { SupplierQuantityFormatService } from './supplier-quantity-format.service';
import { SupplierStandingService } from './supplier-standing.service';
import { AiModule } from '../ai/ai.module';
import { ArcaModule } from '../arca/arca.module';
import { SupplierPriceListsController } from './supplier-price-lists.controller';
import { SupplierPriceListsService } from './supplier-price-lists.service';
import { SupplierDocumentInboxController } from './supplier-document-inbox.controller';
import { SupplierDocumentInboxService } from './supplier-document-inbox.service';
import { PurchaseSearchController } from './purchase-search.controller';
import { PurchaseSearchService } from './purchase-search.service';

@Module({
  imports: [PrismaModule, BusinessContextModule, InventoryModule, AiModule, ArcaModule],
  // OR-B4-052 (stage D1): the products of each supplier and the purchase suggestion.
  // D-PROC-05 / D-PROC-20: supplier documents and what is owed; first, so `compras/a-pagar` is
  // matched before `compras/:id`.
  // D-PROC-11: a supplier's price list from a spreadsheet.
  // Plan v2 stage G: the «Por revisar» tray, also before `compras/:id`.
  controllers: [
    PurchaseSearchController,
    SupplierDocumentInboxController,
    SupplierDocumentsController,
    PurchasesController,
    SupplierProductsController,
    SupplierPriceListsController,
  ],
  providers: [
    PurchasesService,
    SupplierProductsService,
    SupplierDocumentsService,
    DocumentLoadingService,
    SupplierDocumentArcaService,
    SupplierDocumentFilesService,
    DocumentReadingService,
    SupplierCombosService,
    SupplierQuantityFormatService,
    SupplierStandingService,
    SupplierPriceListsService,
    SupplierDocumentInboxService,
    PurchaseSearchService,
  ],
})
export class PurchasesModule {}
