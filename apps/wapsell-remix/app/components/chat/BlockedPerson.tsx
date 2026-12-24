import { Form } from 'react-router';
import { Ban } from 'lucide-react';
import { outsidersOf, personHref } from '~/utils/chat-people';
import type { Conversation, Participant } from '~/utils/messaging';

/** OR-B4-067 — undoes the block with one tap and comes back to the chat. */
export function UnblockPerson({ conversationId, person }: Readonly<{ conversationId: string; person: Participant }>) {
  return (
    <Form method="post" action={personHref(conversationId, 'bloquear', person.id)}>
      <input type="hidden" name="intent" value="desbloquear" />
      <button type="submit" className="ws-button ws-button--outline ws-button--auto" aria-label={`Desbloquear a ${person.name}`}>
        Desbloquear
      </button>
    </Form>
  );
}

/** In the team's chat, instead of the box to write. */
export function BlockedPersonBar({ conversation }: Readonly<{ conversation: Conversation }>) {
  const people = outsidersOf(conversation);
  return (
    <section className="chat-blocked" aria-label="Persona bloqueada">
      <p>
        <b>Bloqueaste a {people.map((p) => p.name).join(' y a ')}.</b> No te puede escribir, ni tu equipo a esa persona.
      </p>
      {people.map((person) => (
        <UnblockPerson key={person.id} conversationId={conversation.id} person={person} />
      ))}
    </section>
  );
}

/** In the inbox, next to the chat's other marks. */
export function BlockedPersonMark() {
  return <Ban size={14} className="ws-conv__icon" aria-label="Con bloqueo" />;
}

/** What someone who cannot write reads instead of the box: the API says why. */
export function ClosedBar({ why }: Readonly<{ why: string }>) {
  return (
    <section className="chat-blocked" aria-label="No podés escribir en este chat">
      <p>{why}</p>
    </section>
  );
}
