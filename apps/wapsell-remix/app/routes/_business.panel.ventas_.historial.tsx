import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { CalendarDays, CircleAlert, CircleDollarSign, Receipt } from 'lucide-react';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { NothingFound } from '~/components/panel/ListPicks';
import { KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, screenVisit } from '~/services/api.server';
import { OLD_SALE_NAMES, SALE_SEARCH, type SaleList, type SaleListRow } from '~/utils/commerce-lists';
import { formatDateTime, formatMoney } from '~/utils/format';
import { cardLink, cleared, hrefOf, isFiltered, pageOf, renamedAddress, searchQuery } from '~/utils/list-search';
import { COLLECTION_STATES, PAYMENT_METHODS, RETURN_STATES, saleNumber } from '~/utils/sales';

export const meta: MetaFunction = () => [{ title: 'Historial de ventas · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const moved = renamedAddress(url, OLD_SALE_NAMES);
  if (moved) return redirect(moved);
  try {
    const list = await apiRequest<SaleList>(token, `/ventas/buscar?${searchQuery(url.searchParams, SALE_SEARCH)}`, {
      headers: screenVisit('/ventas/historial'),
    });
    return data({ list, denied: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return data({ list: null, denied: true });
    throw error;
  }
}

const METHOD_LABELS = new Map<string, string>([
  ...PAYMENT_METHODS.map(({ value, label }) => [value, label] as const),
  ['MERCADOPAGO', 'Mercado Pago'],
  ['cambio', 'Cambio de producto'],
]);

/** Every sale of the Business, with the search of every list (SSD-SRC-001 stage 3). */
export default function SalesHistory() {
  const { list, denied } = useLoaderData<typeof loader>();
  const { params } = useListParams();
  const card = (key: string, value: string) => cardLink(params, SALE_SEARCH, key, value);

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Ventas"
        title="Historial de ventas"
        lead="Consultá operaciones anteriores, su estado de cobro y el detalle de cada venta."
        action={<Link className="ws-button ws-button--primary ws-button--auto" to="/panel/ventas">Nueva venta</Link>}
      />

      {denied && (
        <p className="ws-alert" role="alert">
          Tu rol no tiene permiso para ver el historial de ventas.
        </p>
      )}

      {list && (
        <>
          <KpiCards
            label="Tus ventas"
            items={[
              { icon: Receipt, tone: 'blue', value: list.tarjetas.todas, label: 'Ventas', to: hrefOf(cleared(params, SALE_SEARCH)) },
              { icon: CalendarDays, tone: 'green', value: list.tarjetas.hoy, label: 'Hoy', ...card('periodo', 'hoy') },
              { icon: CircleAlert, tone: 'red', value: list.tarjetas.sinCobrar, label: 'Sin cobrar', ...card('cobro', 'PENDIENTE') },
              { icon: CircleDollarSign, tone: 'yellow', value: list.tarjetas.parcial, label: 'Cobro parcial', ...card('cobro', 'PARCIAL') },
            ]}
          />
          <section className="ws-card" aria-label="Ventas registradas">
            <ListSearch definition={SALE_SEARCH} options={list.opciones} suggestions={list.sugerencias} total={list.total} />
            {list.filas.length === 0 ? (
              <NothingFound clear={isFiltered(params, SALE_SEARCH) ? hrefOf(cleared(params, SALE_SEARCH)) : null}>
                <b>Todavía no registraste ventas.</b>
              </NothingFound>
            ) : (
              <ul className="ws-hit">
                {list.filas.map((sale) => (
                  <SaleLine key={sale.id} sale={sale} />
                ))}
              </ul>
            )}
            <Pagination page={pageOf(list)} noun={list.total === 1 ? 'venta' : 'ventas'} />
          </section>
        </>
      )}
    </div>
  );
}

/** A sale of the list: its number, whose it is, how it was paid and how much. */
function SaleLine({ sale }: Readonly<{ sale: SaleListRow }>) {
  const state = COLLECTION_STATES[sale.estadoCobro] ?? { label: sale.estadoCobro, tone: 'muted' };
  const returned = sale.estadoDevolucion ? RETURN_STATES[sale.estadoDevolucion] : undefined;
  const voided = sale.estado === 'ANULADA';
  const methods = sale.medios.map((m) => METHOD_LABELS.get(m) ?? m).join(', ');
  return (
    <li className="ws-hit__row">
      <div className="ws-hit__what">
        <Link className="ws-catalog__name" to={`/panel/ventas/${sale.id}`} aria-label={`Ver venta ${saleNumber(sale)}`}>
          {saleNumber(sale)} · {sale.Cliente?.nombre ?? 'Consumidor final'}
        </Link>
        <p className="ws-hit__meta">
          {[formatDateTime(sale.createdAt), methods || 'Sin pago registrado', sale.Usuario?.nombre].filter(Boolean).join(' · ')}
        </p>
        <div className="ws-hit__marks">
          {/* Nobody owes a voided sale: it has no collection state. */}
          <StatusPill tone={voided ? 'muted' : state.tone}>{voided ? 'Anulada' : state.label}</StatusPill>
          {returned && <StatusPill tone={returned.tone}>{returned.label}</StatusPill>}
          {sale.pedidoId && <StatusPill tone="secondary">Pedido de la tienda</StatusPill>}
        </div>
      </div>
      <div className="ws-hit__figure">
        <b>{formatMoney(sale.total)}</b>
        {!voided && sale.estadoCobro === 'PARCIAL' && <small className="is-out">falta {formatMoney(sale.saldo)}</small>}
      </div>
    </li>
  );
}
