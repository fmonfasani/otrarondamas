import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { cleanFileName, isServableChatFile, sniffChatFile } from './chat-files';
import { toMessageWire } from './message-serializer';
import {
  groupReactions,
  isReactionEmoji,
  pollView,
  tooBigMessage,
  voiceSeconds,
} from './messaging.service';
import { CREATOR_CANNOT_WRITE } from '../moderation/suspension';
import { assertNotSilenced, creatorSilenced } from '../store-blocks/blocked-people';
import { YOU_BLOCKED_THIS_STORE, personBlocks, shownTo } from '../store-blocks/blocks';

export const CREATOR_CHAT_PAGE = 50;
/** Pinned chats on top of the creator's list, like the team's inbox. */
export const CREATOR_MAX_PINNED = 3;

export type CreatorPreferences = {
  fijado?: boolean;
  archivado?: boolean;
  /** ISO date until which the chat is silent; null speaks again. */
  silenciadoHasta?: string | null;
};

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
          select: {
            updatedAt: true,
            nombre: true,
            Empresa: { select: { nombre: true, slug: true } },
          },
        },
      },
    });
    const prefs = new Map(
      (
        await this.prisma.conversationPreference.findMany({
          where: { externalUserId: userId },
          select: { conversationId: true, pinnedAt: true, archivedAt: true, mutedUntil: true },
        })
      ).map((pref) => [pref.conversationId, pref]),
    );
    const now = Date.now();
    const unread = await this.unread(userId);
    const blocked = new Set(
      (
        await this.prisma.tiendaBloqueada.findMany({
          where: { Comprador: { userId } },
          select: { comercioId: true },
        })
      ).map((row) => row.comercioId),
    );
    const chats = await Promise.all(
      rows.map(async (p) => {
        const last = await this.prisma.message.findFirst({
          where: {
            conversationId: p.conversationId,
            businessId: p.businessId,
            deletedAt: null,
            createdAt: { gte: p.joinedAt },
            ...shownTo(userId),
          },
          orderBy: { sequence: 'desc' },
          select: { type: true, content: true, createdAt: true, authorExternalUserId: true },
        });
        return {
          id: p.conversationId,
          negocio: { nombre: p.Conversation.Empresa.nombre, slug: p.Conversation.Empresa.slug },
          /** SSD-COL-001: the campaign this chat is about; null in the general one. */
          campana: p.Conversation.nombre,
          ultimoMensaje: last && {
            tipo: last.type,
            texto: last.content,
            fecha: last.createdAt.toISOString(),
            mio: last.authorExternalUserId === userId,
          },
          sinLeer: unread.get(p.conversationId) ?? 0,
          bloqueada: blocked.has(p.businessId),
          actualizado: (last?.createdAt ?? p.Conversation.updatedAt).toISOString(),
          fijado: !!prefs.get(p.conversationId)?.pinnedAt,
          archivado: !!prefs.get(p.conversationId)?.archivedAt,
          silenciadoHasta: (() => {
            const until = prefs.get(p.conversationId)?.mutedUntil;
            return until && until.getTime() > now ? until.toISOString() : null;
          })(),
        };
      }),
    );
    // Pinned first, then the newest conversation.
    return chats.sort(
      (a, b) => Number(b.fijado) - Number(a.fijado) || b.actualizado.localeCompare(a.actualizado),
    );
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
        AND NOT ${userId} = ANY(m."retenidoPara")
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
    const [negocio, chat, bloqueada, sinEscribir, rows] = await Promise.all([
      this.prisma.empresa.findUnique({
        where: { id: p.businessId },
        select: { nombre: true, slug: true },
      }),
      this.prisma.conversation.findUnique({
        where: { id: conversationId },
        select: { nombre: true },
      }),
      personBlocks(this.prisma, p.businessId, userId),
      creatorSilenced(this.prisma, p.businessId, userId),
      this.prisma.message.findMany({
        where: {
          conversationId,
          businessId: p.businessId,
          deletedAt: null,
          createdAt: { gte: p.joinedAt },
          ...(beforeSequence === undefined ? {} : { sequence: { lt: beforeSequence } }),
          ...shownTo(userId),
        },
        orderBy: { sequence: 'desc' },
        take: CREATOR_CHAT_PAGE,
        include: {
          Attachment: { where: { deletedAt: null } },
          MessageStar: { where: { externalUserId: userId }, select: { id: true } },
          Reaction: {
            select: { emoji: true, userId: true, customerId: true, externalUserId: true },
          },
        },
      }),
    ]);
    return {
      negocio,
      campana: chat?.nombre ?? null,
      bloqueada,
      // OR-B4-067: why they cannot write here, or null.
      sinEscribir,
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
          destacado: m.MessageStar.length > 0,
          // Counts and «mine» only: who else reacted stays inside the business.
          reacciones: groupReactions(m.Reaction, {
            userId: null,
            customerId: null,
            externalUserId: userId,
          }).map(({ emoji, cantidad, mia }) => ({ emoji, cantidad, mia })),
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
    // OR-B4-065: a creator Wapsell suspended reads their chats, and does not write.
    const suspended = await this.prisma.networkProfile.count({
      where: { userId, estado: 'SUSPENDIDO' },
    });
    if (suspended) throw new ForbiddenException(CREATOR_CANNOT_WRITE);
    // OR-B4-065: nor to a business they blocked, which could not answer them.
    if (await personBlocks(this.prisma, p.businessId, userId))
      throw new ConflictException(YOU_BLOCKED_THIS_STORE);
    assertNotSilenced(await creatorSilenced(this.prisma, p.businessId, userId));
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
              ...shownTo(userId),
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
      where: { conversationId, businessId: p.businessId, deletedAt: null, ...shownTo(userId) },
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

  /** A message of this conversation the creator may see (from when they joined, not deleted). */
  private async visibleMessage(p: Participation, userId: string, messageId: string) {
    const message = await this.prisma.message.findFirst({
      where: {
        id: messageId,
        conversationId: p.conversationId,
        businessId: p.businessId,
        deletedAt: null,
        createdAt: { gte: p.joinedAt },
        ...shownTo(userId),
      },
      select: { id: true, type: true },
    });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    return message;
  }

  /** E4 — ⭐ a message (or un-star it). Personal: only the creator sees their stars. */
  async setStar(userId: string, conversationId: string, messageId: string, on: boolean) {
    const p = await this.participation(userId, conversationId);
    if (!on) {
      await this.prisma.messageStar.deleteMany({
        where: { messageId, externalUserId: userId, businessId: p.businessId },
      });
      return { destacado: false };
    }
    await this.visibleMessage(p, userId, messageId);
    await this.prisma.messageStar.upsert({
      where: { messageId_externalUserId: { messageId, externalUserId: userId } },
      create: { messageId, externalUserId: userId, businessId: p.businessId },
      update: {},
    });
    return { destacado: true };
  }

  /** The creator's starred messages, newest star first, from chats they still take part in. */
  async listStarred(userId: string) {
    const stars = await this.prisma.messageStar.findMany({
      where: {
        externalUserId: userId,
        Message: { deletedAt: null, Conversation: { deletedAt: null }, ...shownTo(userId) },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { Message: { include: { Attachment: { where: { deletedAt: null } } } } },
    });
    const joined = new Map(
      (
        await this.prisma.conversationParticipant.findMany({
          where: { externalUserId: userId, leftAt: null, removedAt: null },
          select: { conversationId: true, joinedAt: true },
        })
      ).map((r) => [r.conversationId, r.joinedAt]),
    );
    return stars
      .filter((star) => {
        const at = joined.get(star.Message.conversationId);
        return at !== undefined && star.Message.createdAt >= at;
      })
      .map((star) => ({
        ...toMessageWire(star.Message),
        authorUserId: null,
        authorCustomerId: null,
        mio: star.Message.authorExternalUserId === userId,
        destacadoEl: star.createdAt,
      }));
  }

  /** Pin (at most 3), archive or mute one chat, for the creator only. */
  async setPreferences(userId: string, conversationId: string, prefs: CreatorPreferences) {
    const p = await this.participation(userId, conversationId);
    const data: Prisma.ConversationPreferenceUncheckedUpdateInput = {};
    const now = new Date();
    if (prefs.fijado !== undefined) {
      if (prefs.fijado) {
        const others = await this.prisma.conversationPreference.count({
          where: {
            externalUserId: userId,
            pinnedAt: { not: null },
            conversationId: { not: conversationId },
            Conversation: { deletedAt: null },
          },
        });
        if (others >= CREATOR_MAX_PINNED)
          throw new BadRequestException(`Podés fijar hasta ${CREATOR_MAX_PINNED} chats.`);
      }
      data.pinnedAt = prefs.fijado ? now : null;
    }
    if (prefs.archivado !== undefined) data.archivedAt = prefs.archivado ? now : null;
    if (prefs.silenciadoHasta !== undefined) {
      if (prefs.silenciadoHasta === null) data.mutedUntil = null;
      else {
        const until = new Date(prefs.silenciadoHasta);
        if (Number.isNaN(until.getTime()) || until.getTime() <= now.getTime())
          throw new BadRequestException('Elegí un momento más adelante.');
        data.mutedUntil = until;
      }
    }
    const where = { conversationId, externalUserId: userId, businessId: p.businessId };
    const existing = await this.prisma.conversationPreference.findFirst({
      where,
      select: { id: true },
    });
    if (existing) await this.prisma.conversationPreference.updateMany({ where, data });
    else {
      try {
        await this.prisma.conversationPreference.create({
          data: { ...where, ...(data as Prisma.ConversationPreferenceUncheckedCreateInput) },
        });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'))
          throw error;
        await this.prisma.conversationPreference.updateMany({ where, data });
      }
    }
    const saved = await this.prisma.conversationPreference.findFirstOrThrow({
      where,
      select: { pinnedAt: true, archivedAt: true, mutedUntil: true },
    });
    return {
      fijado: !!saved.pinnedAt,
      archivado: !!saved.archivedAt,
      silenciadoHasta:
        saved.mutedUntil && saved.mutedUntil > now ? saved.mutedUntil.toISOString() : null,
    };
  }

  /** Composer stage 2 — the polls of the chat (counts, never who voted). */
  async polls(userId: string, conversationId: string) {
    const p = await this.participation(userId, conversationId);
    const polls = await this.prisma.poll.findMany({
      where: {
        conversationId,
        businessId: p.businessId,
        Message: { deletedAt: null, createdAt: { gte: p.joinedAt }, ...shownTo(userId) },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        messageId: true,
        question: true,
        multiple: true,
        Options: { orderBy: { position: 'asc' }, select: { id: true, text: true } },
        Votes: {
          select: {
            optionId: true,
            voterUserId: true,
            voterCustomerId: true,
            voterExternalUserId: true,
          },
        },
      },
    });
    return polls.map((poll) =>
      pollView(poll, { userId: null, customerId: null, externalUserId: userId }),
    );
  }

  /** The creator's choice in a poll (replaces the previous one; none takes the vote back). */
  async vote(userId: string, conversationId: string, pollId: string, optionIds: string[]) {
    const p = await this.participation(userId, conversationId);
    assertNotSilenced(await creatorSilenced(this.prisma, p.businessId, userId));
    const chosen = [...new Set(optionIds)];
    return this.prisma.$transaction(async (tx) => {
      const poll = await tx.poll.findFirst({
        where: {
          id: pollId,
          conversationId,
          businessId: p.businessId,
          Message: { deletedAt: null, createdAt: { gte: p.joinedAt }, ...shownTo(userId) },
        },
        select: { id: true, messageId: true, multiple: true, Options: { select: { id: true } } },
      });
      if (!poll) throw new NotFoundException('Encuesta no encontrada');
      const valid = new Set(poll.Options.map((o) => o.id));
      if (chosen.some((id) => !valid.has(id))) throw new BadRequestException('Opción inválida');
      if (!poll.multiple && chosen.length > 1)
        throw new BadRequestException('En esta encuesta se elige una sola opción.');
      await tx.pollVote.deleteMany({
        where: { pollId: poll.id, businessId: p.businessId, voterExternalUserId: userId },
      });
      if (chosen.length)
        await tx.pollVote.createMany({
          data: chosen.map((optionId) => ({
            businessId: p.businessId,
            pollId: poll.id,
            optionId,
            voterExternalUserId: userId,
          })),
        });
      return { id: poll.messageId, conversationId };
    });
  }

  private storageDir() {
    const dir = process.env.MESSAGING_STORAGE_DIR;
    if (!dir)
      throw new ServiceUnavailableException(
        'Los archivos en el chat todavía no están habilitados.',
      );
    return dir;
  }

  /**
   * OR-B4-037 / E5 — a photo, video, voice note or document, checked by its content (same rules
   * and limits as the team's and the customer's), stored outside any web root in the business's
   * folder. Idempotent by clientMessageId.
   */
  async sendAttachment(
    userId: string,
    conversationId: string,
    clientMessageId: string,
    file: { buffer: Buffer; originalname: string; size: number } | undefined,
    caption?: string,
    options: { voice?: boolean; durationSec?: number } = {},
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('Elegí un archivo.');
    const kind = sniffChatFile(file.buffer, { voice: options.voice, name: file.originalname });
    if (!kind) {
      throw new BadRequestException(
        options.voice
          ? 'No pudimos leer la nota de voz. Probá grabarla de nuevo.'
          : 'Solo se pueden mandar fotos (JPG, PNG, WebP), videos (MP4, MOV, WebM), PDF, Word, Excel, texto o CSV.',
      );
    }
    if (file.size > kind.maxBytes) throw new BadRequestException(tooBigMessage(kind));
    const dir = this.storageDir();
    const p = await this.participation(userId, conversationId);
    const filename =
      kind.type === 'VOICE'
        ? `nota-de-voz.${kind.ext}`
        : cleanFileName(file.originalname || 'archivo', kind.ext);
    const message = await this.send(
      userId,
      conversationId,
      clientMessageId,
      caption?.trim() || filename,
    );
    const existing = await this.prisma.attachment.findFirst({ where: { messageId: message.id } });
    if (!existing) {
      const storageKey = `${p.businessId}/${randomUUID()}.${kind.ext}`;
      await fs.mkdir(path.join(dir, p.businessId), { recursive: true });
      await fs.writeFile(path.join(dir, storageKey), file.buffer);
      await this.prisma.$transaction(async (tx) => {
        await tx.message.update({ where: { id: message.id }, data: { type: kind.type } });
        await tx.attachment.create({
          data: {
            businessId: p.businessId,
            messageId: message.id,
            storageKey,
            filename,
            mimeType: kind.mimeType,
            sizeBytes: BigInt(file.size),
            ...(kind.type === 'VOICE' ? { durationSec: voiceSeconds(options.durationSec) } : {}),
          },
        });
      });
    }
    return this.prisma.message.findUniqueOrThrow({
      where: { id: message.id },
      include: { Attachment: true },
    });
  }

  /** The file behind an attachment of the creator's chat (from when they joined). */
  async attachmentFile(userId: string, conversationId: string, attachmentId: string) {
    const p = await this.participation(userId, conversationId);
    const attachment = await this.prisma.attachment.findFirst({
      where: {
        id: attachmentId,
        businessId: p.businessId,
        deletedAt: null,
        Message: {
          conversationId,
          businessId: p.businessId,
          deletedAt: null,
          createdAt: { gte: p.joinedAt },
          ...shownTo(userId),
        },
      },
    });
    // Order and product cards and link previews are data, not files: not served here.
    if (!attachment || !isServableChatFile(attachment.mimeType))
      throw new NotFoundException('Archivo no encontrado');
    return {
      path: path.resolve(this.storageDir(), attachment.storageKey),
      filename: attachment.filename,
      mimeType: attachment.mimeType,
    };
  }

  /**
   * E4 — reacts to a message (or takes the reaction back with null): one per person and message,
   * another emoji replaces it; never on a system notice.
   */
  async react(userId: string, conversationId: string, messageId: string, emoji: string | null) {
    const p = await this.participation(userId, conversationId);
    const message = await this.visibleMessage(p, userId, messageId);
    if (message.type === 'SYSTEM')
      throw new ForbiddenException('Los avisos automáticos no llevan reacciones');
    if (emoji === null) {
      await this.prisma.reaction.deleteMany({
        where: { messageId, businessId: p.businessId, externalUserId: userId },
      });
    } else {
      if (!isReactionEmoji(emoji)) throw new BadRequestException('Elegí un emoji');
      assertNotSilenced(await creatorSilenced(this.prisma, p.businessId, userId));
      await this.prisma.reaction.upsert({
        where: { messageId_externalUserId: { messageId, externalUserId: userId } },
        create: { messageId, businessId: p.businessId, emoji, externalUserId: userId },
        update: { emoji, createdAt: new Date() },
      });
    }
    return { id: messageId, conversationId };
  }
}
