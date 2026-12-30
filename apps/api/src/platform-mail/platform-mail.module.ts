import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { MassMailModule } from '../mass-mail/mass-mail.module';
import { PlatformMailWebhookController } from './platform-mail-webhook.controller';
import { PlatformMailController } from './platform-mail.controller';
import { PlatformMailService } from './platform-mail.service';
import { PlatformMailTemplatesController } from './platform-mail-templates.controller';
import { PlatformMailTemplatesService } from './platform-mail-templates.service';
import { PlatformMailOrganizeController } from './platform-mail-organize.controller';
import { PlatformMailOrganizeService } from './platform-mail-organize.service';
import { PlatformMailSender } from './platform-mail.sender';
import { PlatformMailIngestService } from './platform-mail-ingest.service';
import { PlatformMailFetcher } from './platform-mail-fetcher';
import { ResendReceivingClient } from './resend-receiving.client';
import { ResendProvider } from '../email/providers/resend.provider';

/**
 * SSD-MAIL-001 (D-MAIL-01..08 A, Owner 2026-12-29) — the platform's own mail, for Wapsell's
 * owner only: receiving through Resend. Separate from `email/`, which sends a business's mail and
 * keeps it per business (EmailLog); nothing here ever carries a business (BR-MAIL-005).
 */
@Module({
  // v0.11: the same Resend webhook also reports opens and clicks of mass mail (D-MAIL-19).
  imports: [PrismaModule, MassMailModule],
  controllers: [
    PlatformMailWebhookController,
    PlatformMailTemplatesController,
    PlatformMailOrganizeController,
    PlatformMailController,
  ],
  providers: [
    PlatformMailIngestService,
    PlatformMailFetcher,
    ResendReceivingClient,
    PlatformMailService,
    PlatformMailTemplatesService,
    PlatformMailOrganizeService,
    PlatformMailSender,
    ResendProvider,
  ],
  exports: [PlatformMailFetcher, PlatformMailService],
})
export class PlatformMailModule {}
