import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Link, useFetcher, useLoaderData, useParams, useRouteLoaderData } from 'react-router';
import { useEffect, useState } from 'react';
import { ChevronDown, CircleDollarSign, Clock, Eye, Minus, Percent, Plus, Receipt, Search, ShoppingCart, Trash2, Wallet } from 'lucide-react';
import { KpiCards, PageHeader, StatusPill } from '~/components/panel/PageParts';
import { deltaVsYesterday } from '~/utils/panel-list';
import { requireAuth } from '~/services/auth.server';
import { CreatorCodeField, type CreatorCodeCheck } from '~/components/panel/CreatorCodeField';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { canWritePriorDebts, creditText, overCredit, type CustomerAccount } from '~/utils/cuenta-corriente';
import { formatMoney, formatTime } from '~/utils/format';
import {
  byCollectionState,
  COLLECTION_OPTIONS,
  COLLECTION_STATES,
  pendingReceiptsText,
  RETURN_STATES,
  PAYMENT_METHODS,
  referenceLabel,
  addLine,
  lineDiscount,
  counterPrice,
  changeFor,
  parseNumber,
  parseSaleLines,
  paymentBody,
  paymentFrom,
  laterPaymentFrom,
  PAY_LATER,
  previewTotal,
  quotedLine,
  canAddOne,
  saleItemsJson,
  saleLineKey,
  type QuoteLine,
  saleErrorMessage,
  saleNumber,
  salesKpis,
  startOfTodayBA,
  type PaymentMethod,
  type SaleLine,
  type SearchProduct,
  type CounterPresentation,
} from '~/utils/sales';

import type { loader as businessLoader } from './_business';

export const meta: MetaFunction = () => [{ title: 'Ventas · Wapsell' }];
export const handle = { pageHeader: true };

interface SaleRow {
  id: string;
  numeroFormateado: string | null;
  total: string;
  saldo: string;
  estadoCobro: string;
  /** D-SAL-09: SIN_DEVOLUCION, PARCIALMENTE_DEVUELTA or DEVUELTA. */
  estadoDevolucion?: string;
  createdAt: string;
  medios: string[];
  Cliente: { nombre: string } | null;
  Usuario: { nombre: string } | null;
}
interface Customer {
  id: string;
  nombre: string;
  activo?: boolean;
}
interface CashStatus {
  aperturaVigente: unknown | null;
}

/**
 * Ventas — counter sale (POS) on the existing /ventas API: find products, build the sale,
 * optional customer (loyalty discounts), total quoted by the API, and charge it in cash
 * (needs the cash register open; change is computed), transfer or QR. Below, today's sales.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  // OR-B4-082: what the chosen customer owes and may take, for «Lo paga después».
  const accountId = params.get('cuenta');
  if (accountId) {
    const account = await settle(apiRequest<CustomerAccount>(token, `/cuenta-corriente/${encodeURIComponent(accountId)}`));
    return data({ kind: 'account' as const, id: accountId, account: account && { deuda: account.deuda, credito: account.credito } });
  }
  // D-ADS-01 A: whose code it is, for the seller to confirm with the customer.
  const codigo = params.get('codigo')?.trim().slice(0, 40);
  if (codigo) {
    const creator = await settle(apiRequest<CreatorCodeCheck>(token, `/red/atribucion/consulta?codigo=${encodeURIComponent(codigo)}`));
    return data({ kind: 'code' as const, creator });
  }
  const q = params.get('q')?.trim() ?? '';
  if (q) {
    if (q.length < 2) return data({ kind: 'search' as const, results: [] as SearchProduct[] });
    const results = await settle(apiRequest<SearchProduct[]>(token, `/ventas/productos?search=${encodeURIComponent(q)}`));
    return data({ kind: 'search' as const, results: results ?? [] });
  }
  const todayStart = startOfTodayBA();
  const yesterdayStart = startOfTodayBA(new Date(Date.now() - 86_400_000));
  const [today, yesterday, customers, cash] = await Promise.all([
    settle(todaySales(token, todayStart)),
    // Only the count: the API answers how many sales match.
    settle(apiRequest<{ total: number; sinComprobante?: number }>(token, `/ventas?desde=${encodeURIComponent(yesterdayStart)}&hasta=${encodeURIComponent(new Date(Date.parse(todayStart) - 1).toISOString())}&pageSize=1`)),
    settle(apiRequest<Customer[]>(token, '/clientes')),
    settle(apiRequest<CashStatus>(token, '/caja/estado')),
  ]);
  return data({
    kind: 'page' as const,
    sales: today,
    yesterdayCount: yesterday?.total ?? null,
    // D-SAL-08: the API also answers how many live sales wait for their receipt.
    pendingReceipts: yesterday?.sinComprobante ?? null,
    // SSD-CUS-001 D-CUS-01 A: a customer given a low does not show up when selling.
    customers: (customers ?? []).filter((c) => c.activo !== false),
    cashOpen: Boolean(cash?.aperturaVigente),
  });
}

/** Every sale since the start of today (the API pages by 50; a busy day is read whole, up to 500). */
async function todaySales(token: string, since: string): Promise<SaleRow[]> {
  const rows: SaleRow[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const result = await apiRequest<{ data: SaleRow[]; total: number }>(
      token,
      `/ventas?desde=${encodeURIComponent(since)}&pageSize=50&page=${page}`,
    );
    rows.push(...result.data);
    if (rows.length >= result.total || result.data.length < 50) break;
  }
  return rows;
}

type ActionData = {
  intent: string;
  ok: boolean;
  message?: string;
  total?: string;
  lineas?: QuoteLine[];
  /** D-SAL-06: the business's cap (%) and whether these discounts go over it. */
  topeDescuento?: string;
  descuentoSobreTope?: boolean;
};

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent'));
  const items = parseSaleLines(form.get('items'));
  const lines = (() => {
    try {
      return JSON.parse(String(form.get('items') ?? '[]')) as Array<{ productoId: string; nombre: string }>;
    } catch {
      return [];
    }
  })();
  if (!items) return data<ActionData>({ intent, ok: false, message: 'Agregá al menos un producto.' }, { status: 400 });
  const clienteId = String(form.get('clienteId') ?? '') || undefined;
  // OR-B4-051 rule 1: the method the whole sale is paid with may carry a discount; the API prices it.
  // OR-B4-081: a sale paid later has no method yet, so no method's discount either.
  const later = form.get('medio') === PAY_LATER;
  const medioPago = later ? undefined : String(form.get('medio') ?? '') || undefined;
  const body = { canal: 'presencial', items, ...(clienteId ? { clienteId } : {}), ...(medioPago ? { medioPago } : {}) };

  try {
    if (intent === 'quote') {
      const quote = await apiRequest<{ total: string; lineas?: QuoteLine[]; topeDescuento?: string; descuentoSobreTope?: boolean }>(
        token,
        '/ventas/cotizacion',
        { method: 'POST', body: JSON.stringify(body) },
      );
      return data<ActionData>({
        intent,
        ok: true,
        total: quote.total,
        lineas: quote.lineas,
        topeDescuento: quote.topeDescuento,
        descuentoSobreTope: Boolean(quote.descuentoSobreTope),
      });
    }
    if (intent !== 'sell') return data<ActionData>({ intent, ok: false, message: 'Acción desconocida.' }, { status: 400 });

    const medio = String(form.get('medio') ?? '') as PaymentMethod;
    const cashNow = later ? form.get('medioAdelanto') === 'efectivo' && String(form.get('adelanto') ?? '').trim() !== '' : medio === 'efectivo';
    // Cash needs an open register; checked before the sale so stock is not taken for a sale
    // that then cannot be charged.
    if (cashNow) {
      const cash = await apiRequest<CashStatus>(token, '/caja/estado');
      if (!cash.aperturaVigente) {
        return data<ActionData>({ intent, ok: false, message: saleErrorMessage('CAJA_CERRADA') }, { status: 409 });
      }
    }
    const quoted = await apiRequest<{ total: string }>(token, '/ventas/cotizacion', { method: 'POST', body: JSON.stringify(body) });
    let pagos: ReturnType<typeof paymentBody>[];
    if (later) {
      const parsed = laterPaymentFrom(form, Number(quoted.total));
      if (!parsed.ok) return data<ActionData>({ intent, ok: false, message: parsed.message }, { status: 400 });
      pagos = parsed.payment ? [paymentBody(parsed.payment)] : [];
    } else {
      const payment = paymentFrom(form, Number(quoted.total));
      if (!payment.ok) return data<ActionData>({ intent, ok: false, message: payment.message }, { status: 400 });
      pagos = [paymentBody(payment)];
    }

    const saleKey = String(form.get('idempotencyKey') ?? '');
    // D-SAL-06: over the cap, someone else (Owner, Admin, Encargado) authorizes with their own login.
    const email = String(form.get('autorizaEmail') ?? '').trim();
    const password = String(form.get('autorizaClave') ?? '');
    const autorizacionDescuento = email && password ? { email, password } : undefined;
    // D-SAL-04: the sale and its payment go together; if the charge fails, nothing is recorded
    // and the seller stays on the cart with the reason.
    // SSD-ATR-001: a bad code never stops the sale; the receipt says it was left out.
    const codigoAtribucion = String(form.get('codigoAtribucion') ?? '').trim().slice(0, 40) || undefined;
    const sale = await apiRequest<{ id: string; total: string; atribucion?: { estado: string } }>(token, '/ventas', {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        idempotencyKey: saleKey || undefined,
        pagos,
        autorizacionDescuento,
        codigoAtribucion,
        ...(later && form.get('autorizarFiado') === '1' ? { autorizarFiado: true } : {}),
      }),
    });
    return redirect(`/panel/ventas/${sale.id}?nueva=1${sale.atribucion?.estado === 'NO_VALIDA' ? '&codigo=no' : ''}`);
  } catch (error) {
    if (error instanceof ApiError) {
      // A wrong email or password of whoever authorizes answers 401: not the seller's session.
      const message = error.status === 401 && form.get('autorizaEmail') ? saleErrorMessage('AUTORIZACION_INVALIDA') : saleErrorMessage(error.message, lines);
      return data<ActionData>({ intent, ok: false, message }, { status: error.status });
    }
    throw error;
  }
}

export default function Ventas() {
  const data = useLoaderData<typeof loader>();
  const { lang = 'es' } = useParams();
  if (data.kind !== 'page') return null;
  const header = (
    <PageHeader eyebrow="Ventas" title="Ventas" lead="Ventas de mostrador: cargá los productos, cobrá y listo. El stock se descuenta solo." />
  );
  if (!data.sales) {
    return (
      <div className="ws-page ws-page--wide">
        {header}
        <p className="ws-alert" role="alert">No pudimos cargar las ventas. Puede que tu rol no tenga acceso.</p>
      </div>
    );
  }
  const k = salesKpis(data.sales);
  return (
    <div className="ws-page ws-page--wide">
      {header}
      <KpiCards
        label="Ventas de hoy"
        items={[
          {
            icon: Receipt,
            tone: 'blue',
            value: k.count,
            label: 'Ventas hoy',
            delta: data.yesterdayCount === null ? null : deltaVsYesterday(k.count, data.yesterdayCount),
          },
          { icon: CircleDollarSign, tone: 'green', value: formatMoney(k.billed), label: 'Facturado hoy' },
          { icon: Wallet, tone: 'blue', value: formatMoney(k.collected), label: 'Cobrado hoy' },
          { icon: Clock, tone: 'orange', value: formatMoney(k.pending), label: 'Por cobrar', note: 'ventas de hoy' },
          { icon: ShoppingCart, tone: 'red', value: formatMoney(k.average), label: 'Ticket promedio' },
        ]}
      />
      {pendingReceiptsText(data.pendingReceipts) && (
        <p className="ws-notice">{pendingReceiptsText(data.pendingReceipts)}</p>
      )}
      <div className="ws-pos">
        <NewSale customers={data.customers} cashOpen={data.cashOpen} lang={lang} />
        <TodaySales sales={data.sales} lang={lang} />
      </div>
    </div>
  );
}

function NewSale({ customers, cashOpen, lang }: Readonly<{ customers: Customer[]; cashOpen: boolean; lang: string }>) {
  const search = useFetcher<typeof loader>();
  const quote = useFetcher<ActionData>();
  const sell = useFetcher<ActionData>();
  const [query, setQuery] = useState('');
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [clienteId, setClienteId] = useState('');
  const [medio, setMedio] = useState<PaymentMethod | typeof PAY_LATER>(cashOpen ? 'efectivo' : 'transferencia');
  const later = medio === PAY_LATER;
  // OR-B4-081: what the customer leaves now when they pay the rest later.
  const [advance, setAdvance] = useState('');
  const [advanceMethod, setAdvanceMethod] = useState<PaymentMethod>(cashOpen ? 'efectivo' : 'transferencia');
  const [received, setReceived] = useState('');
  // D-SAL-06: the lines whose discount fields are open.
  const [discountOpen, setDiscountOpen] = useState<string[]>([]);
  const updateLine = (key: string, change: Partial<SaleLine>) =>
    setLines((ls) => ls.map((l) => (saleLineKey(l) === key ? { ...l, ...change } : l)));
  // One key per sale on this screen: a retry after an error cannot create the sale twice,
  // and a successful sale leaves the screen (its detail page).
  const [idempotencyKey] = useState(() => globalThis.crypto?.randomUUID?.() ?? '');
  const items = saleItemsJson(lines);

  useEffect(() => {
    if (query.trim().length < 2) return;
    const timer = window.setTimeout(() => search.load(`/panel/ventas?q=${encodeURIComponent(query.trim())}`), 250);
    return () => window.clearTimeout(timer);
    // Only the typed text matters.
  }, [query, lang]);

  useEffect(() => {
    // No quote while the sale is being charged: its revalidation could interrupt the
    // redirect to the receipt, leaving the seller on this screen after a recorded sale.
    if (!lines.length || sell.state !== 'idle') return;
    const timer = window.setTimeout(() => quote.submit({ intent: 'quote', items, clienteId, medio }, { method: 'post' }), 300);
    return () => window.clearTimeout(timer);
    // Re-quote when the lines, the customer or the payment method change (OR-B4-051).
  }, [items, clienteId, medio, sell.state]);

  const results = search.data?.kind === 'search' && query.trim().length >= 2 ? search.data.results : [];
  const addProduct = (product: SearchProduct, presentation?: CounterPresentation | null) => {
    setLines((current) => addLine(current, product, presentation));
    setQuery('');
  };
  // F1d: a scanned pack barcode that matches one product adds that pack right away.
  useEffect(() => {
    if (results.length !== 1 || !results[0].presentacionEscaneada) return;
    const scanned = results[0].presentaciones?.find((p) => p.id === results[0].presentacionEscaneada);
    if (scanned) addProduct(results[0], scanned);
    // Only a new search answer matters.
  }, [search.data]);
  const total = lines.length && quote.data?.ok && quote.data.total ? Number(quote.data.total) : previewTotal(lines);
  const change = medio === 'efectivo' ? changeFor(total, parseNumber(received)) : null;
  const busy = sell.state !== 'idle';
  const needsAuthorization = Boolean(quote.data?.ok && quote.data.descuentoSobreTope && lines.some((l) => lineDiscount(l.descuento) > 0));

  return (
    <section className="ws-card ws-pos__sale" aria-labelledby="sale-title">
      <h2 id="sale-title" className="ws-card__title">Nueva venta</h2>
      <label className="ws-field__control ws-pos__search">
        <Search size={16} aria-hidden="true" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar producto por nombre o código"
          aria-label="Buscar producto"
          autoComplete="off"
        />
      </label>
      {results.length > 0 && (
        <ul className="ws-pos__results">
          {results.map((product) => (
            <li key={product.id}>
              <button
                type="button"
                onClick={() => addProduct(product)}
                disabled={product.stockDisponible <= 0}
              >
                <span>
                  <b>{product.nombre}</b>
                  <small>{product.codigoInterno ?? ''} · Stock {product.stockDisponible}</small>
                </span>
                <span className="ws-pos__price">
                  {formatMoney(counterPrice(product))}
                  {product.oferta ? <small className="ws-pos__offer">Oferta</small> : null}
                </span>
              </button>
              {(product.presentaciones ?? []).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="ws-pos__presentation"
                  onClick={() => addProduct(product, p)}
                  disabled={product.stockDisponible < p.factor}
                >
                  <span>
                    <b>{p.nombre}</b>
                    <small>{p.factor} u.</small>
                  </span>
                  <span className="ws-pos__price">{formatMoney(p.precioVenta)}</span>
                </button>
              ))}
            </li>
          ))}
        </ul>
      )}
      {query.trim().length >= 2 && search.state === 'idle' && results.length === 0 && (
        <p className="ws-meta">No encontramos productos con “{query.trim()}”.</p>
      )}

      {lines.length === 0 ? (
        <p className="ws-empty">Buscá un producto para empezar la venta.</p>
      ) : (
        <ul className="ws-pos__lines">
          {lines.map((line) => {
            // OR-B4-051: the API's quote says what each line costs and why (customer, payment method).
            const quoted = quote.data?.ok ? quotedLine(line, quote.data.lineas) : null;
            return (
            <li key={saleLineKey(line)}>
              <span className="ws-pos__line-name">
                <b>{line.nombre}{line.presentacion ? ` · ${line.presentacion}` : ''}</b>
                <small>
                  {formatMoney(quoted ? quoted.unit : line.precio)} c/u
                  {quoted?.reason ? ` · ${quoted.reason}` : ''}
                </small>
              </span>
              <span className="ws-pos__qty">
                <button type="button" aria-label={`Restar ${line.nombre}`} onClick={() => setLines((ls) => ls.map((l) => (saleLineKey(l) === saleLineKey(line) ? { ...l, cantidad: Math.max(1, l.cantidad - 1) } : l)))}>
                  <Minus size={14} aria-hidden="true" />
                </button>
                <span>{line.cantidad}</span>
                <button type="button" aria-label={`Sumar ${line.nombre}`} disabled={!canAddOne(lines, line)} onClick={() => setLines((ls) => ls.map((l) => (saleLineKey(l) === saleLineKey(line) ? { ...l, cantidad: l.cantidad + 1 } : l)))}>
                  <Plus size={14} aria-hidden="true" />
                </button>
              </span>
              <b className="ws-pos__line-total">{formatMoney(quoted ? quoted.total : Number(line.precio) * line.cantidad)}</b>
              <button
                type="button"
                className="ws-icon-button"
                aria-label={`Descuento en ${line.nombre}`}
                aria-expanded={discountOpen.includes(saleLineKey(line))}
                title="Descuento"
                onClick={() =>
                  setDiscountOpen((open) => (open.includes(saleLineKey(line)) ? open.filter((k) => k !== saleLineKey(line)) : [...open, saleLineKey(line)]))
                }
              >
                <Percent size={16} aria-hidden="true" />
              </button>
              <button type="button" className="ws-icon-button" aria-label={`Quitar ${line.nombre}`} onClick={() => setLines((ls) => ls.filter((l) => saleLineKey(l) !== saleLineKey(line)))}>
                <Trash2 size={16} aria-hidden="true" />
              </button>
              {(discountOpen.includes(saleLineKey(line)) || lineDiscount(line.descuento) > 0) && (
                <span className="ws-pos__discount">
                  <label className="ws-field">
                    <span className="ws-field__label">Descuento ($)</span>
                    <span className="ws-field__control">
                      <input
                        inputMode="decimal"
                        value={line.descuento ?? ''}
                        onChange={(event) => updateLine(saleLineKey(line), { descuento: event.target.value })}
                        placeholder="0"
                        aria-label={`Descuento en pesos de ${line.nombre}`}
                      />
                    </span>
                  </label>
                  <label className="ws-field">
                    <span className="ws-field__label">Motivo</span>
                    <span className="ws-field__control">
                      <input
                        value={line.motivo ?? ''}
                        maxLength={200}
                        onChange={(event) => updateLine(saleLineKey(line), { motivo: event.target.value })}
                        placeholder="Ej.: caja golpeada"
                        aria-label={`Motivo del descuento de ${line.nombre}`}
                      />
                    </span>
                  </label>
                </span>
              )}
            </li>
            );
          })}
        </ul>
      )}

      <sell.Form method="post" className="ws-pos__checkout">
        <input type="hidden" name="intent" value="sell" />
        <input type="hidden" name="items" value={items} />
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        <label className="ws-field">
          <span className="ws-field__label">Cliente (opcional, aplica sus descuentos)</span>
          <span className="ws-field__control">
            <select name="clienteId" value={clienteId} onChange={(event) => setClienteId(event.target.value)}>
              <option value="">Consumidor final</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
          </span>
        </label>
        <fieldset className="ws-pos__methods">
          <legend>Cómo paga</legend>
          {PAYMENT_METHODS.map((m) => (
            <label key={m.value} className={`ws-chip ${medio === m.value ? 'ws-chip--secondary' : ''}`}>
              <input type="radio" name="medio" value={m.value} checked={medio === m.value} onChange={() => setMedio(m.value)} />
              {m.label}
            </label>
          ))}
          <label className={`ws-chip ${later ? 'ws-chip--secondary' : ''}`}>
            <input type="radio" name="medio" value={PAY_LATER} checked={later} onChange={() => setMedio(PAY_LATER)} />
            Lo paga después
          </label>
        </fieldset>
        {later && !clienteId && (
          <p className="ws-notice">
            Elegí arriba quién se lo lleva. Si no está, <Link className="ws-link" to="/panel/clientes?nuevo=1">agregalo en Clientes</Link>.
          </p>
        )}
        {medio === 'efectivo' && !cashOpen && (
          <p className="ws-alert">La caja está cerrada. <Link className="ws-link" to={`/panel/caja`}>Abrila</Link> para cobrar en efectivo.</p>
        )}
        {later && (
          <PayLater
            advance={advance}
            onAdvance={setAdvance}
            method={advanceMethod}
            onMethod={setAdvanceMethod}
            total={total}
            cashOpen={cashOpen}
          />
        )}
        {later && clienteId && <CreditNotice key={clienteId} clienteId={clienteId} owes={Math.max(0, total - (parseNumber(advance) ?? 0))} />}
        {later ? null : medio === 'efectivo' ? (
          <label className="ws-field">
            <span className="ws-field__label">Paga con (opcional)</span>
            <span className="ws-field__control">
              <input name="recibido" inputMode="decimal" value={received} onChange={(event) => setReceived(event.target.value)} placeholder={formatMoney(total)} />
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
        <CreatorCodeField />
        {needsAuthorization && (
          <fieldset className="ws-pos__authorize">
            <legend>Autorización del descuento</legend>
            <p className="ws-meta">
              El descuento pasa el tope del negocio ({quote.data?.topeDescuento ?? 0}%). Que lo autorice el Dueño, un Administrador o el
              Encargado con su email y su clave.
            </p>
            <label className="ws-field">
              <span className="ws-field__label">Email de quien autoriza</span>
              <span className="ws-field__control">
                <input name="autorizaEmail" type="email" autoComplete="off" required />
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Clave</span>
              <span className="ws-field__control">
                <input name="autorizaClave" type="password" autoComplete="off" required />
              </span>
            </label>
          </fieldset>
        )}
        <div className="ws-pos__total">
          <span>Total</span>
          <b>{formatMoney(total)}</b>
        </div>
        {sell.state === 'idle' && sell.data && !sell.data.ok && <p className="ws-alert" role="alert">{sell.data.message}</p>}
        {quote.state === 'idle' && quote.data && !quote.data.ok && <p className="ws-alert" role="alert">{quote.data.message}</p>}
        <button className="ws-button ws-button--primary" type="submit" disabled={busy || lines.length === 0 || (medio === 'efectivo' && !cashOpen) || (later && !clienteId)}>
          {sellLabel(busy, later, total)}
        </button>
      </sell.Form>
    </section>
  );
}

function sellLabel(busy: boolean, later: boolean, total: number): string {
  if (busy) return later ? 'Guardando…' : 'Cobrando…';
  return later ? 'Vender y anotar en su cuenta' : `Cobrar ${formatMoney(total)}`;
}

/** OR-B4-081 «Lo paga después»: what the customer leaves now, if anything, and what stays owed. */
function PayLater({
  advance,
  onAdvance,
  method,
  onMethod,
  total,
  cashOpen,
}: Readonly<{
  advance: string;
  onAdvance: (value: string) => void;
  method: PaymentMethod;
  onMethod: (value: PaymentMethod) => void;
  total: number;
  cashOpen: boolean;
}>) {
  const now = parseNumber(advance) ?? 0;
  const leavesSomething = now > 0;
  return (
    <>
      <label className="ws-field">
        <span className="ws-field__label">Deja algo ahora (opcional)</span>
        <span className="ws-field__control">
          <input name="adelanto" inputMode="decimal" value={advance} onChange={(event) => onAdvance(event.target.value)} placeholder="0" />
        </span>
        <small className="ws-pos__change">Queda debiendo: <b>{formatMoney(Math.max(0, total - now))}</b></small>
      </label>
      {leavesSomething && (
        <label className="ws-field">
          <span className="ws-field__label">Cómo paga lo que deja</span>
          <span className="ws-field__control">
            <select name="medioAdelanto" value={method} onChange={(event) => onMethod(event.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value} disabled={m.value === 'efectivo' && !cashOpen}>{m.label}</option>
              ))}
            </select>
          </span>
        </label>
      )}
      {leavesSomething && method !== 'efectivo' && (
        <label className="ws-field">
          <span className="ws-field__label">{referenceLabel(method)}</span>
          <span className="ws-field__control">
            <input name="referencia" placeholder={referenceLabel(method)} required minLength={3} maxLength={100} />
          </span>
        </label>
      )}
    </>
  );
}

/** OR-B4-082: what the customer owes and how much more they may take; Owner and Admin may sell anyway. */
function CreditNotice({ clienteId, owes }: Readonly<{ clienteId: string; owes: number }>) {
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const fetcher = useFetcher<typeof loader>();
  useEffect(() => {
    fetcher.load(`/panel/ventas?cuenta=${encodeURIComponent(clienteId)}`);
    // Only the chosen customer matters.
  }, [clienteId]);
  const account = fetcher.data?.kind === 'account' ? fetcher.data.account : null;
  if (!account) return null;
  const over = overCredit(account.credito, owes);
  const owed = Number(account.deuda) > 0 ? `Ya debe ${formatMoney(account.deuda)}. ` : 'No debe nada. ';
  if (!over) return <p className="ws-notice">{owed}{creditText(account.credito)}</p>;
  return (
    <>
      <p className="ws-alert" role="alert">{owed}{over}</p>
      {canWritePriorDebts(layout?.user.rol ?? '') && (
        <label className="ws-check">
          <input type="checkbox" name="autorizarFiado" value="1" />
          <span>
            <b>Fiarle igual</b>
            <small>Queda anotado que lo autorizaste vos.</small>
          </span>
        </label>
      )}
    </>
  );
}

function TodaySales({ sales }: Readonly<{ sales: SaleRow[]; lang: string }>) {
  // Filtered here, not in the URL: the page keeps the sale being built and `q` is the product search.
  const [estado, setEstado] = useState('');
  const shown = byCollectionState(sales, estado);
  const emptyText = sales.length === 0 ? 'Todavía no hay ventas hoy.' : 'Ninguna venta de hoy está en ese estado de cobro.';
  return (
    <section className="ws-card ws-card--table" aria-labelledby="today-title">
      <h2 id="today-title" className="ws-card__title">
        Ventas de hoy
      </h2>
      {sales.length > 0 ? (
        <div className="ws-filters">
          <label className="ws-filters__select">
            <CircleDollarSign size={18} aria-hidden="true" />
            <select value={estado} onChange={(event) => setEstado(event.currentTarget.value)} aria-label="Estado de cobro">
              {COLLECTION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" className="ws-filters__chevron" />
          </label>
        </div>
      ) : null}
      {estado && shown.length > 0 ? (
        <p className="ws-field__hint">
          Coinciden {shown.length} de {sales.length} ventas.
        </p>
      ) : null}
      {shown.length === 0 ? (
        <p className="ws-empty">{emptyText}</p>
      ) : (
        <div className="ws-table-wrap">
          <table className="ws-table ws-table--list">
            <thead>
              <tr>
                <th>N° de venta</th>
                <th>Hora</th>
                <th>Cliente</th>
                <th>Cobro</th>
                <th className="is-num">Total</th>
                <th className="is-actions">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((sale) => {
                const state = COLLECTION_STATES[sale.estadoCobro] ?? { label: sale.estadoCobro, tone: 'muted' };
                const returned = sale.estadoDevolucion ? RETURN_STATES[sale.estadoDevolucion] : undefined;
                return (
                  <tr key={sale.id}>
                    <td className="ws-table__strong">{saleNumber(sale)}</td>
                    <td>{formatTime(sale.createdAt)}</td>
                    <td>{sale.Cliente?.nombre ?? 'Consumidor final'}</td>
                    <td>
                      <StatusPill tone={state.tone}>{state.label}</StatusPill>
                      {returned && (
                        <>
                          {' '}
                          <StatusPill tone={returned.tone}>{returned.label}</StatusPill>
                        </>
                      )}
                    </td>
                    <td className="is-num ws-table__strong">{formatMoney(sale.total)}</td>
                    <td className="is-actions">
                      <Link className="ws-icon-link" to={`/panel/ventas/${sale.id}`} aria-label={`Ver venta ${saleNumber(sale)}`} title="Ver venta">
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
    </section>
  );
}
