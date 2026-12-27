import { LIMITS, RateLimit } from '../common/rate-limit/rate-limit';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Logger,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ChatFileDto } from './dto/chat-file.dto';
import { sendChatFile } from './send-chat-file';
import { CHAT_UPLOAD_MAX_BYTES } from './chat-files';
import { toMessageWire } from './message-serializer';
import { ApiTags } from '@nestjs/swagger';
import { AllowCustomer } from '../auth/decorators/allow-customer.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  CanonicalPermission,
  CUSTOMER_POLICY,
} from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import {
  CustomerEditMessageDto,
  CustomerGroupDto,
  CustomerGroupJoinDto,
  CustomerMessageDto,
  CustomerProductDto,
} from './dto/customer-message.dto';
import { ReactionDto } from './dto/message-operations.dto';
import { ScheduleMessageDto } from './dto/schedule-message.dto';
import { CreatePollDto, PollVoteDto } from './dto/poll.dto';
import { MessagingGateway } from './messaging.gateway';
import { MessagingService } from './messaging.service';
import { MessagingAlertsService } from './messaging-alerts.service';
import { PushSubscriptionDto, PushUnsubscribeDto } from './dto/push-subscription.dto';

/**
 * STORE-V1-04 — chat of the signed-in store customer with the Business (OR-B4-031).
 *
 * The Customer comes from the session and must belong to the Business of the slug (403
 * otherwise). Staff tokens are refused by resolveForCustomer. Answers carry only what a
 * customer may see of each message: no staff ids, sequences or tenancy fields.
 */
@ApiTags('tienda')
@AllowCustomer()
@Controller(':businessSlug/tienda/chat')
export class CustomerChatController {
  private readonly logger = new Logger(CustomerChatController.name);

  constructor(
    private readonly messagingService: MessagingService,
    private readonly messagingGateway: MessagingGateway,
    private readonly businessContext: BusinessContextService,
    private readonly alerts: MessagingAlertsService,
  ) {}

  private async assertStoreCustomer(user: AuthenticatedUser, businessSlug: string) {
    const store = await this.businessContext.resolveForAnonymous(businessSlug);
    const customer = await this.businessContext.resolveForCustomer(user);
    if (customer.businessId !== store.businessId) {
      throw new ForbiddenException('Tu cuenta es de otra tienda');
    }
  }

  /** Paquete 1 F1 — whether push is on, and the key a customer's browser subscribes with. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('avisos')
  async pushSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    return this.alerts.pushSettings();
  }

  /** Paquete 1 F1 — this browser accepted notifications: the store's answers reach it. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.push)
  @Post('avisos')
  @HttpCode(204)
  async subscribePush(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Body() dto: PushSubscriptionDto,
  ): Promise<void> {
    await this.assertStoreCustomer(user, businessSlug);
    const customer = await this.businessContext.resolveForCustomer(user);
    await this.alerts.subscribe(
      { businessId: customer.businessId, userId: null, customerId: customer.customerId },
      dto,
    );
  }

  @CanonicalPermission(CUSTOMER_POLICY)
  @Delete('avisos')
  @HttpCode(204)
  async unsubscribePush(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Body() dto: PushUnsubscribeDto,
  ): Promise<void> {
    await this.assertStoreCustomer(user, businessSlug);
    const customer = await this.businessContext.resolveForCustomer(user);
    await this.alerts.unsubscribe(
      { businessId: customer.businessId, userId: null, customerId: customer.customerId },
      dto.endpoint,
    );
  }

  /** GET /:slug/tienda/chat — the conversation with the store and its messages. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get()
  async chat(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Query('antes') before?: string,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const chat = await this.messagingService.getCustomerChat(user, before);
    // E2: the store's messages reached the customer's screen (✓✓ for the store).
    try {
      const moved = await this.messagingService.markDelivered(user);
      for (const id of moved) this.messagingGateway.publishInboxChanged(id);
    } catch (error) {
      // Best-effort; the chat itself loaded (see below for the store's presence).
      this.logger.warn(
        JSON.stringify({
          event: 'messaging.delivered.failed',
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
    // E6b: the store's description, hours, address and phone, and whether it is open now.
    const perfil = await this.messagingService.storeProfile(user).catch(() => null);
    // E2b: whether someone of the store's team in this conversation has a screen open.
    // Before the first message there is no conversation and nobody of the team in it.
    if (!chat.conversationId) return { ...chat, perfil };
    const audience = await this.messagingService.realtimeAudience(chat.conversationId);
    const tiendaEnLinea = Boolean(
      audience?.userIds.some((userId) =>
        this.messagingGateway.isOnline(audience.businessId, { userId, customerId: null }),
      ),
    );
    return { ...chat, perfil, tiendaEnLinea };
  }

  /**
   * E2 — the customer is looking at the chat: they read up to the store's newest message
   * (blue ✓✓ for the store when both sides have read receipts on).
   */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.read)
  @Post('leido')
  @HttpCode(204)
  async read(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
  ): Promise<void> {
    await this.assertStoreCustomer(user, businessSlug);
    const result = await this.messagingService.markCustomerChatRead(user);
    if (!result) return;
    try {
      if (result.read && result.firstRead && result.readAt) {
        this.messagingGateway.publishMessageRead({
          messageId: result.messageId,
          conversationId: result.conversationId,
          readAt: result.readAt,
        });
      } else if (result.positionMoved) {
        this.messagingGateway.publishInboxChanged(result.conversationId);
      }
    } catch {
      // Best-effort; the read is saved.
    }
  }

  /** POST /:slug/tienda/chat/mensajes — write to the store (opens the chat if needed). */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.send)
  @Post('mensajes')
  async send(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Body() dto: CustomerMessageDto,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const message = await this.messagingService.sendCustomerMessage(
      user,
      dto.clientMessageId,
      dto.content,
      dto.replyToMessageId,
    );
    // Realtime is best-effort: the message is committed; HTTP stays the recovery path.
    try {
      this.messagingGateway.publishMessageCreated(message);
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'messaging.realtime.publish_failed',
          conversationId: message.conversationId,
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
    this.previewLink(user, message.id);
    await this.autoReply(user, message);
    return {
      conversationId: message.conversationId,
      message: {
        id: message.id,
        clientMessageId: message.clientMessageId,
        content: message.content,
        createdAt: message.createdAt,
        mine: true,
      },
    };
  }

  // ---- Owner 2026-12-26: the customer's own groups (up to 3 per store), joined by a link ----

  /** GET /:slug/tienda/chat/grupos — the customer's groups in this store. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('grupos')
  async groups(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    return this.messagingService.listCustomerGroups(user);
  }

  /** POST /:slug/tienda/chat/grupos — a new group, with the store in it and its link. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.conversations)
  @Post('grupos')
  async createGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Body() dto: CustomerGroupDto,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    return this.messagingService.createCustomerGroup(user, dto.nombre);
  }

  /** POST /:slug/tienda/chat/grupos/unirse — join the group of an invitation link. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.conversations)
  @Post('grupos/unirse')
  async joinGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Body() dto: CustomerGroupJoinDto,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const group = await this.messagingService.joinCustomerGroup(user, dto.codigo);
    this.publishQuietly(() => this.messagingGateway.publishInboxChanged(group.id));
    return group;
  }

  /** GET /:slug/tienda/chat/grupos/:groupId — its members and messages. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('grupos/:groupId')
  async group(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Query('antes') before?: string,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    return this.messagingService.getCustomerGroup(user, groupId, before);
  }

  /** POST /:slug/tienda/chat/grupos/:groupId/mensajes — write in the group. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.send)
  @Post('grupos/:groupId/mensajes')
  async sendToGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Body() dto: CustomerMessageDto,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const message = await this.messagingService.sendCustomerGroupMessage(
      user,
      groupId,
      dto.clientMessageId,
      dto.content,
      dto.replyToMessageId,
    );
    this.publishQuietly(() => this.messagingGateway.publishMessageCreated(message));
    return {
      conversationId: message.conversationId,
      message: {
        id: message.id,
        clientMessageId: message.clientMessageId,
        content: message.content,
        createdAt: message.createdAt,
        mine: true,
      },
    };
  }

  /** POST /:slug/tienda/chat/grupos/:groupId/escribiendo — the others see «escribiendo…». */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.typing)
  @Post('grupos/:groupId/escribiendo')
  @HttpCode(204)
  async typingInGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
  ): Promise<void> {
    await this.assertStoreCustomer(user, businessSlug);
    const found = await this.messagingService.customerGroupTypingActor(user, groupId);
    if (found) {
      await this.messagingGateway.publishTyping(found.conversationId, found.context, found.nombre);
    }
  }

  /** POST /:slug/tienda/chat/grupos/:groupId/encuestas — any member posts a poll in the group. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.send)
  @Post('grupos/:groupId/encuestas')
  async createGroupPoll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Body() dto: CreatePollDto,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const { message, pollId } = await this.messagingService.createCustomerGroupPoll(
      user,
      groupId,
      dto,
    );
    this.publishQuietly(() => this.messagingGateway.publishMessageCreated(message));
    return { conversationId: message.conversationId, messageId: message.id, pollId };
  }

  /** PUT /:slug/tienda/chat/grupos/:groupId/encuestas/:pollId/voto — the member's vote. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.send)
  @Put('grupos/:groupId/encuestas/:pollId/voto')
  async voteInGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Param('pollId', ParseUUIDPipe) pollId: string,
    @Body() dto: PollVoteDto,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const changed = await this.messagingService.voteInCustomerGroup(
      user,
      groupId,
      pollId,
      dto.optionIds,
    );
    this.publishQuietly(() => this.messagingGateway.publishMessageChanged(changed));
    return { ok: true };
  }

  /** PUT /:slug/tienda/chat/grupos/:groupId/mensajes/:messageId/reaccion — react in the group. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.react)
  @Put('grupos/:groupId/mensajes/:messageId/reaccion')
  async reactInGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Body() dto: ReactionDto,
  ) {
    return this.groupReaction(user, businessSlug, groupId, messageId, dto.emoji);
  }

  /** DELETE …/grupos/:groupId/mensajes/:messageId/reaccion — take the reaction back. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.react)
  @Delete('grupos/:groupId/mensajes/:messageId/reaccion')
  async unreactInGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
  ) {
    return this.groupReaction(user, businessSlug, groupId, messageId, null);
  }

  private async groupReaction(
    user: AuthenticatedUser,
    businessSlug: string,
    groupId: string,
    messageId: string,
    emoji: string | null,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const changed = await this.messagingService.reactInCustomerGroup(
      user,
      groupId,
      messageId,
      emoji,
    );
    this.publishQuietly(() => this.messagingGateway.publishMessageReaction(changed));
    return { id: changed.id };
  }

  /** POST /:slug/tienda/chat/grupos/:groupId/adjuntos — a photo, video or file in the group. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.files)
  @Post('grupos/:groupId/adjuntos')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: CHAT_UPLOAD_MAX_BYTES } }))
  async sendFileToGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Body() dto: ChatFileDto,
    @UploadedFile() file: Express.Multer.File,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const message = await this.messagingService.sendCustomerGroupFile(
      user,
      groupId,
      dto.clientMessageId,
      file,
      dto.caption,
      { voice: dto.voz === '1', durationSec: dto.duracion ? Number(dto.duracion) : undefined },
    );
    this.publishQuietly(() => this.messagingGateway.publishMessageCreated(message));
    return {
      conversationId: message.conversationId,
      adjuntos: toMessageWire(message).adjuntos ?? [],
    };
  }

  /** POST /:slug/tienda/chat/grupos/:groupId/link — a new link (the old one stops working). */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.conversations)
  @Post('grupos/:groupId/link')
  async renewGroupLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    return this.messagingService.renewCustomerGroupLink(user, groupId);
  }

  /** POST /:slug/tienda/chat/grupos/:groupId/salir — leave a group someone else created. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.conversations)
  @Post('grupos/:groupId/salir')
  async leaveGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const result = await this.messagingService.leaveCustomerGroup(user, groupId);
    this.publishQuietly(() => this.messagingGateway.publishInboxChanged(groupId));
    return result;
  }

  /** DELETE /:slug/tienda/chat/grupos/:groupId — whoever created it deletes it. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.conversations)
  @Delete('grupos/:groupId')
  async deleteGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    return this.messagingService.deleteCustomerGroup(user, groupId);
  }

  /** E4 — the customer edits a message they wrote (text only, for 15 minutes). */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.send)
  @Patch('mensajes/:messageId')
  async edit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('messageId') messageId: string,
    @Body() dto: CustomerEditMessageDto,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const conversationId = await this.messagingService.customerConversationId(user);
    const message = await this.messagingService.editMessage(
      user,
      conversationId,
      messageId,
      dto.content,
    );
    this.publishQuietly(() =>
      this.messagingGateway.publishMessageUpdated({
        id: message.id,
        conversationId: message.conversationId,
        content: message.content,
        editedAt: message.editedAt,
      }),
    );
    this.previewLink(user, message.id);
    return { id: message.id, content: message.content, editado: true };
  }

  /**
   * E6b — the greeting and/or the away message, when due; they reach the open screens like any
   * message. Never fails the customer's own message.
   */
  private async autoReply(
    user: AuthenticatedUser,
    message: { id: string; conversationId: string; createdAt: Date },
  ) {
    const posted = await this.messagingService.autoRepliesAfter(user, message);
    for (const reply of posted) {
      this.publishQuietly(() => this.messagingGateway.publishMessageCreated(reply));
    }
  }

  /** E6b «+ Productos» — the customer sends a product of the store to ask about it. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.products)
  @Post('productos')
  async shareProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Body() dto: CustomerProductDto,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const message = await this.messagingService.sendCustomerProductCard(
      user,
      dto.clientMessageId,
      dto.productoId,
    );
    this.publishQuietly(() => this.messagingGateway.publishMessageCreated(message));
    await this.autoReply(user, message);
    return {
      conversationId: message.conversationId,
      adjuntos: toMessageWire(message).adjuntos ?? [],
    };
  }

  /** E5 — after answering: the link's preview, then the open screens reload the message. */
  private previewLink(user: AuthenticatedUser, messageId: string) {
    void this.messagingService.addLinkPreview(user, messageId).then((message) => {
      if (message) this.publishQuietly(() => this.messagingGateway.publishMessageChanged(message));
    });
  }

  /** Composer stage 2 — the polls the store posted in the customer's chat. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('encuestas')
  async polls(@CurrentUser() user: AuthenticatedUser, @Param('businessSlug') businessSlug: string) {
    await this.assertStoreCustomer(user, businessSlug);
    return this.messagingService.listPolls(user, null);
  }

  /** Composer stage 2 — the customer's vote (replaces the previous one). */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.send)
  @Put('encuestas/:pollId/voto')
  async vote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('pollId') pollId: string,
    @Body() dto: PollVoteDto,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const message = await this.messagingService.votePoll(user, pollId, dto.optionIds);
    this.publishQuietly(() => this.messagingGateway.publishMessageChanged(message));
    return { ok: true };
  }

  /** Composer stage 2 — the customer's messages waiting to go out. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('programados')
  async scheduled(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    return this.messagingService.listScheduled(user, null);
  }

  /** Composer stage 2 — write now, the chat sends it at `sendAt`. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.send)
  @Post('programados')
  async schedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Body() dto: ScheduleMessageDto,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    return this.messagingService.scheduleMessage(user, null, dto.content, new Date(dto.sendAt));
  }

  /** Composer stage 2 — cancel one before it goes out. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.send)
  @Delete('programados/:scheduledId')
  async cancelScheduled(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('scheduledId') scheduledId: string,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    return this.messagingService.cancelScheduled(user, scheduledId);
  }

  /** E4 — «Eliminar para todos» (their own message, for 2 days). */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.send)
  @Delete('mensajes/:messageId')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('messageId') messageId: string,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const conversationId = await this.messagingService.customerConversationId(user);
    const message = await this.messagingService.deleteMessage(user, conversationId, messageId);
    this.publishQuietly(() =>
      this.messagingGateway.publishMessageDeleted({
        id: message.id,
        conversationId: message.conversationId,
        deletedAt: message.deletedAt,
      }),
    );
    return { id: message.id, eliminado: true };
  }

  /** E4 — reacts to a message of the chat (another emoji replaces the previous one). */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.react)
  @Put('mensajes/:messageId/reaccion')
  async react(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('messageId') messageId: string,
    @Body() dto: ReactionDto,
  ) {
    return this.reaction(user, businessSlug, messageId, dto.emoji);
  }

  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.react)
  @Delete('mensajes/:messageId/reaccion')
  async unreact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('messageId') messageId: string,
  ) {
    return this.reaction(user, businessSlug, messageId, null);
  }

  private async reaction(
    user: AuthenticatedUser,
    businessSlug: string,
    messageId: string,
    emoji: string | null,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const conversationId = await this.messagingService.customerConversationId(user);
    const changed = await this.messagingService.reactToMessage(
      user,
      conversationId,
      messageId,
      emoji,
    );
    this.publishQuietly(() => this.messagingGateway.publishMessageReaction(changed));
    return { id: changed.id };
  }

  /** Realtime is best-effort: the change is committed; HTTP stays the recovery path. */
  private publishQuietly(publish: () => void) {
    try {
      publish();
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'messaging.realtime.publish_failed',
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  /**
   * E1 — the customer is writing: the store's screens show «escribiendo…». Without a
   * conversation yet there is nobody to tell.
   */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.typing)
  @Post('escribiendo')
  @HttpCode(204)
  async typing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
  ): Promise<void> {
    await this.assertStoreCustomer(user, businessSlug);
    const found = await this.messagingService.customerTypingActor(user);
    if (found) await this.messagingGateway.publishTyping(found.conversationId, found.context);
  }

  /** OR-B4-037 — the customer sends a photo or PDF (opens the chat if needed); E5: video, voice. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @RateLimit(LIMITS.files)
  @Post('adjuntos')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: CHAT_UPLOAD_MAX_BYTES } }))
  async sendFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Body() dto: ChatFileDto,
    @UploadedFile() file: Express.Multer.File,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    const message = await this.messagingService.sendAttachment(
      user,
      null,
      dto.clientMessageId,
      file,
      dto.caption,
      { voice: dto.voz === '1', durationSec: dto.duracion ? Number(dto.duracion) : undefined },
    );
    try {
      this.messagingGateway.publishMessageCreated(message);
    } catch {
      // Realtime is best-effort; HTTP stays the recovery path.
    }
    await this.autoReply(user, message);
    return {
      conversationId: message.conversationId,
      adjuntos: toMessageWire(message).adjuntos ?? [],
    };
  }

  /** OR-B4-037 — a photo or PDF of the customer's own conversation. */
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('adjuntos/:attachmentId')
  async file(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('attachmentId') attachmentId: string,
    @Res() res: Response,
    // Owner 2026-12-25: the photo of a product of an order card.
    @Query('producto') productoId?: string,
  ) {
    await this.assertStoreCustomer(user, businessSlug);
    sendChatFile(
      res,
      await this.messagingService.getAttachmentFile(user, attachmentId, productoId),
    );
  }
}
