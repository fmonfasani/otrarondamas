import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ResendProvider } from '../email/providers/resend.provider';
import { MassMailController } from './mass-mail.controller';
import { MassMailUnsubscribeController } from './mass-mail-unsubscribe.controller';
import { MassMailDelivery } from './mass-mail.delivery';
import { MassMailAutomation } from './mass-mail.automation';
import { MassMailSender } from './mass-mail.sender';
import { MassMailService } from './mass-mail.service';
import { MassMailTracking } from './mass-mail.tracking';

/**
 * SSD-MAIL-001 v0.8 (D-MAIL-09..12 A) — the platform's mass mail: its own lists, its own sending
 * subdomain, one-click unsubscribe. Like platform-mail, nothing here ever carries a business.
 */
@Module({
  imports: [PrismaModule],
  controllers: [MassMailController, MassMailUnsubscribeController],
  providers: [
    MassMailService,
    MassMailDelivery,
    MassMailAutomation,
    MassMailSender,
    MassMailTracking,
    ResendProvider,
  ],
  exports: [MassMailTracking],
})
export class MassMailModule {}
