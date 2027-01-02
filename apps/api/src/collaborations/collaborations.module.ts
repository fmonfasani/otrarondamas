import { Module } from '@nestjs/common';
import { AttributionModule } from '../attribution/attribution.module';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { NetworkProfilesModule } from '../network-profiles/network-profiles.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AgreementsService } from './agreements.service';
import { CampaignMetricsService } from './campaign-metrics.service';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';
import { CollaborationReader } from './collaboration.reader';
import { CollaborationsUpkeepService } from './collaborations-upkeep.service';
import { CreatorCollaborationsController } from './creator-collaborations.controller';
import { DeliverablesService } from './deliverables.service';

/** SSD-COL-001 (Wapsell Red) — campaigns between a business and creators. No money moves here. */
@Module({
  imports: [
    PrismaModule,
    AuthModule,
    BusinessContextModule,
    NetworkProfilesModule,
    AttributionModule,
  ],
  controllers: [CampaignsController, CreatorCollaborationsController],
  providers: [
    CampaignsService,
    AgreementsService,
    DeliverablesService,
    CampaignMetricsService,
    CollaborationReader,
    CollaborationsUpkeepService,
  ],
})
export class CollaborationsModule {}
