import { ProfilePhotoModule } from '../profile-photo/profile-photo.module';
import { Module } from '@nestjs/common';
import { MercadoPagoModule } from '../payments/mercadopago/mercadopago.module';
import { AuthJwtModule } from '../auth/auth-jwt.module';
import { AuthModule } from '../auth/auth.module';
import { CreatorChatController } from './creator-chat.controller';
import { CreatorChatService } from './creator-chat.service';
import { BusinessContextModule } from '../business-context/business-context.module';
import { MembershipRevocationModule } from '../membership/membership-revocation.module';
import { PrismaModule } from '../prisma/prisma.module';
import { MessagingController } from './messaging.controller';
import { CustomerChatController } from './customer-chat.controller';
import { MessagingService } from './messaging.service';
import { MessagingGateway } from './messaging.gateway';
import { StoreModule } from '../store/store.module';
import { CartModule } from '../cart/cart.module';
import { EmailModule } from '../email/email.module';
import { CustomerNoticesModule } from '../customer-notices/customer-notices.module';
import { MessagingAlertsService } from './messaging-alerts.service';
import { BuyerAlertsController } from './buyer-alerts.controller';
import { MessagingInboxService } from './inbox.service';
import { ScheduledMessagesSender } from './scheduled-messages.sender';
import { MessagingInboxController } from './messaging-inbox.controller';
import { StyledPhotoModule } from '../catalog/styled-photo.module';

/**
 * Messaging M2 — Conversations.
 *
 * Messaging uses the canonical BusinessContext boundary for tenant
 * resolution and the existing Prisma module for persistence. No parallel
 * tenancy or authorization mechanism is introduced here.
 *
 * M4-04: imports MembershipRevocationModule to consume the existing
 * membership.status.changed domain event (transport invalidation only —
 * Membership stays the authority, no Membership state is stored here).
 *
 * C3: imports CartModule to integrate persistent shopping carts with order
 * creation (createOrderFromConversation). Cart items are the authoritative
 * source; prices are revalidated before confirmation.
 */
@Module({
  imports: [
    AuthJwtModule,
    // SSD-CRE-001: CompradorService turns the buyer session into its person.
    AuthModule,
    ProfilePhotoModule,
    BusinessContextModule,
    MembershipRevocationModule,
    PrismaModule,
    StoreModule,
    CartModule,
    // E3: unread-message e-mails.
    EmailModule,
    // OR-B4-053: order and return notices reach the open screens at once.
    CustomerNoticesModule,
    // OR-B4-055: the chat's order is paid with Mercado Pago before it exists.
    MercadoPagoModule,
    // SSD-CAT-FOTO-001 BR-FOTO-007: the product card carries the photo with the brand's style.
    StyledPhotoModule,
  ],
  controllers: [
    MessagingController,
    CustomerChatController,
    MessagingInboxController,
    // SSD-CRE-001 §7: the creator's side of the chats (App Cliente, buyer session).
    CreatorChatController,
    // Owner 2026-12-28: one «Activar avisos» for all the buyer's stores (App Cliente, buyer session).
    BuyerAlertsController,
  ],
  providers: [
    MessagingService,
    MessagingGateway,
    MessagingAlertsService,
    MessagingInboxService,
    ScheduledMessagesSender,
    CreatorChatService,
  ],
  // SSD-CRE-001: «Contactar» (network-profiles) opens the business's chat with a creator.
  // SSD-ATR-001: a proposed code reaches the creator's browsers.
  exports: [MessagingService, MessagingAlertsService],
})
export class MessagingModule {}
