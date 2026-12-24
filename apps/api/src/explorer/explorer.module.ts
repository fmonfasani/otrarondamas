import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StoreModule } from '../store/store.module';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { CartModule } from '../cart/cart.module';
import { MercadoPagoModule } from '../payments/mercadopago/mercadopago.module';
import { ExplorerController } from './explorer.controller';
import { ExplorerService } from './explorer.service';
import { BuyerCartController } from './buyer-cart.controller';
import { BuyerCartService } from './buyer-cart.service';
import { BuyerChatsController } from './buyer-chats.controller';
import { BuyerChatsService } from './buyer-chats.service';
import { BuyerPurchasesController } from './buyer-purchases.controller';
import { BuyerPurchasesService } from './buyer-purchases.service';
import { FavoritesController } from './favorites.controller';
import { FavoritesService } from './favorites.service';
import { SearchLogService } from './search-log.service';
import { StoreBlocksModule } from '../store-blocks/store-blocks.module';

/**
 * Marketplace (Owner, 2026-11-26): the explorer of stores and offers (step 2), its search
 * (step 3), and the buyer's favorites and the most searched words (step 3b). OR-B4-063: their
 * cart, with every store in one place.
 */
@Module({
  imports: [
    PrismaModule,
    StoreModule,
    AuthModule,
    BusinessContextModule,
    CartModule,
    MercadoPagoModule,
    StoreBlocksModule,
  ],
  controllers: [
    ExplorerController,
    FavoritesController,
    BuyerCartController,
    BuyerChatsController,
    BuyerPurchasesController,
  ],
  providers: [
    ExplorerService,
    FavoritesService,
    SearchLogService,
    BuyerCartService,
    BuyerChatsService,
    BuyerPurchasesService,
  ],
  exports: [ExplorerService],
})
export class ExplorerModule {}
