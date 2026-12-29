import { Module } from '@nestjs/common';
import { BusinessContextModule } from '../business-context/business-context.module';
import { MercadoPagoModule } from '../payments/mercadopago/mercadopago.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ArcaA13Client } from './arca-a13.client';
import { ArcaPadronClient } from './arca-padron.client';
import { ArcaWsaa } from './arca-wsaa';
import { BusinessCuitController } from './business-cuit.controller';
import { BusinessCuitService } from './business-cuit.service';

/** OR-B4-058 — the Business's CUIT, validated with ARCA; OR-B4-059 — the team's identity (A13). */
@Module({
  imports: [PrismaModule, BusinessContextModule, MercadoPagoModule],
  controllers: [BusinessCuitController],
  providers: [ArcaWsaa, ArcaPadronClient, ArcaA13Client, BusinessCuitService],
  // ArcaPadronClient: also for a supplier made from its first invoice (purchases, plan v2 stage B).
  exports: [BusinessCuitService, ArcaA13Client, ArcaPadronClient],
})
export class ArcaModule {}
