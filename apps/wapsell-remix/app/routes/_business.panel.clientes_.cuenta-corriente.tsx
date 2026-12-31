import { randomUUID } from 'node:crypto';
import { useState } from 'react';
import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData, useSearchParams } from 'react-router';
import { CircleDollarSign, Clock, HandCoins, Plus, Users, X } from 'lucide-react';
import { DebtList } from '~/components/panel/DebtList';
import { FilterBar, KpiCards, PageHeader, ResultNote } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import {
  accountErrorMessage,
  amountFrom,
  canWritePriorDebts,
  collectionFrom,
  formatDay,
  priorDebtFrom,
  searchDebtors,
  sinceText,
  todayBA,
  type Account,
  type Debtors,
  type PriorDebt,
} from '~/utils/cuenta-corriente';
import { formatMoney } from '~/utils/format';
import { changeFor, parseNumber, paymentBody, PAYMENT_METHODS, referenceLabel, saleErrorMessage, type PaymentMethod } from '~/utils/sales';
import type { loader as businessLoader } from './_business';

export const meta: MetaFunction = () => [{ title: 'Cuenta corriente · Wapsell' }];
export const handle = { pageHeader: true };

const BASE = '/panel/clientes/cuenta-corriente';

interface CustomerOption {
  id: string;
  nombre: string;
  activo?: boolean;
}

/** OR-B4-081 — Cuenta corriente: who owes, since when and how much; collect it, or write a prior debt. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const query = params.get('q')?.trim() ?? '';
  const selectedId = params.get('c');
  const adding = params.get('anotar') === '1';
  const [debtors, selected, account, customers, cash] = await Promise.all([
    settle(apiRequest<Debtors>(token, '/cuenta-corriente')),
    selectedId ? settle(apiRequest<{ id: string; nombre: string; telefono: string | null }>(token, `/clientes/${encodeURIComponent(selectedId)}`)) : null,
    selectedId ? settle(apiRequest<Account>(token, `/clientes/${encodeURIComponent(selectedId)}/deuda`)) : null,
    adding ? settle(apiRequest<CustomerOption[]>(token, '/clientes')) : null,
    selectedId ? settle(apiRequest<{ aperturaVigente: unknown }>(token, '/caja/estado')) : null,
  ]);
  return data({
    available: debtors !== null,
    total: debtors?.total ?? '0',
    count: debtors?.clientes.length ?? 0,
    oldest: debtors?.clientes[0]?.desde ?? null,
    rows: searchDebtors(debtors?.clientes ?? [], query),
    selected: selected && account ? { ...selected, account } : null,
    adding,
    customers: (customers ?? []).map(({ id, nombre }) => ({ id, nombre })),
    cashOpen: Boolean(cash?.aperturaVigente),
    today: todayBA(),
    // A new key per page load: a double click writes or charges once.
    key: randomUUID(),
  });
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const id = encodeURIComponent(String(form.get('clienteId') ?? ''));
  const idempotencyKey = String(form.get('idempotencyKey') ?? '') || undefined;
  const fail = (message: string, status = 400) => data({ ok: false, message }, { status });
  const post = <T,>(path: string, body: unknown) => apiRequest<T>(token, path, { method: 'POST', body: JSON.stringify(body) });
  try {
    if (intent === 'collect') {
      // The API answers the owed amount again inside its transaction; this only words the mistake.
      const account = await apiRequest<Account>(token, `/clientes/${id}/deuda`);
      const payment = collectionFrom(form, Number(account.deuda));
      if (!payment.ok) return fail(payment.message);
      const result = await post<{ cobrado: string; vuelto: string | null; cuenta: Account }>(`/cuenta-corriente/${id}/cobros`, paymentBody(payment, idempotencyKey));
      const left = Number(result.cuenta.deuda);
      const change = Number(result.vuelto ?? 0);
      const parts = [
        `Cobraste ${formatMoney(result.cobrado)}.`,
        change > 0 ? `Dale ${formatMoney(change)} de vuelto.` : '',
        left > 0 ? `Todavía debe ${formatMoney(left)}.` : 'No debe nada más.',
      ];
      return data({ ok: true, message: parts.filter(Boolean).join(' ') });
    }
    if (intent === 'add') {
      const parsed = priorDebtFrom(form);
      if (!parsed.ok) return fail(parsed.message);
      const clienteId = parsed.clienteId ?? (await post<{ id: string }>('/clientes', parsed.cliente)).id;
      await post(`/cuenta-corriente/${encodeURIComponent(clienteId)}/deudas`, { ...parsed.body, idempotencyKey });
      return redirect(`${BASE}?c=${encodeURIComponent(clienteId)}&anotada=1`);
    }
    if (intent === 'void') {
      const motivo = String(form.get('motivo') ?? '').trim();
      if (motivo.length < 3) return fail('Contá por qué la anulás (al menos 3 letras).');
      await post(`/cuenta-corriente/${id}/deudas/${encodeURIComponent(String(form.get('deudaId') ?? ''))}/anular`, { motivo });
      return data({ ok: true, message: 'Deuda anulada.' });
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(accountErrorMessage(error.message) ?? saleErrorMessage(error.message), error.status);
    throw error;
  }
}

export default function CurrentAccountPage() {
  const page = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const canWrite = canWritePriorDebts(layout?.user.rol ?? '');
  const [params] = useSearchParams();
  const query = params.get('q') ?? '';
  const link = (extra: Record<string, string>) => {
    const next = new URLSearchParams({ ...(query ? { q: query } : {}), ...extra });
    return next.size ? `${BASE}?${next}` : BASE;
  };

  if (!page.available) {
    return (
      <div className="ws-page ws-page--wide">
        <PageHeader eyebrow="Clientes" title="Cuenta corriente" />
        <p className="ws-alert" role="alert">No pudimos cargar las cuentas. Puede que tu rol no tenga acceso.</p>
      </div>
    );
  }

  const panelOpen = page.adding ? canWrite : page.selected !== null;
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Clientes"
        title="Cuenta corriente"
        lead="Quién te debe, cuánto y desde cuándo. Las ventas con «Lo paga después» se anotan solas."
        action={
          canWrite ? (
            <Link className="ws-button ws-button--primary ws-button--auto" to={link({ anotar: '1' })}>
              <Plus size={18} aria-hidden="true" /> Anotar deuda anterior
            </Link>
          ) : undefined
        }
      />
      <KpiCards
        label="Cuenta corriente"
        items={[
          { icon: CircleDollarSign, tone: 'blue', value: formatMoney(page.total), label: 'Te deben' },
          { icon: Users, tone: 'green', value: page.count, label: page.count === 1 ? 'Persona' : 'Personas' },
          { icon: Clock, tone: 'yellow', value: page.oldest ? sinceText(page.oldest, page.today) : '—', label: 'La deuda más vieja' },
        ]}
      />
      {result && <ResultNote ok={result.ok} message={result.message} />}
      {!result && params.get('anotada') === '1' && <ResultNote ok message="Deuda anotada." />}

      <div className={`ws-catalog ws-catalog--two${panelOpen ? ' has-editor' : ''}`}>
        <section className="ws-card ws-card--table" aria-label="Quién te debe">
          <FilterBar search={{ placeholder: 'Buscar por nombre o teléfono…', value: query }} selects={[]} />
          {page.rows.length === 0 ? (
            <p className="ws-empty">{query ? 'Nadie coincide con la búsqueda.' : 'Nadie te debe nada.'}</p>
          ) : (
            <div className="ws-table-wrap">
              <table className="ws-table ws-table--list">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Desde</th>
                    <th className="is-num">Debe</th>
                    <th className="is-actions">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((row) => (
                    <tr key={row.id} className={row.id === page.selected?.id ? 'is-selected' : undefined}>
                      <td>
                        <span className="ws-person__text">
                          {/* On a phone the actions column is off the screen: the name opens the account too. */}
                          <Link className="ws-catalog__name" to={`${link({ c: row.id })}#cuenta`}>{row.nombre}</Link>
                          <small>{row.telefono ?? 'Sin teléfono'}</small>
                        </span>
                      </td>
                      <td>
                        {formatDay(row.desde)} <small>({sinceText(row.desde, page.today)})</small>
                      </td>
                      <td className="is-num ws-table__strong">{formatMoney(row.deuda)}</td>
                      <td className="is-actions">
                        <Link className="ws-icon-link" to={`${link({ c: row.id })}#cuenta`} aria-label={`Cobrarle a ${row.nombre}`} title="Cobrar">
                          <HandCoins size={18} aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {panelOpen && (
          <aside id="cuenta" className="ws-card ws-catalog__editor" aria-labelledby="account-title">
            <div className="ws-card__head">
              <h2 id="account-title" className="ws-card__title">{page.adding ? 'Anotar deuda anterior' : page.selected?.nombre}</h2>
              <Link className="ws-icon-button" to={link({})} aria-label="Cerrar">
                <X size={18} aria-hidden="true" />
              </Link>
            </div>
            {page.adding ? (
              <PriorDebtForm key={page.key} customers={page.customers} today={page.today} idempotencyKey={page.key} />
            ) : (
              page.selected && (
                <AccountDetail
                  key={`${page.selected.id}-${page.selected.account.deuda}`}
                  clienteId={page.selected.id}
                  account={page.selected.account}
                  cashOpen={page.cashOpen}
                  canWrite={canWrite}
                  idempotencyKey={page.key}
                />
              )
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

function AccountDetail({
  clienteId,
  account,
  cashOpen,
  canWrite,
  idempotencyKey,
}: Readonly<{ clienteId: string; account: Account; cashOpen: boolean; canWrite: boolean; idempotencyKey: string }>) {
  const owed = Number(account.deuda);
  if (owed <= 0) return <p className="ws-page__lead">No debe nada.</p>;
  return (
    <>
      <p className="ws-page__lead">
        Debe <strong>{formatMoney(owed)}</strong>.
      </p>
      <CollectForm clienteId={clienteId} owed={owed} cashOpen={cashOpen} idempotencyKey={idempotencyKey} />
      <div className="ws-context__group">
        <span>QUÉ DEBE</span>
        <DebtList
          ventas={account.ventas}
          anteriores={account.anteriores}
          actionFor={canWrite ? (debt) => <VoidDebt clienteId={clienteId} debt={debt} /> : undefined}
        />
      </div>
    </>
  );
}

function CollectForm({ clienteId, owed, cashOpen, idempotencyKey }: Readonly<{ clienteId: string; owed: number; cashOpen: boolean; idempotencyKey: string }>) {
  const busy = useNavigation().state !== 'idle';
  const [amount, setAmount] = useState(String(owed).replace('.', ','));
  const [medio, setMedio] = useState<PaymentMethod>(cashOpen ? 'efectivo' : 'transferencia');
  const [received, setReceived] = useState('');
  const pays = amountFrom(amount) ?? 0;
  const cash = medio === 'efectivo';
  const change = cash ? changeFor(pays, parseNumber(received)) : null;
  return (
    <Form method="post" className="ws-pos__checkout">
      <input type="hidden" name="intent" value="collect" />
      <input type="hidden" name="clienteId" value={clienteId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <label className="ws-field">
        <span className="ws-field__label">Cuánto paga</span>
        <span className="ws-field__control">
          <input name="monto" inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} />
        </span>
        <small className="ws-field__hint">Puede pagar una parte: se descuenta de lo más viejo.</small>
      </label>
      <fieldset className="ws-pos__methods">
        <legend>Cómo paga</legend>
        {PAYMENT_METHODS.map((m) => (
          <label key={m.value} className={`ws-chip ${medio === m.value ? 'ws-chip--secondary' : ''}`}>
            <input type="radio" name="medio" value={m.value} checked={medio === m.value} onChange={() => setMedio(m.value)} />
            {m.label}
          </label>
        ))}
      </fieldset>
      {cash && !cashOpen && (
        <p className="ws-alert">
          La caja está cerrada. <Link className="ws-link" to="/panel/caja">Abrila</Link> para cobrar en efectivo.
        </p>
      )}
      {cash ? (
        <label className="ws-field">
          <span className="ws-field__label">Paga con (opcional)</span>
          <span className="ws-field__control">
            <input name="recibido" inputMode="decimal" value={received} onChange={(event) => setReceived(event.target.value)} />
          </span>
          {change !== null && <small className="ws-pos__change">Vuelto: <b>{formatMoney(change)}</b></small>}
        </label>
      ) : (
        <label className="ws-field">
          <span className="ws-field__label">{referenceLabel(medio)}</span>
          <span className="ws-field__control">
            <input name="referencia" placeholder={referenceLabel(medio)} required minLength={3} maxLength={100} />
          </span>
        </label>
      )}
      <button className="ws-button ws-button--primary" type="submit" disabled={busy || pays <= 0 || (cash && !cashOpen)}>
        {busy ? 'Cobrando…' : `Cobrar ${formatMoney(pays)}`}
      </button>
    </Form>
  );
}

function VoidDebt({ clienteId, debt }: Readonly<{ clienteId: string; debt: PriorDebt }>) {
  const busy = useNavigation().state !== 'idle';
  // Once part of it was collected, it stays.
  if (debt.monto !== debt.saldo) return null;
  return (
    <details>
      <summary>La anoté mal</summary>
      <Form method="post" className="ws-form">
        <input type="hidden" name="intent" value="void" />
        <input type="hidden" name="clienteId" value={clienteId} />
        <input type="hidden" name="deudaId" value={debt.id} />
        <label className="ws-field">
          <span className="ws-field__label">Motivo</span>
          <span className="ws-field__control">
            <input name="motivo" required minLength={3} maxLength={300} placeholder="Ej.: puse mal el monto" />
          </span>
        </label>
        <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Anular esta deuda</button>
      </Form>
    </details>
  );
}

function PriorDebtForm({ customers, today, idempotencyKey }: Readonly<{ customers: Array<{ id: string; nombre: string }>; today: string; idempotencyKey: string }>) {
  const busy = useNavigation().state !== 'idle';
  const [clienteId, setClienteId] = useState('');
  return (
    <Form method="post" className="ws-form">
      <input type="hidden" name="intent" value="add" />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <p className="ws-page__lead">Lo que ya te debían antes de usar Wapsell. No toca el stock ni las ventas del día.</p>
      <label className="ws-field">
        <span className="ws-field__label">Quién debe</span>
        <span className="ws-field__control">
          <select name="clienteId" value={clienteId} onChange={(event) => setClienteId(event.target.value)}>
            <option value="">Alguien nuevo</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.nombre}</option>
            ))}
          </select>
        </span>
      </label>
      {!clienteId && (
        <>
          <label className="ws-field">
            <span className="ws-field__label">Nombre</span>
            <span className="ws-field__control">
              <input name="nombre" required maxLength={120} />
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Teléfono (opcional)</span>
            <span className="ws-field__control">
              <input name="telefono" type="tel" maxLength={40} />
            </span>
          </label>
        </>
      )}
      <label className="ws-field">
        <span className="ws-field__label">Cuánto debe</span>
        <span className="ws-field__control">
          <input name="monto" inputMode="decimal" required placeholder="0" />
        </span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">Desde cuándo</span>
        <span className="ws-field__control">
          <input name="fecha" type="date" defaultValue={today} max={today} />
        </span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">Nota (opcional)</span>
        <span className="ws-field__control">
          <input name="nota" maxLength={200} placeholder="Ej.: fiambre del sábado" />
        </span>
      </label>
      <button className="ws-button ws-button--primary" disabled={busy}>Anotar deuda</button>
    </Form>
  );
}
