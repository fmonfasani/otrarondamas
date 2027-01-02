import type { Tx } from './collaboration-tx';

export type ChatOf = {
  businessId: string;
  agreementId: string;
  creadorUserId: string;
  /** The campaign's name: what tells this chat apart from the others with the same creator. */
  campana: string;
};

/**
 * SSD-COL-001 BR-COL-015 (D-COL-09 A) — the agreement's one chat: opens it, or answers the one it
 * has. `userId` is the team member who will be in it; another one who opens it later joins. Always
 * inside a serializable transaction; the unique index has the last word.
 */
export async function ensureChat(tx: Tx, chat: ChatOf, userId: string | null): Promise<string> {
  const { businessId, agreementId } = chat;
  const found = await tx.conversationAssociation.findFirst({
    where: { entityType: 'CAMPAIGN_AGREEMENT', entityId: agreementId, active: true },
    select: { id: true, conversationId: true, Conversation: { select: { deletedAt: true } } },
  });
  if (found && !found.Conversation.deletedAt) {
    if (userId) await join(tx, businessId, found.conversationId, userId);
    return found.conversationId;
  }
  // The team deleted it: the next one starts empty.
  if (found) {
    await tx.conversationAssociation.update({ where: { id: found.id }, data: { active: false } });
  }
  const { id: conversationId } = await tx.conversation.create({
    data: { businessId, type: 'DIRECT', nombre: chat.campana },
    select: { id: true },
  });
  await tx.conversationParticipant.createMany({
    data: [
      ...(userId ? [{ conversationId, businessId, userId, isAdmin: true }] : []),
      { conversationId, businessId, externalUserId: chat.creadorUserId },
    ],
  });
  await tx.conversationAssociation.create({
    data: {
      conversationId,
      businessId,
      entityType: 'CAMPAIGN_AGREEMENT',
      entityId: agreementId,
      changedBy: userId,
      reason: 'Acuerdo de una campaña',
    },
  });
  return conversationId;
}

async function join(tx: Tx, businessId: string, conversationId: string, userId: string) {
  const inside = await tx.conversationParticipant.count({
    where: { conversationId, userId, leftAt: null, removedAt: null },
  });
  if (!inside) {
    await tx.conversationParticipant.create({
      data: { conversationId, businessId, userId, isAdmin: true },
    });
  }
}
