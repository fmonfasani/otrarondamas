import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { PlatformMailService } from './platform-mail.service';

/* eslint-disable indent */
export class CreateMailboxDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  usuario: string;

  /** One of the receiving domains; the first one when it is left out. */
  @IsOptional()
  @IsString()
  @MaxLength(253)
  dominio?: string;
}

export class UpdateThreadDto {
  @IsOptional()
  @IsBoolean()
  archivado?: boolean;

  @IsOptional()
  @IsBoolean()
  leido?: boolean;
}
export class ReplyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50_000)
  cuerpo: string;

  @IsOptional()
  @IsBoolean()
  todos?: boolean;
}

export class ComposeDto {
  @IsString()
  @MaxLength(320)
  para: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(19)
  @IsString({ each: true })
  @MaxLength(320, { each: true })
  cc?: string[];

  @IsString()
  @MaxLength(998)
  asunto: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50_000)
  cuerpo: string;
}
/* eslint-enable indent */

/**
 * SSD-MAIL-001 PR 2 — Plataforma · Correo. Only the emails in PLATFORM_ADMIN_EMAILS with a session
 * that passed MFA (PlatformAdminGuard, BR-MAIL-001), and each one only sees the mailboxes they own
 * (D-MAIL-07 A).
 *
 *   GET   /platform-admin/correo/buzones
 *   POST  /platform-admin/correo/buzones                 { usuario, dominio? }
 *   GET   /platform-admin/correo/mensajes?buzon=&archivados=1&q=
 *   GET   /platform-admin/correo/mensajes/:id            the whole thread
 *   PATCH /platform-admin/correo/mensajes/:id            { archivado?, leido? } for the thread
 *   GET   /platform-admin/correo/adjuntos/:id            always as a download
 *   POST  /platform-admin/correo/mensajes/:id/responder  { cuerpo, todos? }
 *   POST  /platform-admin/correo/buzones/:id/redactar    { para, cc?, asunto, cuerpo }
 */
@ApiExcludeController()
@Controller('platform-admin/correo')
@UseGuards(PlatformAdminGuard)
@CanonicalPermission('PLATFORM_MAIL')
export class PlatformMailController {
  constructor(private readonly mail: PlatformMailService) {}

  @Get('buzones')
  async mailboxes(@CurrentUser() admin: AuthenticatedUser) {
    const dominios = this.mail.domains();
    return {
      dominios,
      dominio: dominios[0] ?? null,
      buzones: await this.mail.mailboxes(admin.id),
    };
  }

  @Post('buzones')
  createMailbox(@CurrentUser() admin: AuthenticatedUser, @Body() dto: CreateMailboxDto) {
    return this.mail.createMailbox(admin.id, dto.usuario, dto.dominio);
  }

  @Get('mensajes')
  inbox(
    @CurrentUser() admin: AuthenticatedUser,
    @Query('buzon') buzonId?: string,
    @Query('archivados') archivados?: string,
    @Query('q') q?: string,
  ) {
    return this.mail.inbox(admin.id, {
      buzonId: buzonId || undefined,
      archivados: archivados === '1',
      q: q?.slice(0, 200),
    });
  }

  @Get('mensajes/:id')
  thread(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.mail.thread(admin.id, id);
  }

  @Patch('mensajes/:id')
  update(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateThreadDto,
  ) {
    return this.mail.update(admin.id, id, dto);
  }

  /** Answers in the thread, from the mailbox's own address (D-MAIL-04 A). */
  @Post('mensajes/:id/responder')
  reply(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplyDto,
  ) {
    return this.mail.reply(admin.id, id, dto);
  }

  /** A new mail from one of the administrator's own mailboxes. */
  @Post('buzones/:id/redactar')
  compose(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ComposeDto,
  ) {
    return this.mail.compose(admin.id, id, dto);
  }

  /**
   * A mail's file is never shown in the page: always a download, with no sniffing and a sandbox,
   * whatever type the sender claimed (R-MAIL-03).
   */
  @Get('adjuntos/:id')
  async attachment(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const file = await this.mail.attachment(admin.id, id);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    const ascii = file.filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    );
    res.sendFile(file.path);
  }
}
