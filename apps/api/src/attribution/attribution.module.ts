import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { EmailModule } from '../email/email.module';
import { MessagingModule } from '../messaging/messaging.module';
import { NetworkProfilesModule } from '../network-profiles/network-profiles.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AttributionCodesService } from './attribution-codes.service';
import { AttributionController } from './attribution.controller';
import { AttributionNoticeService } from './attribution-notice.service';
import { AttributionPersonReader } from './attribution-person.reader';
import { AttributionQueryService } from './attribution-query.service';
import { AttributionRecorderService } from './attribution-recorder.service';
import { AttributionUpkeepModule } from './attribution-upkeep.module';
import { CreatorAttributionController } from './creator-attribution.controller';

/**
 * SSD-ATR-001 (Wapsell Red) — which sales each creator brings a business. The capture itself is in
 * attribution-capture.ts: functions the ERP calls inside its own transaction, with no module.
 */
@Module({
  imports: [
    PrismaModule,
    AuthModule,
    BusinessContextModule,
    NetworkProfilesModule,
    AttributionUpkeepModule,
    EmailModule,
    MessagingModule,
  ],
  controllers: [AttributionController, CreatorAttributionController],
  providers: [
    AttributionNoticeService,
    AttributionCodesService,
    AttributionQueryService,
    AttributionPersonReader,
    AttributionRecorderService,
  ],
  // SSD-COL-001: the creators' @alias and whether they are active.
  exports: [AttributionPersonReader],
})
export class AttributionModule {}
