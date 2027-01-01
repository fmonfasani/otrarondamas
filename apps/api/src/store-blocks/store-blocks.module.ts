import { Module } from '@nestjs/common';
import { AttributionUpkeepModule } from '../attribution/attribution-upkeep.module';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { PrismaModule } from '../prisma/prisma.module';
import { StoreBlocksController } from './store-blocks.controller';
import { StoreBlocksService } from './store-blocks.service';

/** OR-B4-065 — «Bloquear» a store. The explorer hides from each buyer the ones they blocked. */
@Module({
  imports: [PrismaModule, AuthModule, BusinessContextModule, AttributionUpkeepModule],
  controllers: [StoreBlocksController],
  providers: [StoreBlocksService],
  exports: [StoreBlocksService],
})
export class StoreBlocksModule {}
