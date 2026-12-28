import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { AiService } from './ai.service';
import { AiReadingsService } from './ai-readings.service';
import { AiController } from './ai.controller';

/**
 * The AI shared by every feature (SSD-CAT-ALTA-001 D-ALTA-01, SSD-PROC-DOC-001 D-DOC-05): one
 * configured provider, the Business's switch and quota, and the readings log.
 */
@Module({
  imports: [PrismaModule, BusinessContextModule],
  controllers: [AiController],
  providers: [AiService, AiReadingsService],
  exports: [AiService, AiReadingsService],
})
export class AiModule {}
