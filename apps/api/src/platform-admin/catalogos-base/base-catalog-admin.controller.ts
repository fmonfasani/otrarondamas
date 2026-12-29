import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin.guard';
import { BaseCatalogAdminService } from './base-catalog-admin.service';
import { CreateBaseCatalogDto, UpdateBaseCatalogDto } from './catalogos-base.dto';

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
