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
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { sendChatFile } from '../messaging/send-chat-file';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { DismissReportsDto, SuspendDto } from './moderation.dto';
import { ModerationService, TABS, type Tab } from './moderation.service';

const tabOf = (value: string | undefined): Tab =>
  (Object.keys(TABS) as Tab[]).find((tab) => tab === value) ?? 'abiertos';

/**
 * OR-B4-065 — the reports, in Wapsell's console (PLATFORM_MODERATE; only the emails in
 * PLATFORM_ADMIN_EMAILS, PlatformAdminGuard).
 *   GET  /platform-admin/reportes?estado=abiertos|suspendidos|cerrados
 *   POST /platform-admin/reportes/:id/suspender     what the report is about, with the reason
 *   POST /platform-admin/reportes/descartar         the reports in `ids`
 *   POST /platform-admin/reportes/:id/restituir     lift that suspension
 *   GET  /platform-admin/reportes/:id/archivos/:archivoId
 */
@ApiExcludeController()
@Controller('platform-admin/reportes')
@UseGuards(PlatformAdminGuard)
@CanonicalPermission('PLATFORM_MODERATE')
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Get()
  list(@Query('estado') estado?: string) {
    return this.moderation.cases(tabOf(estado));
  }

  @Post('descartar')
  @HttpCode(HttpStatus.OK)
  dismiss(@CurrentUser() admin: AuthenticatedUser, @Body() dto: DismissReportsDto) {
    return this.moderation.dismiss(admin.id, dto.ids);
  }

  @Post(':id/suspender')
  @HttpCode(HttpStatus.OK)
  suspend(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspendDto,
  ) {
    return this.moderation.suspend(admin.id, id, dto.motivo);
  }

  @Post(':id/restituir')
  @HttpCode(HttpStatus.OK)
  lift(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.moderation.lift(admin.id, id);
  }

  @Get(':id/archivos/:archivoId')
  async file(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('archivoId') fileId: string,
    @Res() res: Response,
  ) {
    sendChatFile(res, await this.moderation.file(id, fileId));
  }
}
