import { Check } from 'lucide-react';

/** Composer stage 2 — a poll as the API shows it: counts and the viewer's own votes (never who). */
export type ChatPoll = {
  id: string;
  messageId: string;
  pregunta: string;
  multiple: boolean;
  votantes: number;
  opciones: { id: string; texto: string; votos: number }[];
  misVotos: string[];
};

/** What the viewer's choice becomes after tapping one option. */
export function nextChoice(poll: Pick<ChatPoll, 'multiple' | 'misVotos'>, optionId: string): string[] {
  const chosen = poll.misVotos.includes(optionId);
  if (!poll.multiple) return chosen ? [] : [optionId];
  return chosen ? poll.misVotos.filter((id) => id !== optionId) : [...poll.misVotos, optionId];
}

/**
 * A poll inside its bubble: the question, each option with its votes and a bar, and the viewer's
 * choice marked. Tapping an option votes (again on a chosen one takes it back).
 */
export function PollCard({
  poll,
  onVote,
  disabled,
}: Readonly<{ poll: ChatPoll; onVote: ((optionIds: string[]) => void) | null; disabled?: boolean }>) {
  const total = poll.opciones.reduce((sum, o) => sum + o.votos, 0);
  return (
    <div className="chat-poll">
      <b className="chat-poll__question">{poll.pregunta}</b>
      <small className="chat-poll__hint">{poll.multiple ? 'Elegí una o más opciones' : 'Elegí una opción'}</small>
      <ul className="chat-poll__options">
        {poll.opciones.map((option) => {
          const mine = poll.misVotos.includes(option.id);
          const share = total > 0 ? Math.round((option.votos / total) * 100) : 0;
          return (
            <li key={option.id}>
              <button
                type="button"
                className={`chat-poll__option${mine ? ' is-mine' : ''}`}
                aria-pressed={mine}
                disabled={!onVote || disabled}
                onClick={() => onVote?.(nextChoice(poll, option.id))}
              >
                <span className={`chat-poll__check${poll.multiple ? '' : ' is-round'}`} aria-hidden="true">
                  {mine ? <Check size={12} /> : null}
                </span>
                <span className="chat-poll__text">{option.texto}</span>
                <span className="chat-poll__count">{option.votos}</span>
                <span className="chat-poll__bar" style={{ width: `${share}%` }} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      <small className="chat-poll__hint">
        {poll.votantes === 1 ? '1 persona votó' : `${poll.votantes} personas votaron`}
      </small>
    </div>
  );
}
