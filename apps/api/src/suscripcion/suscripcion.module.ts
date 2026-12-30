import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { SuscripcionController } from './suscripcion.controller';
import { SuscripcionService } from './suscripcion.service';
import { SuscripcionSweepService } from './suscripcion-sweep.service';

/** OR-B4-074 — the Business pays its Wapsell plan with a monthly Mercado Pago debit. */
@Module({
  imports: [PrismaModule, BusinessContextModule],
  controllers: [SuscripcionController],
  providers: [SuscripcionService, SuscripcionSweepService],
})
export class SuscripcionModule {}
