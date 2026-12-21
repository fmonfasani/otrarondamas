import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { CorrectCountDto, CreateInventorySessionDto, ScanDto } from './dto/inventory-session.dto';
import { InventorySessionsService } from './inventory-sessions.service';

const page = (value?: string) => (value && /^\d+$/.test(value) ? Number(value) : 1);

/**
 * SSD-INV-QR-001 §10.2 — inventory sessions by scanning. Seeing them follows INVENTORY_VIEW;
 * counting, closing and approving follow INVENTORY_ADJUST, the permission of the physical count
 * (SSD-INV-001: STOCK_COUNT resolved with INVENTORY_ADJUST).
 */
@ApiTags('inventario')
@ApiBearerAuth()
@Controller('inventario/sesiones')
@UseGuards(ApprovedDossierGuard)
export class InventorySessionsController {
  constructor(
    private readonly businessContext: BusinessContextService,
    private readonly sessions: InventorySessionsService,
  ) {}

  private async companyOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('INVENTORY_VIEW')
  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('estado') estado?: string,
    @Query('pagina') pagina?: string,
  ) {
    return this.sessions.list(await this.companyOf(user), { estado, pagina: page(pagina) });
  }

  @RequirePermission('inventario.ajustes')
  @CanonicalPermission('INVENTORY_ADJUST')
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateInventorySessionDto, @CurrentUser() user: AuthenticatedUser) {
    return this.sessions.create(await this.companyOf(user), user.id, dto);
  }

  @CanonicalPermission('INVENTORY_VIEW')
  @Get(':sesionId')
  async get(
    @Param('sesionId', ParseUUIDPipe) sesionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sessions.get(await this.companyOf(user), sesionId);
  }

  @RequirePermission('inventario.ajustes')
  @CanonicalPermission('INVENTORY_ADJUST')
  @Post(':sesionId/lecturas')
  @HttpCode(HttpStatus.CREATED)
  async scan(
    @Param('sesionId', ParseUUIDPipe) sesionId: string,
    @Body() dto: ScanDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sessions.scan(await this.companyOf(user), sesionId, user.id, dto);
  }

  @RequirePermission('inventario.ajustes')
  @CanonicalPermission('INVENTORY_ADJUST')
  @Patch(':sesionId/conteos/:conteoId')
  async correct(
    @Param('sesionId', ParseUUIDPipe) sesionId: string,
    @Param('conteoId', ParseUUIDPipe) conteoId: string,
    @Body() dto: CorrectCountDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sessions.correct(await this.companyOf(user), sesionId, conteoId, user.id, dto);
  }

  @RequirePermission('inventario.ajustes')
  @CanonicalPermission('INVENTORY_ADJUST')
  @Post(':sesionId/cerrar')
  @HttpCode(HttpStatus.OK)
  async close(
    @Param('sesionId', ParseUUIDPipe) sesionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sessions.close(await this.companyOf(user), sesionId, user.id);
  }

  @RequirePermission('inventario.ajustes')
  @CanonicalPermission('INVENTORY_ADJUST')
  @Post(':sesionId/reabrir')
  @HttpCode(HttpStatus.OK)
  async reopen(
    @Param('sesionId', ParseUUIDPipe) sesionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sessions.reopen(await this.companyOf(user), sesionId, user.id);
  }

  @RequirePermission('inventario.ajustes')
  @CanonicalPermission('INVENTORY_ADJUST')
  @Post(':sesionId/anular')
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Param('sesionId', ParseUUIDPipe) sesionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sessions.cancel(await this.companyOf(user), sesionId, user.id);
  }

  @CanonicalPermission('INVENTORY_VIEW')
  @Get(':sesionId/diferencias')
  async reconciliation(
    @Param('sesionId', ParseUUIDPipe) sesionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sessions.reconciliation(await this.companyOf(user), sesionId);
  }

  @RequirePermission('inventario.ajustes')
  @CanonicalPermission('INVENTORY_ADJUST')
  @Post(':sesionId/aprobar')
  @HttpCode(HttpStatus.OK)
  async approve(
    @Param('sesionId', ParseUUIDPipe) sesionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sessions.approve(await this.companyOf(user), sesionId, user.id);
  }
}
