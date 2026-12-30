import {
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
  type RawBodyRequest,
} from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { PlatformMailIngestService } from './platform-mail-ingest.service';
import { PlatformMailFetcher } from './platform-mail-fetcher';
import { verifySvixSignature } from './platform-mail.rules';
import { MassMailTracking } from '../mass-mail/mass-mail.tracking';

/**
 * SSD-MAIL-001 — Resend's «email received» notices for the platform's own mail.
 *
 * Public: no session. Authenticated only by Resend's Svix signature over the raw body, with
 * RESEND_INBOUND_WEBHOOK_SECRET (BR-MAIL-002). Without the secret it answers 503 and keeps
 * nothing, so the feature stays off until the Owner configures it.
 *
 * v0.11 (D-MAIL-19): the same webhook also brings `email.opened` and `email.clicked` of mass mail,
 * once the Owner ticks them in Resend; they go to MassMailTracking.
 */
@Controller('platform-mail')
export class PlatformMailWebhookController {
  private readonly logger = new Logger(PlatformMailWebhookController.name);

  constructor(
    private readonly ingest: PlatformMailIngestService,
    private readonly fetcher: PlatformMailFetcher,
    private readonly tracking: MassMailTracking,
  ) {}

  @Public()
  @ApiExcludeEndpoint()
  @Post('webhook')
  @HttpCode(200)
  async webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('svix-id') id: string | undefined,
    @Headers('svix-timestamp') timestamp: string | undefined,
    @Headers('svix-signature') signature: string | undefined,
  ) {
    const check = verifySvixSignature({
      secret: process.env.RESEND_INBOUND_WEBHOOK_SECRET,
      id,
      timestamp,
      signature,
      rawBody: req.rawBody,
    });
    if (check === 'NO_SECRET') {
      this.logger.warn(JSON.stringify({ event: 'platform_mail.webhook_not_configured' }));
      throw new ServiceUnavailableException('El correo de la plataforma no está configurado');
    }
    if (check !== 'OK') {
      this.logger.warn(JSON.stringify({ event: 'platform_mail.webhook_rejected', check }));
      throw new UnauthorizedException('Firma inválida');
    }

    if (await this.tracking.record(req.body)) return { ok: true };
    const result = await this.ingest.ingest(req.body);
    // Fetch the body now instead of waiting for the next sweep; the answer does not wait for it.
    if (result.kind === 'STORED') void this.fetcher.fetchDue();
    return { ok: true };
  }
}
