import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';

/**
 * Composer stage 2 — «Encuesta»: the question, 2 to 10 options and whether several can be chosen.
 * It goes to the chat as a message everyone can vote in. The page's action gets `question`,
 * every `option`, `multiple` ('1') and `clientMessageId`, plus the hidden `fields` it needs
 * (the panel: its intent and the conversation; a customers' group: its intent).
 */
export function PollForm({
  fields,
  onDone,
}: Readonly<{ fields: Record<string, string>; onDone: () => void }>) {
  const poll = useFetcher<{ ok: boolean; message?: string }>();
  const [options, setOptions] = useState(['', '']);
  const [clientMessageId, setClientMessageId] = useState(() => crypto.randomUUID());
  useEffect(() => {
    if (poll.state !== 'idle' || !poll.data?.ok) return;
    setOptions(['', '']);
    setClientMessageId(crypto.randomUUID());
    onDone();
  }, [poll.state, poll.data, onDone]);
  const filled = options.filter((o) => o.trim()).length;
  return (
    <poll.Form method="post" className="chat-poll-form">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <input type="hidden" name="clientMessageId" value={clientMessageId} />
      <label className="chat-poll-form__field">
        <span>Pregunta</span>
        <input name="question" required maxLength={300} placeholder="¿Qué sabor preferís?" />
      </label>
      {options.map((value, index) => (
        <label key={`opcion-${index + 1}`} className="chat-poll-form__field">
          <span>Opción {index + 1}</span>
          <input
            name="option"
            maxLength={100}
            value={value}
            onChange={(event) => setOptions((current) => current.map((o, i) => (i === index ? event.target.value : o)))}
          />
        </label>
      ))}
      {options.length < 10 ? (
        <button type="button" className="ws-link-button" onClick={() => setOptions((current) => [...current, ''])}>
          + Agregar opción
        </button>
      ) : null}
      <label className="chat-poll-form__check">
        <input type="checkbox" name="multiple" value="1" /> Se puede elegir más de una
      </label>
      {poll.data && !poll.data.ok ? (
        <p className="chat-plan__error" role="alert">
          {poll.data.message}
        </p>
      ) : null}
      <button type="submit" className="chat-plan__go" disabled={filled < 2 || poll.state !== 'idle'}>
        {poll.state === 'idle' ? 'Enviar encuesta' : 'Enviando…'}
      </button>
    </poll.Form>
  );
}
