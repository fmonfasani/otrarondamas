import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { HTML_MAX } from './platform-mail.html';
import { PlatformMailTemplatesService, TEMPLATE_NAME_MAX } from './platform-mail-templates.service';

/* eslint-disable indent */
export class TemplateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(TEMPLATE_NAME_MAX)
  nombre: string;

  @IsOptional()
  @IsString()
  @MaxLength(998)
  asunto?: string;

  @IsString()
  @MaxLength(HTML_MAX)
  html: string;
}
/* eslint-enable indent */

/**
 * SSD-MAIL-001 v0.7 — Plataforma · Correo · Plantillas, behind the same door as the mail
 * (PlatformAdminGuard, PLATFORM_MAIL); each administrator only their own.
 *
 *   GET    /platform-admin/correo/plantillas
 *   GET    /platform-admin/correo/plantillas/:id
 *   POST   /platform-admin/correo/plantillas       { nombre, asunto?, html }
 *   PUT    /platform-admin/correo/plantillas/:id   { nombre, asunto?, html }
 *   DELETE /platform-admin/correo/plantillas/:id
 */
@ApiExcludeController()
@Controller('platform-admin/correo/plantillas')
@UseGuards(PlatformAdminGuard)
@CanonicalPermission('PLATFORM_MAIL')
export class PlatformMailTemplatesController {
  constructor(private readonly templates: PlatformMailTemplatesService) {}

  @Get()
  async list(@CurrentUser() admin: AuthenticatedUser) {
    return { plantillas: await this.templates.list(admin.id) };
  }

  @Get(':id')
  get(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.templates.get(admin.id, id);
  }

  @Post()
  create(@CurrentUser() admin: AuthenticatedUser, @Body() dto: TemplateDto) {
    return this.templates.create(admin.id, dto);
  }

  @Put(':id')
  update(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TemplateDto,
  ) {
    return this.templates.update(admin.id, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.templates.remove(admin.id, id);
  }
}
