import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { AuditoriaController } from './auditoria.controller';
import { ActivitySearchService } from './activity-search.service';
import { AuditoriaService } from './auditoria.service';

/** Business audit (OR-B4-041). */
@Module({
  imports: [PrismaModule, AuthModule, BusinessContextModule],
  controllers: [AuditoriaController],
  providers: [AuditoriaService, ActivitySearchService],
  exports: [AuditoriaService],
})
export class AuditoriaModule {}
