import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { CombosController } from './combos.controller';

/**
 * SSD-CAT-COMBO-001: the business's combos. The checkout reads them through combo-reader.ts
 * (currentCombos) and the store through storeCombos.
 */
@Module({
  imports: [PrismaModule, BusinessContextModule],
  controllers: [CombosController],
})
export class CombosModule {}
