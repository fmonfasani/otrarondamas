import { json, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from '@remix-run/node';
import { Form, Link, useActionData, useLoaderData, useNavigation } from '@remix-run/react';
import { CalendarDays, CheckCircle2, CircleDollarSign, Clock, ExternalLink, Eye, PackageOpen, Plus, RotateCcw, Tag } from 'lucide-react';
import { FilterBar, KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { getCurrentUser, requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatDateTime, formatMoney } from '~/utils/format';
import { PERIODS, deltaVsYesterday, inPeriod, matchesSearch, paginate, parsePeriod, todayVsYesterday } from '~/utils/panel-list';
import {
  RETURN_WINDOW_DAYS,
  canManageReturns,
  reasonLabel,
  returnNumber,
  returnState,
  wasRefunded,
  windowDaysFrom,
  type CustomerReturn,
} from '~/utils/returns';

export const meta: MetaFunction = () => [{ title: 'Devoluciones · Wapsell' }];
export const handle = { pageHeader: true };

const STATES = [
  { value: '', label: 'Todos los estados' },
  { value: 'SOLICITADA', label: 'Por autorizar' },
  { value: 'AUTORIZADA', label: 'Por recibir' },
  { value: 'RECIBIDA', label: 'Por reembolsar' },
  { value: 'PROCESADA', label: 'Cerradas' },
];

/** The API answers up to 100 returns per call; read them all (up to 1.000) for the cards and filters. */
async function allReturns(token: string): Promise<CustomerReturn[]> {
  const rows: CustomerReturn[] = [];
  for (let offset = 0; offset < 1000; offset += 100) {
    const page = await apiRequest<{ items: CustomerReturn[]; total: number }>(token, `/devoluciones?limit=100&offset=${offset}`);
    rows.push(...page.items);
    if (rows.length >= page.total || page.items.length < 100) break;
  }
  return rows;
}

/**
 * Devoluciones — every customer return of the Business and the step it is in (OR-B4-034):
 * today's numbers, filters and a table. New returns start from the sale.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const estado = STATES.some((s) => s.value === params.get('estado')) ? params.get('estado') ?? '' : '';
  const periodo = parsePeriod(params.get('periodo'));
  const q = (params.get('q') ?? '').slice(0, 80);
  const [settings, user] = await Promise.all([
    settle(apiRequest<{ plazoDias: number }>(token, '/devoluciones/ajustes')),
    getCurrentUser(token),
  ]);
  const plazoDias = settings?.plazoDias ?? RETURN_WINDOW_DAYS;
  const manage = canManageReturns(String(user?.rol ?? ''));

  let all: CustomerReturn[] = [];
  let error: string | null = null;
  try {
    all = await allReturns(token);
  } catch (error_) {
    if (!(error_ instanceof ApiError)) throw error_;
    error = error_.message;
  }

  const now = new Date();
  const counts = todayVsYesterday(all, (r) => r.fechaSolicitud, now);
  const refunded = all.filter(wasRefunded);
  const kpis = {
    today: counts.today,
    delta: deltaVsYesterday(counts.today, counts.yesterday),
    toAuthorize: all.filter((r) => r.estado === 'SOLICITADA').length,
    toReceive: all.filter((r) => r.estado === 'AUTORIZADA').length,
    refunded: refunded.length,
    refundedAmount: refunded
      .filter((r) => inPeriod(r.fechaProcesada ?? r.fechaSolicitud, '30d', now))
      .reduce((sum, r) => sum + Number(r.reembolso?.monto ?? 0), 0),
  };

  const filtered = all.filter(
    (r) =>
      (!estado || r.estado === estado) &&
      inPeriod(r.fechaSolicitud, periodo, now) &&
      matchesSearch(q, returnNumber(r), r.numero, r.ventaNumero, r.ventaNumero ? `#${r.ventaNumero}` : null, r.cliente.nombre),
  );

  return json({ page: paginate(filtered, params.get('pagina')), kpis, filters: { estado, periodo, q }, error, plazoDias, manage });
}

/** OR-B4-035 rule 4 — Owner/Admin change the Business's return window. */
export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const days = windowDaysFrom((await request.formData()).get('plazoDias'));
  if (days === null) return json({ ok: false, message: 'El plazo tiene que ser de 1 a 365 días.' }, { status: 400 });
  try {
    await apiRequest(token, '/devoluciones/ajustes', { method: 'PUT', body: JSON.stringify({ plazoDias: days }) });
    return json({ ok: true, message: `Listo: se aceptan devoluciones hasta ${days} días después de la venta.` });
  } catch (error) {
    if (error instanceof ApiError) return json({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

export default function Devoluciones() {
  const { page, kpis, filters, error, plazoDias, manage } = useLoaderData<typeof loader>();
  const saved = useActionData<typeof action>();
  const navigation = useNavigation();
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Devoluciones"
        title="Devoluciones"
        lead={`Gestioná devoluciones de ventas y pedidos: autorizá, recibí los productos y registrá reembolsos. Se aceptan hasta ${plazoDias} días después de la venta.`}
        action={
          <Link className="ws-button ws-button--primary ws-button--auto" to="/panel/ventas">
            <Plus size={18} aria-hidden="true" /> Registrar devolución
          </Link>
        }
      />

      <KpiCards
        label="Devoluciones"
        items={[
          { icon: RotateCcw, tone: 'blue', value: kpis.today, label: 'Devoluciones hoy', delta: kpis.delta },
          { icon: Clock, tone: 'orange', value: kpis.toAuthorize, label: 'Pendientes de autorizar', to: '?estado=SOLICITADA&periodo=todo' },
          { icon: PackageOpen, tone: 'blue', value: kpis.toReceive, label: 'Por recibir', to: '?estado=AUTORIZADA&periodo=todo' },
          { icon: CheckCircle2, tone: 'green', value: kpis.refunded, label: 'Reembolsadas' },
          { icon: CircleDollarSign, tone: 'red', value: formatMoney(kpis.refundedAmount), label: 'Total reembolsado', note: '(últimos 30 días)' },
        ]}
      />

      {saved && <p className={saved.ok ? 'ws-notice' : 'ws-alert'} role={saved.ok ? 'status' : 'alert'}>{saved.message}</p>}

      <section className="ws-card ws-card--table">
        <FilterBar
          search={{ placeholder: 'Buscar por N° de devolución, N° de venta o cliente…', value: filters.q }}
          selects={[
            { name: 'periodo', label: 'Período', icon: CalendarDays, value: filters.periodo, options: PERIODS },
            { name: 'estado', label: 'Estado', icon: Tag, value: filters.estado, options: STATES },
          ]}
        />

        {error ? <p className="ws-alert" role="alert">{error}</p> : null}

        {page.total === 0 ? (
          <div className="ws-empty">
            <b>No hay devoluciones con estos filtros.</b>{' '}
            Para registrar una, abrí la venta en Ventas y tocá «Registrar devolución».
          </div>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--list">
              <thead>
                <tr>
                  <th>N° de devolución</th>
                  <th>Venta</th>
                  <th>Fecha y hora</th>
                  <th>Cliente</th>
                  <th>Motivo</th>
                  <th className="is-num">Total</th>
                  <th>Estado</th>
                  <th className="is-actions">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((r) => {
                  const state = returnState(r);
                  return (
                    <tr key={r.id} className={r.estado === 'SOLICITADA' ? 'is-flagged' : undefined}>
                      <td className="ws-table__strong">{returnNumber(r)}</td>
                      <td>
                        <Link className="ws-link ws-link--icon" to={`/panel/ventas/${r.ventaId}`}>
                          {r.ventaNumero ? `#${r.ventaNumero}` : 'Ver venta'}
                          <ExternalLink size={14} aria-hidden="true" />
                        </Link>
                      </td>
                      <td>{formatDateTime(r.fechaSolicitud)}</td>
                      <td>{r.cliente.nombre}</td>
                      <td>{reasonLabel(r.motivo)}</td>
                      <td className="is-num ws-table__strong">{formatMoney(r.montoReembolsable)}</td>
                      <td>
                        <StatusPill tone={state.tone}>{state.label}</StatusPill>
                      </td>
                      <td className="is-actions">
                        <Link className="ws-icon-link" to={`/panel/devoluciones/${r.id}`} aria-label={`Ver devolución ${returnNumber(r)}`} title="Ver devolución">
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
        <Pagination page={page} noun={page.total === 1 ? 'devolución' : 'devoluciones'} />
      </section>

      {manage && (
        <details className="ws-return-close ws-return-settings">
          <summary>Plazo para devolver: {plazoDias} días</summary>
          <Form method="post" className="ws-return-search">
            <label className="ws-field">
              <span className="ws-field__label">Días después de la venta</span>
              <span className="ws-field__control">
                <input name="plazoDias" type="number" min={1} max={365} step={1} defaultValue={plazoDias} inputMode="numeric" />
              </span>
            </label>
            <button className="ws-button ws-button--outline ws-button--auto" type="submit" disabled={navigation.state !== 'idle'}>
              Guardar
            </button>
          </Form>
          <small className="ws-meta">Fuera de plazo solo el Owner o un administrador puede registrarla, con un motivo.</small>
        </details>
      )}
    </div>
  );
}
