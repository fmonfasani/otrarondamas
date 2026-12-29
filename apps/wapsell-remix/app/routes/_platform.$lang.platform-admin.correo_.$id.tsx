import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useParams, useSearchParams } from 'react-router';
import { useState } from 'react';
import { MailAttachments } from '~/components/platform/MailAttachments';
import { MailEditor } from '~/components/platform/MailEditor';
import { SendButtons, UndoSendBanner } from '~/components/platform/MailSendControls';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { KeptDraftError, TOO_BIG, readMailForm, saveMail } from '~/services/platform-mail.server';
import { platformRequest } from '~/services/platform.server';
import { formatDateTime } from '~/utils/format';
import { addressList, afterSend, authenticityWarning, filesProblem, formText, pickedFiles, recipientsText, sendChoice, mailFrameDocument, pendingText, quotedMail, sizeText, startingBody, type Mail, type Thread } from '~/utils/platform-mail';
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
  const form = await readMailForm(request);
  if (!form) return data({ ok: false, message: TOO_BIG }, { status: 413 });
  const id = encodeURIComponent(params.id ?? '');
  const intent = form.get('intent');
  if (intent === 'responder') {
    const html = formText(form, 'html').trim();
    const choice = sendChoice(form);
    if ('error' in choice) return data({ ok: false, message: choice.error }, { status: 400 });
    if (!html && choice.modo !== 'borrador') return data({ ok: false, message: 'Escribí la respuesta.' }, { status: 400 });
    const add = pickedFiles(form);
    const tooMany = filesProblem(add, []);
    if (tooMany) return data({ ok: false, message: tooMany }, { status: 400 });
    const inbox = `/${params.lang ?? 'es'}/platform-admin/correo`;
    try {
      const body = { html, cco: addressList(formText(form, 'cco')), todos: form.get('todos') === 'on' };
      const saved = await saveMail(token, { draftId: null, createPath: `/platform-admin/correo/mensajes/${id}/responder` }, body, choice, { add, remove: [] });
      // Sent: stay in the thread with «Deshacer»; kept or scheduled: to its folder.
      return redirect(afterSend(choice.modo === 'enviar' ? `${inbox}/${id}` : inbox, saved, choice.modo));
    } catch (error) {
      if (error instanceof KeptDraftError) return data({ ok: false, message: `${error.message} La respuesta quedó en Borradores.` }, { status: error.status });
      if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
      throw error;
    }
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
      {params.get('reenvio') === 'fallo' ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          No se pudo reenviar ese correo. Probá de nuevo.
        </p>
      ) : null}
      {failed && !failed.ok ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          {failed.message}
        </p>
      ) : null}
      {failed ? null : <UndoSendBanner />}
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
    <Form method="post" encType="multipart/form-data" className={`${card} grid gap-3`} aria-labelledby="responder">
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
      <MailAttachments />
      <p className={soft}>Sale desde {thread.buzon?.direccion}.</p>
      <SendButtons busy={busy} />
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
          {recipientsText(mail)} · {formatDateTime(mail.recibidoEn)}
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
      <Form method="post" action={`/${lang}/platform-admin/correo/reenviar/${encodeURIComponent(mail.id)}`} className="justify-self-start">
        <button type="submit" className="text-sm underline">
          Reenviar
        </button>
      </Form>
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
