import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import 'multer';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { BusinessContextService } from '../business-context/business-context.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { CreatePriceListFields, DecidePriceListRowDto } from './dto/price-list.dto';
import { PRICE_LIST_MAX_BYTES } from './price-list';
import { SupplierPriceListsService } from './supplier-price-lists.service';

const upload = FileInterceptor('archivo', { limits: { fileSize: PRICE_LIST_MAX_BYTES, files: 1 } });

/**
 * D-PROC-11 (Owner, 2026-12-19) / PROC-V08: load a supplier's price list. Reading needs
 * PURCHASES_VIEW and every change PURCHASES_MANAGE, like the rest of purchases; the business comes
 * from the actor's membership, never from the request.
 */
@ApiTags('compras')
@ApiBearerAuth()
@Controller('proveedores/:id/listas')
@UseGuards(ApprovedDossierGuard)
export class SupplierPriceListsController {
  constructor(
    private readonly lists: SupplierPriceListsService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async companyOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get()
  async recent(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.lists.recent(await this.companyOf(user), id);
  }

  /** The headers, five rows and the columns we think hold each field (nothing is saved). */
  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('columnas')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(upload)
  async columns(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lists.columns(await this.companyOf(user), id, file);
  }

  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post()
  @UseInterceptors(upload)
  async create(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() fields: CreatePriceListFields,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lists.create(
      await this.companyOf(user),
      id,
      file,
      fields.columnas,
      fields.listaFecha,
      user.id,
    );
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get(':listaId')
  async get(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('listaId', ParseUUIDPipe) listId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lists.get(await this.companyOf(user), id, listId);
  }

  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Patch(':listaId/renglones/:fila')
  async decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('listaId', ParseUUIDPipe) listId: string,
    @Param('fila', ParseIntPipe) fila: number,
    @Body() dto: DecidePriceListRowDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lists.decideRow(await this.companyOf(user), id, listId, fila, dto);
  }

  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post(':listaId/aplicar')
  @HttpCode(HttpStatus.OK)
  async apply(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('listaId', ParseUUIDPipe) listId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lists.apply(await this.companyOf(user), id, listId, user.id);
  }

  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post(':listaId/descartar')
  @HttpCode(HttpStatus.OK)
  async discard(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('listaId', ParseUUIDPipe) listId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lists.discard(await this.companyOf(user), id, listId);
  }
}
