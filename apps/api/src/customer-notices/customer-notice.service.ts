import { Injectable, Logger } from '@nestjs/common';
import {
  MembershipStatus,
  MessagingAssociationType,
  MessagingConversationType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ORDER_CARD_MIME } from '../messaging/message-serializer';
import { blockersIn } from '../store-blocks/blocks';

/** OR-B4-053 — the order a notice shows as a card in the chat (the card reads it live). */
export type NoticeCard = { pedidoId: string; numero: number | null };

/** Two notices to the same customer at once: PostgreSQL lets one in and the other tries again. */
const MAX_ATTEMPTS = 5;
const RETRY_MS = 50;

/** PostgreSQL undid this one because another was writing in the same conversation. */
const lostTheRace = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  (error.code === 'P2034' || error.code === 'P2002');

/**
 * A notice from the Business in the customer's conversation (the one the store chat shows):
 * returns (OR-B4-035 rule 12) and orders (OR-B4-037). Without a conversation, one is opened
 * DIRECT with the Owner, as the store chat does (OR-B4-031). The message is authored by a
 * staff participant of the conversation (its admin, else the Owner).
 *
 * In V1 the messaging Business is the Empresa and the messaging Customer is the Cliente.
 */
@Injectable()
export class CustomerNoticeService {
  private readonly logger = new Logger(CustomerNoticeService.name);

  /** Set by the messaging gateway: updates the open screens and alerts whoever is away. */
  private posted?: (notice: { conversationId: string; messageId: string }) => void;

  constructor(private readonly prisma: PrismaService) {}

  onPosted(listener: (notice: { conversationId: string; messageId: string }) => void): void {
    this.posted = listener;
  }

  /**
   * Posts `text` in the customer's conversation. `key` makes it idempotent (one message per
   * key); best effort: a failure is logged and never undoes what triggered it. The notices of an
   * order reach everybody; `unlessBlocked` is for what the store starts (OR-B4-065).
   */
  async notify(
    companyId: string,
    customerId: string,
    key: string,
    text: string,
    card?: NoticeCard,
    { unlessBlocked = false }: { unlessBlocked?: boolean } = {},
  ) {
    try {
      const notice = await this.postRetrying(() =>
        this.post(companyId, customerId, key, text, card, unlessBlocked),
      );
      if (notice) this.posted?.(notice);
    } catch (error) {
      this.logger.warn(`No se pudo avisar al cliente (${key}): ${(error as Error).message}`);
    }
  }

  /** The order's cancellation and its refund can be told at the same moment: neither is lost. */
  private async postRetrying<T>(post: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await post(); // NOSONAR: one attempt after another
      } catch (error) {
        if (!lostTheRace(error) || attempt === MAX_ATTEMPTS) throw error;
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS * attempt));
      }
    }
  }

  private async post(
    businessId: string,
    customerId: string,
    clientMessageId: string,
    text: string,
    card: NoticeCard | undefined,
    unlessBlocked: boolean,
  ): Promise<{ conversationId: string; messageId: string } | null> {
    return this.prisma.$transaction(
      async (tx) => {
        const conversationId =
          (await this.findConversation(tx, businessId, customerId)) ??
          (await this.openConversation(tx, businessId, customerId));
        if (!conversationId) return null;

        const exists = await tx.message.findFirst({
          where: { conversationId, businessId, clientMessageId, authorCustomerId: null },
          select: { id: true },
        });
        if (exists) return null;

        const author = await this.author(tx, businessId, conversationId);
        if (!author) return null;
        const last = await tx.message.findFirst({
          where: { conversationId, businessId },
          orderBy: { sequence: 'desc' },
          select: { sequence: true },
        });
        const message = await tx.message.create({
          data: {
            conversationId,
            businessId,
            authorUserId: author,
            sequence: (last?.sequence ?? BigInt(0)) + BigInt(1),
            clientMessageId,
            // Paquete 1 S3: its own kind; the chat shows it as a notice, never as a person's.
            type: 'SYSTEM',
            content: text,
            ...(unlessBlocked
              ? { retenidoPara: await blockersIn(tx, { conversationId, businessId }) }
              : {}),
          },
        });
        if (card) {
          await tx.attachment.create({
            data: {
              businessId,
              messageId: message.id,
              storageKey: `pedido:${card.pedidoId}`,
              filename: card.numero ? `Pedido N° ${card.numero}` : 'Pedido',
              mimeType: ORDER_CARD_MIME,
              sizeBytes: BigInt(0),
              metadata: { pedidoId: card.pedidoId, numero: card.numero },
            },
          });
        }
        await tx.conversation.update({
          where: { id: conversationId },
          data: { updatedAt: new Date() },
        });
        return { conversationId, messageId: message.id };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  private async findConversation(
    tx: Prisma.TransactionClient,
    businessId: string,
    customerId: string,
  ) {
    const conversation = await tx.conversation.findFirst({
      where: {
        businessId,
        deletedAt: null,
        ConversationParticipant: {
          some: { businessId, customerId, leftAt: null, removedAt: null },
        },
      },
      orderBy: { updatedAt: 'desc' },
      select: { id: true },
    });
    return conversation?.id ?? null;
  }

  private async owner(tx: Prisma.TransactionClient, businessId: string) {
    const owner = await tx.membership.findFirst({
      where: { businessId, role: 'OWNER', status: MembershipStatus.ACTIVE },
      orderBy: { createdAt: 'asc' },
      select: { userId: true },
    });
    return owner?.userId ?? null;
  }

  private async openConversation(
    tx: Prisma.TransactionClient,
    businessId: string,
    customerId: string,
  ) {
    const ownerId = await this.owner(tx, businessId);
    if (!ownerId) return null;
    const conversation = await tx.conversation.create({
      data: { businessId, type: MessagingConversationType.DIRECT },
    });
    await tx.conversationParticipant.createMany({
      data: [
        {
          conversationId: conversation.id,
          businessId,
          userId: ownerId,
          isAdmin: true,
        },
        { conversationId: conversation.id, businessId, customerId },
      ],
    });
    await tx.conversationAssociation.create({
      data: {
        conversationId: conversation.id,
        businessId,
        entityType: MessagingAssociationType.CUSTOMER,
        entityId: customerId,
        reason: 'Aviso del negocio',
      },
    });
    return conversation.id;
  }

  /** A staff participant who can sign the notice: the conversation's admin, else the Owner. */
  private async author(tx: Prisma.TransactionClient, businessId: string, conversationId: string) {
    const staff = await tx.conversationParticipant.findFirst({
      where: {
        conversationId,
        businessId,
        userId: { not: null },
        leftAt: null,
        removedAt: null,
      },
      orderBy: [{ isAdmin: 'desc' }, { joinedAt: 'asc' }],
      select: { userId: true },
    });
    return staff?.userId ?? (await this.owner(tx, businessId));
  }
}
