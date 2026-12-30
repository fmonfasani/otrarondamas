import {
  Form,
  Link,
  data,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  useParams,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { MailEditor } from '~/components/platform/MailEditor';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import { STEP_DAYS_MAX, stepWhen, type SeriesStepFull } from '~/utils/mass-mail';
import { formText, type MailTemplate, type TemplateSummary } from '~/utils/platform-mail';

export const meta: MetaFunction = () => [
  { title: 'Correo de la serie · Envíos masivos · Plataforma · Wapsell' },
];
export { mergeRouteHeaders as headers } from '~/utils/route-headers.server';

const NEW = 'nuevo';

/**
 * SSD-MAIL-001 v0.9 (D-MAIL-13 A) — one mail of a list's series: how many days after joining it
 * goes (0: the welcome), its subject and its text. `?plantilla=<id>` starts a new one from a
 * template.
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const lista = encodeURIComponent(params.id ?? '');
  const id = params.pasoId ?? NEW;
  const templateId = id === NEW ? new URL(request.url).searchParams.get('plantilla') : null;
  const [{ plantillas }, paso, plantilla] = await Promise.all([
    platformRequest<{ plantillas: TemplateSummary[] }>(token, '/correo/plantillas'),
    id === NEW
      ? Promise.resolve(null)
      : platformRequest<SeriesStepFull>(
          token,
          `/correo/masivos/listas/${lista}/serie/pasos/${encodeURIComponent(id)}`,
        ),
    templateId
      ? platformRequest<MailTemplate>(token, `/correo/plantillas/${encodeURIComponent(templateId)}`)
      : Promise.resolve(null),
  ]);
  return data(
    { plantillas, paso, plantilla },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const lista = encodeURIComponent(params.id ?? '');
  const api = `/platform-admin/correo/masivos/listas/${lista}/serie/pasos`;
  const back = `/${params.lang ?? 'es'}/platform-admin/correo/masivos/listas/${lista}`;
  const existing =
    params.pasoId && params.pasoId !== NEW ? encodeURIComponent(params.pasoId) : null;
  try {
    if (existing && formText(form, 'intent') === 'eliminar') {
      await apiRequest(token, `${api}/${existing}`, { method: 'DELETE' });
      return redirect(`${back}?pasoEliminado=1`);
    }
    const dias = Number(formText(form, 'dias'));
    if (!Number.isInteger(dias) || dias < 0 || dias > STEP_DAYS_MAX) {
      return data({ message: `Los días van de 0 a ${STEP_DAYS_MAX}.` }, { status: 400 });
    }
    await apiRequest(token, existing ? `${api}/${existing}` : api, {
      method: existing ? 'PUT' : 'POST',
      body: JSON.stringify({
        dias,
        asunto: formText(form, 'asunto').trim(),
        html: formText(form, 'html').trim(),
      }),
    });
    return redirect(`${back}?pasoGuardado=1`);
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

export default function PlatformMassSeriesStep() {
  const { plantillas, paso, plantilla } = useLoaderData<typeof loader>();
  const failed = useActionData<typeof action>();
  const { lang = 'es', id = '' } = useParams();
  const busy = useNavigation().state !== 'idle';
  const back = `/${lang}/platform-admin/correo/masivos/listas/${id}`;
  const resetKey = plantilla?.id ?? paso?.id ?? NEW;
  return (
    <PlatformShell
      title={paso ? paso.asunto || '(sin asunto)' : 'Nuevo correo de la serie'}
      subtitle={paso ? stepWhen(paso.dias) : undefined}
    >
      <div className="flex flex-wrap gap-2">
        <Link to={back} className={button}>
          Volver a la lista
        </Link>
      </div>
      {failed ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          {failed.message}
        </p>
      ) : null}

      {!paso && plantillas.length ? (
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

      <Form method="post" className={`${card} grid gap-3`} key={resetKey}>
        <label className="grid gap-1 text-sm">
          <span>Días después de entrar a la lista (0 es la bienvenida, al entrar)</span>
          <input
            name="dias"
            type="number"
            required
            min={0}
            max={STEP_DAYS_MAX}
            step={1}
            defaultValue={paso?.dias ?? 0}
            className={`${field} w-32`}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span>Asunto</span>
          <input
            name="asunto"
            required
            maxLength={998}
            defaultValue={paso?.asunto || plantilla?.asunto || ''}
            className={field}
          />
        </label>
        <MailEditor
          name="html"
          label="Texto"
          initialHtml={paso?.html || plantilla?.html || '<p></p>'}
          resetKey={resetKey}
          minHeight="16rem"
        />
        <p className={soft}>
          Escribí {'{{nombre}}'} donde va el nombre de cada persona. Al final agregamos solos el
          enlace «Darme de baja». Un cambio vale para los que todavía no salieron.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={button} disabled={busy}>
            Guardar
          </button>
          {paso ? (
            <button
              type="submit"
              name="intent"
              value="eliminar"
              formNoValidate
              className="text-sm underline"
              disabled={busy}
            >
              Sacar de la serie
            </button>
          ) : null}
        </div>
      </Form>
    </PlatformShell>
  );
}
