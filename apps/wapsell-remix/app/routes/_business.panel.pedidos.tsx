import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { CalendarDays, CircleDollarSign, Clock, Eye, PackageOpen, Radio, ShoppingBag, Store, Tag, Truck } from 'lucide-react';
import { FilterBar, KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatDateTime, formatMoney, orderState } from '~/utils/format';
import {
  PERIODS,
  dayKey,
  deltaVsYesterday,
  inPeriod,
  matchesSearch,
  paginate,
  parsePeriod,
  todayVsYesterday,
} from '~/utils/panel-list';

export const meta: MetaFunction = () => [{ title: 'Pedidos · Wapsell' }];
export const handle = { pageHeader: true };

interface OrderRow {
  id: string;
  estado: string;
  total: string;
  createdAt: string;
  canalOrigen: string;
  /** OR-B4-053: N° per business. */
  numero?: number | null;
  Cliente?: { nombre: string; telefono?: string | null } | null;
  PedidoItem?: unknown[];
}

const STATES = [
  { value: '', label: 'Todos los estados' },
  { value: 'RECIBIDO', label: 'Por confirmar' },
  { value: 'CONFIRMADO', label: 'Confirmados' },
  { value: 'EN_PREPARACION', label: 'En preparación' },
  { value: 'LISTO', label: 'Listos' },
  { value: 'ASIGNADO', label: 'Asignados' },
  { value: 'EN_CAMINO', label: 'En camino' },
  { value: 'ENTREGA_FALLIDA', label: 'Entrega fallida' },
  { value: 'PARCIALMENTE_ENTREGADO', label: 'Entrega parcial' },
  { value: 'ENTREGADO', label: 'Entregados' },
  { value: 'CANCELADO', label: 'Cancelados' },
];

const CHANNELS: Record<string, string> = { web: 'Tienda web', messaging: 'Chat', mostrador: 'Mostrador' };
const channelLabel = (value: string) => CHANNELS[value] ?? value.charAt(0).toUpperCase() + value.slice(1);

/** Orders being made (accepted, not yet on the way). */
const PREPARING = new Set(['CONFIRMADO', 'EN_PREPARACION', 'LISTO', 'ASIGNADO']);

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const estado = STATES.some((s) => s.value === params.get('estado')) ? params.get('estado') ?? '' : '';
  const periodo = parsePeriod(params.get('periodo'));
  const canal = params.get('canal') ?? '';
  const q = (params.get('q') ?? '').slice(0, 80);

  let all: OrderRow[] = [];
  let error: string | null = null;
  const ordersRead = apiRequest<OrderRow[]>(token, '/pedidos');
  // D-PAY-24: transfers customers said they made, waiting for the team (none when it cannot read them).
  const waitingTransfers = settle(apiRequest<unknown[]>(token, '/cobros/transferencias'));
  try {
    all = await ordersRead;
  } catch (error_) {
    if (!(error_ instanceof ApiError)) throw error_;
    error = error_.message;
  }
  const transfers = (await waitingTransfers)?.length ?? 0;

  const now = new Date();
  const today = dayKey(now);
  const counts = todayVsYesterday(all, (order) => order.createdAt, now);
  const soldToday = all
    .filter((order) => order.estado !== 'CANCELADO' && dayKey(order.createdAt) === today)
    .reduce((sum, order) => sum + Number(order.total || 0), 0);
  const kpis = {
    today: counts.today,
    delta: deltaVsYesterday(counts.today, counts.yesterday),
    toConfirm: all.filter((order) => order.estado === 'RECIBIDO').length,
    preparing: all.filter((order) => PREPARING.has(order.estado)).length,
    onTheWay: all.filter((order) => order.estado === 'EN_CAMINO').length,
    soldToday,
  };

  const channels = [...new Set(all.map((order) => order.canalOrigen))].sort((a, b) => a.localeCompare(b));
  const filtered = all.filter(
    (order) =>
      (!estado || order.estado === estado) &&
      (!canal || order.canalOrigen === canal) &&
      inPeriod(order.createdAt, periodo, now) &&
      matchesSearch(q, order.numero, order.numero ? `N° ${order.numero}` : null, order.Cliente?.nombre, order.Cliente?.telefono),
  );

  return data({
    page: paginate(filtered, params.get('pagina')),
    kpis,
    channels,
    filters: { estado, periodo, canal, q },
    transfers,
    error,
  });
}

/** Orders list (GET /pedidos): today's numbers, filters and a table with pages. */
export default function OrdersPage() {
  const { page, kpis, channels, filters, transfers, error } = useLoaderData<typeof loader>();

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Pedidos"
        title="Pedidos"
        lead="Seguí los pedidos de tu tienda y del chat, confirmalos y mirá en qué estado está cada uno."
        action={
          <Link className="ws-button ws-button--primary ws-button--auto" to="/panel/pedidos/vivo">
            <Radio size={18} aria-hidden="true" /> Ver pedidos en vivo
          </Link>
        }
      />

      {transfers > 0 ? (
        <p className="ws-notice">
          {transfers === 1 ? 'Un cliente avisó que te transfirió.' : `${transfers} clientes avisaron que te transfirieron.`}{' '}
          <Link to="/panel/pedidos/transferencias">Confirmalas en Transferencias</Link>
        </p>
      ) : null}

      <KpiCards
        label="Pedidos de hoy"
        items={[
          { icon: ShoppingBag, tone: 'blue', value: kpis.today, label: 'Pedidos hoy', delta: kpis.delta },
          { icon: Clock, tone: 'orange', value: kpis.toConfirm, label: 'Por confirmar', to: '?estado=RECIBIDO&periodo=todo' },
          { icon: PackageOpen, tone: 'blue', value: kpis.preparing, label: 'En preparación' },
          { icon: Truck, tone: 'green', value: kpis.onTheWay, label: 'En camino', to: '?estado=EN_CAMINO&periodo=todo' },
          { icon: CircleDollarSign, tone: 'green', value: formatMoney(kpis.soldToday), label: 'Vendido hoy', note: 'sin cancelados' },
        ]}
      />

      <section className="ws-card ws-card--table">
        <FilterBar
          search={{ placeholder: 'Buscar por N° de pedido, cliente o teléfono…', value: filters.q }}
          selects={[
            { name: 'periodo', label: 'Período', icon: CalendarDays, value: filters.periodo, options: PERIODS },
            {
              name: 'canal',
              label: 'Canal',
              icon: Store,
              value: filters.canal,
              options: [{ value: '', label: 'Todos los canales' }, ...channels.map((c) => ({ value: c, label: channelLabel(c) }))],
            },
            { name: 'estado', label: 'Estado', icon: Tag, value: filters.estado, options: STATES },
          ]}
        />

        {error ? <p className="ws-alert" role="alert">{error}</p> : null}

        {page.total === 0 ? (
          <div className="ws-empty">
            <b>No hay pedidos con estos filtros.</b>{' '}
            Los pedidos de la tienda y del chat aparecen acá. Probá con otro período o estado.
          </div>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--list">
              <thead>
                <tr>
                  <th>N° de pedido</th>
                  <th>Cliente</th>
                  <th>Fecha y hora</th>
                  <th>Canal</th>
                  <th className="is-num">Productos</th>
                  <th className="is-num">Total</th>
                  <th>Estado</th>
                  <th className="is-actions">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((order) => {
                  const state = orderState(order.estado);
                  return (
                    <tr key={order.id} className={order.estado === 'RECIBIDO' ? 'is-flagged' : undefined}>
                      <td className="ws-table__strong">{order.numero ? `N° ${order.numero}` : '—'}</td>
                      <td>{order.Cliente?.nombre ?? 'Cliente'}</td>
                      <td>{formatDateTime(order.createdAt)}</td>
                      <td>{channelLabel(order.canalOrigen)}</td>
                      <td className="is-num">{order.PedidoItem?.length ?? '—'}</td>
                      <td className="is-num ws-table__strong">{formatMoney(order.total)}</td>
                      <td>
                        <StatusPill tone={state.tone}>{state.label}</StatusPill>
                      </td>
                      <td className="is-actions">
                        <Link className="ws-icon-link" to={`/panel/pedidos/${order.id}`} aria-label={`Ver pedido ${order.numero ?? ''}`.trim()} title="Ver pedido">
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
        <Pagination page={page} noun={page.total === 1 ? 'pedido' : 'pedidos'} />
      </section>
    </div>
  );
}
