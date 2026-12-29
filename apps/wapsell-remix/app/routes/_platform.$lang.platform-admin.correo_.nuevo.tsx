import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useParams,
  useSearchParams,
} from 'react-router';
import { useState } from 'react';
import { MailAttachments } from '~/components/platform/MailAttachments';
import { MailEditor } from '~/components/platform/MailEditor';
import { SendButtons } from '~/components/platform/MailSendControls';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ApiError, apiRequest } from '~/services/api.server';
import { KeptDraftError, TOO_BIG, readMailForm, saveMail } from '~/services/platform-mail.server';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import { formatDateTime } from '~/utils/format';
import {
  addressList,
  afterSend,
  filesProblem,
  filesToRemove,
  formText,
  pickedFiles,
  sendChoice,
  startingBody,
  templateBody,
  type Draft,
  type Mailbox,
  type MailTemplate,
  type TemplateSummary,
} from '~/utils/platform-mail';
import { mergeRouteHeaders } from '~/utils/route-headers.server';

export const meta: MetaFunction = () => [{ title: 'Nuevo correo · Plataforma · Wapsell' }];
export const headers = mergeRouteHeaders;

/**
 * SSD-MAIL-001 — a new mail from one of the administrator's own mailboxes (MAIL-V03), or a draft
 * or a scheduled mail opened again (`?borrador=`, v0.5).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const search = new URL(request.url).searchParams;
  const draftId = search.get('borrador');
  // v0.7: a new mail may start from one of the administrator's templates.
  const templateId = draftId ? null : search.get('plantilla');
  const [{ buzones }, borrador, { plantillas }, plantilla] = await Promise.all([
    platformRequest<{ buzones: Mailbox[] }>(token, '/correo/buzones'),
    draftId
      ? platformRequest<Draft>(token, `/correo/borradores/${encodeURIComponent(draftId)}`)
      : Promise.resolve(null),
    draftId
      ? Promise.resolve({ plantillas: [] as TemplateSummary[] })
      : platformRequest<{ plantillas: TemplateSummary[] }>(token, '/correo/plantillas'),
    templateId
      ? platformRequest<MailTemplate>(token, `/correo/plantillas/${encodeURIComponent(templateId)}`)
      : Promise.resolve(null),
  ]);
  return data(
    { buzones: buzones.filter((b) => b.activo), borrador, plantillas, plantilla },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

/** `borrador`: the draft the mail was kept in when its files failed, so the next try uses it. */
type ActionData = { message: string; borrador?: string };

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const fail = (message: string, status = 400, borrador?: string) =>
    data<ActionData>({ message, borrador }, { status });
  const form = await readMailForm(request);
  if (!form) return fail(TOO_BIG, 413);
  const base = `/${params.lang ?? 'es'}/platform-admin/correo`;
  const draftId = formText(form, 'borrador');
  try {
    if (formText(form, 'modo') === 'eliminar' && draftId) {
      await apiRequest(token, `/platform-admin/correo/borradores/${encodeURIComponent(draftId)}`, {
        method: 'DELETE',
      });
      return redirect(`${base}?ver=borradores&eliminado=1`);
    }
    const choice = sendChoice(form);
    if ('error' in choice) return fail(choice.error);
    const body = {
      para: formText(form, 'para').trim(),
      cc: addressList(formText(form, 'cc')),
      cco: addressList(formText(form, 'cco')),
      asunto: formText(form, 'asunto').trim(),
      html: formText(form, 'html').trim(),
    };
    if (choice.modo !== 'borrador' && (!body.para || !body.html))
      return fail('Completá para quién es y el mensaje.');
    const add = pickedFiles(form);
    const tooMany = filesProblem(add, []);
    if (tooMany) return fail(tooMany);
    const createPath = `/platform-admin/correo/buzones/${encodeURIComponent(formText(form, 'buzon'))}/redactar`;
    const saved = await saveMail(token, { draftId: draftId || null, createPath }, body, choice, {
      add,
      remove: filesToRemove(form),
    });
    return redirect(afterSend(base, saved, choice.modo));
  } catch (error) {
    if (error instanceof KeptDraftError) {
      return fail(`${error.message} Quedó guardado como borrador.`, error.status, error.draftId);
    }
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

const card =
  'rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-4 sm:p-5';
const field = 'rounded-xl border border-[color:var(--border-default)] px-3 py-2';
const button =
  'rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold';

export default function NewPlatformMail() {
  const { buzones, borrador, plantillas, plantilla } = useLoaderData<typeof loader>();
  const failed = useActionData<typeof action>();
  const [params] = useSearchParams();
  const { lang = 'es' } = useParams();
  const busy = useNavigation().state !== 'idle';
  const [from, setFrom] = useState(borrador?.buzonId ?? buzones[0]?.id ?? '');
  const firma = buzones.find((b) => b.id === from)?.firma;
  if (buzones.length === 0) {
    return (
      <PlatformShell title="Nuevo correo">
        <p className="text-[color:var(--text-secondary)]">Primero creá tu buzón en Correo.</p>
        <Link to={`/${lang}/platform-admin/correo`} className={button}>
          Ir a Correo
        </Link>
      </PlatformShell>
    );
  }
  const fromAddress = buzones.find((b) => b.id === from)?.direccion;
  // When the files failed, the mail was kept: the next try changes that draft.
  const draftId = borrador?.id ?? failed?.borrador;
  return (
    <PlatformShell title={borrador ? 'Borrador' : 'Nuevo correo'}>
      <DraftNotices borrador={borrador} params={params} />
      {failed ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          {failed.message}
        </p>
      ) : null}
      {plantillas.length ? <TemplatePicker plantillas={plantillas} chosen={plantilla?.id} /> : null}
      <Form
        method="post"
        encType="multipart/form-data"
        className={`${card} grid gap-3`}
        key={plantilla?.id ?? 'sin-plantilla'}
      >
        {draftId ? <input type="hidden" name="borrador" value={draftId} /> : null}
        {borrador ? (
          <p className="text-sm">Desde {fromAddress}</p>
        ) : (
          <label className="grid gap-1 text-sm">
            <span>Desde</span>
            <select
              name="buzon"
              className={field}
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            >
              {buzones.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.direccion}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid gap-1 text-sm">
          <span>Para</span>
          <input
            name="para"
            type="email"
            required
            maxLength={320}
            defaultValue={borrador?.para[0] ?? ''}
            className={field}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span>CC (opcional, separadas por coma)</span>
          <input
            name="cc"
            maxLength={2000}
            defaultValue={borrador?.cc?.join(', ') ?? ''}
            className={field}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span>CCO (opcional: copia oculta, los demás no la ven)</span>
          <input
            name="cco"
            maxLength={2000}
            defaultValue={borrador?.cco?.join(', ') ?? ''}
            className={field}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span>Asunto</span>
          <input
            name="asunto"
            maxLength={998}
            defaultValue={borrador?.asunto ?? plantilla?.asunto ?? ''}
            className={field}
          />
        </label>
        <MailEditor
          name="html"
          label="Mensaje"
          initialHtml={startHtml(borrador, plantilla, firma)}
          resetKey={from}
          minHeight="16rem"
        />
        <MailAttachments kept={borrador?.adjuntos} />
        <SendButtons busy={busy} scheduledFor={borrador?.programadoPara} />
        <div className="flex flex-wrap gap-2">
          {borrador ? (
            <button
              type="submit"
              name="modo"
              value="eliminar"
              formNoValidate
              className={button}
              disabled={busy}
            >
              Eliminar borrador
            </button>
          ) : null}
          <Link to={`/${lang}/platform-admin/correo`} className={button}>
            Cancelar
          </Link>
        </div>
      </Form>
    </PlatformShell>
  );
}

/** What the editor starts with: the draft, the template and signature, or just the signature. */
function startHtml(
  borrador: Draft | null,
  plantilla: MailTemplate | null,
  firma: string | null | undefined,
): string {
  if (borrador) return borrador.html ?? '';
  if (plantilla) return templateBody(plantilla.html, firma);
  return startingBody(firma);
}

/** Starts the mail from a template: the page reloads with it (what was typed is replaced). */
function TemplatePicker({
  plantillas,
  chosen,
}: Readonly<{ plantillas: TemplateSummary[]; chosen?: string }>) {
  return (
    <Form method="get" className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">
        <span>Empezar desde una plantilla</span>
        <select name="plantilla" defaultValue={chosen ?? ''} className={field}>
          {plantillas.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className={button}>
        Usar plantilla
      </button>
    </Form>
  );
}

function DraftNotices({
  borrador,
  params,
}: Readonly<{ borrador: Draft | null; params: URLSearchParams }>) {
  const left = Number(params.get('omitidos') ?? 0);
  const leftOut = left === 1 ? 'Un adjunto no entró' : `${left} adjuntos no entraron`;
  return (
    <>
      {params.get('reenviado') === '1' ? (
        <output className="block text-sm">
          Escribí para quién es y mandalo.
          {left > 0 ? ` ${leftOut} (programas, o más de 10 MB cada uno o 20 MB entre todos).` : ''}
        </output>
      ) : null}
      {params.get('deshecho') === '1' ? (
        <output className="block text-[color:var(--status-success-strong)]">
          Listo, no se envió. Quedó en Borradores.
        </output>
      ) : null}
      {borrador?.errorMensaje ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          {borrador.errorMensaje}
        </p>
      ) : null}
      {borrador?.programadoPara ? (
        <p className="text-sm">
          Programado para el {formatDateTime(borrador.programadoPara)}. Si lo cambiás, sale cuando
          elijas al guardar; «Guardar borrador» lo saca de la programación.
        </p>
      ) : null}
    </>
  );
}
