import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { EmailModule } from '../email/email.module';
import { SuscripcionController } from './suscripcion.controller';
import { SuscripcionService } from './suscripcion.service';
import { SuscripcionSweepService } from './suscripcion-sweep.service';
import { WapsellInvoicesService } from './wapsell-invoices.service';

/** OR-B4-074 — the Business pays its Wapsell plan with a monthly Mercado Pago debit. */
@Module({
  imports: [PrismaModule, BusinessContextModule, EmailModule],
  controllers: [SuscripcionController],
  providers: [SuscripcionService, SuscripcionSweepService, WapsellInvoicesService],
  // Wapsell's platform administration sets the gratificaciones (OR-B4-076) and uploads its invoices
  // (OR-B4-086).
  exports: [SuscripcionService, WapsellInvoicesService],
})
export class SuscripcionModule {}
