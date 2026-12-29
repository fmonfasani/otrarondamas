import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { formatDateTime, formatMoney } from '~/utils/format';
import { paginate } from '~/utils/panel-list';
import { methodName } from '~/utils/reports';
import {
  REFUND_ERRORS,
  refundReference,
  refundSource,
  refundStateLabel,
  refundView,
  type RefundRow,
} from '~/utils/refunds';

export const meta: MetaFunction = () => [{ title: 'Reembolsos · Wapsell' }];
export const handle = { pageHeader: true };

/**
 * D-PAY-05 A + D-PAY-13 A — the refunds tray: what is left to give back by hand and the Mercado
 * Pago refunds that failed, so none is forgotten. Owner and Admin (PAYMENTS_REFUND).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const vista = refundView(params.get('vista'));
  try {
    const refunds = await apiRequest<RefundRow[]>(token, `/cobros/reembolsos?vista=${vista}`);
    return data({ page: paginate(refunds, params.get('pagina')), vista, denied: false, error: null as string | null });
  } catch (error) {
    if (error instanceof ApiError) {
      return data({
        page: paginate([] as RefundRow[], null),
        vista,
        denied: error.status === 403,
        error: error.status === 403 ? null : 'No pudimos cargar los reembolsos. Probá de nuevo.',
      });
    }
    throw error;
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const id = String(form.get('id') ?? '');
  const origen = form.get('origen') === 'pedido' ? 'pedido' : 'devolucion';
  try {
    if (intent === 'retry') {
      await apiRequest(token, `/cobros/reembolsos/pedido/${encodeURIComponent(id)}/reintentar`, { method: 'POST' });
      return data({ ok: true, id, message: 'Listo: Mercado Pago lo vuelve a intentar en menos de un minuto.' });
    }
    const input = refundReference(form);
    if (!input.ok) return data({ ok: false, id, message: input.message }, { status: 400 });
    await apiRequest(token, `/cobros/reembolsos/${origen}/${encodeURIComponent(id)}/confirmar`, {
      method: 'POST',
      body: JSON.stringify({ referencia: input.referencia, ...(input.nota ? { nota: input.nota } : {}) }),
    });
    return data({ ok: true, id, message: `Listo: quedó registrado como devuelto (N.º ${input.referencia}).` });
  } catch (error) {
    if (error instanceof ApiError) {
      return data({ ok: false, id, message: REFUND_ERRORS[error.message] ?? error.message }, { status: error.status });
    }
    throw error;
  }
}

export default function RefundsTray() {
  const { page, vista, denied, error } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader eyebrow="Cobros" title="Reembolsos" lead="Plata para devolver a clientes: las que van a mano y las que Mercado Pago no pudo hacer." />

      <nav className="ws-filters" aria-label="Vista de reembolsos">
        <Link className={`ws-chip ${vista === 'pendientes' ? 'ws-chip--secondary' : 'ws-chip--muted'}`} to="?vista=pendientes" aria-current={vista === 'pendientes' ? 'page' : undefined}>
          Para hacer
        </Link>
        <Link className={`ws-chip ${vista === 'hechos' ? 'ws-chip--secondary' : 'ws-chip--muted'}`} to="?vista=hechos" aria-current={vista === 'hechos' ? 'page' : undefined}>
          Hechos
        </Link>
      </nav>

      {denied && <p className="ws-alert" role="alert">Tu rol no puede gestionar reembolsos.</p>}
      {error && <p className="ws-alert" role="alert">{error}</p>}
      {result?.message ? <output className={result.ok ? 'ws-notice' : 'ws-alert'}>{result.message}</output> : null}

      <section className="ws-card ws-card--table" aria-labelledby="refunds-title">
        <h2 id="refunds-title" className="ws-card__title">{vista === 'hechos' ? 'Reembolsos hechos' : 'Reembolsos para hacer'}</h2>
        {page.total === 0 ? (
          <p className="ws-empty">{vista === 'hechos' ? 'Todavía no hay reembolsos hechos a mano.' : 'No hay devoluciones de plata pendientes.'}</p>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--list">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>De qué es</th>
                  <th>Medio</th>
                  <th>Estado</th>
                  <th>Detalle</th>
                  <th className="is-num">Monto</th>
                  <th className="is-actions">Acción</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((r) => {
                  const state = refundStateLabel(r);
                  const source = refundSource(r);
                  return (
                    <tr key={`${r.origen}-${r.id}`}>
                      <td>{formatDateTime(r.resueltoAt ?? r.createdAt)}</td>
                      <td><Link to={source.to}>{source.label}</Link></td>
                      <td>{r.medio ? methodName(r.medio) : '—'}</td>
                      <td><StatusPill tone={state.tone}>{state.label}</StatusPill></td>
                      <td>{r.referencia ? `N.º ${r.referencia.replace(/^manual:/, '')}` : (r.motivo ?? '—')}</td>
                      <td className="is-num ws-table__strong">{formatMoney(r.monto)}</td>
                      <td className="is-actions">
                        {r.accion === 'reintentar' && (
                          <Form method="post">
                            <input type="hidden" name="intent" value="retry" />
                            <input type="hidden" name="id" value={r.id} />
                            <button type="submit" className="ws-button ws-button--auto" disabled={busy}>Reintentar</button>
                          </Form>
                        )}
                        {r.accion && (
                          <details>
                            <summary>Ya lo devolví</summary>
                            <Form method="post" className="ws-form">
                              <input type="hidden" name="intent" value="confirm" />
                              <input type="hidden" name="id" value={r.id} />
                              <input type="hidden" name="origen" value={r.origen} />
                              <label className="ws-field">
                                <span className="ws-field__label">N.º de operación</span>
                                <span className="ws-field__control">
                                  <input name="referencia" required minLength={3} maxLength={100} />
                                </span>
                              </label>
                              <label className="ws-field">
                                <span className="ws-field__label">Nota (opcional)</span>
                                <span className="ws-field__control">
                                  <input name="nota" maxLength={300} />
                                </span>
                              </label>
                              <button type="submit" className="ws-button ws-button--primary ws-button--auto" disabled={busy}>
                                Confirmar devolución de {formatMoney(r.monto)}
                              </button>
                            </Form>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} noun={page.total === 1 ? 'reembolso' : 'reembolsos'} />
      </section>
    </div>
  );
}
