import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { EmailModule } from '../email/email.module';
import { ExplorerModule } from '../explorer/explorer.module';
import { NetworkProfilesModule } from '../network-profiles/network-profiles.module';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { ModerationController } from './moderation.controller';
import { ModerationService } from './moderation.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/** OR-B4-065 — «Reportar», and Wapsell's answer to each report. */
@Module({
  imports: [
    PrismaModule,
    AuthModule,
    BusinessContextModule,
    EmailModule,
    ExplorerModule,
    NetworkProfilesModule,
  ],
  controllers: [ReportsController, ModerationController],
  providers: [ReportsService, ModerationService, PlatformAdminGuard],
})
export class ModerationModule {}
