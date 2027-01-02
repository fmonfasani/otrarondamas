import { Module } from '@nestjs/common';
import { AttributionModule } from '../attribution/attribution.module';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CreatorSettlementsController } from './creator-settlements.controller';
import { SettlementReader } from './settlement.reader';
import { SettlementsBuilderService } from './settlements-builder.service';
import { SettlementsController } from './settlements.controller';
import { SettlementsService } from './settlements.service';

/** SSD-STL-001 (Wapsell Red) — what a business owes each creator. It keeps the account; no money moves. */
@Module({
  imports: [
    PrismaModule,
    AuthModule,
    BusinessContextModule,
    AttributionModule,
    CollaborationsModule,
  ],
  controllers: [SettlementsController, CreatorSettlementsController],
  providers: [SettlementsService, SettlementsBuilderService, SettlementReader],
})
export class NetworkSettlementsModule {}
