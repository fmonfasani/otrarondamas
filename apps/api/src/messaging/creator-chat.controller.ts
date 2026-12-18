import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { Public } from '../auth/decorators/public.decorator';
import { CompradorService } from '../auth/comprador/comprador.service';
import { CreatorChatService } from './creator-chat.service';
import { MessagingGateway } from './messaging.gateway';
import { toMessageWire } from './message-serializer';

export class CreatorMessageDto {
  @IsString() @MinLength(1) @MaxLength(200) clientMessageId!: string;
  @IsString() @MinLength(1) @MaxLength(4000) content!: string;
  @IsOptional() @IsUUID('4') replyToMessageId?: string;
}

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
}
