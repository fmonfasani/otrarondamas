import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useSearchParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { getCurrentUser, requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatDateTime, formatMoney } from '~/utils/format';
import { PAYMENT_METHODS, type SearchProduct } from '~/utils/sales';
import {
  DESTINATIONS,
  canManageReturns,
  canReceiveReturns,
  destinationsFrom,
  exchangeItemsFrom,
  exchangeSummary,
  isClosedWithoutRefund,
  methodLabel,
  paidByMethod,
  proportionalSplits,
  splitsFrom,
  refundAmountFrom,
  refundDescription,
  returnNumber,
  returnState,
  type CustomerReturn,
} from '~/utils/returns';
import { PageHeader, StatusPill } from '~/components/panel/PageParts';

export const handle = { pageHeader: true };

export const meta: MetaFunction = () => [{ title: 'Devolución · Wapsell' }];

const CODES: Record<string, string> = { CAJA_CERRADA: 'La caja está cerrada. Abrila en Caja para devolver en efectivo.' };

export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const [found, user] = await Promise.all([
      apiRequest<CustomerReturn>(token, `/devoluciones/${encodeURIComponent(params.id ?? '')}`),
      getCurrentUser(token),
    ]);
    const sale = await settle(
      apiRequest<{ Pago: Array<{ medio: string; monto: string; estado: string }> }>(token, `/ventas/${encodeURIComponent(found.ventaId)}`),
    );
    const paid = (sale?.Pago ?? [])
      .filter((p) => p.estado === 'APROBADO' && p.medio !== 'cambio')
      .sort((a, b) => Number(b.monto) - Number(a.monto));
    const paidBy = paidByMethod(sale?.Pago ?? []);
    // OR-B4-035 rule 2 — products to take in exchange, searched like in Ventas.
    const search = new URL(request.url).searchParams.get('buscar')?.trim() ?? '';
    const products =
      found.estado === 'RECIBIDA' && search.length >= 2
        ? ((await settle(apiRequest<SearchProduct[]>(token, `/ventas/productos?search=${encodeURIComponent(search)}`))) ?? [])
        : [];
    return data({ found, role: String(user?.rol ?? ''), method: paid[0]?.medio ?? null, paidBy, search, products });
  } catch (error) {
    if (error instanceof ApiError) throw new Response(error.message, { status: error.status });
    throw error;
  }
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.id ?? '');
  const form = await request.formData();
  const intent = String(form.get('intent'));
  try {
    if (intent === 'authorize') {
      await apiRequest(token, `/devoluciones/${id}/authorize`, {
        method: 'PUT',
        body: JSON.stringify({ condition: 'accepted', notes: String(form.get('notes') ?? '').trim() || undefined }),
      });
      return data({ ok: true, message: 'Devolución autorizada.' });
    }
    if (intent === 'receive') {
      const found = await apiRequest<CustomerReturn>(token, `/devoluciones/${id}`);
      const parsed = destinationsFrom(form, found.items);
      if (!parsed.ok) return data({ ok: false, message: parsed.message }, { status: 400 });
      const note = String(form.get('condition_check') ?? '').trim();
      await apiRequest(token, `/devoluciones/${id}/receive`, {
        method: 'PUT',
        body: JSON.stringify({ items: parsed.items, ...(note ? { condition_check: note } : {}) }),
      });
      return data({ ok: true, message: 'Productos recibidos.' });
    }
    if (intent === 'refund-split') {
      const found = await apiRequest<CustomerReturn>(token, `/devoluciones/${id}`);
      const sale = await apiRequest<{ Pago: Array<{ medio: string; monto: string; estado: string }> }>(token, `/ventas/${encodeURIComponent(found.ventaId)}`);
      const parsed = splitsFrom(form, paidByMethod(sale.Pago));
      if (!parsed.ok) return data({ ok: false, message: parsed.message }, { status: 400 });
      await apiRequest(token, `/devoluciones/${id}/process-refund`, { method: 'PUT', body: JSON.stringify({ splits: parsed.splits }) });
      return data({ ok: true, message: 'Reembolso registrado. La devolución terminó.' });
    }
    if (intent === 'refund') {
      const found = await apiRequest<CustomerReturn>(token, `/devoluciones/${id}`);
      const parsed = refundAmountFrom(form, Number(found.montoReembolsable));
      if (!parsed.ok) return data({ ok: false, message: parsed.message }, { status: 400 });
      const notes = String(form.get('notes') ?? '').trim();
      await apiRequest(token, `/devoluciones/${id}/process-refund`, {
        method: 'PUT',
        body: JSON.stringify({ ...(notes ? { notes } : {}), ...(parsed.amount === undefined ? {} : { amount: parsed.amount }) }),
      });
      return data({ ok: true, message: 'Reembolso registrado. La devolución terminó.' });
    }
    if (intent === 'exchange') {
      const parsed = exchangeItemsFrom(form);
      if (!parsed.ok) return data({ ok: false, message: parsed.message }, { status: 400 });
      const medio = String(form.get('medio') ?? '');
      // D-PAY-16: a card difference needs the terminal's receipt number; transfer or QR, the operation.
      const referencia = String(form.get('referencia') ?? '').trim();
      const done = await apiRequest<{ ventaNueva: { id: string; numero: number | null; diferencia: string; resto: string; pendiente: string } }>(
        token,
        `/devoluciones/${id}/exchange`,
        { method: 'PUT', body: JSON.stringify({ items: parsed.items, ...(medio ? { medio } : {}), ...(referencia ? { referencia } : {}) }) },
      );
      return data({ ok: true, message: exchangeSummary(done.ventaNueva), saleId: done.ventaNueva.id });
    }
    if (intent === 'cancel' || intent === 'reject') {
      const motivo = String(form.get('motivo') ?? '').trim();
      if (!motivo) return data({ ok: false, message: 'Contá el motivo.' }, { status: 400 });
      await apiRequest(token, `/devoluciones/${id}/${intent}`, { method: 'PUT', body: JSON.stringify({ motivo }) });
      return data({ ok: true, message: intent === 'cancel' ? 'Devolución cancelada.' : 'Devolución rechazada: el producto vuelve al cliente.' });
    }
    return data({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: CODES[error.message] ?? error.message }, { status: error.status });
    throw error;
  }
}

const STEPS = [
  { key: 'fechaSolicitud', label: 'Registrada' },
  { key: 'fechaAutorizacion', label: 'Autorizada' },
  { key: 'fechaRecibida', label: 'Recibida' },
  { key: 'fechaProcesada', label: 'Reembolsada' },
] as const;

export default function ReturnPage() {
  const { found, role, method, paidBy, search, products } = useLoaderData<typeof loader>();
  const splitDefaults = proportionalSplits(paidBy, Number(found.montoReembolsable));
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const [params] = useSearchParams();
  const state = returnState(found);
  const closed = isClosedWithoutRefund(found);
  const manage = canManageReturns(role);
  const receive = canReceiveReturns(role);
  const busy = navigation.state !== 'idle';
  const steps = closed ? [...STEPS.slice(0, 3).filter((s) => found[s.key]), { key: 'fechaProcesada', label: state.label } as const] : STEPS;

  return (
    <div className="ws-page">
      <Link className="ws-back" to={`/panel/devoluciones`}>
        <ArrowLeft size={16} aria-hidden="true" /> Devoluciones
      </Link>
      <PageHeader
        eyebrow={`Devolución ${returnNumber(found)}`}
        title={found.cliente.nombre}
        lead={<>De la <Link className="ws-link" to={`/panel/ventas/${found.ventaId}`}>venta {found.ventaNumero ? `#${found.ventaNumero}` : ''}</Link> del {formatDateTime(found.ventaFecha)}</>}
        action={<StatusPill tone={state.tone}>{state.label}</StatusPill>}
      />

      {params.get('nueva') === '1' && !result && <p className="ws-notice" role="status">Devolución registrada. {state.next}</p>}
      {result && (
        <p className={result.ok ? 'ws-notice' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
          {result.message}
          {'saleId' in result && result.saleId ? (
            <>
              {' '}
              <Link className="ws-link" to={`/panel/ventas/${result.saleId}`}>Ver la venta</Link>
            </>
          ) : null}
        </p>
      )}

      <ol className="ws-return-steps" aria-label="Pasos de la devolución">
        {steps.map((step) => {
          const when = found[step.key];
          return (
            <li key={step.key} className={when ? 'is-done' : ''}>
              <b>{step.label}</b>
              <small>{when ? formatDateTime(when) : 'Pendiente'}</small>
            </li>
          );
        })}
      </ol>

      <div className="ws-columns">
        <section className="ws-card" aria-labelledby="items-title">
          <h2 id="items-title" className="ws-card__title">Productos</h2>
          {found.estado === 'AUTORIZADA' && receive ? (
            <Form method="post" className="ws-pos__checkout">
              <input type="hidden" name="intent" value="receive" />
              <p className="ws-meta">Revisá cada producto y elegí qué pasa con él.</p>
              <ul className="ws-return-lines ws-return-lines--receive">
                {found.items.map((item) => (
                  <li key={item.id}>
                    <span className="ws-pos__line-name">
                      <b>{item.cantidad} × {item.producto}</b>
                      <small>{item.motivo}</small>
                    </span>
                    <fieldset className="ws-pos__methods">
                      <legend className="sr-only">Destino de {item.producto}</legend>
                      {DESTINATIONS.map((d) => (
                        <label key={d.value} className="ws-radio" title={d.help}>
                          <input type="radio" name={`destino-${item.id}`} value={d.value} required />
                          {d.label}
                        </label>
                      ))}
                    </fieldset>
                  </li>
                ))}
              </ul>
              <label className="ws-field">
                <span className="ws-field__label">Observaciones de la revisión (opcional)</span>
                <span className="ws-field__control">
                  <input name="condition_check" maxLength={500} placeholder="Ej.: caja abierta pero producto sano" />
                </span>
              </label>
              <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>Recibir productos</button>
            </Form>
          ) : (
            <ul className="ws-payments">
              {found.items.map((item) => (
                <li key={item.id}>
                  <span>
                    <span><b>{item.cantidad} × {item.producto}</b> · {formatMoney(item.monto)}</span>
                    <small>{[item.motivo, item.destino].filter(Boolean).join(' · ')}</small>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="ws-meta">A devolver: <b>{formatMoney(found.montoReembolsable)}</b>{found.observaciones ? ` · ${found.observaciones}` : ''}</p>
        </section>

        <aside className="ws-stack">
          <section className="ws-card" aria-labelledby="next-title">
            <h2 id="next-title" className="ws-card__title">{found.estado === 'PROCESADA' ? (closed ? state.label : 'Reembolso') : 'Siguiente paso'}</h2>
            {found.estado === 'PROCESADA' ? (
              <p className="ws-meta">{closed ? found.reembolso?.resultado : refundDescription(found, method)}</p>
            ) : (
              <p className="ws-meta">{state.next}</p>
            )}
            {manage && found.estado === 'SOLICITADA' && (
              <Form method="post" className="ws-pos__checkout">
                <input type="hidden" name="intent" value="authorize" />
                <label className="ws-field">
                  <span className="ws-field__label">Nota (opcional)</span>
                  <span className="ws-field__control"><input name="notes" maxLength={500} /></span>
                </label>
                <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>Autorizar</button>
              </Form>
            )}
            {manage && found.estado === 'RECIBIDA' && paidBy.length > 1 && (
              <Form method="post" className="ws-pos__checkout">
                <input type="hidden" name="intent" value="refund-split" />
                <p className="ws-meta">
                  La venta se pagó con varios medios. Elegí cuánto vuelve por cada uno (está repartido en proporción a lo que pagó;
                  podés devolver menos). El efectivo sale de la caja; el resto lo devolvés fuera de Wapsell.
                </p>
                {splitDefaults.map((s) => (
                  <label key={s.metodo} className="ws-field">
                    <span className="ws-field__label">
                      {methodLabel(s.metodo)} <small>(pagó {formatMoney(s.pagado)})</small>
                    </span>
                    <span className="ws-field__control">
                      <input name={`split-${s.metodo}`} inputMode="decimal" defaultValue={s.monto.toLocaleString('es-AR')} />
                    </span>
                  </label>
                ))}
                <small className="ws-meta">En total, como máximo {formatMoney(found.montoReembolsable)}.</small>
                <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>Reembolsar</button>
              </Form>
            )}
            {manage && found.estado === 'RECIBIDA' && paidBy.length <= 1 && (
              <Form method="post" className="ws-pos__checkout">
                <input type="hidden" name="intent" value="refund" />
                <p className="ws-meta">{refundDescription(found, method)}</p>
                <label className="ws-field">
                  <span className="ws-field__label">Monto a devolver (podés devolver una parte)</span>
                  <span className="ws-field__control">
                    <input name="amount" inputMode="decimal" defaultValue={Number(found.montoReembolsable).toLocaleString('es-AR')} />
                  </span>
                  <small className="ws-meta">Como máximo {formatMoney(found.montoReembolsable)}.</small>
                </label>
                <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>
                  Reembolsar
                </button>
              </Form>
            )}
            {manage && found.estado === 'RECIBIDA' && (
              <details className="ws-return-close" open={Boolean(search)}>
                <summary>Cambiar por otros productos</summary>
                <p className="ws-meta">
                  En vez de devolver el dinero, se lleva otros productos. El crédito es {formatMoney(found.montoReembolsable)}; si
                  cuesta más paga la diferencia, si cuesta menos se le devuelve el resto.
                </p>
                <Form method="get" className="ws-return-search">
                  <label className="ws-field">
                    <span className="ws-field__label">Buscar producto</span>
                    <span className="ws-field__control"><input name="buscar" defaultValue={search} minLength={2} placeholder="Nombre o código" /></span>
                  </label>
                  <button className="ws-button ws-button--outline ws-button--auto" type="submit">Buscar</button>
                </Form>
                {search && products.length === 0 && <p className="ws-meta">No hay productos con «{search}».</p>}
                {products.length > 0 && (
                  <Form method="post" className="ws-pos__checkout">
                    <input type="hidden" name="intent" value="exchange" />
                    <ul className="ws-return-lines">
                      {products.map((p) => (
                        <li key={p.id}>
                          <span className="ws-pos__line-name">
                            <b>{p.nombre}</b>
                            <small>{formatMoney(p.precioMinorista)} · stock {p.stockDisponible}</small>
                          </span>
                          <label className="ws-field ws-return-qty">
                            <span className="ws-field__label">Cantidad</span>
                            <span className="ws-field__control">
                              <input name={`cambio-${p.id}`} type="number" min={0} max={p.stockDisponible} step={1} defaultValue={0} inputMode="numeric" />
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    <label className="ws-field">
                      <span className="ws-field__label">Si cuesta más, paga la diferencia con</span>
                      <span className="ws-field__control">
                        <select name="medio" defaultValue="efectivo">
                          {PAYMENT_METHODS.map((m) => (
                            <option key={m.value} value={m.value}>{m.label}</option>
                          ))}
                        </select>
                      </span>
                    </label>
                    <label className="ws-field">
                      <span className="ws-field__label">N.º de operación o de cupón</span>
                      <span className="ws-field__control">
                        <input name="referencia" maxLength={100} placeholder="Si paga con transferencia, QR o tarjeta" />
                      </span>
                    </label>
                    <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>Hacer el cambio</button>
                  </Form>
                )}
              </details>
            )}
            {receive && found.estado === 'AUTORIZADA' && (
              <details className="ws-return-close">
                <summary>Rechazar tras revisar</summary>
                <Form method="post" className="ws-pos__checkout">
                  <input type="hidden" name="intent" value="reject" />
                  <p className="ws-meta">No se devuelve dinero y el producto vuelve al cliente.</p>
                  <label className="ws-field">
                    <span className="ws-field__label">Motivo del rechazo</span>
                    <span className="ws-field__control"><input name="motivo" required maxLength={500} /></span>
                  </label>
                  <button className="ws-button ws-button--outline ws-button--auto" type="submit" disabled={busy}>Rechazar devolución</button>
                </Form>
              </details>
            )}
            {manage && (found.estado === 'SOLICITADA' || found.estado === 'AUTORIZADA') && (
              <details className="ws-return-close">
                <summary>Cancelar devolución</summary>
                <Form method="post" className="ws-pos__checkout">
                  <input type="hidden" name="intent" value="cancel" />
                  <label className="ws-field">
                    <span className="ws-field__label">Motivo de la cancelación</span>
                    <span className="ws-field__control"><input name="motivo" required maxLength={500} /></span>
                  </label>
                  <button className="ws-button ws-button--outline ws-button--auto" type="submit" disabled={busy}>Cancelar devolución</button>
                </Form>
              </details>
            )}
            {!manage && found.estado !== 'PROCESADA' && !(receive && found.estado === 'AUTORIZADA') && (
              <p className="ws-meta">Lo continúa el Owner o un administrador.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
