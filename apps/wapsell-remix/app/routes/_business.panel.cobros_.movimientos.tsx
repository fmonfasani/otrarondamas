import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData } from 'react-router';
import { CalendarDays, CreditCard, Eye, ListFilter } from 'lucide-react';
import { PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { formatDateTime, formatMoney } from '~/utils/format';
import { PERIODS, methodName, periodFrom } from '~/utils/reports';
import {
  PAYMENT_METHOD_FILTERS,
  PAYMENT_STATE_FILTERS,
  approvedTotal,
  paymentOrigin,
  paymentState,
  paymentsQuery,
  type PaymentsPage,
} from '~/utils/payments';

export const meta: MetaFunction = () => [{ title: 'Cobros · Wapsell' }];
export const handle = { pageHeader: true };

const PAGE_SIZE = 25;

/**
 * D-PAY-11 — Cobros: every payment of the Business in a period, read only. Totals per method
 * count approved payments only, so they match Reportes. Never grouped by person (D-SAL-14).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const { desde, hasta, periodo } = periodFrom(params.has('periodo') || params.has('desde') ? params : new URLSearchParams('periodo=hoy'));
  const query = paymentsQuery(params, desde, hasta, PAGE_SIZE);
  const filters = { periodo, desde, hasta, medio: query.get('medio') ?? '', estado: query.get('estado') ?? '' };
  try {
    const payments = await apiRequest<PaymentsPage>(token, `/cobros/movimientos?${query.toString()}`);
    return data({ payments, filters, denied: false, error: null as string | null });
  } catch (error) {
    if (error instanceof ApiError) {
      return data({ payments: null, filters, denied: error.status === 403, error: error.status === 403 ? null : 'No pudimos cargar los cobros. Probá de nuevo.' });
    }
    throw error;
  }
}

export default function PaymentsList() {
  const { payments, filters, denied, error } = useLoaderData<typeof loader>();
  const total = payments?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(payments?.page ?? 1, pages);
  const pageData = {
    rows: payments?.data ?? [],
    page,
    pages,
    total,
    from: total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1,
    to: Math.min(page * PAGE_SIZE, total),
  };

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader eyebrow="Cobros" title="Movimientos" lead="Todo lo que cobró el negocio en el período, por medio y estado." />

      {denied && <p className="ws-alert" role="alert">Tu rol no tiene permiso para ver los cobros.</p>}
      {error && <p className="ws-alert" role="alert">{error}</p>}

      <Form method="get" className="ws-filters" role="search">
        <label className="ws-filters__select">
          <CalendarDays size={18} aria-hidden="true" />
          <select name="periodo" defaultValue={filters.periodo === 'custom' ? '' : filters.periodo} aria-label="Período">
            {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </label>
        <label className="ws-filters__select">
          <CreditCard size={18} aria-hidden="true" />
          <select name="medio" defaultValue={filters.medio} aria-label="Medio de pago">
            {PAYMENT_METHOD_FILTERS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
        <label className="ws-filters__select">
          <ListFilter size={18} aria-hidden="true" />
          <select name="estado" defaultValue={filters.estado} aria-label="Estado">
            {PAYMENT_STATE_FILTERS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <button type="submit" className="ws-filters__apply">Filtrar</button>
      </Form>

      {payments && (
        <section className="ws-card" aria-labelledby="payments-totals-title">
          <h2 id="payments-totals-title" className="ws-card__title">
            Cobrado del {formatDay(payments.desde)} al {formatDay(payments.hasta)}: {formatMoney(approvedTotal(payments.totalesPorMedio))}
          </h2>
          {payments.totalesPorMedio.length === 0 ? (
            <p className="ws-meta">Todavía no hay cobros aprobados en este período.</p>
          ) : (
            <ul className="ws-list">
              {payments.totalesPorMedio.map((t) => (
                <li key={t.medio}>
                  {methodName(t.medio)}: <b>{formatMoney(t.monto)}</b> ({t.cantidad} {t.cantidad === 1 ? 'cobro' : 'cobros'})
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="ws-card ws-card--table" aria-labelledby="payments-list-title">
        <h2 id="payments-list-title" className="ws-card__title">Cobros</h2>
        {!payments || payments.data.length === 0 ? (
          <p className="ws-empty">No hubo cobros en este período con estos filtros.</p>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--list">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Medio</th>
                  <th>De qué es</th>
                  <th>N.º de operación o cupón</th>
                  <th>Estado</th>
                  <th className="is-num">Monto</th>
                  <th className="is-actions">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {payments.data.map((p) => {
                  const state = paymentState(p.estado);
                  return (
                    <tr key={p.id}>
                      <td>{formatDateTime(p.createdAt)}</td>
                      <td>{methodName(p.medio)}</td>
                      <td>{paymentOrigin(p).label}</td>
                      <td>{p.referencia ?? '—'}</td>
                      <td><StatusPill tone={state.tone}>{state.label}</StatusPill></td>
                      <td className="is-num ws-table__strong">{formatMoney(p.monto)}</td>
                      <td className="is-actions">
                        <Link className="ws-icon-link" to={`/panel/cobros/movimientos/${p.id}`} aria-label={`Ver cobro de ${formatMoney(p.monto)}`} title="Ver detalle">
                          <Eye size={18} aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={pageData} noun="cobros" />
      </section>
    </div>
  );
}

const formatDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
