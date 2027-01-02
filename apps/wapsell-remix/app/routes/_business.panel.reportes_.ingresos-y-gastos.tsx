import { randomUUID } from 'node:crypto';
import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useSearchParams } from 'react-router';
import type { ReactNode } from 'react';
import { Plus, Scale, TrendingDown, TrendingUp, Truck, X } from 'lucide-react';
import { KpiCards, PageHeader, Pagination, ResultNote } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, screenVisit } from '~/services/api.server';
import { formatDay, todayBA } from '~/utils/cuenta-corriente';
import { formatMoney } from '~/utils/format';
import {
  conceptName,
  EXPENSE_CATEGORIES,
  expenseFrom,
  flowRows,
  MONEY_PERIODS,
  moneyErrorMessage,
  moneyPeriodFrom,
  pairHeights,
  writtenByHand,
  type FlowRow,
  type MoneyFlow,
  type Outgoing,
} from '~/utils/money-flow';
import { paginate } from '~/utils/panel-list';

export const meta: MetaFunction = () => [{ title: 'Ingresos y gastos · Wapsell' }];
export const handle = { pageHeader: true };

const API = '/reportes/ingresos-y-gastos';

/**
 * Ingresos y gastos (OR-B4-083) — the money that came in and went out, from every module: sales,
 * debts collected, purchases, couriers, the cash register and the expenses written here.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const period = moneyPeriodFrom(params);
  const page = { period, today: todayBA(), key: randomUUID() };
  try {
    const { salidas, ...flow } = await apiRequest<MoneyFlow>(
      token,
      `${API}?desde=${encodeURIComponent(period.desde)}&hasta=${encodeURIComponent(period.hasta)}`,
      { headers: screenVisit('/reportes/ingresos-y-gastos') },
    );
    return data({ ...page, flow, outgoings: paginate(salidas, params.get('pagina')), error: null as string | null });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    const message = error.status === 403 ? 'Los ingresos y gastos son solo para el dueño del negocio.' : error.message;
    return data({ ...page, flow: null, outgoings: null, error: message });
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const fail = (message: string, status = 400) => data({ ok: false, message }, { status });
  const post = (path: string, body: unknown) => apiRequest(token, `${API}${path}`, { method: 'POST', body: JSON.stringify(body) });
  const intent = form.get('intent');
  try {
    if (intent === 'add') {
      const parsed = expenseFrom(form);
      if (!parsed.ok) return fail(parsed.message);
      await post('/gastos', { ...parsed.body, idempotencyKey: String(form.get('idempotencyKey') ?? '') || undefined });
      // Back to the same period, so the expense is seen in its place.
      const next = new URLSearchParams(new URL(request.url).search);
      for (const key of ['anotar', 'pagina', 'index']) next.delete(key);
      next.set('anotado', '1');
      return redirect(`/panel/reportes/ingresos-y-gastos?${next}`);
    }
    if (intent === 'void') {
      const motivo = String(form.get('motivo') ?? '').trim();
      if (motivo.length < 3) return fail('Contá por qué lo anulás (al menos 3 letras).');
      await post(`/gastos/${encodeURIComponent(String(form.get('id') ?? ''))}/anular`, { motivo });
      return data({ ok: true, message: 'Gasto anulado.' });
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(moneyErrorMessage(error.message), error.status);
    throw error;
  }
}

export default function MoneyPage() {
  const { period, flow, outgoings, error, today, key } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const [params] = useSearchParams();
  const adding = params.get('anotar') === '1';
  const link = (add: boolean) => {
    const next = new URLSearchParams(params);
    for (const name of ['anotar', 'anotado', 'pagina']) next.delete(name);
    if (add) next.set('anotar', '1');
    return `?${next}`;
  };

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="REPORTES"
        title="Ingresos y gastos"
        lead="La plata que entró y la que salió. Las ventas, las deudas cobradas y las compras pagadas aparecen solas."
        action={
          flow ? (
            <Link className="ws-button ws-button--primary ws-button--auto" to={link(true)}>
              <Plus size={18} aria-hidden="true" /> Anotar gasto
            </Link>
          ) : undefined
        }
      />

      <div className="ws-report-filters">
        <nav className="ws-inbox__filters" aria-label="Período">
          {MONEY_PERIODS.map((p) => (
            <Link key={p.value} className={`ws-chip ${period.periodo === p.value ? 'ws-chip--secondary' : ''}`} to={`?periodo=${p.value}`}>
              {p.label}
            </Link>
          ))}
        </nav>
        <Form method="get" className="ws-report-range" key={`${period.desde}-${period.hasta}`}>
          <label className="ws-field">
            <span className="ws-field__label">Desde</span>
            <span className="ws-field__control"><input type="date" name="desde" defaultValue={period.desde} required /></span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Hasta</span>
            <span className="ws-field__control"><input type="date" name="hasta" defaultValue={period.hasta} required /></span>
          </label>
          <button className="ws-button ws-button--outline ws-button--auto" type="submit">Ver</button>
        </Form>
      </div>

      {error && <p className="ws-alert" role="alert">{error}</p>}
      {result && <ResultNote ok={result.ok} message={result.message} />}
      {!result && params.get('anotado') === '1' && <ResultNote ok message="Gasto anotado." />}

      {flow && (
        <>
          {adding && <ExpenseForm today={today} idempotencyKey={key} closeTo={link(false)} />}
          <KpiCards
            label="El período"
            items={[
              { icon: TrendingUp, tone: 'green', value: formatMoney(flow.ingresos), label: 'Entró' },
              { icon: TrendingDown, tone: 'red', value: formatMoney(flow.gastos), label: 'Salió' },
              { icon: Scale, tone: 'blue', value: formatMoney(flow.diferencia), label: 'Diferencia', note: 'Es ganancia solo si están anotados todos los gastos' },
              { icon: Truck, tone: 'yellow', value: formatMoney(flow.comprasSinPagar), label: 'Compras sin pagar', note: 'Lo que debés hoy a proveedores. Cuenta como gasto cuando lo pagás' },
            ]}
          />
          <FlowCard flow={flow} />
          <div className="ws-columns ws-columns--even">
            <ConceptCard title="De dónde entró" empty="No entró plata en este período." rows={flow.ingresosPor}>
              {flow.diasDePlanilla > 0 && (
                <p className="ws-field__hint">
                  {flow.diasDePlanilla === 1 ? '1 día sale' : `${flow.diasDePlanilla} días salen`} de las planillas de papel. Ya incluyen las deudas que se cobraron esos días.
                </p>
              )}
            </ConceptCard>
            <ConceptCard title="En qué se fue" empty="No hay gastos en este período." rows={flow.gastosPor}>
              {(flow.aparte.retirado > 0 || flow.aparte.puesto > 0) && (
                <p className="ws-field__hint">
                  Aparte, sin contar acá: retiraste {formatMoney(flow.aparte.retirado)} de la caja y pusiste {formatMoney(flow.aparte.puesto)}.
                </p>
              )}
            </ConceptCard>
          </div>
          <section className="ws-card ws-card--table" aria-labelledby="out-title">
            <h2 id="out-title" className="ws-card__title">Gastos, uno por uno</h2>
            {outgoings.total === 0 ? (
              <p className="ws-empty">No hay gastos en este período.</p>
            ) : (
              <div className="ws-table-wrap">
                <table className="ws-table ws-table--list">
                  <thead><tr><th>Día</th><th>En qué</th><th>Detalle</th><th className="is-num">Monto</th></tr></thead>
                  <tbody>
                    {outgoings.rows.map((row) => (
                      <tr key={row.id}>
                        <td>{formatDay(row.dia)}</td>
                        <td>{conceptName(row.concepto)}</td>
                        <td>
                          {row.detalle ?? '—'}
                          {writtenByHand(row.concepto) && <VoidExpense expense={row} />}
                        </td>
                        <td className="is-num ws-table__strong">{formatMoney(row.monto)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination page={outgoings} noun={outgoings.total === 1 ? 'gasto' : 'gastos'} />
          </section>
        </>
      )}
    </div>
  );
}

function ConceptCard({ title, empty, rows, children }: Readonly<{ title: string; empty: string; rows: MoneyFlow['gastosPor']; children?: ReactNode }>) {
  return (
    <section className="ws-card" aria-label={title}>
      <h2 className="ws-card__title">{title}</h2>
      {rows.length === 0 ? (
        <p className="ws-meta">{empty}</p>
      ) : (
        <table className="ws-table">
          <tbody>
            {rows.map((row) => (
              <tr key={row.concepto}><td>{conceptName(row.concepto)}</td><td className="is-num">{formatMoney(row.monto)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {children}
    </section>
  );
}

/** Money in and out side by side, by day or by month, and the same numbers as a table. */
function FlowCard({ flow }: Readonly<{ flow: Omit<MoneyFlow, 'salidas'> }>) {
  const { by, rows } = flowRows(flow);
  const title = by === 'mes' ? 'Mes por mes' : 'Día por día';
  return (
    <section className="ws-card" aria-labelledby="flow-title">
      <h2 id="flow-title" className="ws-card__title">{title}</h2>
      {rows.length === 0 ? (
        <p className="ws-meta">No hubo movimientos en este período.</p>
      ) : (
        <>
          <p className="ws-bars-key" aria-hidden="true"><span>Entró</span><span className="is-out">Salió</span></p>
          <FlowBars rows={rows} title={title} />
          <details open={by === 'mes'}>
            <summary>Ver como tabla</summary>
            <table className="ws-table">
              <thead><tr><th>{by === 'mes' ? 'Mes' : 'Día'}</th><th className="is-num">Entró</th><th className="is-num">Salió</th><th className="is-num">Diferencia</th></tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td>{row.label}</td>
                    <td className="is-num">{formatMoney(row.ingresos)}</td>
                    <td className="is-num">{formatMoney(row.gastos)}</td>
                    <td className="is-num">{formatMoney(row.diferencia)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}

function FlowBars({ rows, title }: Readonly<{ rows: FlowRow[]; title: string }>) {
  const heights = pairHeights(rows);
  const step = rows.length > 14 ? Math.ceil(rows.length / 10) : 1;
  const edge = (i: number) => (i >= rows.length - 2 ? ' ws-bars__col--end' : i <= 1 ? ' ws-bars__col--start' : '');
  return (
    <div className="ws-bars ws-bars--pairs" role="group" aria-label={`${title}; los valores están en la tabla debajo`}>
      {rows.map((row, i) => {
        const text = `Entró ${formatMoney(row.ingresos)} · salió ${formatMoney(row.gastos)}`;
        return (
          <div key={row.key} className={`ws-bars__col${edge(i)}`} role="img" tabIndex={0} aria-label={`${row.label}: ${text}`}>
            <span className="ws-bars__tip" role="tooltip"><b>{row.label}</b> {text}</span>
            <span className="ws-bars__pair">
              <span className="ws-bars__bar" style={{ height: `${heights[i].ingresos}%` }} />
              <span className="ws-bars__bar ws-bars__bar--out" style={{ height: `${heights[i].gastos}%` }} />
            </span>
            <span className="ws-bars__label" aria-hidden="true">{i % step === 0 ? row.short : ''}</span>
          </div>
        );
      })}
    </div>
  );
}

function ExpenseForm({ today, idempotencyKey, closeTo }: Readonly<{ today: string; idempotencyKey: string; closeTo: string }>) {
  const busy = useNavigation().state !== 'idle';
  return (
    <section className="ws-card" aria-labelledby="expense-title">
      <div className="ws-card__head">
        <h2 id="expense-title" className="ws-card__title">Anotar gasto</h2>
        <Link className="ws-icon-button" to={closeTo} aria-label="Cerrar"><X size={18} aria-hidden="true" /></Link>
      </div>
      <p className="ws-field__hint">
        Las compras con factura y lo que sacaste de la caja ya aparecen solos: no los anotes de nuevo.
      </p>
      <Form method="post" className="ws-form">
        <input type="hidden" name="intent" value="add" />
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        <label className="ws-field">
          <span className="ws-field__label">En qué se gastó</span>
          <span className="ws-field__control">
            <select name="categoria" required defaultValue="">
              <option value="" disabled>Elegí</option>
              {Object.entries(EXPENSE_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Cuánto pagaste</span>
          <span className="ws-field__control"><input name="monto" inputMode="decimal" required placeholder="0" /></span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Qué día</span>
          <span className="ws-field__control"><input name="fecha" type="date" defaultValue={today} max={today} /></span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Nota (opcional)</span>
          <span className="ws-field__control"><input name="nota" maxLength={200} placeholder="Ej.: luz de diciembre" /></span>
        </label>
        <button className="ws-button ws-button--primary" disabled={busy}>Anotar gasto</button>
      </Form>
    </section>
  );
}

function VoidExpense({ expense }: Readonly<{ expense: Outgoing }>) {
  const busy = useNavigation().state !== 'idle';
  return (
    <details>
      <summary>Lo anoté mal</summary>
      <Form method="post" className="ws-form">
        <input type="hidden" name="intent" value="void" />
        <input type="hidden" name="id" value={expense.id} />
        <label className="ws-field">
          <span className="ws-field__label">Motivo</span>
          <span className="ws-field__control"><input name="motivo" required minLength={3} maxLength={300} placeholder="Ej.: puse mal el monto" /></span>
        </label>
        <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Anular este gasto</button>
      </Form>
    </details>
  );
}
