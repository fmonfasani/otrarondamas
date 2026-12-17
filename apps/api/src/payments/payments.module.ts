import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsListController } from './payments-list.controller';
import { PaymentsQueryService } from './payments-query.service';
import { PrismaModule } from '../prisma/prisma.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { SalesModule } from '../sales/sales.module';

@Module({
  imports: [PrismaModule, BusinessContextModule, SalesModule],
  controllers: [PaymentsController, PaymentsListController],
  providers: [PaymentsQueryService],
})
export class PaymentsModule {}
