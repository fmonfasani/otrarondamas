import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AttributionUpkeepService } from './attribution-upkeep.service';

/** Apart from AttributionModule so that the Red's profiles and the blocks can use it without a cycle. */
@Module({
  imports: [PrismaModule],
  providers: [AttributionUpkeepService],
  exports: [AttributionUpkeepService],
})
export class AttributionUpkeepModule {}
