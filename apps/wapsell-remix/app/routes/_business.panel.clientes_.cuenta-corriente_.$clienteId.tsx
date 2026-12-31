import { useState } from 'react';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { CircleDollarSign, Clock, HandCoins, Percent, Wallet } from 'lucide-react';
import { KpiCards, PageHeader, Pagination, ResultNote, StatusPill } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import {
  accountErrorMessage,
  availableText,
  canWritePriorDebts,
  CREDIT_REASONS,
  creditDecisionFrom,
  creditText,
  formatDay,
  INSTALLMENT_STATES,
  PLAN_FREQUENCIES,
  PLAN_STATES,
  planFrom,
  todayBA,
  type CustomerAccount,
  type Movement,
  type PaymentPlan,
} from '~/utils/cuenta-corriente';
import { formatMoney } from '~/utils/format';
import { paginate, type Page } from '~/utils/panel-list';
import { PAYMENT_METHODS } from '~/utils/sales';
import type { loader as businessLoader } from './_business';

export const meta: MetaFunction = () => [{ title: 'Cuenta del cliente · Wapsell' }];
export const handle = { pageHeader: true };

const BASE = '/panel/clientes/cuenta-corriente';

/** OR-B4-082 — one customer's account: what they took and paid, how much more they may take, and their installments. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const { movimientos, ...account } = await apiRequest<CustomerAccount>(token, `/cuenta-corriente/${encodeURIComponent(params.clienteId ?? '')}`);
    return data({
      account,
      page: paginate(movimientos, new URL(request.url).searchParams.get('pagina'), 15),
      today: todayBA(),
    });
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) return data({ account: null, page: null, today: todayBA() });
    throw error;
  }
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = form.get('intent');
  const path = `/cuenta-corriente/${encodeURIComponent(params.clienteId ?? '')}`;
  const fail = (message: string, status = 400) => data({ ok: false, message }, { status });
  const done = (message: string) => data({ ok: true, message });
  const send = <T,>(method: 'POST' | 'PUT', to: string, body: unknown) => apiRequest<T>(token, to, { method, body: JSON.stringify(body) });
  try {
    if (intent === 'credit') {
      const decision = creditDecisionFrom(form);
      if (!decision.ok) return fail(decision.message);
      await send('PUT', `${path}/credito`, decision.body);
      return done('Guardado.');
    }
    if (intent === 'plan') {
      const account = await apiRequest<CustomerAccount>(token, path);
      const plan = planFrom(form, Number(account.deuda));
      if (!plan.ok) return fail(plan.message);
      await send('POST', `${path}/acuerdos`, plan.body);
      return done('Arreglo en cuotas anotado.');
    }
    if (intent === 'void-plan') {
      const motivo = String(form.get('motivo') ?? '').trim();
      if (motivo.length < 3) return fail('Contá por qué lo anulás (al menos 3 letras).');
      await send('POST', `${path}/acuerdos/${encodeURIComponent(String(form.get('acuerdoId') ?? ''))}/anular`, { motivo });
      return done('Arreglo anulado. La deuda sigue igual.');
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(accountErrorMessage(error.message) ?? error.message, error.status);
    throw error;
  }
}

export default function CustomerAccountPage() {
  const { account, page, today } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const canWrite = canWritePriorDebts(layout?.user.rol ?? '');

  if (!account || !page) {
    return (
      <div className="ws-page ws-page--wide">
        <PageHeader eyebrow="Clientes · Cuenta corriente" title="Cuenta del cliente" />
        <p className="ws-alert" role="alert">No encontramos esa cuenta, o tu rol no tiene acceso.</p>
        <p><Link className="ws-link" to={BASE}>Volver a Cuenta corriente</Link></p>
      </div>
    );
  }

  const { cliente, comportamiento, credito } = account;
  const owed = Number(account.deuda);
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Clientes · Cuenta corriente"
        title={cliente.nombre}
        lead={<>{cliente.telefono ?? 'Sin teléfono'} · <Link className="ws-link" to={BASE}>Ver todas las cuentas</Link></>}
        action={
          owed > 0 ? (
            <Link className="ws-button ws-button--primary ws-button--auto" to={`${BASE}?c=${cliente.id}#cuenta`}>
              <HandCoins size={18} aria-hidden="true" /> Cobrarle
            </Link>
          ) : undefined
        }
      />
      <KpiCards
        label="Cuenta del cliente"
        items={[
          { icon: CircleDollarSign, tone: 'blue', value: formatMoney(account.deuda), label: 'Debe' },
          { icon: Percent, tone: 'green', value: comportamiento.porcentaje === null ? '—' : `${comportamiento.porcentaje}%`, label: 'De lo que llevó, pagó' },
          { icon: HandCoins, tone: 'orange', value: availableText(credito.disponible), label: 'Puede llevar' },
          { icon: Wallet, tone: 'green', value: comportamiento.pagos ? formatMoney(comportamiento.promedio) : '—', label: 'Paga cada vez', note: 'en promedio' },
          { icon: Clock, tone: 'yellow', value: daysText(comportamiento.dias), label: 'Tarda en pagar' },
        ]}
      />
      {result && <ResultNote ok={result.ok} message={result.message} />}

      <div className="ws-workspace">
        <Movements page={page} />
        <div className="ws-stack">
          <section className="ws-card" aria-labelledby="credit-title">
            <div className="ws-card__head">
              <h2 id="credit-title" className="ws-card__title">Cuánto puede llevar</h2>
              <StatusPill tone={CREDIT_REASONS[credito.motivo].tone}>{CREDIT_REASONS[credito.motivo].label}</StatusPill>
            </div>
            <p>{creditText(credito)}</p>
            {account.marca.motivo && <p className="ws-field__hint">Motivo: {account.marca.motivo}</p>}
            {!credito.aplica && credito.disponible !== null && (
              <p className="ws-field__hint">Es solo un consejo: las reglas no frenan las ventas mientras no las prendas en Cuenta corriente.</p>
            )}
            {canWrite && <DecisionForm key={JSON.stringify(account.marca)} mark={account.marca} />}
          </section>
          <PlanCard key={account.acuerdo?.id ?? 'none'} plan={account.acuerdo} owed={owed} canWrite={canWrite} today={today} />
        </div>
      </div>
    </div>
  );
}

function daysText(days: number | null): string {
  if (days === null) return '—';
  if (days === 0) return 'En el día';
  return days === 1 ? '1 día' : `${days} días`;
}

const methodLabel = (value: string | null) => PAYMENT_METHODS.find((m) => m.value === value)?.label ?? value ?? '';

function MovementName({ row }: Readonly<{ row: Movement }>) {
  if (row.tipo === 'PAGO') return <><b>Pagó</b> <small>{methodLabel(row.detalle)}</small></>;
  if (row.tipo === 'ANTERIOR') return <><b>Deuda anterior</b> <small>{row.detalle}</small></>;
  return (
    <Link className="ws-catalog__name" to={`/panel/ventas/${row.id}`}>
      {row.numero ? `Venta N.º ${row.numero}` : 'Venta'}
    </Link>
  );
}

function Movements({ page }: Readonly<{ page: Page<Movement> }>) {
  return (
    <section className="ws-card ws-card--table" aria-labelledby="movements-title">
      <h2 id="movements-title" className="ws-card__title">Lo que llevó y lo que pagó</h2>
      {page.total === 0 ? (
        <p className="ws-empty">Todavía no llevó nada fiado.</p>
      ) : (
        <div className="ws-table-wrap">
          <table className="ws-table ws-table--list">
            <thead>
              <tr>
                <th>Día</th>
                <th>Qué</th>
                <th className="is-num">Llevó</th>
                <th className="is-num">Pagó</th>
                <th className="is-num">Quedó debiendo</th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row) => (
                <tr key={`${row.tipo}-${row.id}`}>
                  <td>{formatDay(row.dia)}</td>
                  <td><MovementName row={row} /></td>
                  <td className="is-num">{row.tipo === 'PAGO' ? '' : formatMoney(row.monto)}</td>
                  <td className="is-num">{row.tipo === 'PAGO' ? formatMoney(-Number(row.monto)) : ''}</td>
                  <td className="is-num ws-table__strong">{formatMoney(row.saldo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} noun={page.total === 1 ? 'movimiento' : 'movimientos'} />
    </section>
  );
}

/** What the Owner decides by hand: it always counts, with the rules on or off. */
function DecisionForm({ mark }: Readonly<{ mark: CustomerAccount['marca'] }>) {
  const busy = useNavigation().state !== 'idle';
  const current = mark.suspendido ? 'suspender' : mark.limite === null ? 'reglas' : 'tope';
  const [choice, setChoice] = useState(current);
  return (
    <details>
      <summary>Decidirlo a mano</summary>
      <Form method="post" className="ws-form">
        <input type="hidden" name="intent" value="credit" />
        <label className="ws-field">
          <span className="ws-field__label">Qué hacemos con esta persona</span>
          <span className="ws-field__control">
            <select name="decision" value={choice} onChange={(event) => setChoice(event.target.value)}>
              <option value="reglas">Lo que digan las reglas</option>
              <option value="tope">Ponerle un tope</option>
              <option value="suspender">No fiarle más</option>
            </select>
          </span>
        </label>
        {choice === 'tope' && (
          <label className="ws-field">
            <span className="ws-field__label">Hasta cuánto puede deber</span>
            <span className="ws-field__control">
              <input name="limite" inputMode="decimal" required defaultValue={mark.limite?.replace('.', ',')} />
            </span>
          </label>
        )}
        <label className="ws-field">
          <span className="ws-field__label">{choice === 'suspender' ? 'Motivo' : 'Motivo (opcional)'}</span>
          <span className="ws-field__control">
            <input name="motivo" required={choice === 'suspender'} minLength={choice === 'suspender' ? 3 : undefined} maxLength={300} defaultValue={choice === current ? (mark.motivo ?? '') : ''} />
          </span>
          {choice === 'suspender' && <small className="ws-field__hint">Sigue así hasta que lo cambies vos, aunque pague todo.</small>}
        </label>
        <button className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Guardar</button>
      </Form>
    </details>
  );
}

function PlanCard({ plan, owed, canWrite, today }: Readonly<{ plan: PaymentPlan | null; owed: number; canWrite: boolean; today: string }>) {
  const busy = useNavigation().state !== 'idle';
  const open = plan !== null && plan.estado !== 'CUMPLIDO';
  if (!plan && (owed <= 0 || !canWrite)) return null;
  return (
    <section className="ws-card" aria-labelledby="plan-title">
      <div className="ws-card__head">
        <h2 id="plan-title" className="ws-card__title">Pago en cuotas</h2>
        {plan && <StatusPill tone={PLAN_STATES[plan.estado].tone}>{PLAN_STATES[plan.estado].label}</StatusPill>}
      </div>
      {plan && (
        <>
          <p>
            {formatMoney(plan.total)} · {PLAN_FREQUENCIES.find(({ value }) => value === plan.frecuencia)?.label.toLowerCase()}
            {plan.nota ? ` · ${plan.nota}` : ''}
          </p>
          <ul className="ws-batches">
            {plan.cuotas.map((c) => (
              <li key={c.numero}>
                <span>
                  <b>Cuota {c.numero}</b>
                  <small>
                    {formatDay(c.vence)}
                    {c.estado !== 'PAGADA' && Number(c.pagado) > 0 ? ` · pagó ${formatMoney(c.pagado)}` : ''}
                  </small>
                </span>
                <span>
                  {formatMoney(c.monto)} <StatusPill tone={INSTALLMENT_STATES[c.estado].tone}>{INSTALLMENT_STATES[c.estado].label}</StatusPill>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {open && canWrite && (
        <details>
          <summary>Anular este arreglo</summary>
          <Form method="post" className="ws-form">
            <input type="hidden" name="intent" value="void-plan" />
            <input type="hidden" name="acuerdoId" value={plan.id} />
            <label className="ws-field">
              <span className="ws-field__label">Motivo</span>
              <span className="ws-field__control">
                <input name="motivo" required minLength={3} maxLength={300} />
              </span>
              <small className="ws-field__hint">La deuda y lo que ya pagó no cambian.</small>
            </label>
            <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Anular</button>
          </Form>
        </details>
      )}
      {!open && owed > 0 && canWrite && <PlanForm owed={owed} today={today} />}
    </section>
  );
}

function PlanForm({ owed, today }: Readonly<{ owed: number; today: string }>) {
  const busy = useNavigation().state !== 'idle';
  return (
    <details>
      <summary>Arreglar en cuotas</summary>
      <Form method="post" className="ws-form">
        <input type="hidden" name="intent" value="plan" />
        <label className="ws-field">
          <span className="ws-field__label">Cuánto va a pagar en total</span>
          <span className="ws-field__control">
            <input name="total" inputMode="decimal" required defaultValue={String(owed).replace('.', ',')} />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">En cuántas cuotas</span>
          <span className="ws-field__control">
            <input name="cuotas" type="number" min={1} max={60} required defaultValue={4} />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Cada cuánto paga</span>
          <span className="ws-field__control">
            <select name="frecuencia" defaultValue="SEMANAL">
              {PLAN_FREQUENCIES.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Primera cuota</span>
          <span className="ws-field__control">
            <input name="primerVencimiento" type="date" required min={today} defaultValue={today} />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Nota (opcional)</span>
          <span className="ws-field__control">
            <input name="nota" maxLength={200} />
          </span>
          <small className="ws-field__hint">Sin interés. Las cuotas se van marcando solas cuando le cobrás.</small>
        </label>
        <button className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Anotar el arreglo</button>
      </Form>
    </details>
  );
}
