import { useEffect, useId, useState } from 'react';
import { Form, useParams, useSearchParams } from 'react-router';
import { undoSecondsLeft } from '~/utils/platform-mail';

/**
 * SSD-MAIL-001 v0.5 — how a mail leaves the editor: Enviar (it waits a few seconds, to undo it),
 * Guardar borrador, or Programar at a day and time of the browser's own clock.
 */
const button =
  'rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold';
const field = 'rounded-xl border border-[color:var(--border-default)] px-3 py-2';

/** «2026-12-30T09:15» for a date in the browser's clock: the format of a datetime-local field. */
function localValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function SendButtons({
  busy,
  scheduledFor,
}: Readonly<{ busy: boolean; scheduledFor?: string | null }>) {
  const whenId = useId();
  // The offset and the earliest time come from the browser: the server does not know its clock.
  const [zone, setZone] = useState('');
  const [earliest, setEarliest] = useState<string | undefined>();
  const [when, setWhen] = useState('');
  useEffect(() => {
    setZone(String(new Date().getTimezoneOffset()));
    setEarliest(localValue(new Date(Date.now() + 60_000)));
    if (scheduledFor) setWhen(localValue(new Date(scheduledFor)));
  }, [scheduledFor]);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="modo" value="enviar" className={button} disabled={busy}>
          Enviar
        </button>
        <button
          type="submit"
          name="modo"
          value="borrador"
          formNoValidate
          className={button}
          disabled={busy}
        >
          Guardar borrador
        </button>
      </div>
      <details className="grid gap-2" open={!!scheduledFor}>
        <summary className="cursor-pointer text-sm font-semibold">Programar el envío</summary>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm" htmlFor={whenId}>
            <span>Día y hora</span>
            <input
              id={whenId}
              type="datetime-local"
              name="cuando"
              min={earliest}
              value={when}
              onChange={(event) => setWhen(event.target.value)}
              className={field}
            />
          </label>
          <input type="hidden" name="zona" value={zone} />
          <button
            type="submit"
            name="modo"
            value="programar"
            className={button}
            disabled={busy || !when || !zone}
          >
            Programar
          </button>
        </div>
      </details>
    </div>
  );
}

/**
 * After «Enviar»: the mail is waiting a few seconds on the server, and «Deshacer» brings it back
 * to Borradores. The countdown is only a guide; the server decides whether it already went.
 */
export function UndoSendBanner() {
  const [params] = useSearchParams();
  const { lang = 'es' } = useParams();
  const id = params.get('enviando');
  const until = params.get('hasta');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!id) return undefined;
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  }, [id]);
  if (!id) return null;
  const left = undoSecondsLeft(until, now);
  if (left === 0) {
    return (
      <p role="status" className="text-[color:var(--status-success-strong)]">
        Listo, se envió.
      </p>
    );
  }
  return (
    <Form
      method="post"
      action={`/${lang}/platform-admin/correo/deshacer/${encodeURIComponent(id)}`}
      className="flex flex-wrap items-center gap-3"
    >
      <p role="status" className="text-sm">
        Enviando… ({left} s)
      </p>
      <button type="submit" className={button}>
        Deshacer
      </button>
    </Form>
  );
}
