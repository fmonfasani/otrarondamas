import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { NegocioController } from './negocio.controller';
import { NegocioService } from './negocio.service';
import { UbicacionController } from './ubicacion.controller';
import { EnviosController } from './envios.controller';
import { TransferenciaController } from './transferencia.controller';
import { MarcaController } from './marca.controller';
import { AiModule } from '../ai/ai.module';
import { LogoAiService } from './logo-ia.service';
import { GeorefService } from './georef.service';

/* eslint-disable indent */

@Module({
  imports: [PrismaModule, AuthModule, BusinessContextModule, AiModule],
  controllers: [
    NegocioController,
    UbicacionController,
    EnviosController,
    TransferenciaController,
    MarcaController,
  ],
  providers: [NegocioService, GeorefService, LogoAiService],
})
export class NegocioModule {}
