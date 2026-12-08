import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData } from 'react-router';
import { CalendarDays, Eye, Receipt, Search, Users } from 'lucide-react';
import { PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatDateTime, formatMoney } from '~/utils/format';
import { COLLECTION_STATES, saleNumber } from '~/utils/sales';

export const meta: MetaFunction = () => [{ title: 'Historial de ventas · Wapsell' }];
export const handle = { pageHeader: true };

const PAGE_SIZE = 25;
const COLLECTION_OPTIONS = [
  { value: '', label: 'Todos los cobros' },
  { value: 'PENDIENTE', label: 'Sin cobrar' },
  { value: 'PARCIAL', label: 'Cobro parcial' },
  { value: 'COBRADA', label: 'Cobrada' },
];

interface SaleRow {
  id: string;
  numero: number | null;
  numeroFormateado: string | null;
  total: string;
  saldo: string;
  estadoCobro: string;
  createdAt: string;
  medios: string[];
  Cliente: { id: string; nombre: string } | null;
  Usuario: { nombre: string } | null;
}

interface Customer {
  id: string;
  nombre: string;
}

interface SalesResponse {
  data: SaleRow[];
  total: number;
  page: number;
  pageSize: number;
}

function dateOnly(value: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const parsed = new Date(`${value}T12:00:00-03:00`);
  return Number.isNaN(parsed.getTime()) ? '' : value;
}

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const desde = dateOnly(params.get('desde'));
  const hasta = dateOnly(params.get('hasta'));
  const numeroRaw = params.get('numero') ?? '';
  const numero = /^\d+$/.test(numeroRaw) && Number(numeroRaw) > 0 ? Number(numeroRaw) : undefined;
  const clienteId = params.get('clienteId') ?? '';
  const estadoCobro = COLLECTION_OPTIONS.some((option) => option.value === params.get('estadoCobro'))
    ? params.get('estadoCobro') ?? ''
    : '';
  const requestedPage = Number(params.get('pagina') ?? 1);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (desde) query.set('desde', `${desde}T00:00:00-03:00`);
  if (hasta) query.set('hasta', `${hasta}T23:59:59.999-03:00`);
  if (numero) query.set('numero', String(numero));
  if (clienteId) query.set('clienteId', clienteId);
  if (estadoCobro) query.set('estadoCobro', estadoCobro);

  const filters = { desde, hasta, numero: numeroRaw, clienteId, estadoCobro };
  let sales: SalesResponse;
  let customers: Customer[] | null;
  try {
    [sales, customers] = await Promise.all([
      apiRequest<SalesResponse>(token, `/ventas?${query.toString()}`),
      settle(apiRequest<Customer[]>(token, '/clientes')),
    ]);
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      const empty: SalesResponse = { data: [], total: 0, page: 1, pageSize: PAGE_SIZE };
      return data({ sales: empty, customers: [] as Customer[], filters, denied: true });
    }
    throw error;
  }

  return data({
    sales,
    customers: customers ?? [],
    denied: false,
    filters,
  });
}

export default function SalesHistory() {
  const { sales, customers, filters, denied } = useLoaderData<typeof loader>();
  const totalPages = Math.max(1, Math.ceil(sales.total / PAGE_SIZE));
  const page = Math.min(sales.page, totalPages);
  const pageData = {
    rows: sales.data,
    page,
    pages: totalPages,
    total: sales.total,
    from: sales.total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1,
    to: Math.min(page * PAGE_SIZE, sales.total),
  };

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

      <Form method="get" className="ws-filters" role="search">
        <label className="ws-filters__search">
          <Search size={18} aria-hidden="true" />
          <input name="numero" type="number" min="1" step="1" defaultValue={filters.numero} placeholder="N° de venta" aria-label="Número de venta" />
        </label>
        <label className="ws-filters__search">
          <CalendarDays size={18} aria-hidden="true" />
          <input name="desde" type="date" defaultValue={filters.desde} aria-label="Desde" />
        </label>
        <label className="ws-filters__search">
          <CalendarDays size={18} aria-hidden="true" />
          <input name="hasta" type="date" defaultValue={filters.hasta} aria-label="Hasta" />
        </label>
        <label className="ws-filters__select">
          <Users size={18} aria-hidden="true" />
          <select name="clienteId" defaultValue={filters.clienteId} aria-label="Cliente">
            <option value="">Todos los clientes</option>
            {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.nombre}</option>)}
          </select>
        </label>
        <label className="ws-filters__select">
          <Receipt size={18} aria-hidden="true" />
          <select name="estadoCobro" defaultValue={filters.estadoCobro} aria-label="Estado de cobro">
            {COLLECTION_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <button type="submit" className="ws-filters__apply">Filtrar</button>
      </Form>

      <section className="ws-card ws-card--table" aria-labelledby="sales-history-title">
        <h2 id="sales-history-title" className="ws-card__title">Ventas registradas</h2>
        {sales.data.length === 0 ? (
          <p className="ws-empty">No hay ventas que coincidan con estos filtros.</p>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--list">
              <thead>
                <tr>
                  <th>N° de venta</th>
                  <th>Fecha</th>
                  <th>Cliente</th>
                  <th>Medio de pago</th>
                  <th>Cobro</th>
                  <th className="is-num">Total</th>
                  <th className="is-actions">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {sales.data.map((sale) => {
                  const state = COLLECTION_STATES[sale.estadoCobro] ?? { label: sale.estadoCobro, tone: 'muted' };
                  return (
                    <tr key={sale.id}>
                      <td className="ws-table__strong">{saleNumber(sale)}</td>
                      <td>{formatDateTime(sale.createdAt)}</td>
                      <td>{sale.Cliente?.nombre ?? 'Consumidor final'}</td>
                      <td>{sale.medios.length ? sale.medios.join(', ') : 'Sin pago registrado'}</td>
                      <td><StatusPill tone={state.tone}>{state.label}</StatusPill></td>
                      <td className="is-num ws-table__strong">{formatMoney(sale.total)}</td>
                      <td className="is-actions">
                        <Link className="ws-icon-link" to={`/panel/ventas/${sale.id}`} aria-label={`Ver venta ${saleNumber(sale)}`} title="Ver detalle">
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
        <Pagination page={pageData} noun="ventas" />
      </section>
    </div>
  );
}
