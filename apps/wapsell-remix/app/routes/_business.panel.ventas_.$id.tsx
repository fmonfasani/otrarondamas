import { randomUUID } from 'node:crypto';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData, useSearchParams } from 'react-router';
import type { loader as businessLoader } from './_business';
import { useState } from 'react';
import { ArrowLeft, Ban, Printer, RotateCcw } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { BrandMark } from '~/components/brand/BrandMark';
import { panelLogoUrl, type Brand } from '~/utils/marca';
import { formatDateTime, formatMoney } from '~/utils/format';
import { returnWindow } from '~/utils/returns';
import { COLLECTION_STATES, RETURN_STATES, PAYMENT_METHODS, canVoidSales, voidableToday, changeFor, parseNumber, paymentBody, paymentFrom, referenceLabel, saleErrorMessage, saleNumber, type PaymentMethod } from '~/utils/sales';

export const meta: MetaFunction = () => [{ title: 'Venta · Wapsell' }];

interface SaleDetail {
  id: string;
  numeroFormateado: string | null;
  total: string;
  /** OR-B4-056: a sale born from a delivered store order: its number and the courier's fee. */
  costoEnvio?: string;
  Pedido?: { id: string; numero: number | null } | null;
  saldo: string;
  estadoCobro: string;
  /** D-SAL-09: SIN_DEVOLUCION, PARCIALMENTE_DEVUELTA or DEVUELTA. */
  estadoDevolucion?: string;
  /** D-SAL-02: CONFIRMADA or ANULADA, with who/when/why once voided. */
  estado?: string;
  anuladaAt?: string | null;
  motivoAnulacion?: string | null;
  createdAt: string;
  Cliente: { nombre: string } | null;
  Usuario: { nombre: string } | null;
  ventaItems: Array<{ id: string; nombre: string; codigoInterno: string | null; cantidad: string; precioUnitario: string; descuentoFidelizacionPorcentaje: string | null }>;
  Pago: Array<{ id: string; medio: string; monto: string; montoRecibido: string | null; vuelto: string | null; referencia: string | null; estado: string; createdAt: string }>;
}

const METHOD_LABELS: Record<string, string> = {
  ...Object.fromEntries(PAYMENT_METHODS.map((m) => [m.value, m.label])),
  MERCADOPAGO: 'Mercado Pago',
  // OR-B4-035 rule 2 — credit from a return exchanged for this sale.
  cambio: 'Crédito de una devolución',
};

export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const [sale, brand, business] = await Promise.all([
      apiRequest<SaleDetail>(token, `/ventas/${encodeURIComponent(params.id ?? '')}`),
      // Tu marca: what the receipt carries. Optional; the receipt prints without it.
      settle(apiRequest<Brand>(token, '/negocio/marca')),
      settle(apiRequest<{ nombre: string; telefono: string; direccion: string }>(token, '/negocio')),
    ]);
    // A new key per page load: a double submit of this form sends the same one (one payment).
    return data({ sale, brand, business, payKey: randomUUID() });
  } catch (error) {
    if (error instanceof ApiError) throw new Response(error.message, { status: error.status });
    throw error;
  }
}

/** Charges what is left of the sale (a payment that failed when selling, or a partial one). */
export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.id ?? '');
  const form = await request.formData();
  try {
    if (form.get('intent') === 'annul') {
      const motivo = String(form.get('motivo') ?? '').trim();
      if (motivo.length < 3) return data({ ok: false, message: 'Contá por qué se anula (al menos 3 letras).' }, { status: 400 });
      const voided = await apiRequest<{ efectivoDevuelto: string; reintegrosManuales: Array<{ medio: string; monto: string }> }>(
        token,
        `/ventas/${id}/anular`,
        { method: 'POST', body: JSON.stringify({ motivo }) },
      );
      const cash = Number(voided.efectivoDevuelto);
      const manual = voided.reintegrosManuales.map((r) => `${METHOD_LABELS[r.medio] ?? r.medio} ${formatMoney(r.monto)}`);
      const parts = [
        'Venta anulada. El stock volvió a su lugar.',
        cash > 0 ? `Devolvé ${formatMoney(cash)} en efectivo (ya salió de la caja).` : '',
        manual.length ? `Reintegrá a mano: ${manual.join(', ')}.` : '',
      ];
      return data({ ok: true, message: parts.filter(Boolean).join(' ') });
    }
    const sale = await apiRequest<SaleDetail>(token, `/ventas/${id}`);
    const payment = paymentFrom(form, Number(sale.saldo));
    if (!payment.ok) return data({ ok: false, message: payment.message }, { status: 400 });
    const key = String(form.get('idempotencyKey') ?? '') || undefined;
    await apiRequest(token, `/ventas/${id}/pagos`, { method: 'POST', body: JSON.stringify(paymentBody(payment, key)) });
    return data({ ok: true, message: 'Pago registrado.' });
  } catch (error) {
    if (error instanceof ApiError) {
      // D-CASH-26: a cash sale is voided only with the register open; the refund leaves from it.
      if (form.get('intent') === 'annul' && error.message === 'CAJA_CERRADA') {
        return data({ ok: false, message: 'La caja está cerrada. Abrí la caja para devolver el efectivo.' }, { status: error.status });
      }
      return data({ ok: false, message: saleErrorMessage(error.message) }, { status: error.status });
    }
    throw error;
  }
}

export default function SalePage() {
  const { sale, brand, business, payKey } = useLoaderData<typeof loader>();
  const docs = brand?.documentos;
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const [params] = useSearchParams();
  const [medio, setMedio] = useState<PaymentMethod>('efectivo');
  const [received, setReceived] = useState('');
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const annulled = sale.estado === 'ANULADA';
  const canVoid = canVoidSales(layout?.user.rol ?? '') && voidableToday(sale);
  const state = COLLECTION_STATES[sale.estadoCobro] ?? { label: sale.estadoCobro, tone: 'muted' };
  const returned = sale.estadoDevolucion ? RETURN_STATES[sale.estadoDevolucion] : undefined;
  const balance = Number(sale.saldo);
  const lastCash = [...sale.Pago].reverse().find((p) => p.vuelto !== null && Number(p.vuelto) > 0);
  const change = medio === 'efectivo' ? changeFor(balance, parseNumber(received)) : null;

  return (
    <div className="ws-page">
      <Link className="ws-back ws-no-print" to={`/panel/ventas`}>
        <ArrowLeft size={16} aria-hidden="true" /> Ventas
      </Link>

      {params.get('nueva') === '1' && (
        <output className="ws-notice ws-no-print">
          Venta {saleNumber(sale)} registrada{lastCash ? `. Vuelto: ${formatMoney(lastCash.vuelto)}` : ''}
          {balance > 0 && sale.Cliente ? `. ${sale.Cliente.nombre} queda debiendo ${formatMoney(balance)}` : ''}.{' '}
          <Link className="ws-link" to={`/panel/ventas`}>Nueva venta</Link>
        </output>
      )}
      {params.get('codigo') === 'no' && (
        <p className="ws-warning-note ws-no-print" role="alert">El código no es válido; la venta se registró sin él.</p>
      )}
      {params.get('pago') === 'pendiente' && balance > 0 && (
        <p className="ws-alert ws-no-print" role="alert">
          La venta quedó registrada pero no pudimos cobrarla: {params.get('motivo') ?? 'error al registrar el pago'}. Cobrala abajo.
        </p>
      )}
      {result && <p className={`${result.ok ? 'ws-notice' : 'ws-alert'} ws-no-print`}>{result.message}</p>}
      {annulled && (
        <output className="ws-alert">
          Venta anulada{sale.anuladaAt ? ` el ${formatDateTime(sale.anuladaAt)}` : ''}{sale.motivoAnulacion ? `: ${sale.motivoAnulacion}` : ''}.
        </output>
      )}

      <section className="ws-card ws-receipt" aria-labelledby="sale-title">
        {business && (
          <div className="ws-receipt__brand">
            {docs?.logoEnComprobantes !== false && (
              <BrandMark
                logo={brand?.logo}
                paleta={brand?.paleta}
                nombre={business.nombre}
                src={brand?.logo?.tipo === 'IMAGEN' ? panelLogoUrl(brand.logo.version) : null}
                size={44}
              />
            )}
            <div>
              <b>{business.nombre}</b>
              {docs?.contactoEnComprobantes !== false && (business.telefono || business.direccion) && (
                <small>{[business.direccion, business.telefono].filter(Boolean).join(' · ')}</small>
              )}
            </div>
          </div>
        )}
        <div className="ws-receipt__head">
          <div>
            <p className="ws-page__eyebrow">VENTA {saleNumber(sale)}</p>
            <h1 id="sale-title" className="ws-page__title">{sale.Cliente?.nombre ?? 'Consumidor final'}</h1>
            <p className="ws-meta">
              {formatDateTime(sale.createdAt)}
              {sale.Pedido ? ` · Pedido de la tienda${sale.Pedido.numero ? ` N° ${sale.Pedido.numero}` : ''}, entregado` : ''}
              {sale.Usuario ? ` · ${sale.Pedido ? 'Entregó' : 'Atendió'} ${sale.Usuario.nombre}` : ''}
            </p>
          </div>
          <span className={`ws-chip ws-chip--${state.tone}`}>{state.label}</span>
          {returned && <span className={`ws-chip ws-chip--${returned.tone}`}>{returned.label}</span>}
        </div>
        <table className="ws-table">
          <thead>
            <tr>
              <th>Producto</th>
              <th className="is-num">Cant.</th>
              <th className="is-num">Precio</th>
              <th className="is-num">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {sale.ventaItems.map((item) => {
              const pct = item.descuentoFidelizacionPorcentaje ? Number(item.descuentoFidelizacionPorcentaje) : 0;
              const subtotal = Number(item.precioUnitario) * Number(item.cantidad) * (1 - pct / 100);
              return (
                <tr key={item.id}>
                  <td>
                    {item.nombre}
                    {pct > 0 && <small> · −{pct}% cliente</small>}
                  </td>
                  <td className="is-num">{Number(item.cantidad)}</td>
                  <td className="is-num">{formatMoney(item.precioUnitario)}</td>
                  <td className="is-num">{formatMoney(subtotal)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={3}>{Number(sale.costoEnvio ?? 0) > 0 ? 'Total de productos' : 'Total'}</th>
              <th className="is-num">{formatMoney(sale.total)}</th>
            </tr>
            {Number(sale.costoEnvio ?? 0) > 0 && (
              <tr>
                <td colSpan={3}>Envío (100 % para el repartidor)</td>
                <td className="is-num">{formatMoney(sale.costoEnvio ?? '0')}</td>
              </tr>
            )}
          </tfoot>
        </table>
        {sale.Pago.length > 0 && (
          <ul className="ws-payments">
            {sale.Pago.map((p) => (
              <li key={p.id}>
                <span>
                  <span>
                    <b>{formatMoney(p.monto)}</b> · {METHOD_LABELS[p.medio] ?? p.medio}
                  </span>
                  <small>
                    {p.montoRecibido ? `Entregó ${formatMoney(p.montoRecibido)} · vuelto ${formatMoney(p.vuelto)}` : (p.referencia ?? formatDateTime(p.createdAt))}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        )}
        {balance > 0 && <p className="ws-meta">Falta cobrar {formatMoney(balance)}.</p>}
        {docs?.pie && <p className="ws-receipt__footer">{docs.pie}</p>}
      </section>

      <div className="ws-receipt__actions ws-no-print">
        <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => window.print()}>
          <Printer size={16} aria-hidden="true" /> Imprimir comprobante
        </button>
        {!annulled && returnWindow(sale.createdAt).open && (
          <Link className="ws-button ws-button--outline ws-button--auto" to={`/panel/devoluciones/nueva?venta=${sale.id}`}>
            <RotateCcw size={16} aria-hidden="true" /> Registrar devolución
          </Link>
        )}
      </div>

      {canVoid && (
        <details className="ws-card ws-no-print">
          <summary className="ws-card__title">
            <Ban size={16} aria-hidden="true" /> Anular venta
          </summary>
          <p>Solo el mismo día, para corregir un error de carga. El stock vuelve y el efectivo sale de la caja.</p>
          <Form method="post" className="ws-pos__checkout">
            <input type="hidden" name="intent" value="annul" />
            <label className="ws-field">
              <span className="ws-field__label">Motivo</span>
              <span className="ws-field__control">
                <input name="motivo" required minLength={3} maxLength={300} placeholder="Ej.: cargué mal la cantidad" />
              </span>
            </label>
            <button className="ws-button ws-button--outline" type="submit" disabled={navigation.state !== 'idle'}>
              Confirmar anulación
            </button>
          </Form>
        </details>
      )}

      {!annulled && balance > 0 && (
        <section className="ws-card ws-no-print" aria-labelledby="pay-title">
          <h2 id="pay-title" className="ws-card__title">Cobrar {formatMoney(balance)}</h2>
          <Form method="post" className="ws-pos__checkout">
            <input type="hidden" name="idempotencyKey" value={payKey} />
            <fieldset className="ws-pos__methods">
              <legend>Cómo paga</legend>
              {PAYMENT_METHODS.map((m) => (
                <label key={m.value} className={`ws-chip ${medio === m.value ? 'ws-chip--secondary' : ''}`}>
                  <input type="radio" name="medio" value={m.value} checked={medio === m.value} onChange={() => setMedio(m.value)} />
                  {m.label}
                </label>
              ))}
            </fieldset>
            {medio === 'efectivo' ? (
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
            <button className="ws-button ws-button--primary" type="submit" disabled={navigation.state !== 'idle'}>
              Registrar pago
            </button>
          </Form>
        </section>
      )}
    </div>
  );
}
