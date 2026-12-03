import {
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from '@remix-run/node';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useParams,
} from '@remix-run/react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { platformRequest } from '~/utils/platform';
import { formatDateTime } from '~/utils/format';
import {
  PEDIDO_ESTADOS,
  estadoOf,
  nextStates,
  tipoLabel,
  type PedidoWapsell,
} from '~/utils/pedidos-wapsell';

export const meta: MetaFunction = () => [{ title: 'Pedidos · Plataforma · Wapsell' }];

const FILTERS: Array<[string, string]> = [
  ['', 'Todos'],
  ['ABIERTO', 'Recibidos'],
  ['EN_CURSO', 'En curso'],
  ['RESUELTO', 'Resueltos'],
  ['RECHAZADO', 'Rechazados'],
];

/** OR-B4-060 C3 — what the Businesses asked Wapsell; the team moves them on and answers. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const estado = new URL(request.url).searchParams.get('estado') ?? '';
  const valid = FILTERS.some(([value]) => value === estado) ? estado : '';
  const pedidos = await platformRequest<PedidoWapsell[]>(
    token,
    `/pedidos${valid ? `?estado=${valid}` : ''}`,
  );
  return json({ pedidos, estado: valid });
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const id = String(form.get('id') ?? '');
  const estado = String(form.get('estado') ?? '');
  const respuesta = String(form.get('respuesta') ?? '').trim();
  try {
    await apiRequest(token, `/platform-admin/pedidos/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(respuesta ? { estado, respuesta } : { estado }),
    });
    return json({ ok: true, id, message: `Pedido pasado a «${estadoOf(estado).label}».` });
  } catch (error) {
    if (error instanceof ApiError)
      return json({ ok: false, id, message: error.message }, { status: error.status });
    throw error;
  }
}

const chip = 'rounded-full px-3 py-1 text-xs font-semibold';
const TONE: Record<string, string> = {
  warning: 'bg-[color:var(--status-warning-bg)] text-[color:var(--text-primary)]',
  secondary: 'bg-[color:var(--action-info-subtle)] text-[color:var(--text-primary)]',
  success: 'bg-[color:var(--status-success-bg)] text-[color:var(--text-primary)]',
  danger: 'bg-[color:var(--status-danger-bg)] text-[color:var(--action-primary-strong)]',
  muted: 'bg-[color:var(--background-default)] text-[color:var(--text-secondary)]',
};

export default function PlatformPedidos() {
  const { pedidos, estado } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es' } = useParams();
  return (
    <PlatformShell
      title="Pedidos de los negocios"
      subtitle="Cambios de roles y otros pedidos a Wapsell"
    >
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Filtrar por estado">
        {FILTERS.map(([value, label]) => (
          <Link
            key={value || 'all'}
            to={value ? `?estado=${value}` : '.'}
            className={`rounded-full border px-4 py-2 text-sm ${value === estado ? 'border-[color:var(--action-primary)] bg-[color:var(--status-danger-bg)] font-semibold' : 'border-[color:var(--border-default)] bg-[color:var(--surface-card)] text-[color:var(--text-secondary)]'}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      {pedidos.length === 0 && (
        <p className="text-[color:var(--text-secondary)]">No hay pedidos acá.</p>
      )}
      <ul className="grid gap-4">
        {pedidos.map((p) => {
          const tone = TONE[PEDIDO_ESTADOS[p.estado]?.tone ?? 'muted'];
          const moves = nextStates(p.estado);
          return (
            <li
              key={p.id}
              className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b>{p.asunto}</b>
                <span className={`${chip} ${tone}`}>{estadoOf(p.estado).label}</span>
              </div>
              <p className="mt-1 text-sm text-[color:var(--text-secondary)]">
                {p.negocio ? (
                  <Link className="underline" to={`/${lang}/platform-admin/negocios`}>
                    {p.negocio.nombre}
                  </Link>
                ) : null}{' '}
                · {tipoLabel(p.tipo)} · {formatDateTime(p.createdAt)}
                {p.atendidoPor ? ` · atendido por ${p.atendidoPor}` : ''}
                {p.empresaId && (p.tipo === 'CAMBIO_ROL' || p.tipo === 'ROL_NUEVO') ? (
                  <>
                    {' · '}
                    <Link
                      className="font-medium underline"
                      to={`/${lang}/platform-admin/negocios/${p.empresaId}/roles`}
                    >
                      Diseñar sus roles
                    </Link>
                  </>
                ) : null}
              </p>
              <p className="mt-3 whitespace-pre-line">{p.detalle}</p>
              {p.respuesta && (
                <p className="mt-3 text-sm">
                  <b>Respuesta:</b> {p.respuesta}
                </p>
              )}
              {result && result.id === p.id && (
                <p role={result.ok ? 'status' : 'alert'} className="mt-3 text-sm font-medium">
                  {result.message}
                </p>
              )}
              {moves.length > 0 && (
                <Form method="post" className="mt-4 grid gap-3">
                  <input type="hidden" name="id" value={p.id} />
                  <textarea
                    name="respuesta"
                    rows={2}
                    maxLength={2000}
                    placeholder="Respuesta para el negocio (obligatoria al cerrar)"
                    className="rounded-xl border border-[color:var(--border-default)] p-3 text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    {moves.map((m) => (
                      <button
                        key={m}
                        name="estado"
                        value={m}
                        disabled={busy}
                        className="rounded-full border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold hover:bg-[color:var(--background-default)]"
                      >
                        Pasar a «{estadoOf(m).label}»
                      </button>
                    ))}
                  </div>
                </Form>
              )}
            </li>
          );
        })}
      </ul>
    </PlatformShell>
  );
}
