import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useParams, useSearchParams } from 'react-router';
import { useState } from 'react';
import { MailEditor } from '~/components/platform/MailEditor';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import { formatDateTime } from '~/utils/format';
import { addressList, authenticityWarning, mailFrameDocument, pendingText, quotedMail, sizeText, startingBody, type Mail, type Thread } from '~/utils/platform-mail';
import { mergeRouteHeaders } from '~/utils/route-headers.server';

export const meta: MetaFunction = () => [{ title: 'Correo · Plataforma · Wapsell' }];
export const headers = mergeRouteHeaders;

/** SSD-MAIL-001 — a whole thread (MAIL-V02). Opening it marks it read. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.id ?? '');
  const thread = await platformRequest<Thread>(token, `/correo/mensajes/${id}`);
  return data({ thread }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const id = encodeURIComponent(params.id ?? '');
  const intent = form.get('intent');
  if (intent === 'responder') {
    const html = String(form.get('html') ?? '').trim();
    if (!html) return data({ ok: false, message: 'Escribí la respuesta.' }, { status: 400 });
    try {
      await apiRequest(token, `/platform-admin/correo/mensajes/${id}/responder`, {
        method: 'POST',
        body: JSON.stringify({ html, cco: addressList(String(form.get('cco') ?? '')), todos: form.get('todos') === 'on' }),
      });
    } catch (error) {
      if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
      throw error;
    }
    return redirect(`/${params.lang ?? 'es'}/platform-admin/correo/${id}?enviado=1`);
  }
  const change = intent === 'archivar' ? { archivado: true } : intent === 'desarchivar' ? { archivado: false } : intent === 'no-leido' ? { leido: false } : null;
  if (!change) return data({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  try {
    await apiRequest(token, `/platform-admin/correo/mensajes/${id}`, { method: 'PATCH', body: JSON.stringify(change) });
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
  return redirect(`/${params.lang ?? 'es'}/platform-admin/correo${intent === 'desarchivar' ? '?ver=archivo' : ''}`);
}

const card = 'rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-4 sm:p-5';
const soft = 'text-sm text-[color:var(--text-secondary)]';
const button = 'rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold';

export default function PlatformMailThread() {
  const { thread } = useLoaderData<typeof loader>();
  const { lang = 'es' } = useParams();
  const busy = useNavigation().state !== 'idle';
  const archived = thread.mensajes.some((mail) => mail.archivadoEn);
  const subject = thread.mensajes[thread.mensajes.length - 1]?.asunto || '(sin asunto)';
  const failed = useActionData<typeof action>();
  const [params] = useSearchParams();
  const last = thread.mensajes[thread.mensajes.length - 1];
  return (
    <PlatformShell title={subject} subtitle={thread.buzon ? `En ${thread.buzon.direccion}` : undefined}>
      <div className="flex flex-wrap gap-2">
        <Link to={`/${lang}/platform-admin/correo${archived ? '?ver=archivo' : ''}`} className={button}>
          Volver
        </Link>
        <Form method="post" className="flex flex-wrap gap-2">
          <button type="submit" name="intent" value={archived ? 'desarchivar' : 'archivar'} className={button} disabled={busy}>
            {archived ? 'Volver a recibidos' : 'Archivar'}
          </button>
          <button type="submit" name="intent" value="no-leido" className={button} disabled={busy}>
            Marcar como no leído
          </button>
        </Form>
      </div>
      {failed && !failed.ok ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          {failed.message}
        </p>
      ) : null}
      {params.get('enviado') === '1' && !failed ? (
        <p role="status" className="text-[color:var(--status-success-strong)]">
          Listo, se envió tu respuesta.
        </p>
      ) : null}
      <ol className="grid gap-4">
        {thread.mensajes.map((mail) => (
          <li key={mail.id}>
            <MailCard mail={mail} />
          </li>
        ))}
      </ol>
      {last ? <ReplyForm thread={thread} last={last} busy={busy} /> : null}
    </PlatformShell>
  );
}

function ReplyForm({ thread, last, busy }: Readonly<{ thread: Thread; last: Mail; busy: boolean }>) {
  const withOthers = last.para.length > 1 || (last.cc?.length ?? 0) > 0;
  // Like any mail client: the answer starts with the signature and the original quoted below,
  // which can be cut like any other text.
  const startWith = startingBody(thread.buzon?.firma, quotedMail(last, formatDateTime(last.recibidoEn)));
  return (
    <Form method="post" className={`${card} grid gap-3`} aria-labelledby="responder">
      <h2 id="responder" className="text-base font-semibold">
        Responder
      </h2>
      <input type="hidden" name="intent" value="responder" />
      <MailEditor name="html" label="Tu respuesta (el correo original va citado abajo)" initialHtml={startWith} />
      {withOthers ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="todos" /> Responder a todos
        </label>
      ) : null}
      <label className="grid gap-1 text-sm">
        <span>CCO (opcional: copia oculta, los demás no la ven)</span>
        <input name="cco" maxLength={2000} className="rounded-xl border border-[color:var(--border-default)] px-3 py-2" />
      </label>
      <p className={soft}>Sale desde {thread.buzon?.direccion}.</p>
      <button type="submit" className={`${button} justify-self-start`} disabled={busy}>
        Enviar
      </button>
    </Form>
  );
}

function MailCard({ mail }: Readonly<{ mail: Mail }>) {
  const { lang = 'es' } = useParams();
  const [asText, setAsText] = useState(!mail.html);
  const pending = pendingText(mail);
  const warning = authenticityWarning(mail);
  return (
    <article className={`${card} grid gap-3`}>
      <header className="grid gap-1">
        <p className="font-semibold">{mail.sentido === 'SALIENTE' ? 'Enviado por vos' : mail.de}</p>
        <p className={soft}>
          Para {mail.para.join(', ')}
          {mail.cc?.length ? ` · CC ${mail.cc.join(', ')}` : ''}
          {mail.cco?.length ? ` · CCO ${mail.cco.join(', ')}` : ''} · {formatDateTime(mail.recibidoEn)}
        </p>
      </header>
      {warning ? (
        <p role="alert" className="rounded-xl bg-[color:var(--status-danger-bg)] p-3 text-sm text-[color:var(--status-danger-strong)]">
          {warning}
        </p>
      ) : null}
      {pending ? <p className={soft}>{pending}</p> : null}
      {!pending && mail.html && !asText ? (
        <iframe title={`Contenido del correo de ${mail.de}`} sandbox="" srcDoc={mailFrameDocument(mail.html)} className="h-[60vh] w-full rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)]" />
      ) : null}
      {!pending && (asText || !mail.html) ? <pre className="whitespace-pre-wrap break-words font-sans text-sm">{mail.texto ?? 'Este correo no tiene versión de texto.'}</pre> : null}
      {!pending && mail.html ? (
        <button type="button" className="justify-self-start text-sm underline" onClick={() => setAsText(!asText)}>
          {asText ? 'Ver con formato' : 'Ver como texto'}
        </button>
      ) : null}
      {mail.html && !asText ? <p className="text-xs text-[color:var(--text-secondary)]">Las imágenes de afuera del correo no se cargan, para que nadie sepa cuándo lo abriste.</p> : null}
      {mail.adjuntos.length ? (
        <ul className="grid gap-1 text-sm" aria-label="Adjuntos">
          {mail.adjuntos.map((file) => (
            <li key={file.id}>
              {file.disponible ? (
                <a className="underline" href={`/${lang}/platform-admin/correo/adjuntos/${file.id}`} download>
                  {file.nombre}
                </a>
              ) : (
                <span>{file.nombre} (no se guardó)</span>
              )}{' '}
              <span className={soft}>{sizeText(file.tamano)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
