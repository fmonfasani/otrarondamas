import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useRouteLoaderData,
} from 'react-router';
import { ArrowLeft, Check, X } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { OrderHistory, type OrderHistoryStep } from '~/components/panel/OrderHistory';
import { formatDateTime, formatMoney, orderState, type OrderState } from '~/utils/format';
import { COURIER_ONLY_STATES } from '~/utils/deliveries';
import { clockOf } from '~/utils/tracking';
import {
  CANCELLABLE_ORDER_STATES,
  MOVABLE_STATES,
  ORDER_MOVES,
  moveMessage,
  orderAbilities,
  stockNote,
} from '~/utils/orders';
import type { loader as businessLoader } from './_business';
import { PageHeader, StatusPill } from '~/components/panel/PageParts';

export const handle = { pageHeader: true };

export const meta: MetaFunction = () => [{ title: 'Pedido · Wapsell' }];

interface OrderDetail {
  id: string;
  estado: string;
  total: string;
  descuento: string;
  createdAt: string;
  canalOrigen: string;
  /** OR-B4-053: N° per business. */
  numero?: number | null;
  Cliente: { nombre: string; email?: string | null; telefono?: string | null };
  PedidoItem: { id: string; cantidad: string; precioUnitario: string; Producto?: { nombre: string } | null }[];
  Pago?: { id: string; monto: string; estado: string; medio: string; createdAt: string }[];
  /** OR-B4-054, fase 2b: how the customer receives it (null on older orders). */
  tipoEntrega?: 'RETIRO' | 'ENVIO' | null;
  direccionEntrega?: string | null;
  indicacionesEntrega?: string | null;
  kmEntrega?: number | null;
  costoEnvio?: string;
  /** OR-B4-055: a paid order not accepted by then is rejected and refunded by itself. */
  aceptarAntes?: string | null;
  /** P04-V03: the customer's notes, and what the store asked to change. */
  observaciones?: string | null;
  motivoModificacion?: string | null;
  ReembolsoPedido?: OrderRefund[];
}

type OrderRefund = {
  id: string;
  monto: string;
  motivo: string;
  estado: 'PENDIENTE' | 'REALIZADO' | 'FALLIDO' | 'PENDIENTE_MANUAL';
  intentos: number;
  ultimoError: string | null;
  Pago?: { medio: string };
};

/** OR-B4-055 — where the money of a rejected or cancelled order is; BR-PAY-040: a transfer, by hand. */
function refundState(refund: OrderRefund) {
  if (refund.estado === 'PENDIENTE_MANUAL') return 'la devolvés vos por transferencia. Cuando la hagas, confirmala en Cobros › Reembolsos.';
  if (refund.estado === 'REALIZADO') return refund.Pago?.medio === 'MERCADOPAGO' ? 'hecha por Mercado Pago.' : 'hecha.';
  if (refund.estado === 'FALLIDO') return `no se pudo hacer: ${refund.ultimoError ?? 'Mercado Pago no respondió'}. Devolvelo desde Mercado Pago.`;
  return refund.intentos > 0 ? 'en curso (Mercado Pago no respondió: lo intentamos de nuevo solo).' : 'en curso.';
}

/** What happens to the money if the order is cancelled: Mercado Pago gives it back; a transfer, the store (BR-PAY-040). */
function cancelRefundNote(payments: { estado: string; medio: string }[]) {
  const approved = payments.filter((p) => p.estado === 'APROBADO');
  if (approved.some((p) => p.medio === 'transferencia')) return ' Si lo cancelás, le tenés que devolver la transferencia al cliente vos: te queda anotada en Cobros › Reembolsos.';
  if (approved.some((p) => p.medio === 'MERCADOPAGO')) return ' Si lo cancelás, Wapsell le devuelve el dinero al cliente por Mercado Pago.';
  return '';
}

/** AS-IS Pago states, as the team reads them. */
const PAYMENT_STATES: Record<string, { label: string; tone: string }> = {
  APROBADO: { label: 'Aprobado', tone: 'success' },
  PENDIENTE: { label: 'Pendiente', tone: 'warning' },
  EN_PROCESO: { label: 'En proceso', tone: 'warning' },
  RECHAZADO: { label: 'Rechazado', tone: 'danger' },
  CANCELADO: { label: 'Cancelado', tone: 'muted' },
  REEMBOLSADO_PARCIAL: { label: 'Reembolso parcial', tone: 'muted' },
  REEMBOLSADO_TOTAL: { label: 'Reembolsado', tone: 'muted' },
};
const MEDIOS: Record<string, string> = { MERCADOPAGO: 'Mercado Pago' };

export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const id = encodeURIComponent(params.id ?? '');
    const [order, history] = await Promise.all([
      apiRequest<OrderDetail>(token, `/pedidos/${id}`),
      // SSD-ORD-001 D-ORD-06: its steps, read from the audit trail; a failure does not hide the order.
      settle(apiRequest<OrderHistoryStep[]>(token, `/pedidos/${id}/historial`)),
    ]);
    return data({ order, history });
  } catch (error) {
    if (error instanceof ApiError) throw new Response(error.message, { status: error.status });
    throw error;
  }
}

type ActionData = { ok: true; message: string } | { ok: false; message: string };

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.id ?? '');
  const form = await request.formData();
  const intent = form.get('intent');
  try {
    if (intent === 'confirm') {
      await apiRequest(token, `/pedidos/${id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({ estado: 'CONFIRMADO' }),
      });
      return data<ActionData>({ ok: true, message: 'Pedido confirmado. El stock quedó reservado.' });
    }
    if (intent === 'move') {
      // #168 / OR-B4-049: preparation, ready, on the way, delivered or failed delivery.
      const estado = String(form.get('estado') ?? '');
      if (!MOVABLE_STATES.has(estado)) {
        return data<ActionData>({ ok: false, message: 'Ese cambio de estado no existe.' }, { status: 400 });
      }
      await apiRequest(token, `/pedidos/${id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({ estado }),
      });
      return data<ActionData>({ ok: true, message: moveMessage(estado) });
    }
    if (intent === 'pedir-cambio') {
      // P04-V03: the customer accepts the order as it is or cancels it (24 h).
      const motivo = String(form.get('motivo') ?? '').trim();
      if (motivo.length < 3) return data<ActionData>({ ok: false, message: 'Contale al cliente qué hay que cambiar.' }, { status: 400 });
      await apiRequest(token, `/pedidos/${id}/pedir-cambio`, { method: 'POST', body: JSON.stringify({ motivo }) });
      return data<ActionData>({ ok: true, message: 'Le pedimos el cambio al cliente por el chat. Tiene 24 horas para responder.' });
    }
    if (intent === 'rechazar') {
      const motivo = String(form.get('motivo') ?? '').trim();
      await apiRequest(token, `/pedidos/${id}/rechazar`, { method: 'POST', body: JSON.stringify(motivo ? { motivo } : {}) });
      return data<ActionData>({ ok: true, message: 'Pedido rechazado. Wapsell le devuelve el dinero al cliente.' });
    }
    if (intent === 'cancel') {
      const motivo = String(form.get('motivo') ?? '').trim();
      await apiRequest(token, `/pedidos/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify(motivo ? { motivo } : {}),
      });
      return data<ActionData>({ ok: true, message: 'Pedido cancelado.' });
    }
    return data<ActionData>({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

/**
 * Order detail (GET /pedidos/:id): confirm (ORDER_CONFIRM), the fulfillment moves (ORDERS_MANAGE)
 * and cancel (ORDER_CANCEL), each offered to the roles that hold it.
 */
export default function OrderPage() {
  const { order, history } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = orderAbilities(layout?.user.rol ?? '');
  const navigation = useNavigation();
  const busy = navigation.state === 'submitting';
  const state = orderState(order.estado);
  const payments = order.Pago ?? [];
  const paid = payments.filter((p) => p.estado === 'APROBADO').reduce((sum, p) => sum + Number(p.monto), 0);
  // Fase 5 (OR-B4-054 #5): a delivery goes out and is delivered only from its courier's screen.
  const delivery = (order as { tipoEntrega?: string | null }).tipoEntrega === 'ENVIO';
  const moves = (can.fulfill ? (ORDER_MOVES[order.estado as OrderState] ?? []) : []).filter(
    (move) => !(delivery && COURIER_ONLY_STATES.has(move.to)),
  );
  const confirmable = can.confirm && order.estado === 'RECIBIDO';
  // P04-V03: before accepting, ask the customer a change or reject it.
  const changeable = can.fulfill && order.estado === 'RECIBIDO';
  const rejectable = can.cancel && order.estado === 'RECIBIDO';
  const cancellable = can.cancel && CANCELLABLE_ORDER_STATES.has(order.estado);
  const note = stockNote(order.estado);

  return (
    <div className="ws-page">
      <Link className="ws-back" to={`/panel/pedidos`}>
        <ArrowLeft size={16} aria-hidden="true" /> Pedidos
      </Link>
      <PageHeader
        eyebrow={`Pedido${order.numero ? ` N° ${order.numero}` : ''} · ${order.canalOrigen}`}
        title={order.Cliente.nombre}
        lead={formatDateTime(order.createdAt)}
        action={<StatusPill tone={state.tone}>{state.label}</StatusPill>}
      />

      {order.estado === 'RECIBIDO' && order.aceptarAntes ? (
        <p className="ws-alert">
          Aceptalo antes de las {clockOf(order.aceptarAntes)}: si no, se rechaza solo y Wapsell le devuelve el dinero al cliente.
        </p>
      ) : null}

      {order.estado === 'REQUIERE_MODIFICACION' ? (
        <p className="ws-notice">
          Le pediste un cambio: «{order.motivoModificacion}». El cliente lo acepta o lo cancela antes de las {clockOf(order.aceptarAntes ?? null)} de mañana; si no responde, se cancela solo y se le devuelve el dinero.
        </p>
      ) : null}
      {order.observaciones ? (
        <p className="ws-notice">
          <b>Observaciones del cliente:</b> {order.observaciones}
        </p>
      ) : null}

      {result && (
        <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
          {result.message}
        </p>
      )}

      <div className="ws-columns">
        <section className="ws-card" aria-labelledby="items-title">
          <h2 id="items-title" className="ws-card__title">Productos</h2>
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
              {order.PedidoItem.map((item) => (
                <tr key={item.id}>
                  <td>{item.Producto?.nombre ?? 'Producto'}</td>
                  <td className="is-num">{Number(item.cantidad)}</td>
                  <td className="is-num">{formatMoney(item.precioUnitario)}</td>
                  <td className="is-num">{formatMoney(Number(item.precioUnitario) * Number(item.cantidad))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {Number(order.descuento) > 0 && (
                <tr>
                  <td colSpan={3}>Descuento</td>
                  <td className="is-num">−{formatMoney(order.descuento)}</td>
                </tr>
              )}
              <tr>
                <th colSpan={3}>Total</th>
                <th className="is-num">{formatMoney(order.total)}</th>
              </tr>
              {Number(order.costoEnvio ?? 0) > 0 && (
                <tr>
                  <td colSpan={3}>Envío · 100 % para el repartidor (aparte de los productos)</td>
                  <td className="is-num">{formatMoney(order.costoEnvio ?? '0')}</td>
                </tr>
              )}
            </tfoot>
          </table>
        </section>

        <aside className="ws-stack">
          <section className="ws-card" aria-labelledby="customer-title">
            <h2 id="customer-title" className="ws-card__title">Cliente</h2>
            <p className="ws-meta">
              <b>{order.Cliente.nombre}</b>
              {order.Cliente.email && <span>{order.Cliente.email}</span>}
              {order.Cliente.telefono && <span>{order.Cliente.telefono}</span>}
            </p>
          </section>

          {order.tipoEntrega ? (
            <section className="ws-card" aria-labelledby="delivery-title">
              <h2 id="delivery-title" className="ws-card__title">Entrega</h2>
              {order.tipoEntrega === 'RETIRO' ? (
                <p className="ws-meta">Retira en el local.</p>
              ) : (
                <p className="ws-meta">
                  <b>Envío a {order.direccionEntrega}</b>
                  {order.indicacionesEntrega && <span>«{order.indicacionesEntrega}»</span>}
                  {order.kmEntrega != null && (
                    <span>
                      A {String(order.kmEntrega).replace('.', ',')} km del local · {formatMoney(order.costoEnvio ?? '0')} para el repartidor
                    </span>
                  )}
                </p>
              )}
            </section>
          ) : null}

          <section className="ws-card" aria-labelledby="payments-title">
            <h2 id="payments-title" className="ws-card__title">Pagos</h2>
            {payments.length === 0 ? (
              <p className="ws-meta">Sin pagos online. El cliente puede pagar con Mercado Pago cuando confirmes el pedido.</p>
            ) : (
              <ul className="ws-payments">
                {payments.map((payment) => {
                  const ps = PAYMENT_STATES[payment.estado] ?? { label: payment.estado, tone: 'muted' };
                  return (
                    <li key={payment.id}>
                      <span>
                        <span>
                          <b>{formatMoney(payment.monto)}</b> · {MEDIOS[payment.medio] ?? payment.medio}
                        </span>
                        <small>{formatDateTime(payment.createdAt)}</small>
                      </span>
                      <span className={`ws-chip ws-chip--${ps.tone}`}>{ps.label}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            {paid > 0 && (
              <p className="ws-meta">
                {paid >= Number(order.total) ? 'Pagado completo.' : `Pagado ${formatMoney(paid)} de ${formatMoney(order.total)}.`}
                {CANCELLABLE_ORDER_STATES.has(order.estado) && cancelRefundNote(payments)}
              </p>
            )}
            {(order.ReembolsoPedido ?? []).map((refund) => (
              <p key={refund.id} className={refund.estado === 'FALLIDO' ? 'ws-alert' : 'ws-meta'}>
                <b>Devolución de {formatMoney(refund.monto)}</b> · {refund.motivo} ·{' '}
                {refundState(refund)}
              </p>
            ))}
          </section>

          <OrderHistory steps={history} />

          {(note || confirmable || moves.length > 0 || cancellable || changeable) && (
            <section className="ws-card" aria-labelledby="actions-title">
              <h2 id="actions-title" className="ws-card__title">Acciones</h2>
              {note && <p className="ws-meta">{note}</p>}
              {confirmable && (
                <Form method="post">
                  <button className="ws-button ws-button--primary" name="intent" value="confirm" disabled={busy}>
                    <Check size={16} aria-hidden="true" /> Confirmar pedido
                  </button>
                </Form>
              )}
              {moves.length > 0 && (
                <Form method="post" className="ws-order-moves">
                  <input type="hidden" name="intent" value="move" />
                  {moves.map((move) => (
                    <button
                      key={move.to}
                      className={`ws-button ${move.primary ? 'ws-button--primary' : 'ws-button--outline'}`}
                      name="estado"
                      value={move.to}
                      disabled={busy}
                    >
                      {move.label}
                    </button>
                  ))}
                </Form>
              )}
              {changeable && (
                <Form method="post" className="ws-form">
                  <label className="ws-field">
                    <span className="ws-field__label">Pedir un cambio al cliente</span>
                    <span className="ws-field__control">
                      <input name="motivo" required minLength={3} maxLength={500} placeholder="Ej.: no hay Fernet 750, ¿te mando Branca?" />
                    </span>
                  </label>
                  <button className="ws-button ws-button--outline" name="intent" value="pedir-cambio" disabled={busy}>
                    Pedir cambio
                  </button>
                </Form>
              )}
              {rejectable && (
                <Form method="post" className="ws-form">
                  <label className="ws-field">
                    <span className="ws-field__label">Motivo del rechazo (opcional)</span>
                    <span className="ws-field__control">
                      <input name="motivo" maxLength={500} placeholder="Ej.: hoy cerramos antes" />
                    </span>
                  </label>
                  <button className="ws-button ws-button--outline" name="intent" value="rechazar" disabled={busy}>
                    <X size={16} aria-hidden="true" /> Rechazar pedido
                  </button>
                </Form>
              )}
              {cancellable && order.estado !== 'RECIBIDO' && (
                <Form method="post" className="ws-form">
                  <label className="ws-field">
                    <span className="ws-field__label">Motivo de cancelación (opcional)</span>
                    <span className="ws-field__control">
                      <input name="motivo" maxLength={500} placeholder="Ej.: el cliente ya no lo necesita" />
                    </span>
                  </label>
                  <button className="ws-button ws-button--outline" name="intent" value="cancel" disabled={busy}>
                    <X size={16} aria-hidden="true" /> Cancelar pedido
                  </button>
                </Form>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
