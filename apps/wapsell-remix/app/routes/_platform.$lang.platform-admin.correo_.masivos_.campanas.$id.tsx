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
import { MailEditor } from '~/components/platform/MailEditor';
import { SendButtons } from '~/components/platform/MailSendControls';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import { formatDateTime } from '~/utils/format';
import {
  REPEAT_OPTIONS,
  asRepeat,
  campaignMissText,
  openText,
  campaignStateText,
  repeatText,
  type Campaign,
  type MassList,
} from '~/utils/mass-mail';
import {
  formText,
  mailFrameDocument,
  sendChoice,
  type MailTemplate,
  type TemplateSummary,
} from '~/utils/platform-mail';

export const meta: MetaFunction = () => [
  { title: 'Campaña · Envíos masivos · Plataforma · Wapsell' },
];
export { mergeRouteHeaders as headers } from '~/utils/route-headers.server';

const NEW = 'nueva';

/**
 * SSD-MAIL-001 v0.8 — a campaign: a subject and a text («{{nombre}}» becomes each person's name)
 * to one list, now or at a day and time. Only a draft changes; a scheduled or sending one can be
 * stopped. `?plantilla=<id>` starts a new one from a template.
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = params.id ?? NEW;
  const templateId = id === NEW ? new URL(request.url).searchParams.get('plantilla') : null;
  const [{ listas }, { plantillas }, campana, plantilla] = await Promise.all([
    platformRequest<{ listas: MassList[] }>(token, '/correo/masivos/listas'),
    platformRequest<{ plantillas: TemplateSummary[] }>(token, '/correo/plantillas'),
    id === NEW
      ? Promise.resolve(null)
      : platformRequest<Campaign>(token, `/correo/masivos/campanas/${encodeURIComponent(id)}`),
    templateId
      ? platformRequest<MailTemplate>(token, `/correo/plantillas/${encodeURIComponent(templateId)}`)
      : Promise.resolve(null),
  ]);
  return data(
    { listas, plantillas, campana, plantilla },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

/** Saves the campaign from the form, then sends or schedules it unless it is only kept. */
async function saveCampaign(token: string, form: FormData, here: string, existing: string | null) {
  const api = '/platform-admin/correo/masivos/campanas';
  const choice = sendChoice(form);
  if ('error' in choice) return data({ message: choice.error }, { status: 400 });
  const body = JSON.stringify({
    listaId: formText(form, 'listaId'),
    asunto: formText(form, 'asunto').trim(),
    html: formText(form, 'html').trim(),
    repetir: asRepeat(formText(form, 'repetir')),
  });
  if (!formText(form, 'listaId')) return data({ message: 'Elegí la lista.' }, { status: 400 });
  const saved = await apiRequest<{ id: string }>(token, existing ? `${api}/${existing}` : api, {
    method: existing ? 'PUT' : 'POST',
    body,
  });
  const id = encodeURIComponent(saved.id);
  if (choice.modo === 'borrador') return redirect(`${here}/campanas/${id}?guardada=1`);
  try {
    await apiRequest(token, `${api}/${id}/enviar`, {
      method: 'POST',
      body: JSON.stringify(choice.enviarEn ? { enviarEn: choice.enviarEn } : {}),
    });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // The campaign is kept as a draft; the page says why it did not go.
    const query = new URLSearchParams({ guardada: '1', fallo: error.message });
    return redirect(`${here}/campanas/${id}?${query.toString()}`);
  }
  const done = choice.modo === 'programar' ? 'programada' : 'enviada';
  return redirect(`${here}/campanas/${id}?${done}=1`);
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const here = `/${params.lang ?? 'es'}/platform-admin/correo/masivos`;
  const api = '/platform-admin/correo/masivos/campanas';
  const existing = params.id && params.id !== NEW ? encodeURIComponent(params.id) : null;
  const intent = formText(form, 'intent');
  try {
    if (existing && intent === 'frenar') {
      await apiRequest(token, `${api}/${existing}/frenar`, { method: 'POST' });
      return redirect(`${here}/campanas/${existing}?frenada=1`);
    }
    if (existing && intent === 'eliminar') {
      await apiRequest(token, `${api}/${existing}`, { method: 'DELETE' });
      return redirect(`${here}?campanaEliminada=1`);
    }
    return await saveCampaign(token, form, here, existing);
  } catch (error) {
    if (error instanceof ApiError)
      return data({ message: error.message }, { status: error.status });
    throw error;
  }
}

const card =
  'rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-4 sm:p-5';
const field = 'rounded-xl border border-[color:var(--border-default)] px-3 py-2';
const button =
  'rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold';
const soft = 'text-sm text-[color:var(--text-secondary)]';

const NOTICES: [string, string][] = [
  ['guardada', 'Listo, guardamos la campaña.'],
  ['enviada', 'Listo: empieza a salir en unos segundos, de a poco.'],
  ['programada', 'Listo, quedó programada.'],
  ['frenada', 'Listo, la frenamos.'],
];

/** D-MAIL-14 A: that it repeats and when the next one is, or that it is the draft a repeat left. */
function RepeatNotes({ campana }: Readonly<{ campana: Campaign }>) {
  const repeats = repeatText(campana.repetir);
  return (
    <>
      {repeats ? (
        <p className={soft}>
          {repeats}: dos días antes de cada fecha aparece un borrador nuevo para revisar y enviar.
          {campana.siguienteEn
            ? ` El próximo es para el ${formatDateTime(campana.siguienteEn)}.`
            : ''}
        </p>
      ) : null}
      {campana.estado === 'BORRADOR' && campana.sugeridaPara ? (
        <p className={soft}>
          Es la que se repite: revisala y programala (sugerimos el{' '}
          {formatDateTime(campana.sugeridaPara)}).
        </p>
      ) : null}
    </>
  );
}

export default function PlatformMassCampaign() {
  const { listas, plantillas, campana, plantilla } = useLoaderData<typeof loader>();
  const failed = useActionData<typeof action>();
  const [params] = useSearchParams();
  const { lang = 'es' } = useParams();
  const busy = useNavigation().state !== 'idle';
  const back = `/${lang}/platform-admin/correo/masivos`;
  const editable = !campana || campana.estado === 'BORRADOR';
  const stoppable = campana?.estado === 'PROGRAMADA' || campana?.estado === 'ENVIANDO';
  const miss = campaignMissText(campana?.envios);
  const opens = campana?.envios
    ? openText(campana.envios.ENVIADO, campana.envios.abiertos, campana.envios.conClic)
    : null;
  const startHtml = campana?.html || plantilla?.html || '<p></p>';
  return (
    <PlatformShell
      title={campana ? campana.asunto || '(sin asunto)' : 'Nueva campaña'}
      subtitle={
        campana ? `A ${campana.lista} · ${campaignStateText(campana, formatDateTime)}` : undefined
      }
    >
      <div className="flex flex-wrap gap-2">
        <Link to={back} className={button}>
          Volver a Envíos masivos
        </Link>
      </div>
      {NOTICES.filter(([key]) => params.get(key) === '1').map(([key, text]) => (
        <output key={key} className="block text-[color:var(--status-success-strong)]">
          {text}
        </output>
      ))}
      {params.get('fallo') ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          No salió: {params.get('fallo')}
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          {failed.message}
        </p>
      ) : null}
      {miss ? <p className={soft}>{miss}</p> : null}
      {opens ? (
        <p className={soft}>
          {opens}. Es aproximado: algunos programas de correo no avisan cuando se abre.
        </p>
      ) : null}
      {campana ? <RepeatNotes campana={campana} /> : null}

      {stoppable ? (
        <Form method="post" className={`${card} grid gap-2`}>
          <p className={soft}>
            {campana?.estado === 'PROGRAMADA'
              ? 'Si la frenás, vuelve a borrador y la podés cambiar.'
              : 'Si la frenás, no le llega a quien todavía no la recibió.'}
          </p>
          <div>
            <button type="submit" name="intent" value="frenar" className={button} disabled={busy}>
              Frenar
            </button>
          </div>
        </Form>
      ) : null}

      {!campana && plantillas.length ? (
        <Form method="get" className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">
            <span>Empezar desde una plantilla</span>
            <select name="plantilla" defaultValue={plantilla?.id ?? ''} className={field}>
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
      ) : null}

      {editable ? (
        <Form
          method="post"
          className={`${card} grid gap-3`}
          key={plantilla?.id ?? campana?.id ?? NEW}
        >
          <label className="grid gap-1 text-sm">
            <span>Lista</span>
            <select name="listaId" required defaultValue={campana?.listaId ?? ''} className={field}>
              <option value="" disabled>
                Elegí una lista
              </option>
              {listas.map((lista) => (
                <option key={lista.id} value={lista.id}>
                  {lista.nombre} ({lista.contactos})
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>Asunto</span>
            <input
              name="asunto"
              required
              maxLength={998}
              defaultValue={campana?.asunto || plantilla?.asunto || ''}
              className={field}
            />
          </label>
          <MailEditor
            name="html"
            label="Texto"
            initialHtml={startHtml}
            resetKey={plantilla?.id ?? campana?.id ?? NEW}
            minHeight="16rem"
          />
          <p className={soft}>
            Escribí {'{{nombre}}'} donde va el nombre de cada persona. Al final agregamos solos el
            enlace «Darme de baja».
          </p>
          <label className="grid gap-1 text-sm">
            <span>Repetir</span>
            <select
              name="repetir"
              defaultValue={campana?.repetir ?? 'NUNCA'}
              className={`${field} w-fit`}
            >
              {REPEAT_OPTIONS.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <SendButtons busy={busy} scheduledFor={campana?.sugeridaPara} />
          {campana ? (
            <div>
              <button
                type="submit"
                name="intent"
                value="eliminar"
                formNoValidate
                className="text-sm underline"
                disabled={busy}
              >
                Borrar la campaña
              </button>
            </div>
          ) : null}
        </Form>
      ) : (
        <iframe
          title="Texto de la campaña"
          sandbox=""
          srcDoc={mailFrameDocument(campana?.html ?? '')}
          className="h-[60vh] w-full rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)]"
        />
      )}
    </PlatformShell>
  );
}
