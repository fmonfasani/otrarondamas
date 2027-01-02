import { Module } from '@nestjs/common';
import { PublicStoreController } from './public-store.controller';
import { StoreService } from './store.service';
import { AddressesService } from './addresses.service';
import { StoreTransferService } from './store-transfer.service';
import { StoreCatalogService } from './store-catalog.service';
import { ProductPhotosService } from '../catalog/product-photos.service';
import { ProductIdentificationService } from '../catalog/product-identification.service';
import { ProductSearchModule } from '../catalog/product-search.module';
import { PrismaModule } from '../prisma/prisma.module';
import { InventoryModule } from '../inventory/inventory.module';
import { LoyaltyModule } from '../loyalty/loyalty.module';
import { CustomersModule } from '../customers/customers.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { MercadoPagoModule } from '../payments/mercadopago/mercadopago.module';
import { DevolucionesCoreModule } from '../devoluciones/devoluciones-core.module';
import { CustomerNoticesModule } from '../customer-notices/customer-notices.module';

@Module({
  // LoyaltyModule/CustomersModule: Phase 5 of the Loyalty roadmap, extended
  // to the Online Store — compute the store customer's level (always
  // identified by email, never anonymous here) and the applicable automatic
  // discount, see store.service.ts.
  imports: [
    PrismaModule,
    InventoryModule,
    LoyaltyModule,
    CustomersModule,
    BusinessContextModule,
    MercadoPagoModule,
    DevolucionesCoreModule,
    CustomerNoticesModule,
    // ProductIdentificationService lists products with the one search (SSD-SRC-001).
    ProductSearchModule,
  ],
  controllers: [PublicStoreController],
  providers: [
    StoreService,
    StoreCatalogService,
    ProductPhotosService,
    AddressesService,
    // D-PAY-22..25: paying a checkout by transfer.
    StoreTransferService,
    // SSD-INV-QR-001: where the public QR URL of a label leads.
    ProductIdentificationService,
  ],
  exports: [StoreService, StoreCatalogService],
})
export class StoreModule {}
