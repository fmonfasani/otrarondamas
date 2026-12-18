import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toMessageWire } from './message-serializer';

export const CREATOR_CHAT_PAGE = 50;

type Participation = { id: string; businessId: string; joinedAt: Date; conversationId: string };

/**
 * SSD-CRE-001 §7 (D-CRE-03 B) — the creator's side of the chats businesses opened with them
 * («Contactar»). The creator is a person of the Red, not a member nor a customer of any business,
 * so every action starts by proving they are an active participant (`externalUserId`) of that
 * conversation; the business comes from that row, never from the request. Runs with the system
 * client (the chats live in each business's partition; the creator crosses businesses) and is in
 * system-client-allowlist.json. The team's and customers' chat (MessagingService) is not touched.
 * A creator sees only messages from when they joined, like any participant.
 */
@Injectable()
export class CreatorChatService {
  constructor(private readonly prisma: PrismaService) {}

  /** The creator's active place in a conversation, or 404 (also for someone else's chat). */
  private async participation(userId: string, conversationId: string): Promise<Participation> {
    const row = await this.prisma.conversationParticipant.findFirst({
      where: {
        conversationId,
        externalUserId: userId,
        leftAt: null,
        removedAt: null,
        Conversation: { deletedAt: null },
      },
      select: { id: true, businessId: true, joinedAt: true, conversationId: true },
    });
    if (!row) throw new NotFoundException('Conversación no encontrada');
    return row;
  }

  /** The inbox: one row per business that wrote, newest first, with unread counts. */
  async list(userId: string) {
    const rows = await this.prisma.conversationParticipant.findMany({
      where: {
        externalUserId: userId,
        leftAt: null,
        removedAt: null,
        Conversation: { deletedAt: null },
      },
      select: {
        id: true,
        joinedAt: true,
        conversationId: true,
        businessId: true,
        Conversation: {
          select: { updatedAt: true, Empresa: { select: { nombre: true, slug: true } } },
        },
      },
    });
    const unread = await this.unread(userId);
    const chats = await Promise.all(
      rows.map(async (p) => {
        const last = await this.prisma.message.findFirst({
          where: {
            conversationId: p.conversationId,
            businessId: p.businessId,
            deletedAt: null,
            createdAt: { gte: p.joinedAt },
          },
          orderBy: { sequence: 'desc' },
          select: { type: true, content: true, createdAt: true, authorExternalUserId: true },
        });
        return {
          id: p.conversationId,
          negocio: { nombre: p.Conversation.Empresa.nombre, slug: p.Conversation.Empresa.slug },
          ultimoMensaje: last && {
            tipo: last.type,
            texto: last.content,
            fecha: last.createdAt.toISOString(),
            mio: last.authorExternalUserId === userId,
          },
          sinLeer: unread.get(p.conversationId) ?? 0,
          actualizado: (last?.createdAt ?? p.Conversation.updatedAt).toISOString(),
        };
      }),
    );
    return chats.sort((a, b) => b.actualizado.localeCompare(a.actualizado));
  }

  /** Messages from others the creator has not read, per conversation. */
  private async unread(userId: string): Promise<Map<string, number>> {
    const rows = await this.prisma.$queryRaw<Array<{ conversationId: string; unread: number }>>`
      SELECT p."conversationId", count(m.id)::int AS unread
      FROM "ConversationParticipant" p
      JOIN "Conversation" c ON c.id = p."conversationId" AND c."businessId" = p."businessId" AND c."deletedAt" IS NULL
      LEFT JOIN "ConversationReadState" s ON s."participantId" = p.id AND s."businessId" = p."businessId"
      JOIN "Message" m ON m."conversationId" = p."conversationId" AND m."businessId" = p."businessId"
      WHERE p."externalUserId" = ${userId}
        AND p."leftAt" IS NULL AND p."removedAt" IS NULL
        AND m."deletedAt" IS NULL AND m."createdAt" >= p."joinedAt"
        AND m."createdAt" > COALESCE(s."lastReadAt", '-infinity'::timestamp)
        AND m."authorExternalUserId" IS DISTINCT FROM ${userId}
      GROUP BY p."conversationId"`;
    return new Map(rows.map((r) => [r.conversationId, Number(r.unread)]));
  }

  /** A page of messages (oldest first); `before` (a sequence) loads older ones. */
  async messages(userId: string, conversationId: string, before?: string) {
    const p = await this.participation(userId, conversationId);
    let beforeSequence: bigint | undefined;
    if (before !== undefined) {
      if (!/^\d{1,18}$/.test(before)) throw new BadRequestException('Posición inválida');
      beforeSequence = BigInt(before);
    }
    const [negocio, rows] = await Promise.all([
      this.prisma.empresa.findUnique({
        where: { id: p.businessId },
        select: { nombre: true, slug: true },
      }),
      this.prisma.message.findMany({
        where: {
          conversationId,
          businessId: p.businessId,
          deletedAt: null,
          createdAt: { gte: p.joinedAt },
          ...(beforeSequence === undefined ? {} : { sequence: { lt: beforeSequence } }),
        },
        orderBy: { sequence: 'desc' },
        take: CREATOR_CHAT_PAGE,
      }),
    ]);
    return {
      negocio,
      hayMas: rows.length === CREATOR_CHAT_PAGE,
      mensajes: rows.reverse().map((m) => {
        const wire = toMessageWire(m);
        // The team's member ids stay inside the business: the creator sees «the business».
        return {
          ...wire,
          authorUserId: null,
          authorCustomerId: null,
          mio: m.authorExternalUserId === userId,
          autor: m.authorExternalUserId === userId ? 'YO' : 'NEGOCIO',
        };
      }),
    };
  }

  /**
   * Sends a text. `clientMessageId` is the retry key (C-MSG-002): the same send answers the same
   * message; the same key with other content is a client bug (409). Returns the persisted row
   * for the realtime event.
   */
  async send(
    userId: string,
    conversationId: string,
    clientMessageId: string,
    content: string,
    replyToMessageId?: string,
  ) {
    const p = await this.participation(userId, conversationId);
    const text = content.trim();
    if (!text) throw new BadRequestException('Escribí un mensaje.');
    const findMine = (db: Prisma.TransactionClient) =>
      db.message.findFirst({
        where: {
          conversationId,
          businessId: p.businessId,
          clientMessageId,
          authorExternalUserId: userId,
        },
      });
    const sameOrConflict = <T extends { content: string | null; replyToMessageId: string | null }>(
      found: T,
    ) => {
      if (found.content !== text || (found.replyToMessageId ?? undefined) !== replyToMessageId) {
        throw new ConflictException('El clientMessageId ya fue usado con otro contenido');
      }
      return found;
    };
    return this.prisma.$transaction(
      async (tx) => {
        if (replyToMessageId) {
          const parent = await tx.message.findFirst({
            where: {
              id: replyToMessageId,
              conversationId,
              businessId: p.businessId,
              deletedAt: null,
              createdAt: { gte: p.joinedAt },
            },
            select: { id: true },
          });
          if (!parent) throw new NotFoundException('Mensaje de respuesta no encontrado');
        }
        const existing = await findMine(tx);
        if (existing) return sameOrConflict(existing);
        const last = await tx.message.findFirst({
          where: { conversationId, businessId: p.businessId },
          orderBy: { sequence: 'desc' },
          select: { sequence: true },
        });
        try {
          return await tx.message.create({
            data: {
              conversationId,
              businessId: p.businessId,
              authorExternalUserId: userId,
              sequence: (last?.sequence ?? 0n) + 1n,
              clientMessageId,
              type: 'TEXT',
              content: text,
              replyToMessageId,
            },
          });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            const target = (error.meta as { target?: string[] } | undefined)?.target ?? [];
            if (target.includes('sequence')) {
              throw new ConflictException('Otro mensaje tomó esa posición; reintentá el envío');
            }
            const concurrent = await findMine(tx);
            if (concurrent) return sameOrConflict(concurrent);
          }
          throw error;
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  /** E2 — the creator read everything up to the newest message (moves «leído» and «entregado»). */
  async markRead(userId: string, conversationId: string) {
    const p = await this.participation(userId, conversationId);
    const last = await this.prisma.message.findFirst({
      where: { conversationId, businessId: p.businessId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (!last) return { leido: false };
    const moved = await this.prisma.$executeRaw`
      INSERT INTO "ConversationReadState" (id, "participantId", "businessId", "lastDeliveredAt", "lastReadAt", "updatedAt")
      VALUES (gen_random_uuid()::text, ${p.id}, ${p.businessId}, ${last.createdAt}, ${last.createdAt}, now())
      ON CONFLICT ("participantId", "businessId") DO UPDATE
        SET "lastReadAt" = EXCLUDED."lastReadAt",
            "lastDeliveredAt" = GREATEST("ConversationReadState"."lastDeliveredAt", EXCLUDED."lastDeliveredAt"),
            "updatedAt" = now()
        WHERE "ConversationReadState"."lastReadAt" IS NULL
           OR "ConversationReadState"."lastReadAt" < EXCLUDED."lastReadAt"`;
    return { leido: moved > 0, conversationId };
  }
}
