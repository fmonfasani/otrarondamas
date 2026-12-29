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
import { MailEditor } from '~/components/platform/MailEditor';
import { SendButtons } from '~/components/platform/MailSendControls';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import { formatDateTime } from '~/utils/format';
import {
  addressList,
  afterSend,
  sendChoice,
  startingBody,
  type Draft,
  type Mailbox,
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
  const draftId = new URL(request.url).searchParams.get('borrador');
  const [{ buzones }, borrador] = await Promise.all([
    platformRequest<{ buzones: Mailbox[] }>(token, '/correo/buzones'),
    draftId
      ? platformRequest<Draft>(token, `/correo/borradores/${encodeURIComponent(draftId)}`)
      : Promise.resolve(null),
  ]);
  return data(
    { buzones: buzones.filter((b) => b.activo), borrador },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

type ActionData = { message: string };

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const base = `/${params.lang ?? 'es'}/platform-admin/correo`;
  const draftId = encodeURIComponent(String(form.get('borrador') ?? ''));
  const fail = (message: string, status = 400) => data<ActionData>({ message }, { status });
  try {
    if (form.get('modo') === 'eliminar' && draftId) {
      await apiRequest(token, `/platform-admin/correo/borradores/${draftId}`, { method: 'DELETE' });
      return redirect(`${base}?ver=borradores&eliminado=1`);
    }
    const choice = sendChoice(form);
    if ('error' in choice) return fail(choice.error);
    const body = {
      para: String(form.get('para') ?? '').trim(),
      cc: addressList(String(form.get('cc') ?? '')),
      cco: addressList(String(form.get('cco') ?? '')),
      asunto: String(form.get('asunto') ?? '').trim(),
      html: String(form.get('html') ?? '').trim(),
      ...choice,
    };
    if (choice.modo !== 'borrador' && (!body.para || !body.html))
      return fail('Completá para quién es y el mensaje.');
    const path = draftId
      ? `/platform-admin/correo/borradores/${draftId}`
      : `/platform-admin/correo/buzones/${encodeURIComponent(String(form.get('buzon') ?? ''))}/redactar`;
    const saved = await apiRequest<{ id: string; programadoPara: string | null }>(token, path, {
      method: draftId ? 'PUT' : 'POST',
      body: JSON.stringify(body),
    });
    return redirect(afterSend(base, saved, choice.modo));
  } catch (error) {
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
  const { buzones, borrador } = useLoaderData<typeof loader>();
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
  return (
    <PlatformShell title={borrador ? 'Borrador' : 'Nuevo correo'}>
      <DraftNotices borrador={borrador} undone={params.get('deshecho') === '1'} />
      {failed ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          {failed.message}
        </p>
      ) : null}
      <Form method="post" className={`${card} grid gap-3`}>
        {borrador ? (
          <>
            <input type="hidden" name="borrador" value={borrador.id} />
            <p className="text-sm">Desde {fromAddress}</p>
          </>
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
            defaultValue={borrador?.asunto ?? ''}
            className={field}
          />
        </label>
        <MailEditor
          name="html"
          label="Mensaje"
          initialHtml={borrador ? (borrador.html ?? '') : startingBody(firma)}
          resetKey={from}
          minHeight="16rem"
        />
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

function DraftNotices({ borrador, undone }: Readonly<{ borrador: Draft | null; undone: boolean }>) {
  return (
    <>
      {undone ? (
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
