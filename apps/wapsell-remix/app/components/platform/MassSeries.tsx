import { Form, Link } from 'react-router';
import { STEPS_MAX, stepWhen, type Series } from '~/utils/mass-mail';

const card =
  'rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-4 sm:p-5';
const button =
  'rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold';
const soft = 'text-sm text-[color:var(--text-secondary)]';

/**
 * SSD-MAIL-001 v0.9 (D-MAIL-13 A) — a list's welcome and series: the mails that go by themselves
 * to whoever joins the list after it is turned on, and the button to turn it on or pause it.
 */
export function MassSeries({
  serie,
  base,
  busy,
}: Readonly<{ serie: Series; base: string; busy: boolean }>) {
  const full = serie.pasos.length >= STEPS_MAX;
  return (
    <section className={`${card} grid gap-3`} aria-labelledby="serie">
      <h2 id="serie" className="text-base font-semibold">
        Bienvenida y serie
      </h2>
      <p className={soft}>
        Correos que salen solos a quien entre a esta lista desde que la activás: la bienvenida al
        entrar y los siguientes a los días que elijas. A la gente que ya estaba no le llegan.
      </p>
      <p className="text-sm font-semibold">
        {serie.activa ? 'Activa: le llega a quien entra a la lista.' : 'Pausada: no sale nada.'}
      </p>
      {serie.pasos.length === 0 ? (
        <p className={soft}>Todavía no tiene correos.</p>
      ) : (
        <ol className="grid gap-1">
          {serie.pasos.map((paso) => (
            <li key={paso.id} className="flex flex-wrap items-baseline gap-x-3">
              <span className={soft}>{stepWhen(paso.dias)}</span>
              <Link className="min-w-0 flex-1 truncate underline" to={`${base}/serie/${paso.id}`}>
                {paso.asunto || '(sin asunto)'}
              </Link>
              <span className={soft}>
                {paso.enviados === 1 ? 'salió a 1' : `salió a ${paso.enviados}`}
                {paso.enviados ? ` · la abrieron ${paso.abiertos ?? 0}` : ''}
              </span>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap gap-2">
        {full ? null : (
          <Link to={`${base}/serie/nuevo`} className={button}>
            Agregar correo
          </Link>
        )}
        {serie.pasos.length > 0 ? (
          <Form method="post">
            <button
              type="submit"
              name="intent"
              value={serie.activa ? 'pausarSerie' : 'activarSerie'}
              className={button}
              disabled={busy}
            >
              {serie.activa ? 'Pausar' : 'Activar'}
            </button>
          </Form>
        ) : null}
      </div>
    </section>
  );
}
