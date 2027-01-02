import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { ProfitabilityController } from './profitability.controller';
import { ProfitabilityService } from './profitability.service';
import { ReportsController } from './reports.controller';
import { MoneyController } from './money.controller';
import { MoneyService } from './money.service';
import { ReportsService } from './reports.service';

/* eslint-disable indent */

@Module({
  imports: [PrismaModule, AuthModule, BusinessContextModule],
  controllers: [ReportsController, MoneyController, ProfitabilityController],
  providers: [ReportsService, MoneyService, ProfitabilityService],
})
export class ReportsModule {}
