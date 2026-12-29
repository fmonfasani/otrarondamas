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
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { HTML_MAX } from '../platform-mail/platform-mail.html';
import { IMPORT_MAX_BYTES, massDailyMax, massFrom } from './mass-mail.rules';
import { MassMailService } from './mass-mail.service';

/* eslint-disable indent */
export class ListDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  nombre: string;
}

export class ContactsDto {
  /** A CSV, or one address per line («email» or «email, nombre»). */
  @IsString()
  @MinLength(3)
  @MaxLength(IMPORT_MAX_BYTES)
  texto: string;
}

export class CampaignDto {
  @IsUUID()
  listaId: string;

  @IsOptional()
  @IsString()
  @MaxLength(998)
  asunto?: string;

  @IsOptional()
  @IsString()
  @MaxLength(HTML_MAX)
  html?: string;
}

export class ScheduleDto {
  /** Empty: now. */
  @IsOptional()
  @IsISO8601()
  enviarEn?: string;
}
/* eslint-enable indent */

/**
 * SSD-MAIL-001 v0.8 — Plataforma · Correo · Envíos masivos, behind the same door as the mail
 * (PlatformAdminGuard, PLATFORM_MAIL); each administrator only their own lists and campaigns.
 */
@ApiExcludeController()
@Controller('platform-admin/correo/masivos')
@UseGuards(PlatformAdminGuard)
@CanonicalPermission('PLATFORM_MAIL')
export class MassMailController {
  constructor(private readonly mass: MassMailService) {}

  /** Whether sending is configured, and the daily limit, for the screen to say so. */
  @Get('estado')
  status() {
    return { remitente: massFrom(), topeDiario: massDailyMax() };
  }

  @Get('listas')
  async lists(@CurrentUser() admin: AuthenticatedUser) {
    return { listas: await this.mass.lists(admin.id) };
  }

  @Post('listas')
  createList(@CurrentUser() admin: AuthenticatedUser, @Body() dto: ListDto) {
    return this.mass.createList(admin.id, dto.nombre);
  }

  @Get('listas/:id')
  contacts(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('pagina') pagina?: string,
  ) {
    const page = Number.parseInt(pagina ?? '0', 10);
    return this.mass.contacts(admin.id, id, Number.isFinite(page) ? page : 0);
  }

  @Delete('listas/:id')
  deleteList(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.mass.deleteList(admin.id, id);
  }

  @Post('listas/:id/contactos')
  addContacts(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ContactsDto,
  ) {
    return this.mass.addContacts(admin.id, id, dto.texto);
  }

  @Delete('listas/:id/contactos/:contactoId')
  removeContact(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contactoId', ParseUUIDPipe) contactoId: string,
  ) {
    return this.mass.removeContact(admin.id, id, contactoId);
  }

  @Get('campanas')
  async campaigns(@CurrentUser() admin: AuthenticatedUser) {
    return { campanas: await this.mass.campaigns(admin.id) };
  }

  @Post('campanas')
  createCampaign(@CurrentUser() admin: AuthenticatedUser, @Body() dto: CampaignDto) {
    return this.mass.createCampaign(admin.id, dto);
  }

  @Get('campanas/:id')
  campaign(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.mass.campaign(admin.id, id);
  }

  @Put('campanas/:id')
  updateCampaign(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CampaignDto,
  ) {
    return this.mass.updateCampaign(admin.id, id, dto);
  }

  @Delete('campanas/:id')
  deleteCampaign(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.mass.deleteCampaign(admin.id, id);
  }

  @Post('campanas/:id/enviar')
  @HttpCode(200)
  schedule(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ScheduleDto,
  ) {
    return this.mass.schedule(admin.id, id, dto.enviarEn);
  }

  @Post('campanas/:id/frenar')
  @HttpCode(200)
  cancel(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.mass.cancel(admin.id, id);
  }
}
