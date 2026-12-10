import { Controller, Get, Headers, UnauthorizedException } from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { CompradorService } from '../auth/comprador/comprador.service';
import { BuyerChatsService } from './buyer-chats.service';

const bearer = (header: string | undefined) => {
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new UnauthorizedException('Ingresá con tu cuenta.');
  return token;
};

/**
 * P04-V02 — GET /auth/comprador/chats: the buyer's chats with every store. Buyer sessions only,
 * like the rest of /auth/comprador: the buyer token is checked here and a buyer only ever reaches
 * their own conversations.
 */
@Controller('auth/comprador/chats')
export class BuyerChatsController {
  constructor(
    private readonly buyers: CompradorService,
    private readonly chats: BuyerChatsService,
  ) {}

  @Public()
  @Get()
  async list(@Headers('authorization') authorization?: string) {
    const buyer = await this.buyers.fromSession(bearer(authorization));
    return { chats: await this.chats.inbox(buyer.id) };
  }
}
