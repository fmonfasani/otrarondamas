import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { PedidosWapsellService } from './pedidos-wapsell.service';
import { CreatePedidoWapsellDto } from './dto/pedido-wapsell.dto';

/** OR-B4-060 C3 — «Pedidos a Wapsell» (the Owner asks; the service checks it is the Owner). */
@ApiTags('pedidos-wapsell')
@ApiBearerAuth()
@Controller('pedidos-wapsell')
export class PedidosWapsellController {
  constructor(private readonly pedidos: PedidosWapsellService) {}

  @CanonicalPermission('USERS_MANAGE')
  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.pedidos.list(user);
  }

  @CanonicalPermission('USERS_MANAGE')
  @Post()
  create(@Body() dto: CreatePedidoWapsellDto, @CurrentUser() user: AuthenticatedUser) {
    return this.pedidos.create(user, dto);
  }
}
