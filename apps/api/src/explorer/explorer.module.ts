import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StoreModule } from '../store/store.module';
import { AuthModule } from '../auth/auth.module';
import { ExplorerController } from './explorer.controller';
import { ExplorerService } from './explorer.service';
import { BuyerChatsController } from './buyer-chats.controller';
import { BuyerChatsService } from './buyer-chats.service';
import { BuyerPurchasesController } from './buyer-purchases.controller';
import { BuyerPurchasesService } from './buyer-purchases.service';
import { FavoritesController } from './favorites.controller';
import { FavoritesService } from './favorites.service';
import { SearchLogService } from './search-log.service';

/**
 * Marketplace (Owner, 2026-11-26): the explorer of stores and offers (step 2), its search
 * (step 3), and the buyer's favorites and the most searched words (step 3b).
 */
@Module({
  imports: [PrismaModule, StoreModule, AuthModule],
  controllers: [
    ExplorerController,
    FavoritesController,
    BuyerChatsController,
    BuyerPurchasesController,
  ],
  providers: [
    ExplorerService,
    FavoritesService,
    SearchLogService,
    BuyerChatsService,
    BuyerPurchasesService,
  ],
})
export class ExplorerModule {}
