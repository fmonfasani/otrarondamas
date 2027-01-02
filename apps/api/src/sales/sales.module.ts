import { Module } from '@nestjs/common';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';
import { PrismaModule } from '../prisma/prisma.module';
import { InventoryModule } from '../inventory/inventory.module';
import { LoyaltyModule } from '../loyalty/loyalty.module';
import { CustomersModule } from '../customers/customers.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { SaleSearchController } from './sale-search.controller';
import { SaleSearchService } from './sale-search.service';
import { AuthorizationsModule } from '../authorizations/authorizations.module';

@Module({
  // InventoryModule: SalesService uses InventoryService.deductStock() (moved
  // there in Phase 4 of the Online Store — the same method used by
  // OrdersService, never two parallel deduction paths).
  // LoyaltyModule/CustomersModule: Phase 5 of the Loyalty roadmap — compute
  // the customer's level and the automatic discount applicable to each
  // item, see sales.service.ts.
  // AuthorizationsModule: D-SAL-06, who authorizes a discount over the cap.
  imports: [
    PrismaModule,
    InventoryModule,
    LoyaltyModule,
    CustomersModule,
    BusinessContextModule,
    AuthorizationsModule,
    // AuditoriaModule: the names of who sold, for the filters of the history.
    AuditoriaModule,
  ],
  // The search first: `ventas/buscar` is not a sale id.
  controllers: [SaleSearchController, SalesController],
  providers: [SalesService, SaleSearchService],
  exports: [SalesService],
})
export class SalesModule {}
