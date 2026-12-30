import {
  data,
  Form,
  Link,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  useParams,
  useSearchParams,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import { formatDateTime } from '~/utils/format';
import {
  campaignStateText,
  type CampaignSummary,
  type MassList,
  type MassStatus,
} from '~/utils/mass-mail';
import { formText } from '~/utils/platform-mail';

export const meta: MetaFunction = () => [
  { title: 'Envíos masivos · Correo · Plataforma · Wapsell' },
];
export { mergeRouteHeaders as headers } from '~/utils/route-headers.server';

/**
 * SSD-MAIL-001 v0.8 — mass mail: the administrator's own lists (people who agreed to get
 * Wapsell's news, D-MAIL-09 A) and the campaigns sent to them, slowly and with a one-click
 * unsubscribe (D-MAIL-10/11 A).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [estado, { listas }, { campanas }] = await Promise.all([
    platformRequest<MassStatus>(token, '/correo/masivos/estado'),
    platformRequest<{ listas: MassList[] }>(token, '/correo/masivos/listas'),
    platformRequest<{ campanas: CampaignSummary[] }>(token, '/correo/masivos/campanas'),
  ]);
  return data({ estado, listas, campanas }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const nombre = formText(form, 'nombre').trim();
  if (!nombre) return data({ message: 'Poné un nombre a la lista.' }, { status: 400 });
  try {
    const lista = await apiRequest<{ id: string }>(token, '/platform-admin/correo/masivos/listas', {
      method: 'POST',
      body: JSON.stringify({ nombre }),
    });
    return redirect(
      `/${params.lang ?? 'es'}/platform-admin/correo/masivos/listas/${lista.id}?creada=1`,
    );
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
  ['listaEliminada', 'Listo, borramos la lista.'],
  ['campanaEliminada', 'Listo, borramos la campaña.'],
];

export default function PlatformMassMail() {
  const { estado, listas, campanas } = useLoaderData<typeof loader>();
  const failed = useActionData<typeof action>();
  const [params] = useSearchParams();
  const { lang = 'es' } = useParams();
  const busy = useNavigation().state !== 'idle';
  const here = `/${lang}/platform-admin/correo/masivos`;
  return (
    <PlatformShell
      title="Envíos masivos"
      subtitle="Novedades de Wapsell a tus listas: salen de a poco y con la baja de un clic."
    >
      <div className="flex flex-wrap gap-2">
        <Link to={`/${lang}/platform-admin/correo`} className={button}>
          Volver a Correo
        </Link>
        {listas.length ? (
          <Link to={`${here}/campanas/nueva`} className={button}>
            Nueva campaña
          </Link>
        ) : null}
      </div>
      {estado.remitente ? (
        <p className={soft}>
          Salen desde {estado.remitente}, hasta {estado.topeDiario} correos por día.
        </p>
      ) : (
        <p role="alert" className="text-[color:var(--status-warning-strong)]">
          Todavía no están configurados el remitente ni la clave de baja: podés armar listas y
          campañas, pero no mandarlas.
        </p>
      )}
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

      <section className={`${card} grid gap-3`} aria-labelledby="listas">
        <h2 id="listas" className="text-base font-semibold">
          Listas
        </h2>
        <p className={soft}>
          Solo gente que aceptó recibir novedades de Wapsell. Nunca clientes de los negocios.
        </p>
        {listas.length === 0 ? (
          <p className={soft}>Todavía no tenés listas.</p>
        ) : (
          <ul className="grid gap-1">
            {listas.map((lista) => (
              <li key={lista.id} className="flex flex-wrap items-baseline gap-x-3">
                <Link className="font-semibold underline" to={`${here}/listas/${lista.id}`}>
                  {lista.nombre}
                </Link>
                <span className={soft}>
                  {lista.contactos === 1 ? '1 persona' : `${lista.contactos} personas`}
                </span>
              </li>
            ))}
          </ul>
        )}
        <Form method="post" className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">
            <span>Nueva lista</span>
            <input name="nombre" required maxLength={120} className={field} />
          </label>
          <button type="submit" className={button} disabled={busy}>
            Crear lista
          </button>
        </Form>
      </section>

      <section className={`${card} grid gap-3`} aria-labelledby="campanas">
        <h2 id="campanas" className="text-base font-semibold">
          Campañas
        </h2>
        {campanas.length === 0 ? (
          <p className={soft}>Todavía no mandaste campañas.</p>
        ) : (
          <ul className="grid gap-2">
            {campanas.map((campana) => (
              <li key={campana.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <Link
                  className="min-w-0 flex-1 truncate font-semibold underline"
                  to={`${here}/campanas/${campana.id}`}
                >
                  {campana.asunto || '(sin asunto)'}
                </Link>
                <span className={soft}>A {campana.lista.nombre}</span>
                <span className={soft}>{campaignStateText(campana, formatDateTime)}</span>
                {campana.envios?.ENVIADO ? (
                  <span className={soft}>Abiertos: {campana.envios.abiertos ?? 0}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </PlatformShell>
  );
}
