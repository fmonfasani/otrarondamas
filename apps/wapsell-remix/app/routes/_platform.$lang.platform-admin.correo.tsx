import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useParams, useSearchParams } from 'react-router';
import { MailEditor } from '~/components/platform/MailEditor';
import { MailLabelChip } from '~/components/platform/MailLabelChip';
import { UndoSendBanner } from '~/components/platform/MailSendControls';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import { formatDateTime } from '~/utils/format';
import { MAIL_TABS, inboxQuery, labelsOf, mailTabOf, opensInEditor, threadNote, type MailLabel, type MailTab, type Mailbox, type ThreadSummary } from '~/utils/platform-mail';
import { mergeRouteHeaders } from '~/utils/route-headers.server';

export const meta: MetaFunction = () => [{ title: 'Correo · Plataforma · Wapsell' }];
export const headers = mergeRouteHeaders;

/**
 * SSD-MAIL-001 — Plataforma · Correo (MAIL-V01): the inbox of the mailboxes the signed-in
 * administrator owns, as threads, and the way to open the first mailbox on the receiving domain.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const [{ dominios, buzones }, hilos, { etiquetas }] = await Promise.all([
    platformRequest<{ dominios: string[]; buzones: Mailbox[] }>(token, '/correo/buzones'),
    platformRequest<ThreadSummary[]>(token, `/correo/mensajes${inboxQuery(params)}`),
    platformRequest<{ etiquetas: MailLabel[] }>(token, '/correo/etiquetas'),
  ]);
  return data({ dominios, buzones, hilos, etiquetas, tab: mailTabOf(params.get('ver')) }, { headers: { 'Cache-Control': 'private, no-store' } });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const answer = (ok: boolean, message: string, status = ok ? 200 : 400) => data<ActionData>({ ok, message }, { status });
  if (form.get('intent') === 'firma') {
    const buzon = encodeURIComponent(String(form.get('buzon') ?? ''));
    try {
      await apiRequest(token, `/platform-admin/correo/buzones/${buzon}`, { method: 'PATCH', body: JSON.stringify({ firma: String(form.get('firma') ?? '') }) });
      return answer(true, 'Listo, guardamos tu firma. Va a aparecer al redactar y al responder.');
    } catch (error) {
      if (error instanceof ApiError) return answer(false, error.message, error.status);
      throw error;
    }
  }
  if (form.get('intent') === 'vaciar-papelera') {
    try {
      const done = await apiRequest<{ borrados: number }>(token, '/platform-admin/correo/papelera/vaciar', { method: 'POST' });
      return answer(true, done.borrados ? 'Listo, vaciamos la Papelera.' : 'La Papelera ya estaba vacía.');
    } catch (error) {
      if (error instanceof ApiError) return answer(false, error.message, error.status);
      throw error;
    }
  }
  if (form.get('intent') !== 'crear-buzon') return answer(false, 'Acción desconocida.');
  const usuario = String(form.get('usuario') ?? '').trim();
  const dominio = String(form.get('dominio') ?? '').trim() || undefined;
  if (!usuario) return answer(false, 'Escribí la parte de la dirección antes de la arroba.');
  try {
    const created = await apiRequest<Mailbox>(token, '/platform-admin/correo/buzones', { method: 'POST', body: JSON.stringify({ usuario, dominio }) });
    return answer(true, `Listo, ya existe ${created.direccion}. Lo que llegue ahí aparece en esta bandeja.`);
  } catch (error) {
    if (error instanceof ApiError) return answer(false, error.message, error.status);
    throw error;
  }
}

const EMPTY: Record<MailTab, string> = {
  entrada: 'Todavía no llegó ningún correo.',
  enviados: 'Todavía no enviaste ningún correo.',
  borradores: 'No tenés borradores.',
  programados: 'No hay correos programados.',
  archivo: 'No hay correos archivados.',
  papelera: 'La Papelera está vacía.',
};

/** What a redirect after keeping, scheduling or deleting a mail tells. */
const NOTICES: [string, string][] = [
  ['guardado', 'Listo, quedó en Borradores.'],
  ['programado', 'Listo, quedó programado. Sale solo a la hora que elegiste.'],
  ['eliminado', 'Listo, borramos el borrador.'],
  ['tarde', 'Ya había salido: no se pudo deshacer.'],
  ['papelera', 'Listo, lo mandamos a la Papelera. Lo podés recuperar durante 30 días.'],
  ['borradoDefinitivo', 'Listo, lo borramos para siempre.'],
];

const card = 'rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-4 sm:p-5';
const soft = 'text-sm text-[color:var(--text-secondary)]';
const button = 'rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold';

export default function PlatformMail() {
  const { dominios, buzones, hilos, etiquetas, tab } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const [params] = useSearchParams();
  const label = etiquetas.find((e) => e.id === params.get('etiqueta')) ?? null;
  const { lang = 'es' } = useParams();
  const busy = useNavigation().state !== 'idle';
  return (
    <PlatformShell title="Correo" subtitle="El correo de la plataforma. Solo vos ves tus buzones.">
      {result ? (
        <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'text-[color:var(--status-success-strong)]' : 'text-[color:var(--status-danger-strong)]'}>
          {result.message}
        </p>
      ) : null}

      {buzones.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className={soft}>Recibís en {buzones.map((b) => b.direccion).join(', ')}.</p>
          <Link to={`/${lang}/platform-admin/correo/nuevo`} className={button}>
            Redactar
          </Link>
          <Link to={`/${lang}/platform-admin/correo/plantillas`} className={button}>
            Plantillas
          </Link>
          <Link to={`/${lang}/platform-admin/correo/masivos`} className={button}>
            Envíos masivos
          </Link>
          <Link to={`/${lang}/platform-admin/correo/organizar`} className={button}>
            Etiquetas y filtros
          </Link>
        </div>
      ) : null}

      <UndoSendBanner />
      {NOTICES.filter(([key]) => params.get(key) === '1').map(([key, text]) => (
        <output key={key} className={`block ${key === 'tarde' ? 'text-[color:var(--status-danger-strong)]' : 'text-[color:var(--status-success-strong)]'}`}>
          {text}
        </output>
      ))}

      {buzones.length > 0 ? (
        <details className={card}>
          <summary className="cursor-pointer text-base font-semibold">Firma</summary>
          <div className="mt-3 grid gap-4">
            {buzones.map((b) => (
              <Form key={b.id} method="post" className="grid gap-2">
                <input type="hidden" name="intent" value="firma" />
                <input type="hidden" name="buzon" value={b.id} />
                <MailEditor name="firma" label={`Firma de ${b.direccion}`} initialHtml={b.firma ?? ''} minHeight="5rem" />
                <button type="submit" className={`${button} justify-self-start`} disabled={busy}>
                  Guardar firma
                </button>
              </Form>
            ))}
          </div>
        </details>
      ) : null}

      {buzones.length === 0 || dominios.length > 0 ? (
        <details className={card} open={buzones.length === 0}>
          <summary className="cursor-pointer text-base font-semibold">{buzones.length === 0 ? 'Tu buzón' : 'Agregar otro buzón'}</summary>
          {dominios.length > 0 ? (
            <Form method="post" className="mt-3 flex flex-wrap items-end gap-3">
              <input type="hidden" name="intent" value="crear-buzon" />
              <label className="grid gap-1 text-sm">
                <span>Dirección</span>
                <input name="usuario" required maxLength={64} autoComplete="off" className="rounded-xl border border-[color:var(--border-default)] px-3 py-2" placeholder="fede" />
              </label>
              {dominios.length > 1 ? (
                <label className="grid gap-1 text-sm">
                  <span>Dominio</span>
                  <select name="dominio" defaultValue={dominios[0]} className="rounded-xl border border-[color:var(--border-default)] px-3 py-2">
                    {dominios.map((d) => (
                      <option key={d} value={d}>
                        @{d}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className={`${soft} pb-2`}>@{dominios[0]}</span>
              )}
              <button type="submit" className={button} disabled={busy}>
                Crear buzón
              </button>
            </Form>
          ) : (
            <p className={`${soft} mt-3`}>Todavía no está configurado el dominio que recibe el correo de la plataforma.</p>
          )}
        </details>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex flex-wrap gap-2 text-sm" aria-label="Carpetas">
          {MAIL_TABS.map(([key, label]) => (
            <Link
              key={key}
              to={key === 'entrada' ? '?' : `?ver=${key}`}
              aria-current={key === tab ? 'page' : undefined}
              className={`${button} ${key === tab ? 'bg-[color:var(--text-primary)] text-[color:var(--surface-card)]' : ''}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <Form method="get" role="search" className="ml-auto flex gap-2">
          {tab === 'entrada' ? null : <input type="hidden" name="ver" value={tab} />}
          {label ? <input type="hidden" name="etiqueta" value={label.id} /> : null}
          <label className="sr-only" htmlFor="buscar-correo">
            Buscar por asunto o remitente
          </label>
          <input id="buscar-correo" name="q" defaultValue={params.get('q') ?? ''} className="rounded-xl border border-[color:var(--border-default)] px-3 py-2 text-sm" placeholder="Buscar" />
        </Form>
      </div>

      {etiquetas.length > 0 && !opensInEditor(tab) ? (
        <nav className="flex flex-wrap items-center gap-2 text-sm" aria-label="Etiquetas">
          <span className={soft}>Etiqueta:</span>
          <Link to={tab === 'entrada' ? '?' : `?ver=${tab}`} aria-current={label ? undefined : 'page'} className={label ? 'underline' : 'font-semibold'}>
            Todas
          </Link>
          {etiquetas.map((e) => (
            <Link key={e.id} to={`?${new URLSearchParams({ ...(tab === 'entrada' ? {} : { ver: tab }), etiqueta: e.id }).toString()}`} aria-current={label?.id === e.id ? 'page' : undefined} className={label?.id === e.id ? 'font-semibold' : ''}>
              <MailLabelChip label={e} />
            </Link>
          ))}
        </nav>
      ) : null}

      {tab === 'papelera' ? (
        <Form method="post" className="flex flex-wrap items-center gap-3" onSubmit={(event) => {
          if (!globalThis.confirm('¿Borrar para siempre todo lo que está en la Papelera? No se puede deshacer.')) event.preventDefault();
        }}>
          <p className={soft}>Lo que está acá se borra solo para siempre a los 30 días.</p>
          {hilos.length ? (
            <button type="submit" name="intent" value="vaciar-papelera" className={button} disabled={busy}>
              Vaciar papelera
            </button>
          ) : null}
        </Form>
      ) : null}

      {hilos.length === 0 ? <p className={soft}>{label ? `No hay correos con la etiqueta ${label.nombre} acá.` : EMPTY[tab]}</p> : null}
      <ul className="grid gap-2">
        {hilos.map((hilo) => (
          <li key={`${hilo.buzonId}|${hilo.mensajeId}`}>
            <Link
              to={opensInEditor(tab) ? `/${lang}/platform-admin/correo/nuevo?borrador=${hilo.mensajeId}` : `/${lang}/platform-admin/correo/${hilo.mensajeId}`}
              className={`${card} flex flex-wrap items-baseline gap-x-3 gap-y-1 ${hilo.noLeidos ? 'font-semibold' : ''}`}
            >
              <span className="min-w-0 flex-1 truncate">{hilo.asunto || '(sin asunto)'}</span>
              <span className={soft}>{tab === 'entrada' || tab === 'archivo' || tab === 'papelera' ? hilo.de : `Para ${(hilo.para ?? []).join(', ') || '(sin destinatario)'}`}</span>
              {labelsOf(hilo.etiquetas, etiquetas).map((e) => (
                <MailLabelChip key={e.id} label={e} />
              ))}
              <span className={soft}>{formatDateTime(hilo.ultimo)}</span>
              <span className={`w-full text-xs ${hilo.errorMensaje ? 'text-[color:var(--status-danger-strong)]' : 'text-[color:var(--text-secondary)]'}`}>{threadNote(hilo, formatDateTime)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </PlatformShell>
  );
}
