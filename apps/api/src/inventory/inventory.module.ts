import { Module } from '@nestjs/common';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { StockEntriesService } from './stock-entries.service';
import { InventorySessionsController } from './inventory-sessions.controller';
import { InventorySessionsService } from './inventory-sessions.service';
import { PrismaModule } from '../prisma/prisma.module';
import { ProductSearchModule } from '../catalog/product-search.module';
import { SessionSearchService } from './session-search.service';
import { StockTransfersController } from './stock-transfers.controller';
import { StockTransfersService } from './stock-transfers.service';
import { BusinessContextModule } from '../business-context/business-context.module';

@Module({
  imports: [PrismaModule, BusinessContextModule, ProductSearchModule],
  controllers: [InventoryController, InventorySessionsController, StockTransfersController],
  providers: [
    InventoryService,
    StockEntriesService,
    InventorySessionsService,
    SessionSearchService,
    StockTransfersService,
  ],
  // StoreModule reuses consolidatedStock() for public availability (RF-06)
  // — see store.service.ts.
  exports: [InventoryService],
})
export class InventoryModule {}
