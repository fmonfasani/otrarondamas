import { data, type LinksFunction, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { CalendarDays, CheckCircle2, Clock, Eye, MapPin, Tag, Truck, User, XCircle } from 'lucide-react';
import { FilterBar, KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { DeliveriesMap } from '~/components/panel/DeliveriesMap';
import { requireAuth } from '~/services/auth.server';
import { mapTiles } from '~/services/map.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { formatTime } from '~/utils/format';
import { deliveryKpis, deliveryState, DELIVERY_FILTERS, type DeliveryRow, type LiveDeliveries } from '~/utils/deliveries-panel';
import { PERIODS, deltaVsYesterday, inPeriod, matchesSearch, paginate, parsePeriod } from '~/utils/panel-list';

import maplibreStyles from '../styles/maplibre-gl.css?url';
import mapStyles from '../styles/map.css?url';

export const links: LinksFunction = () => [
  { rel: 'stylesheet', href: maplibreStyles },
  { rel: 'stylesheet', href: mapStyles },
];

export const meta: MetaFunction = () => [{ title: 'Entregas · Wapsell' }];
export const handle = { pageHeader: true };

/** Entregas (panel) — the Business's home deliveries: who takes each, where, and when (GET /pedidos/entregas). */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const estado = DELIVERY_FILTERS.some((f) => f.value === params.get('estado')) ? params.get('estado') ?? '' : '';
  const periodo = parsePeriod(params.get('periodo'), 'hoy');
  const repartidor = params.get('repartidor') ?? '';
  const q = (params.get('q') ?? '').slice(0, 80);

  let all: DeliveryRow[] = [];
  let error: string | null = null;
  // The live map is extra: if it cannot be read, the list still works.
  const reading = apiRequest<LiveDeliveries>(token, '/pedidos/entregas/en-camino').catch(() => null);
  try {
    all = await apiRequest<DeliveryRow[]>(token, '/pedidos/entregas');
  } catch (error_) {
    if (!(error_ instanceof ApiError)) throw error_;
    error = error_.message;
  }

  const live = await reading;
  const now = new Date();
  const couriers = [...new Map(all.filter((d) => d.repartidorId).map((d) => [d.repartidorId as string, d.repartidor ?? 'Repartidor'])).entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const filtered = all.filter(
    (d) =>
      (!estado || deliveryState(d).key === estado) &&
      (!repartidor || d.repartidorId === repartidor) &&
      inPeriod(d.createdAt, periodo, now) &&
      matchesSearch(q, d.numero, d.numero ? `N° ${d.numero}` : null, d.cliente, d.repartidor, d.direccion),
  );
  return data({ page: paginate(filtered, params.get('pagina')), kpis: deliveryKpis(all, now), couriers, filters: { estado, periodo, repartidor, q }, error, live, tiles: mapTiles(), ahora: now.getTime() });
}

export default function DeliveriesPage() {
  const { page, kpis, couriers, filters, error, live, tiles, ahora } = useLoaderData<typeof loader>();
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Pedidos"
        title="Entregas"
        lead="Seguí las entregas de tus pedidos: quién lleva cada uno, a dónde, y a qué hora salió y llegó."
        action={
          <Link className="ws-button ws-button--primary ws-button--auto" to="/panel/pedidos/vivo">
            <Truck size={18} aria-hidden="true" /> Asignar entregas
          </Link>
        }
      />

      <KpiCards
        label="Entregas"
        items={[
          { icon: Truck, tone: 'blue', value: kpis.today, label: 'Entregas hoy', delta: deltaVsYesterday(kpis.today, kpis.yesterday) },
          { icon: Clock, tone: 'orange', value: kpis.unassigned, label: 'Por asignar', to: '?estado=por-asignar&periodo=todo' },
          { icon: User, tone: 'blue', value: kpis.onTheWay, label: 'En reparto', to: '?estado=en-reparto&periodo=todo' },
          { icon: CheckCircle2, tone: 'green', value: kpis.deliveredToday, label: 'Entregadas', note: 'hoy' },
          { icon: XCircle, tone: 'red', value: kpis.failed, label: 'Con inconveniente', to: '?estado=fallida&periodo=todo' },
        ]}
      />

      {live && live.entregas.length > 0 ? <DeliveriesMap live={live} tiles={tiles} ahora={ahora} /> : null}

      <section className="ws-card ws-card--table">
        <FilterBar
          search={{ placeholder: 'Buscar por N° de pedido, cliente o repartidor…', value: filters.q }}
          selects={[
            { name: 'periodo', label: 'Período', icon: CalendarDays, value: filters.periodo, options: PERIODS },
            {
              name: 'repartidor',
              label: 'Repartidor',
              icon: User,
              value: filters.repartidor,
              options: [{ value: '', label: 'Todos los repartidores' }, ...couriers],
            },
            { name: 'estado', label: 'Estado', icon: Tag, value: filters.estado, options: DELIVERY_FILTERS },
          ]}
        />

        {error ? <p className="ws-alert" role="alert">{error}</p> : null}

        {page.total === 0 ? (
          <div className="ws-empty">
            <b>No hay entregas con estos filtros.</b>{' '}
            Acá aparecen los pedidos con envío a domicilio. Probá con otro período o estado.
          </div>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--list">
              <thead>
                <tr>
                  <th>N° de pedido</th>
                  <th>Cliente</th>
                  <th>Dirección</th>
                  <th>Repartidor</th>
                  <th>Estado</th>
                  <th>Salida</th>
                  <th>Entrega</th>
                  <th className="is-actions">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((d) => {
                  const state = deliveryState(d);
                  return (
                    <tr key={d.id} className={state.key === 'por-asignar' || state.key === 'fallida' ? 'is-flagged' : undefined}>
                      <td className="ws-table__strong">{d.numero ? `N° ${d.numero}` : '—'}</td>
                      <td>{d.cliente ?? 'Cliente'}</td>
                      <td>
                        <span className="ws-cell-icon">
                          <MapPin size={16} aria-hidden="true" />
                          {d.direccion ?? '—'}
                        </span>
                      </td>
                      <td>
                        {d.repartidor ? (
                          <span className="ws-cell-icon">
                            <User size={16} aria-hidden="true" />
                            {d.repartidor}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <StatusPill tone={state.tone}>{state.label}</StatusPill>
                      </td>
                      <td>{d.salioAt ? formatTime(d.salioAt) : '—'}</td>
                      <td>{d.entregadoAt ? formatTime(d.entregadoAt) : '—'}</td>
                      <td className="is-actions">
                        <Link className="ws-icon-link" to={`/panel/pedidos/${d.id}`} aria-label={`Ver pedido ${d.numero ?? ''}`.trim()} title="Ver pedido">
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
        <Pagination page={page} noun={page.total === 1 ? 'entrega' : 'entregas'} />
      </section>
    </div>
  );
}
