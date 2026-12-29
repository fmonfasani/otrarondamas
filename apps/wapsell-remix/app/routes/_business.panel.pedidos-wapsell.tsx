import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PageHeader } from '~/components/panel/PageParts';
import { formatDateTime } from '~/utils/format';
import {
  PEDIDO_TIPOS,
  estadoOf,
  pedidoFrom,
  tipoLabel,
  type PedidoWapsell,
} from '~/utils/pedidos-wapsell';

export const meta: MetaFunction = () => [{ title: 'Pedidos a Wapsell · Wapsell' }];
export const handle = { pageHeader: true };

/**
 * Pedidos a Wapsell — OR-B4-060 C3 (Owner 2026-12-03): «the Owner assigns, Wapsell designs».
 * The Owner asks for a role change, a new role or anything else, and follows the answer here.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const pedidos = await apiRequest<PedidoWapsell[]>(token, '/pedidos-wapsell');
    return data({ pedidos, denied: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 403)
      return data({ pedidos: [], denied: true });
    throw error;
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const parsed = pedidoFrom(await request.formData());
  if (!parsed.ok) return data({ ok: false, message: parsed.message }, { status: 400 });
  try {
    await apiRequest(token, '/pedidos-wapsell', {
      method: 'POST',
      body: JSON.stringify(parsed.body),
    });
    return data({ ok: true, message: 'Listo, Wapsell recibió tu pedido. Te respondemos acá.' });
  } catch (error) {
    if (error instanceof ApiError)
      return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

export default function PedidosWapsell() {
  const { pedidos, denied } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  if (denied) {
    return (
      <>
        <PageHeader eyebrow="Ajustes" title="Pedidos a Wapsell" />
        <p className="ws-alert" role="alert">
          Solo el Owner hace pedidos a Wapsell.
        </p>
      </>
    );
  }
  return (
    <>
      <PageHeader eyebrow="Ajustes" title="Pedidos a Wapsell" />
      <p className="ws-notice">
        Vos asignás los roles de tu equipo; qué puede hacer cada rol lo configura Wapsell. Si
        necesitás cambiar un rol o uno nuevo, pedilo acá y te respondemos en esta misma página.
      </p>
      {result &&
        (result.ok ? (
          <output className="ws-notice">{result.message}</output>
        ) : (
          <p className="ws-alert" role="alert">
            {result.message}
          </p>
        ))}

      <section className="ws-card" aria-labelledby="pedido-nuevo">
        <h2 id="pedido-nuevo" className="ws-card__title">
          Hacer un pedido
        </h2>
        <Form method="post" className="ws-form" key={result?.ok ? 'sent' : 'form'}>
          <label className="ws-field">
            <span className="ws-field__label">Qué necesitás</span>
            <span className="ws-field__control">
              <select name="tipo" defaultValue="ROL_NUEVO">
                {PEDIDO_TIPOS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Título</span>
            <span className="ws-field__control">
              <input
                name="asunto"
                required
                minLength={5}
                maxLength={120}
                placeholder="Ej.: Cajero de fin de semana"
              />
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Contanos qué tiene que poder hacer (y qué no)</span>
            <span className="ws-field__control">
              <textarea name="detalle" required minLength={10} maxLength={2000} rows={4} />
            </span>
          </label>
          <button
            className="ws-button ws-button--primary ws-button--auto"
            type="submit"
            disabled={busy}
          >
            Enviar a Wapsell
          </button>
        </Form>
      </section>

      <section className="ws-card" aria-labelledby="pedidos-lista">
        <h2 id="pedidos-lista" className="ws-card__title">
          Tus pedidos
        </h2>
        {pedidos.length === 0 && <p className="ws-meta">Todavía no hiciste pedidos.</p>}
        <ul className="ws-requests">
          {pedidos.map((p) => {
            const estado = estadoOf(p.estado);
            return (
              <li key={p.id} className="ws-requests__item">
                <div className="ws-requests__head">
                  <b>{p.asunto}</b>
                  <span className={`ws-chip ws-chip--${estado.tone}`}>{estado.label}</span>
                </div>
                <small className="ws-meta">
                  {tipoLabel(p.tipo)} · {formatDateTime(p.createdAt)}
                </small>
                <p>{p.detalle}</p>
                {p.respuesta && (
                  <p className="ws-requests__answer">
                    <b>Respuesta de Wapsell:</b> {p.respuesta}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
