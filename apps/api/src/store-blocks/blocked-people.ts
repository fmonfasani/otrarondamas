import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * OR-B4-067 — who cannot write to a business: the customers and creators its team blocked, and the
 * people Wapsell suspended from every chat. They read their chats, their orders go on and the
 * notices of those orders still arrive. Nobody is told: they see it when they open the chat.
 */
type Db = Prisma.TransactionClient | PrismaClient;

/** To a customer a business blocked: true, and without saying who decided it. */
export const CHAT_CLOSED = 'Por ahora no podés escribir en este chat. Tus pedidos siguen igual.';
/** To a creator a business blocked. */
export const CREATOR_CHAT_CLOSED = 'Por ahora no podés escribir en este chat.';
/** To someone Wapsell suspended, who read why by email. */
export const PERSON_CANNOT_WRITE =
  'Wapsell suspendió tu cuenta para escribir en los chats. Tus compras y tus pedidos siguen igual.';
/** To the team, when it writes to someone it blocked. */
export const YOU_BLOCKED_THIS_PERSON =
  'Bloqueaste a esta persona. Desbloqueala si querés escribirle.';

/** Why a customer cannot write to this business, or null. */
export async function customerSilenced(db: Db, businessId: string, customerId: string) {
  const customer = await db.cliente.findFirst({
    where: { id: customerId, businessId },
    select: {
      suspendidoAt: true,
      Comprador: { select: { suspendidoAt: true } },
      PersonaBloqueada: { select: { id: true }, take: 1 },
    },
  });
  if (customer?.suspendidoAt || customer?.Comprador?.suspendidoAt) return PERSON_CANNOT_WRITE;
  return customer?.PersonaBloqueada.length ? CHAT_CLOSED : null;
}

/** Why a creator cannot write to this business, or null (their suspended profile is apart). */
export async function creatorSilenced(db: Db, businessId: string, personaId: string) {
  const [suspended, blocked] = await Promise.all([
    db.comprador.count({ where: { userId: personaId, suspendidoAt: { not: null } } }),
    db.personaBloqueada.count({ where: { businessId, personaId } }),
  ]);
  if (suspended) return PERSON_CANNOT_WRITE;
  return blocked ? CREATOR_CHAT_CLOSED : null;
}

export function assertNotSilenced(why: string | null): void {
  if (why) throw new ForbiddenException(why);
}

/**
 * The team does not write to whoever it blocked, who could not answer. In a group with other
 * customers it goes on writing to the rest.
 */
export async function assertSomeoneCanAnswer(
  db: Db,
  { conversationId, businessId }: { conversationId: string; businessId: string },
): Promise<void> {
  const outsiders = { conversationId, businessId, leftAt: null, removedAt: null, userId: null };
  const blocked = { PersonaBloqueada: { some: { businessId } } };
  const isBlocked = { OR: [{ Cliente: blocked }, { ExternalUser: blocked }] };
  const [all, silenced] = await Promise.all([
    db.conversationParticipant.count({ where: outsiders }),
    db.conversationParticipant.count({ where: { ...outsiders, ...isBlocked } }),
  ]);
  if (all > 0 && all === silenced) throw new ConflictException(YOU_BLOCKED_THIS_PERSON);
}
