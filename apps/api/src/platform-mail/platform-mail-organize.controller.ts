import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { PlatformMailOrganizeService } from './platform-mail-organize.service';
import { LABELS_MAX, LABEL_COLORS, type FilterField } from './platform-mail.rules';

/* eslint-disable indent */
export class LabelDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  nombre: string;

  @IsOptional()
  @IsIn(LABEL_COLORS)
  color?: string;
}

export class ThreadLabelsDto {
  @IsArray()
  @ArrayMaxSize(LABELS_MAX)
  @IsUUID('all', { each: true })
  etiquetas: string[];
}

export class FilterDto {
  /** One of the administrator's mailboxes; left out: all of them. */
  @IsOptional()
  @IsUUID()
  buzonId?: string;

  @IsIn(['DE', 'PARA', 'ASUNTO'])
  campo: FilterField;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  contiene: string;

  @IsOptional()
  @IsUUID()
  etiquetaId?: string;

  @IsOptional()
  @IsBoolean()
  archivar?: boolean;

  @IsOptional()
  @IsBoolean()
  marcarLeido?: boolean;

  @IsOptional()
  @IsBoolean()
  papelera?: boolean;
}
/* eslint-enable indent */

/**
 * SSD-MAIL-001 v0.10 — putting the inbox in order (D-MAIL-16..18), behind the same door as the
 * mail (PlatformAdminGuard, PLATFORM_MAIL); each administrator only their own.
 *
 *   GET    /platform-admin/correo/etiquetas
 *   POST   /platform-admin/correo/etiquetas              { nombre, color? }
 *   PUT    /platform-admin/correo/etiquetas/:id          { nombre, color? }
 *   DELETE /platform-admin/correo/etiquetas/:id
 *   PUT    /platform-admin/correo/mensajes/:id/etiquetas { etiquetas: [ids] } the whole thread
 *   GET    /platform-admin/correo/filtros
 *   POST   /platform-admin/correo/filtros                { buzonId?, campo, contiene, etiquetaId?, archivar?, marcarLeido?, papelera? }
 *   DELETE /platform-admin/correo/filtros/:id
 *   DELETE /platform-admin/correo/papelera/:id           a thread in Papelera, for good
 *   POST   /platform-admin/correo/papelera/vaciar        the whole Papelera, for good
 *
 * Sending a thread to Papelera and back is PATCH mensajes/:id { papelera }.
 */
@ApiExcludeController()
@Controller('platform-admin/correo')
@UseGuards(PlatformAdminGuard)
@CanonicalPermission('PLATFORM_MAIL')
export class PlatformMailOrganizeController {
  constructor(private readonly organize: PlatformMailOrganizeService) {}

  @Get('etiquetas')
  async labels(@CurrentUser() admin: AuthenticatedUser) {
    return { etiquetas: await this.organize.labels(admin.id) };
  }

  @Post('etiquetas')
  createLabel(@CurrentUser() admin: AuthenticatedUser, @Body() dto: LabelDto) {
    return this.organize.createLabel(admin.id, dto);
  }

  @Put('etiquetas/:id')
  updateLabel(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LabelDto,
  ) {
    return this.organize.updateLabel(admin.id, id, dto);
  }

  @Delete('etiquetas/:id')
  deleteLabel(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.organize.deleteLabel(admin.id, id);
  }

  @Put('mensajes/:id/etiquetas')
  setThreadLabels(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ThreadLabelsDto,
  ) {
    return this.organize.setThreadLabels(admin.id, id, dto.etiquetas);
  }

  @Get('filtros')
  async filters(@CurrentUser() admin: AuthenticatedUser) {
    return { filtros: await this.organize.filters(admin.id) };
  }

  @Post('filtros')
  createFilter(@CurrentUser() admin: AuthenticatedUser, @Body() dto: FilterDto) {
    return this.organize.createFilter(admin.id, dto);
  }

  @Delete('filtros/:id')
  deleteFilter(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.organize.deleteFilter(admin.id, id);
  }

  @Post('papelera/vaciar')
  @HttpCode(200)
  emptyTrash(@CurrentUser() admin: AuthenticatedUser) {
    return this.organize.emptyTrash(admin.id);
  }

  @Delete('papelera/:id')
  purgeThread(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.organize.purgeThread(admin.id, id);
  }
}
