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
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import { formatDateTime } from '~/utils/format';
import { formText, type MailTemplate, type TemplateSummary } from '~/utils/platform-mail';
import { mergeRouteHeaders } from '~/utils/route-headers.server';

export const meta: MetaFunction = () => [{ title: 'Plantillas · Correo · Plataforma · Wapsell' }];
export const headers = mergeRouteHeaders;

/**
 * SSD-MAIL-001 v0.7 — the administrator's own templates: a subject and a formatted body that a
 * new mail starts from. `?editar=<id>` opens one; `?nueva=1`, an empty one.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const editId = new URL(request.url).searchParams.get('editar');
  const [{ plantillas }, editing] = await Promise.all([
    platformRequest<{ plantillas: TemplateSummary[] }>(token, '/correo/plantillas'),
    editId
      ? platformRequest<MailTemplate>(token, `/correo/plantillas/${encodeURIComponent(editId)}`)
      : Promise.resolve(null),
  ]);
  return data({ plantillas, editing }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const base = `/${params.lang ?? 'es'}/platform-admin/correo/plantillas`;
  const id = formText(form, 'id');
  const path = `/platform-admin/correo/plantillas${id ? `/${encodeURIComponent(id)}` : ''}`;
  try {
    if (formText(form, 'intent') === 'eliminar' && id) {
      await apiRequest(token, path, { method: 'DELETE' });
      return redirect(`${base}?eliminada=1`);
    }
    const body = {
      nombre: formText(form, 'nombre').trim(),
      asunto: formText(form, 'asunto').trim(),
      html: formText(form, 'html').trim(),
    };
    if (!body.nombre || !body.html) {
      return data({ message: 'Poné un nombre y escribí el texto.' }, { status: 400 });
    }
    await apiRequest(token, path, { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) });
    return redirect(`${base}?guardada=1`);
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
  ['guardada', 'Listo, guardamos la plantilla.'],
  ['eliminada', 'Listo, borramos la plantilla.'],
];

export default function PlatformMailTemplates() {
  const { plantillas, editing } = useLoaderData<typeof loader>();
  const failed = useActionData<typeof action>();
  const [params] = useSearchParams();
  const { lang = 'es' } = useParams();
  const busy = useNavigation().state !== 'idle';
  const here = `/${lang}/platform-admin/correo/plantillas`;
  const open = editing !== null || params.get('nueva') === '1';
  return (
    <PlatformShell
      title="Plantillas"
      subtitle="Correos que escribís una vez y usás de nuevo al redactar."
    >
      <div className="flex flex-wrap gap-2">
        <Link to={`/${lang}/platform-admin/correo`} className={button}>
          Volver a Correo
        </Link>
        <Link to={`${here}?nueva=1`} className={button}>
          Nueva plantilla
        </Link>
      </div>
      {NOTICES.filter(([key]) => params.get(key) === '1').map(([key, text]) => (
        <output key={key} className="block text-[color:var(--status-success-strong)]">
          {text}
        </output>
      ))}
      {failed ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          {failed.message}
        </p>
      ) : null}

      {open ? (
        <Form method="post" className={`${card} grid gap-3`} key={editing?.id ?? 'nueva'}>
          <h2 className="text-base font-semibold">
            {editing ? 'Cambiar plantilla' : 'Nueva plantilla'}
          </h2>
          {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
          <label className="grid gap-1 text-sm">
            <span>Nombre (solo lo ves vos)</span>
            <input
              name="nombre"
              required
              maxLength={120}
              defaultValue={editing?.nombre ?? ''}
              className={field}
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span>Asunto (opcional)</span>
            <input
              name="asunto"
              maxLength={998}
              defaultValue={editing?.asunto ?? ''}
              className={field}
            />
          </label>
          <MailEditor
            name="html"
            label="Texto"
            initialHtml={editing?.html ?? '<p></p>'}
            resetKey={editing?.id ?? 'nueva'}
            minHeight="14rem"
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" name="intent" value="guardar" className={button} disabled={busy}>
              Guardar
            </button>
            {editing ? (
              <button
                type="submit"
                name="intent"
                value="eliminar"
                formNoValidate
                className={button}
                disabled={busy}
              >
                Eliminar
              </button>
            ) : null}
            <Link to={here} className={button}>
              Cancelar
            </Link>
          </div>
        </Form>
      ) : null}

      {plantillas.length === 0 ? (
        <p className={soft}>Todavía no tenés plantillas.</p>
      ) : (
        <ul className="grid gap-2">
          {plantillas.map((plantilla) => (
            <li
              key={plantilla.id}
              className={`${card} flex flex-wrap items-baseline gap-x-3 gap-y-1`}
            >
              <span className="min-w-0 flex-1 truncate font-semibold">{plantilla.nombre}</span>
              <span className={soft}>{plantilla.asunto || '(sin asunto)'}</span>
              <span className={soft}>Cambiada el {formatDateTime(plantilla.updatedAt)}</span>
              <span className="flex w-full flex-wrap gap-3 text-sm">
                <Link
                  className="underline"
                  to={`/${lang}/platform-admin/correo/nuevo?plantilla=${plantilla.id}`}
                >
                  Usar
                </Link>
                <Link className="underline" to={`${here}?editar=${plantilla.id}`}>
                  Cambiar
                </Link>
              </span>
            </li>
          ))}
        </ul>
      )}
    </PlatformShell>
  );
}
