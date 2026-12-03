import { Module } from '@nestjs/common';
import { BusinessContextModule } from '../business-context/business-context.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PedidosWapsellController } from './pedidos-wapsell.controller';
import { PedidosWapsellService } from './pedidos-wapsell.service';

@Module({
  imports: [PrismaModule, BusinessContextModule],
  controllers: [PedidosWapsellController],
  providers: [PedidosWapsellService],
})
export class PedidosWapsellModule {}
