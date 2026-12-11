import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { BusinessContextService } from '../../business-context/business-context.service';
import { PlatformAdminGuard } from '../../platform-admin/platform-admin.guard';
import {
  AdoptBaseItemsDto,
  CreateBaseCatalogDto,
  ResolveBaseUpdateDto,
  UpdateBaseCatalogDto,
} from './base-catalog.dto';
import { BaseCatalogUpdatesService } from './base-catalog-updates.service';
import { BaseCatalogAdoptService } from './base-catalog-adopt.service';
import { BaseCatalogAdminService } from './base-catalog-admin.service';
import { BaseCatalogService } from './base-catalog.service';

/** F1e E1 — Wapsell loads and publishes the base catalogs (PLATFORM_ADMIN_EMAILS). */
@Controller('platform-admin/catalogos-base')
@UseGuards(PlatformAdminGuard)
export class BaseCatalogAdminController {
  constructor(private readonly catalogs: BaseCatalogAdminService) {}

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get()
  list() {
    return this.catalogs.adminList();
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post()
  create(@Body() dto: CreateBaseCatalogDto) {
    return this.catalogs.create(dto);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBaseCatalogDto) {
    return this.catalogs.update(id, dto);
  }

  /** The Excel (`archivo`) replaces all its products. */
  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post(':id/productos')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  load(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File) {
    return this.catalogs.loadItems(id, file);
  }
}

/** F1e E1 — a business browses the published base catalogs (read-only). */
@Controller('catalogo/base')
export class BaseCatalogController {
  constructor(
    private readonly catalogs: BaseCatalogService,
    private readonly adoption: BaseCatalogAdoptService,
    private readonly updates: BaseCatalogUpdatesService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async companyOf(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query('rubro') rubro?: string) {
    return this.catalogs.published(await this.companyOf(user), rubro);
  }

  /** F1e E4 — copied products whose base changed since they were copied. */
  @CanonicalPermission('CATALOG_VIEW')
  @Get('actualizaciones')
  async pending(@CurrentUser() user: AuthenticatedUser) {
    return this.updates.pending(await this.companyOf(user));
  }

  /** F1e E4 — apply the base's update to a product, or keep the business's own. */
  @RequirePermission('productos.gestionar')
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('actualizaciones/:productoId')
  async resolve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productoId', ParseUUIDPipe) productId: string,
    @Body() dto: ResolveBaseUpdateDto,
  ) {
    return this.updates.resolve(await this.companyOf(user), user.id, productId, dto.aplicar);
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get(':id/productos')
  async items(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('q') q?: string,
    @Query('categoria') categoria?: string,
    @Query('page') page?: string,
  ) {
    return this.catalogs.items(await this.companyOf(user), id, {
      q,
      categoria,
      page: page ? Number(page) : 1,
    });
  }

  /** F1e E2 — copies the chosen products into the business, each with its own cost and price. */
  @RequirePermission('productos.gestionar')
  @CanonicalPermission(['CATALOG_MANAGE', 'PRICING_CHANGE'])
  @Post(':id/adoptar')
  async adopt(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdoptBaseItemsDto,
  ) {
    return this.adoption.adopt(await this.companyOf(user), user.id, id, dto);
  }
}
