import { CustomerNoticesModule } from '../customer-notices/customer-notices.module';
import { MercadoPagoModule } from '../payments/mercadopago/mercadopago.module';
import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrderDeadlineService } from './order-deadline.service';
import { TransferConfirmationsController } from './transfer-confirmations.controller';
import { TransferConfirmationsService } from './transfer-confirmations.service';
import { CustomerCancelController } from './customer-cancel.controller';
import { OrderRatingsController } from './order-ratings.controller';
import { OrderRatingsService } from './order-ratings.service';
import { DeliveriesController } from './deliveries.controller';
import { DeliveriesService } from './deliveries.service';
import { CourierPositionsRetentionService } from './courier-positions-retention.service';
import { StreetRoutesService } from './street-routes.service';
import { PrismaModule } from '../prisma/prisma.module';
import { InventoryModule } from '../inventory/inventory.module';
import { BusinessContextModule } from '../business-context/business-context.module';

@Module({
  imports: [
    PrismaModule,
    InventoryModule,
    BusinessContextModule,
    CustomerNoticesModule,
    MercadoPagoModule,
  ],
  controllers: [
    OrdersController,
    CustomerCancelController,
    DeliveriesController,
    OrderRatingsController,
    // D-PAY-24/27: confirming the transfers customers said they made.
    TransferConfirmationsController,
  ],
  providers: [
    OrdersService,
    OrderRatingsService,
    OrderDeadlineService,
    TransferConfirmationsService,
    DeliveriesService,
    StreetRoutesService,
    CourierPositionsRetentionService,
  ],
})
export class OrdersModule {}
