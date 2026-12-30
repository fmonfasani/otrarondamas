import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData, useSearchParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, screenVisit } from '~/services/api.server';
import { formatMoney } from '~/utils/format';
import { PERIODS, barHeights, busyHours, dayLabel, hourLabel, methodName, periodFrom, variationText, type ReportSummary } from '~/utils/reports';
import { CircleDollarSign, Receipt, RotateCcw, TrendingUp } from 'lucide-react';
import { KpiCards, PageHeader } from '~/components/panel/PageParts';

export const meta: MetaFunction = () => [{ title: 'Reportes · Wapsell' }];
export const handle = { pageHeader: true };

/**
 * Reportes (OR-B4-036) — what the Business sold in a period, net of returns: counter sales
 * and store orders paid or delivered, minus refunds. Owner and Admin (REPORTS_VIEW).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const period = periodFrom(new URL(request.url).searchParams);
  try {
    const report = await apiRequest<ReportSummary>(
      token,
      `/reportes/resumen?desde=${encodeURIComponent(period.desde)}&hasta=${encodeURIComponent(period.hasta)}`,
      { headers: screenVisit('/reportes') },
    );
    return data({ period, report, error: null as string | null });
  } catch (error) {
    if (error instanceof ApiError) {
      const message = error.status === 403 ? 'Los reportes son para el Owner y los administradores del negocio.' : error.message;
      return data({ period, report: null, error: message });
    }
    throw error;
  }
}

export default function Reportes() {
  const { period, report, error } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const current = period.periodo;

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="REPORTES"
        title="Reportes"
        lead="Lo vendido en el mostrador y los pedidos de la tienda pagados o entregados, menos las devoluciones."
        action={
          report ? (
            // D-RPT-04 A: the same period as CSV, for a spreadsheet.
            <a className="ws-button ws-button--outline ws-button--auto" href={`/panel/reportes/exportar?${params.toString()}`} download>
              Descargar CSV
            </a>
          ) : undefined
        }
      />

      <div className="ws-report-filters">
        <nav className="ws-inbox__filters" aria-label="Período">
          {PERIODS.map((p) => (
            <Link key={p.value} className={`ws-chip ${current === p.value ? 'ws-chip--secondary' : ''}`} to={`?periodo=${p.value}`}>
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
      {report && (
        <>
          <KpiCards
            label="El período"
            items={[
              {
                icon: TrendingUp,
                tone: 'green',
                value: formatMoney(report.neto),
                label: 'Neto del período',
                note: variationText(report.anterior.variacion)
                  ? `${variationText(report.anterior.variacion)} contra el período anterior (${formatMoney(report.anterior.neto)})`
                  : 'Sin ventas en el período anterior para comparar',
              },
              {
                icon: CircleDollarSign,
                tone: 'blue',
                value: formatMoney(report.vendido),
                label: 'Vendido',
                note: `${report.operaciones} ${report.operaciones === 1 ? 'operación' : 'operaciones'}`,
              },
              { icon: RotateCcw, tone: 'red', value: formatMoney(report.devoluciones), label: 'Devoluciones', note: 'Reembolsos y créditos de cambios' },
              { icon: Receipt, tone: 'orange', value: formatMoney(report.ticketPromedio), label: 'Ticket promedio' },
            ]}
          />

          <section className="ws-card" aria-labelledby="days-title">
            <h2 id="days-title" className="ws-card__title">Vendido por día</h2>
            {report.vendido === 0 ? (
              <p className="ws-meta">No hubo ventas en este período.</p>
            ) : (
              <DayChart days={report.porDia} />
            )}
          </section>

          {report.proceso && <ProcessCard report={report} />}

          <div className="ws-columns ws-columns--even">
            <section className="ws-card" aria-labelledby="channels-title">
              <h2 id="channels-title" className="ws-card__title">Por canal</h2>
              <table className="ws-table">
                <thead><tr><th>Canal</th><th className="is-num">Operaciones</th><th className="is-num">Vendido</th></tr></thead>
                <tbody>
                  {report.porCanal.length === 0 ? (
                    <tr><td colSpan={3} className="ws-meta">Sin ventas.</td></tr>
                  ) : (
                    report.porCanal.map((c) => (
                      <tr key={c.canal}><td>{c.canal}</td><td className="is-num">{c.operaciones}</td><td className="is-num">{formatMoney(c.vendido)}</td></tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
            <section className="ws-card" aria-labelledby="methods-title">
              <h2 id="methods-title" className="ws-card__title">Cobrado por medio de pago</h2>
              <table className="ws-table">
                <thead><tr><th>Medio</th><th className="is-num">Cobrado</th></tr></thead>
                <tbody>
                  {report.porMedio.length === 0 ? (
                    <tr><td colSpan={2} className="ws-meta">Sin cobros.</td></tr>
                  ) : (
                    report.porMedio.map((m) => (
                      <tr key={m.medio}><td>{methodName(m.medio)}</td><td className="is-num">{formatMoney(m.monto)}</td></tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </div>

          <section className="ws-card" aria-labelledby="products-title">
            <h2 id="products-title" className="ws-card__title">Productos más vendidos</h2>
            <table className="ws-table">
              <thead><tr><th>Producto</th><th className="is-num">Unidades</th><th className="is-num">Vendido</th></tr></thead>
              <tbody>
                {report.productos.length === 0 ? (
                  <tr><td colSpan={3} className="ws-meta">Sin ventas.</td></tr>
                ) : (
                  report.productos.map((p) => (
                    <tr key={p.productoId}><td>{p.nombre}</td><td className="is-num">{p.cantidad}</td><td className="is-num">{formatMoney(p.vendido)}</td></tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}

/**
 * D-SAL-14: how the sale process went — hours, voids, discounts, balances — and its alerts.
 * Never by person: the API refuses to group by seller (D-CASH-20).
 */
function ProcessCard({ report }: Readonly<{ report: ReportSummary }>) {
  const p = report.proceso!;
  const hours = busyHours(report.porHora);
  return (
    <section className="ws-card" aria-labelledby="process-title">
      <h2 id="process-title" className="ws-card__title">Cómo viene el mostrador</h2>
      <p className="ws-meta">Datos del proceso de venta, nunca de personas.</p>
      {(report.alertas ?? []).map((a) => (
        <p key={a.codigo} className="ws-alert">{a.mensaje}</p>
      ))}
      <table className="ws-table">
        <thead><tr><th>Indicador</th><th className="is-num">Cantidad</th></tr></thead>
        <tbody>
          <tr><td>Ventas de mostrador</td><td className="is-num">{p.ventas}</td></tr>
          <tr><td>Anuladas</td><td className="is-num">{p.anuladas}</td></tr>
          <tr><td>Líneas con descuento manual</td><td className="is-num">{p.descuentosManuales}</td></tr>
          <tr><td>Descuentos que pidieron autorización</td><td className="is-num">{p.descuentosAutorizados}</td></tr>
          <tr><td>Ventas con saldo sin cobrar</td><td className="is-num">{p.conSaldo}</td></tr>
        </tbody>
      </table>
      {hours.length > 0 && (
        <table className="ws-table">
          <caption className="ws-meta">Por hora</caption>
          <thead><tr><th>Hora</th><th className="is-num">Operaciones</th><th className="is-num">Vendido</th></tr></thead>
          <tbody>
            {hours.map((h) => (
              <tr key={h.hora}><td>{hourLabel(h.hora)}</td><td className="is-num">{h.operaciones}</td><td className="is-num">{formatMoney(h.vendido)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** One series (sold per day): bars with a tooltip each, and the same numbers as a table. */
function DayChart({ days }: Readonly<{ days: ReportSummary['porDia'] }>) {
  const heights = barHeights(days);
  const step = days.length > 14 ? Math.ceil(days.length / 10) : 1;
  return (
    <>
      <div className="ws-bars" role="img" aria-label="Vendido por día; los valores están en la tabla debajo">
        {days.map((d, i) => (
          <div
            key={d.dia}
            className={`ws-bars__col${i >= days.length - 2 ? ' ws-bars__col--end' : i <= 1 ? ' ws-bars__col--start' : ''}`}
            tabIndex={0} aria-label={`${dayLabel(d.dia)}: ${formatMoney(d.vendido)}`}>
            <span className="ws-bars__tip" role="tooltip">
              <b>{dayLabel(d.dia)}</b> Vendido {formatMoney(d.vendido)}
              {d.devoluciones > 0 ? ` · devoluciones ${formatMoney(d.devoluciones)}` : ''}
            </span>
            <span className="ws-bars__bar" style={{ height: `${heights[i]}%` }} />
            <span className="ws-bars__label" aria-hidden="true">{i % step === 0 ? dayLabel(d.dia) : ''}</span>
          </div>
        ))}
      </div>
      <details className="ws-return-close">
        <summary>Ver como tabla</summary>
        <table className="ws-table">
          <thead><tr><th>Día</th><th className="is-num">Vendido</th><th className="is-num">Devoluciones</th><th className="is-num">Neto</th></tr></thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.dia}>
                <td>{dayLabel(d.dia)}</td>
                <td className="is-num">{formatMoney(d.vendido)}</td>
                <td className="is-num">{formatMoney(d.devoluciones)}</td>
                <td className="is-num">{formatMoney(d.neto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
