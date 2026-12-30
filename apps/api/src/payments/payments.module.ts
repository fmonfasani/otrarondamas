import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsListController } from './payments-list.controller';
import { PaymentsQueryService } from './payments-query.service';
import { RefundsTrayController } from './refunds-tray.controller';
import { RefundsTrayService } from './refunds-tray.service';
import { CustomerNoticesModule } from '../customer-notices/customer-notices.module';
import { PrismaModule } from '../prisma/prisma.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { SalesModule } from '../sales/sales.module';

@Module({
  imports: [PrismaModule, BusinessContextModule, SalesModule, CustomerNoticesModule],
  controllers: [PaymentsController, PaymentsListController, RefundsTrayController],
  providers: [PaymentsQueryService, RefundsTrayService],
})
export class PaymentsModule {}
