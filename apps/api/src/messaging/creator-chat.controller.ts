import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  IsBoolean,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { LIMITS, RateLimit } from '../common/rate-limit/rate-limit';
import { Public } from '../auth/decorators/public.decorator';
import { CompradorService } from '../auth/comprador/comprador.service';
import { CreatorChatService } from './creator-chat.service';
import { MessagingGateway } from './messaging.gateway';
import { toMessageWire } from './message-serializer';
import { CHAT_UPLOAD_MAX_BYTES } from './chat-files';
import { ChatFileDto } from './dto/chat-file.dto';
import { PollVoteDto } from './dto/poll.dto';
import { ReactionDto } from './dto/message-operations.dto';
import { sendChatFile } from './send-chat-file';

export class CreatorMessageDto {
  @IsString() @MinLength(1) @MaxLength(200) clientMessageId!: string;
  @IsString() @MinLength(1) @MaxLength(4000) content!: string;
  @IsOptional() @IsUUID('4') replyToMessageId?: string;
}

/* eslint-disable indent */
export class CreatorPreferencesDto {
  @IsOptional() @IsBoolean() fijado?: boolean;
  @IsOptional() @IsBoolean() archivado?: boolean;
  /** ISO date until which the chat stays silent; null makes it speak again. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsISO8601() silenciadoHasta?: string | null;
}
/* eslint-enable indent */

const bearer = (header: string | undefined) => {
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new UnauthorizedException('Ingresá con tu cuenta.');
  return token;
};

/**
 * SSD-CRE-001 §7 (D-CRE-03 B) — the creator's chats with businesses, from the App Cliente. The
 * person comes from the buyer session joined to its User (SSD-IAM-002), like /red/perfil; the
 * business comes from the conversation the person takes part in.
 *   GET  /red/chats
 *   GET  /red/chats/:id/mensajes?antes=<sequence>
 *   POST /red/chats/:id/mensajes          { clientMessageId, content, replyToMessageId? }
 *   POST /red/chats/:id/leido
 *   GET  /red/chats/destacados
 *   PUT|DELETE /red/chats/:id/mensajes/:messageId/destacado
 *   PUT  /red/chats/:id/preferencias      { fijado?, archivado?, silenciadoHasta? }
 *   PUT|DELETE /red/chats/:id/mensajes/:messageId/reaccion   { emoji }
 *   GET  /red/chats/:id/encuestas
 *   PUT  /red/chats/:id/encuestas/:pollId/voto   { optionIds }
 *   POST /red/chats/:id/adjuntos          (multipart «archivo»)
 *   GET  /red/chats/:id/adjuntos/:attachmentId
 * Public routes (the session is read here), so the brakes count per IP.
 */
@ApiTags('red-chats')
@Controller('red/chats')
export class CreatorChatController {
  private readonly logger = new Logger(CreatorChatController.name);

  constructor(
    private readonly chats: CreatorChatService,
    private readonly buyers: CompradorService,
    private readonly gateway: MessagingGateway,
  ) {}

  private person(authorization: string | undefined) {
    return this.buyers.personOf(bearer(authorization));
  }

  @Public()
  @Get()
  async list(@Headers('authorization') authorization?: string) {
    return this.chats.list(await this.person(authorization));
  }

  @Public()
  @Get(':id/mensajes')
  async messages(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('antes') before?: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.chats.messages(await this.person(authorization), id, before);
  }

  @Public()
  @RateLimit(LIMITS.send)
  @Post(':id/mensajes')
  async send(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatorMessageDto,
    @Headers('authorization') authorization?: string,
  ) {
    const userId = await this.person(authorization);
    const message = await this.chats.send(
      userId,
      id,
      dto.clientMessageId,
      dto.content,
      dto.replyToMessageId,
    );
    // After the commit: the business's open screens get it live (same event as any message).
    try {
      this.gateway.publishMessageCreated(message);
    } catch (error) {
      this.logger.warn(`creator message realtime failed: ${(error as Error).message}`);
    }
    return { ...toMessageWire(message), authorUserId: null, authorCustomerId: null, mio: true };
  }

  @Public()
  @RateLimit(LIMITS.read)
  @Post(':id/leido')
  @HttpCode(HttpStatus.OK)
  async read(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ) {
    const result = await this.chats.markRead(await this.person(authorization), id);
    if (result.leido) {
      try {
        this.gateway.publishInboxChanged(id);
      } catch (error) {
        this.logger.warn(`creator read realtime failed: ${(error as Error).message}`);
      }
    }
    return result;
  }

  /** Realtime is best-effort: the change is committed; HTTP stays the recovery path. */
  private publishQuietly(publish: () => void) {
    try {
      publish();
    } catch (error) {
      this.logger.warn(`creator chat realtime failed: ${(error as Error).message}`);
    }
  }

  @Public()
  @Get('destacados')
  async starred(@Headers('authorization') authorization?: string) {
    return this.chats.listStarred(await this.person(authorization));
  }

  @Public()
  @RateLimit(LIMITS.react)
  @Put(':id/mensajes/:messageId/destacado')
  async star(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.chats.setStar(await this.person(authorization), id, messageId, true);
  }

  @Public()
  @RateLimit(LIMITS.react)
  @Delete(':id/mensajes/:messageId/destacado')
  async unstar(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.chats.setStar(await this.person(authorization), id, messageId, false);
  }

  @Public()
  @RateLimit(LIMITS.react)
  @Put(':id/preferencias')
  async preferences(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatorPreferencesDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.chats.setPreferences(await this.person(authorization), id, dto);
  }

  @Public()
  @Get(':id/encuestas')
  async polls(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.chats.polls(await this.person(authorization), id);
  }

  @Public()
  @RateLimit(LIMITS.react)
  @Put(':id/encuestas/:pollId/voto')
  async vote(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pollId', ParseUUIDPipe) pollId: string,
    @Body() dto: PollVoteDto,
    @Headers('authorization') authorization?: string,
  ) {
    const changed = await this.chats.vote(
      await this.person(authorization),
      id,
      pollId,
      dto.optionIds,
    );
    this.publishQuietly(() => this.gateway.publishMessageChanged(changed));
    return { id: changed.id };
  }

  @Public()
  @RateLimit(LIMITS.files)
  @Post(':id/adjuntos')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: CHAT_UPLOAD_MAX_BYTES } }))
  async sendFile(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChatFileDto,
    @UploadedFile() file: Express.Multer.File,
    @Headers('authorization') authorization?: string,
  ) {
    const message = await this.chats.sendAttachment(
      await this.person(authorization),
      id,
      dto.clientMessageId,
      file,
      dto.caption,
      { voice: dto.voz === '1', durationSec: dto.duracion ? Number(dto.duracion) : undefined },
    );
    this.publishQuietly(() => this.gateway.publishMessageCreated(message));
    return {
      ...toMessageWire(message),
      authorUserId: null,
      authorCustomerId: null,
      mio: true,
    };
  }

  @Public()
  @Get(':id/adjuntos/:attachmentId')
  async file(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Res() res: Response,
    @Headers('authorization') authorization?: string,
  ) {
    const userId = await this.person(authorization);
    sendChatFile(res, await this.chats.attachmentFile(userId, id, attachmentId));
  }

  @Public()
  @RateLimit(LIMITS.react)
  @Put(':id/mensajes/:messageId/reaccion')
  async react(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Body() dto: ReactionDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.reaction(await this.person(authorization), id, messageId, dto.emoji);
  }

  @Public()
  @RateLimit(LIMITS.react)
  @Delete(':id/mensajes/:messageId/reaccion')
  async unreact(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.reaction(await this.person(authorization), id, messageId, null);
  }

  private async reaction(userId: string, id: string, messageId: string, emoji: string | null) {
    const changed = await this.chats.react(userId, id, messageId, emoji);
    this.publishQuietly(() => this.gateway.publishMessageReaction(changed));
    return { id: changed.id };
  }
}
