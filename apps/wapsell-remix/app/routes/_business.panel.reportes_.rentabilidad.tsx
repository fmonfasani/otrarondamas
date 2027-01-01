import { Boxes, CircleDollarSign, Hourglass, TrendingUp } from 'lucide-react';
import { data, Form, Link, useLoaderData, useSearchParams, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { KpiCards, PageHeader } from '~/components/panel/PageParts';
import { ApiError, apiRequest, screenVisit } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { formatPesos } from '~/utils/format';
import { percentText, profitNotices, type ProfitabilityReport, type ProfitProduct } from '~/utils/profitability';
import { PERIODS, periodFrom } from '~/utils/reports';

export const meta: MetaFunction = () => [{ title: 'Rentabilidad · Wapsell' }];
export const handle = { pageHeader: true };

/** Rentabilidad (SSD-RNT-001) — what each product leaves and the money in the stock. Owner only (D-FIN-16 C). */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const period = periodFrom(new URL(request.url).searchParams);
  try {
    const report = await apiRequest<ProfitabilityReport>(
      token,
      `/reportes/rentabilidad?desde=${encodeURIComponent(period.desde)}&hasta=${encodeURIComponent(period.hasta)}`,
      { headers: screenVisit('/reportes/rentabilidad') },
    );
    return data({ period, report, error: null as string | null });
  } catch (error) {
    if (error instanceof ApiError) {
      const message = error.status === 403 ? 'La rentabilidad es solo para el Owner del negocio.' : error.message;
      return data({ period, report: null, error: message });
    }
    throw error;
  }
}

export default function Rentabilidad() {
  const { period, report, error } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="REPORTES"
        title="Rentabilidad"
        lead="Cuánto te deja lo que vendés, antes de los gastos del negocio. De gestión, sin asientos contables y sin ajuste por inflación. Compara el precio y el costo como los cargaste: si uno lleva IVA y el otro no, el margen no es el real."
      />

      <div className="ws-report-filters">
        <nav className="ws-inbox__filters" aria-label="Período">
          {PERIODS.map((p) => (
            <Link key={p.value} className={`ws-chip ${period.periodo === p.value ? 'ws-chip--secondary' : ''}`} to={`?periodo=${p.value}`}>
              {p.label}
            </Link>
          ))}
        </nav>
        <Form method="get" className="ws-report-range">
          <label className="ws-field">
            <span className="ws-field__label">Desde</span>
            <span className="ws-field__control"><input type="date" name="desde" defaultValue={params.get('desde') ?? period.desde} required /></span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Hasta</span>
            <span className="ws-field__control"><input type="date" name="hasta" defaultValue={params.get('hasta') ?? period.hasta} required /></span>
          </label>
          <button className="ws-button ws-button--outline ws-button--auto" type="submit">Ver</button>
        </Form>
      </div>

      {error && <p className="ws-alert" role="alert">{error}</p>}
      {report && <Report report={report} />}
    </div>
  );
}

function Report({ report }: Readonly<{ report: ProfitabilityReport }>) {
  const { stock } = report;
  return (
    <>
      {profitNotices(report, formatPesos).map((notice) => (
        <p key={notice} className="ws-alert">{notice}</p>
      ))}
      <KpiCards
        label="El período"
        items={[
          {
            icon: TrendingUp,
            tone: report.ganancia < 0 ? 'red' : 'green',
            value: formatPesos(report.ganancia),
            label: 'Ganancia bruta',
            note: `Margen ${percentText(report.margen)} de lo vendido`,
          },
          {
            icon: CircleDollarSign,
            tone: 'blue',
            value: formatPesos(report.costo),
            label: 'Costo de lo vendido',
            note: `Sobre ${formatPesos(report.ventas)} vendidos y ${formatPesos(report.devoluciones)} devueltos`,
          },
          {
            icon: Boxes,
            tone: 'orange',
            value: formatPesos(stock.capital),
            label: 'Plata en mercadería',
            note: stock.retorno === null ? 'El stock de hoy, a su costo' : `Cada $ 100 dejaron $ ${percentText(stock.retorno).replace(' %', '')} en el período`,
          },
          {
            icon: Hourglass,
            tone: 'yellow',
            value: stock.cobertura === null ? '—' : `${stock.cobertura} días`,
            label: 'Te alcanza el stock',
            note: 'Al ritmo de venta del período',
          },
        ]}
      />

      <section className="ws-card" aria-labelledby="categories-title">
        <h2 id="categories-title" className="ws-card__title">Por categoría</h2>
        <p className="ws-meta">Sin descontar las devoluciones.</p>
        <div className="ws-table-wrap"><table className="ws-table ws-table--margin">
          <thead><tr><th>Categoría</th><th className="is-num">Vendido</th><th className="is-num">Costo</th><th className="is-num">Ganancia</th><th className="is-num">Margen</th></tr></thead>
          <tbody>
            {report.categorias.length === 0 ? (
              <tr><td colSpan={5} className="ws-meta">No hubo ventas en este período.</td></tr>
            ) : (
              report.categorias.map((c) => (
                <tr key={c.nombre}>
                  <td>{c.nombre}</td>
                  <td className="is-num">{formatPesos(c.ventas)}</td>
                  <td className="is-num">{formatPesos(c.costo)}</td>
                  <td className="is-num">{c.ganancia === null ? 'Sin costo cargado' : formatPesos(c.ganancia)}</td>
                  <td className="is-num">{percentText(c.margen)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table></div>
      </section>

      <div className="ws-columns ws-columns--even">
        <ProductsCard id="best" title="Los que más ganancia dejan" rows={report.masGanancia} empty="Todavía no hay productos con ganancia en este período." />
        <ProductsCard id="loss" title="Los que vendiste a pérdida" rows={report.aPerdida} empty="Ninguno: no vendiste nada por debajo de su costo." />
      </div>

      <section className="ws-card" aria-labelledby="still-title">
        <h2 id="still-title" className="ws-card__title">Mercadería que no se vendió</h2>
        <p className="ws-meta">
          {stock.sinVentas.productos === 0
            ? 'Todo lo que tenés en stock tuvo alguna venta en el período.'
            : `${stock.sinVentas.productos} ${stock.sinVentas.productos === 1 ? 'producto' : 'productos'} sin ventas en el período: ${formatPesos(stock.sinVentas.capital)} parados.`}
          {stock.productosSinCosto > 0 ? ` Hay ${stock.productosSinCosto} con stock y sin costo cargado, que no se cuentan.` : ''}
        </p>
        {stock.sinVentas.items.length > 0 && (
          <div className="ws-table-wrap"><table className="ws-table">
            <thead><tr><th>Producto</th><th className="is-num">Stock</th><th className="is-num">Plata parada</th></tr></thead>
            <tbody>
              {stock.sinVentas.items.map((p) => (
                <tr key={p.productoId}><td>{p.nombre}</td><td className="is-num">{p.stock}</td><td className="is-num">{formatPesos(p.capital)}</td></tr>
              ))}
            </tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

function ProductsCard({ id, title, rows, empty }: Readonly<{ id: string; title: string; rows: ProfitProduct[]; empty: string }>) {
  return (
    <section className="ws-card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="ws-card__title">{title}</h2>
      <div className="ws-table-wrap"><table className="ws-table ws-table--profit">
        <thead><tr><th>Producto</th><th className="is-num">Vendido</th><th className="is-num">Ganancia</th><th className="is-num">Margen</th></tr></thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={4} className="ws-meta">{empty}</td></tr>
          ) : (
            rows.map((p) => (
              <tr key={p.productoId}><td>{p.nombre}</td><td className="is-num">{formatPesos(p.ventas)}</td><td className="is-num">{formatPesos(p.ganancia)}</td><td className="is-num">{percentText(p.margen)}</td></tr>
            ))
          )}
        </tbody>
      </table></div>
    </section>
  );
}
