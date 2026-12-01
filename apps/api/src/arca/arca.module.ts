import { Module } from '@nestjs/common';
import { BusinessContextModule } from '../business-context/business-context.module';
import { MercadoPagoModule } from '../payments/mercadopago/mercadopago.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ArcaPadronClient } from './arca-padron.client';
import { BusinessCuitController } from './business-cuit.controller';
import { BusinessCuitService } from './business-cuit.service';

/** OR-B4-058 — the Business's CUIT, validated with ARCA. */
@Module({
  imports: [PrismaModule, BusinessContextModule, MercadoPagoModule],
  controllers: [BusinessCuitController],
  providers: [ArcaPadronClient, BusinessCuitService],
  exports: [BusinessCuitService],
})
export class ArcaModule {}
