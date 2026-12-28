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
import { SupplierDocumentFilesService } from './supplier-document-files.service';
import { DocumentReadingService } from './document-reading.service';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [PrismaModule, BusinessContextModule, InventoryModule, AiModule],
  // OR-B4-052 (stage D1): the products of each supplier and the purchase suggestion.
  // D-PROC-05 / D-PROC-20: supplier documents and what is owed; first, so `compras/a-pagar` is
  // matched before `compras/:id`.
  controllers: [SupplierDocumentsController, PurchasesController, SupplierProductsController],
  providers: [
    PurchasesService,
    SupplierProductsService,
    SupplierDocumentsService,
    DocumentLoadingService,
    SupplierDocumentFilesService,
    DocumentReadingService,
  ],
})
export class PurchasesModule {}
