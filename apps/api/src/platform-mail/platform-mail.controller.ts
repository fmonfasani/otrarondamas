import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import 'multer';
import { ApiExcludeController } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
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
import { HTML_MAX, SIGNATURE_MAX } from './platform-mail.html';
import { OUTGOING_FILES_MAX, OUTGOING_FILE_MAX_BYTES } from './platform-mail.files';
import { PlatformMailService, type MailFolder, type SendMode } from './platform-mail.service';

const FOLDERS: readonly MailFolder[] = [
  'recibidos',
  'enviados',
  'borradores',
  'programados',
  'papelera',
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  /** D-MAIL-16 A: to Papelera (true) or back from it (false). */
  @IsOptional()
  @IsBoolean()
  papelera?: boolean;
}
/** The body: the editor's HTML, its plain text, or both (at least one, checked by the service). */
class MailBodyDto {
  @IsOptional()
  @IsString()
  @MaxLength(50_000)
  cuerpo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(HTML_MAX)
  html?: string;

  /** Blind copies. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(19)
  @IsString({ each: true })
  @MaxLength(320, { each: true })
  cco?: string[];

  /** Send (with the seconds to undo it), keep as a draft, or schedule for `enviarEn`. */
  @IsOptional()
  @IsIn(['enviar', 'borrador', 'programar'])
  modo?: SendMode;

  @IsOptional()
  @IsISO8601({ strict: true })
  enviarEn?: string;
}

/** Lets a kept draft go: send it (with the seconds to undo) or schedule it. */
export class ReleaseDto {
  @IsIn(['enviar', 'borrador', 'programar'])
  modo: SendMode;

  @IsOptional()
  @IsISO8601({ strict: true })
  enviarEn?: string;
}

export class ReplyDto extends MailBodyDto {
  @IsOptional()
  @IsBoolean()
  todos?: boolean;
}

export class SignatureDto {
  @IsString()
  @MaxLength(SIGNATURE_MAX)
  firma: string;
}

/** A new mail, or a draft being changed. Para may be empty only while it is a draft. */
export class ComposeDto extends MailBodyDto {
  @IsOptional()
  @IsString()
  @MaxLength(320)
  para?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(19)
  @IsString({ each: true })
  @MaxLength(320, { each: true })
  cc?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(998)
  asunto?: string;
}
/* eslint-enable indent */

/**
 * SSD-MAIL-001 PR 2 — Plataforma · Correo. Only the emails in PLATFORM_ADMIN_EMAILS with a session
 * that passed MFA (PlatformAdminGuard, BR-MAIL-001), and each one only sees the mailboxes they own
 * (D-MAIL-07 A).
 *
 *   GET   /platform-admin/correo/buzones
 *   POST  /platform-admin/correo/buzones                 { usuario, dominio? }
 *   PATCH /platform-admin/correo/buzones/:id             { firma }
 *   GET   /platform-admin/correo/mensajes?buzon=&archivados=1&carpeta=recibidos|enviados|borradores|programados&q=
 *   GET   /platform-admin/correo/mensajes/:id            the whole thread
 *   PATCH /platform-admin/correo/mensajes/:id            { archivado?, leido? } for the thread
 *   GET   /platform-admin/correo/adjuntos/:id            always as a download
 *   POST  /platform-admin/correo/mensajes/:id/responder  { html?, cuerpo?, cco?, todos?, modo?, enviarEn? }
 *   POST  /platform-admin/correo/buzones/:id/redactar    { para?, cc?, cco?, asunto?, html?, cuerpo?, modo?, enviarEn? }
 *   GET   /platform-admin/correo/borradores/:id          a draft or a scheduled mail, to edit it
 *   PUT   /platform-admin/correo/borradores/:id          same body as redactar
 *   DELETE /platform-admin/correo/borradores/:id
 *   POST  /platform-admin/correo/mensajes/:id/deshacer   undo send / stop a scheduled mail
 *   POST  /platform-admin/correo/borradores/:id/enviar   { modo, enviarEn? } the draft as kept
 *   POST  /platform-admin/correo/borradores/:id/adjuntos multipart «adjuntos» (v0.6)
 *   DELETE /platform-admin/correo/borradores/:id/adjuntos/:adjuntoId
 *   POST  /platform-admin/correo/mensajes/:id/reenviar   a new draft with the mail and its files
 *
 * modo: enviar (default; it waits UNDO_SECONDS so it can be undone), borrador, programar.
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

  /** The mailbox's signature (sanitized HTML); empty removes it. */
  @Patch('buzones/:id')
  updateSignature(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SignatureDto,
  ) {
    return this.mail.updateSignature(admin.id, id, dto.firma);
  }

  @Get('mensajes')
  inbox(
    @CurrentUser() admin: AuthenticatedUser,
    @Query('buzon') buzonId?: string,
    @Query('archivados') archivados?: string,
    @Query('q') q?: string,
    @Query('carpeta') carpeta?: string,
    @Query('etiqueta') etiqueta?: string,
  ) {
    const folder = FOLDERS.find((name) => name === carpeta);
    return this.mail.inbox(admin.id, {
      buzonId: buzonId || undefined,
      archivados: archivados === '1',
      carpeta: folder,
      q: q?.slice(0, 200),
      etiquetaId: etiqueta && UUID.test(etiqueta) ? etiqueta : undefined,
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

  @Get('borradores/:id')
  draft(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.mail.draft(admin.id, id);
  }

  @Put('borradores/:id')
  updateDraft(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ComposeDto,
  ) {
    return this.mail.updateDraft(admin.id, id, dto);
  }

  @Delete('borradores/:id')
  deleteDraft(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.mail.deleteDraft(admin.id, id);
  }

  @Post('borradores/:id/enviar')
  release(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReleaseDto,
  ) {
    return this.mail.release(admin.id, id, dto);
  }

  /** Files over the size limit are refused by the upload itself (413). */
  @Post('borradores/:id/adjuntos')
  @UseInterceptors(
    FilesInterceptor('adjuntos', OUTGOING_FILES_MAX, {
      limits: { fileSize: OUTGOING_FILE_MAX_BYTES, files: OUTGOING_FILES_MAX },
    }),
  )
  addFiles(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
  ) {
    return this.mail.addFiles(admin.id, id, files ?? []);
  }

  @Delete('borradores/:id/adjuntos/:adjuntoId')
  removeFile(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('adjuntoId', ParseUUIDPipe) adjuntoId: string,
  ) {
    return this.mail.removeFile(admin.id, id, adjuntoId);
  }

  @Post('mensajes/:id/reenviar')
  forward(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.mail.forward(admin.id, id);
  }

  /** Undo send, or stop a scheduled mail: back to Borradores. 409 when it already went. */
  @Post('mensajes/:id/deshacer')
  cancel(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.mail.cancel(admin.id, id);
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
