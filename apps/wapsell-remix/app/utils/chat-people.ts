import type { Conversation, Participant } from './messaging';

/**
 * OR-B4-067 — «Reportar» and «Bloquear» from the business's side. Whom it is about travels in the
 * address of /panel/mensajes/persona, so the chat offers both with a plain link.
 */
export type PersonStep = 'reportar' | 'bloquear';

/** The people of a chat who are not of the team: customers and creators. */
export const outsidersOf = ({ participants }: Pick<Conversation, 'participants'>) => participants.filter((p) => p.kind !== 'STAFF');

/** Nobody is left who could answer: the team does not write there until it unblocks someone. */
export function everyoneBlocked(conversation: Pick<Conversation, 'participants'>): boolean {
  const people = outsidersOf(conversation);
  return people.length > 0 && people.every((p) => p.bloqueado);
}

export const chatHref = (conversationId: string) => `/panel/mensajes?c=${encodeURIComponent(conversationId)}`;

export function personHref(conversationId: string, paso: PersonStep, participantId?: string): string {
  const query = new URLSearchParams({ c: conversationId, paso });
  if (participantId) query.set('p', participantId);
  return `/panel/mensajes/persona?${query}`;
}

/** The one the address names, or the only one there is; null when someone has to choose. */
export function personOf(conversation: Pick<Conversation, 'participants'>, participantId: string | null): Participant | null {
  const people = outsidersOf(conversation);
  if (participantId) return people.find((p) => p.id === participantId) ?? null;
  return people.length === 1 ? people[0] : null;
}
