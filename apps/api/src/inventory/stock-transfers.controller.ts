import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import {
  ApproveTransferDto,
  CancelTransferDto,
  CreateStockTransferDto,
  ReceiveTransferDto,
  ResolveTransferDto,
  TransferReasonDto,
  TransferStepDto,
} from './dto/stock-transfer.dto';
import { StockTransfersService, VIEWS, type TransferListView } from './stock-transfers.service';

/**
 * SSD-SUC-001 §24 (P-SUC-07) — goods between branches. Each step has its own permission (§6); which
 * end of the transfer the person works in is checked by the service.
 */
@ApiTags('inventario')
@ApiBearerAuth()
@Controller('inventario/transferencias')
@UseGuards(ApprovedDossierGuard)
export class StockTransfersController {
  constructor(private readonly transfers: StockTransfersService) {}

  @CanonicalPermission('INVENTORY_VIEW')
  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('vista') vista?: string,
    @Query('pagina') pagina?: string,
  ) {
    const view = VIEWS.includes(vista as TransferListView) ? (vista as TransferListView) : 'todas';
    const page = Number(pagina);
    return this.transfers.list(user, view, Number.isInteger(page) && page > 0 ? page : 1);
  }

  @CanonicalPermission('STOCK_TRANSFER_REQUEST')
  @Get('sucursales')
  branches(@CurrentUser() user: AuthenticatedUser) {
    return this.transfers.branches(user);
  }

  @CanonicalPermission('STOCK_TRANSFER_REQUEST')
  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateStockTransferDto) {
    return this.transfers.create(user, dto);
  }

  @CanonicalPermission('INVENTORY_VIEW')
  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.transfers.get(user, id);
  }

  @CanonicalPermission('STOCK_TRANSFER_APPROVE')
  @Post(':id/aprobar')
  @HttpCode(HttpStatus.OK)
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveTransferDto,
  ) {
    return this.transfers.approve(user, id, dto);
  }

  @CanonicalPermission('STOCK_TRANSFER_APPROVE')
  @Post(':id/rechazar')
  @HttpCode(HttpStatus.OK)
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferReasonDto,
  ) {
    return this.transfers.reject(user, id, dto);
  }

  @CanonicalPermission('STOCK_TRANSFER_DISPATCH')
  @Post(':id/preparar')
  @HttpCode(HttpStatus.OK)
  prepare(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferStepDto,
  ) {
    return this.transfers.prepare(user, id, dto);
  }

  @CanonicalPermission('STOCK_TRANSFER_DISPATCH')
  @Post(':id/despachar')
  @HttpCode(HttpStatus.OK)
  dispatch(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferStepDto,
  ) {
    return this.transfers.dispatch(user, id, dto);
  }

  @CanonicalPermission('STOCK_TRANSFER_RECEIVE')
  @Post(':id/recibir')
  @HttpCode(HttpStatus.OK)
  receive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceiveTransferDto,
  ) {
    return this.transfers.receive(user, id, dto);
  }

  @CanonicalPermission('STOCK_TRANSFER_APPROVE')
  @Post(':id/resolver')
  @HttpCode(HttpStatus.OK)
  resolve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveTransferDto,
  ) {
    return this.transfers.resolve(user, id, dto);
  }

  @CanonicalPermission('STOCK_TRANSFER_REQUEST')
  @Post(':id/cancelar')
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelTransferDto,
  ) {
    return this.transfers.cancel(user, id, dto);
  }
}
