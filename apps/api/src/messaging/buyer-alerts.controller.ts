import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { LIMITS, RateLimit } from '../common/rate-limit/rate-limit';
import { Public } from '../auth/decorators/public.decorator';
import { CompradorService } from '../auth/comprador/comprador.service';
import { MessagingAlertsService } from './messaging-alerts.service';
import { PushSubscriptionDto, PushUnsubscribeDto } from './dto/push-subscription.dto';

const bearer = (header: string | undefined) => {
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new UnauthorizedException('Ingresá con tu cuenta.');
  return token;
};

/**
 * Owner 2026-12-28 — one «Activar avisos» for all the buyer's stores, from the App Cliente's
 * «Chat». Buyer sessions only, like the rest of /auth/comprador: the token is checked here and
 * only the buyer's own store accounts are touched.
 *   GET    /auth/comprador/avisos   { enabled, publicKey, tiendas }
 *   POST   /auth/comprador/avisos   PushSubscription.toJSON()
 *   DELETE /auth/comprador/avisos   { endpoint }
 */
@ApiTags('Avisos del comprador')
@Controller('auth/comprador/avisos')
export class BuyerAlertsController {
  constructor(
    private readonly buyers: CompradorService,
    private readonly alerts: MessagingAlertsService,
  ) {}

  @Public()
  @Get()
  async settings(@Headers('authorization') authorization?: string) {
    const buyer = await this.buyers.fromSession(bearer(authorization));
    return this.alerts.buyerPushSettings(buyer.id);
  }

  @Public()
  @RateLimit(LIMITS.push)
  @Post()
  async subscribe(
    @Body() dto: PushSubscriptionDto,
    @Headers('authorization') authorization?: string,
  ) {
    const buyer = await this.buyers.fromSession(bearer(authorization));
    return { tiendas: await this.alerts.subscribeBuyer(buyer.id, dto) };
  }

  @Public()
  @Delete()
  @HttpCode(204)
  async unsubscribe(
    @Body() dto: PushUnsubscribeDto,
    @Headers('authorization') authorization?: string,
  ): Promise<void> {
    const buyer = await this.buyers.fromSession(bearer(authorization));
    await this.alerts.unsubscribeBuyer(buyer.id, dto.endpoint);
  }
}
