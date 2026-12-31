import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useRevalidator,
  useRouteLoaderData,
} from 'react-router';
import { useEffect, useRef, useState } from 'react';
import { BellRing, Bike, ChefHat, PackageCheck, Truck } from 'lucide-react';
import { KpiCards, PageHeader } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, screenVisit } from '~/services/api.server';
import type { loader as businessLoader } from '~/routes/_business';
import { useSharedLive } from '~/hooks/useLiveUpdates';
import { useClock } from '~/hooks/useClock';
import {
  boardColumns,
  COLUMNS,
  countdown,
  deliveryLabel,
  PREPARATION_OPTIONS,
  REJECT_REASONS,
  sinceLabel,
  type Board,
  type BoardOrder,
} from '~/utils/board';
import { playChime, setSoundWanted, soundReady, soundWanted, unlockSound } from '~/utils/chime';
import { formatMoney } from '~/utils/format';
import { clockOf } from '~/utils/tracking';
import { MOVABLE_STATES, ORDER_MOVES, orderAbilities } from '~/utils/orders';
import { COURIER_ONLY_STATES, courierLabel, courierPaidMessage, type Courier, type CourierOwed, type CourierPaid } from '~/utils/deliveries';
import type { OrderState } from '~/utils/format';
import { TransferList } from '~/components/panel/TransferList';
import { answerTransfer, isTransferAnswer } from '~/services/transfers.server';
import type { PendingTransfer } from '~/utils/transferencia';

export const meta: MetaFunction = () => [{ title: 'Pedidos en vivo · Wapsell' }];
export const handle = { pageHeader: true };

/** What the store owes its couriers, all together. */
const owedTotal = (owed: readonly CourierOwed[]) => owed.reduce((sum, row) => sum + Number(row.monto || 0), 0);

/** While a new order waits, the board rings again this often. */
const RING_EVERY_MS = 10_000;
/** Without the live stream, the board asks this often. */
const POLL_MS = 15_000;

type ActionData = { ok: boolean; message: string };

/** A part of the board the person may not see (another role) comes back empty. */
const orEmpty = <T,>(call: Promise<T>, empty: T) => call.catch(() => empty);

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const [board, couriers, owed, transfers] = await Promise.all([
      apiRequest<Board>(token, '/pedidos/tablero', { headers: screenVisit('/pedidos/vivo') }),
      // Fase 5: who can carry an order, and what the store owes each courier (Owner and Admin).
      orEmpty(apiRequest<Courier[]>(token, '/pedidos/repartidores'), [] as Courier[]),
      orEmpty(apiRequest<CourierOwed[]>(token, '/pedidos/repartidores/a-pagar'), null as CourierOwed[] | null),
      // D-PAY-24: transfers customers said they made, waiting for the team (whoever sees orders).
      orEmpty(apiRequest<PendingTransfer[]>(token, '/cobros/transferencias'), [] as PendingTransfer[]),
    ]);
    return data({ board, couriers, owed, transfers, error: null as string | null, ahora: Date.now() });
  } catch (error) {
    if (error instanceof ApiError) {
      return data({ board: { pausadoHasta: null, pedidos: [] } as Board, couriers: [] as Courier[], owed: null as CourierOwed[] | null, transfers: [] as PendingTransfer[], error: error.message, ahora: Date.now() });
    }
    throw error;
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  // D-PAY-24: «Me llegó» / «No me llegó» from the board, as in Transferencias.
  if (isTransferAnswer(form)) {
    const { status, ok, message } = await answerTransfer(token, form);
    return data<ActionData>({ ok, message }, { status });
  }
  const intent = String(form.get('intent') ?? '');
  const id = encodeURIComponent(String(form.get('orderId') ?? ''));
  try {
    if (intent === 'accept') {
      const minutes = Number(form.get('minutos'));
      if (!PREPARATION_OPTIONS.includes(minutes as (typeof PREPARATION_OPTIONS)[number])) {
        return data<ActionData>({ ok: false, message: 'Elegí 10, 20 o 30 minutos.' }, { status: 400 });
      }
      await apiRequest(token, `/pedidos/${id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({ estado: 'CONFIRMADO', minutosPreparacion: minutes }),
      });
      return data<ActionData>({ ok: true, message: `Aceptado: listo en ${minutes} minutos. Le avisamos al cliente.` });
    }
    if (intent === 'reject') {
      const motivo = String(form.get('motivo') ?? '').trim();
      if (!motivo) return data<ActionData>({ ok: false, message: 'Contale al cliente por qué lo rechazás.' }, { status: 400 });
      // P04-V03: a real rejection (RECHAZADO), refunded like before.
      await apiRequest(token, `/pedidos/${id}/rechazar`, { method: 'POST', body: JSON.stringify({ motivo }) });
      return data<ActionData>({ ok: true, message: 'Rechazado. Le devolvemos el dinero al cliente por Mercado Pago.' });
    }
    if (intent === 'change') {
      const motivo = String(form.get('motivo') ?? '').trim();
      if (motivo.length < 3) return data<ActionData>({ ok: false, message: 'Contale al cliente qué hay que cambiar.' }, { status: 400 });
      await apiRequest(token, `/pedidos/${id}/pedir-cambio`, { method: 'POST', body: JSON.stringify({ motivo }) });
      return data<ActionData>({ ok: true, message: 'Le pedimos el cambio al cliente por el chat. Tiene 24 horas para responder.' });
    }
    if (intent === 'move') {
      const estado = String(form.get('estado') ?? '');
      if (!MOVABLE_STATES.has(estado)) return data<ActionData>({ ok: false, message: 'Ese cambio de estado no existe.' }, { status: 400 });
      await apiRequest(token, `/pedidos/${id}/estado`, { method: 'PATCH', body: JSON.stringify({ estado }) });
      return data<ActionData>({ ok: true, message: 'Listo, actualizado.' });
    }
    if (intent === 'assign') {
      const usuarioId = String(form.get('usuarioId') ?? '');
      if (!usuarioId) return data<ActionData>({ ok: false, message: 'Elegí quién lo lleva.' }, { status: 400 });
      await apiRequest(token, `/pedidos/${id}/repartidor`, { method: 'PUT', body: JSON.stringify({ usuarioId }) });
      return data<ActionData>({ ok: true, message: 'Asignado. Le aparece en su pantalla de entregas.' });
    }
    if (intent === 'payCourier') {
      const courier = encodeURIComponent(String(form.get('usuarioId') ?? ''));
      const cash = form.get('medio') !== 'otro';
      const paid = await apiRequest<CourierPaid>(token, `/pedidos/repartidores/${courier}/pagar`, { method: 'POST', body: JSON.stringify({ deCaja: cash }) });
      return data<ActionData>({ ok: true, message: courierPaidMessage(paid, cash) });
    }
    if (intent === 'pause') {
      const minutos = form.get('minutos') === '30' ? 30 : 0;
      await apiRequest(token, '/pedidos/pausa', { method: 'PUT', body: JSON.stringify({ minutos }) });
      return data<ActionData>({ ok: true, message: minutos ? 'Pausado: no entran pedidos nuevos por 30 minutos.' : 'Volviste a recibir pedidos.' });
    }
    return data<ActionData>({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}


/** Reloads the board when an order arrives or moves, and asks every few seconds without the stream. */
function useBoardUpdates() {
  const live = useSharedLive();
  const revalidator = useRevalidator();
  const revalidate = useRef(revalidator.revalidate);
  revalidate.current = revalidator.revalidate;
  useEffect(() => {
    if (!live) return;
    return live.subscribe('pedido', () => revalidate.current());
  }, [live]);
  const connected = live?.live ?? false;
  useEffect(() => {
    if (connected) return;
    const timer = window.setInterval(() => revalidate.current(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [connected]);
  return connected;
}

/** Fase 3 (OR-B4-054) — the team's live board: accept, make and send every paid order. */
export default function LiveOrdersPage() {
  const { board, couriers, owed, transfers, error, ahora } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = orderAbilities(layout?.user.rol ?? '');
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const connected = useBoardUpdates();
  // The countdowns, one tick a second (first drawn with the server's time: no mismatch).
  const now = useClock(ahora, 1000);
  const columns = boardColumns(board.pedidos);
  // Only the ones the store has to answer (not those waiting for the customer: P04-V03).
  const waiting = columns.nuevos.filter((o) => o.estado === 'RECIBIDO').length;
  // D-PAY-24: a transfer to confirm rings like a new order.
  const toAnswer = waiting + transfers.length;

  // Sound: on unless turned off here; the browser allows it after a click on the page.
  const [wanted, setWanted] = useState(true);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setWanted(soundWanted());
    setReady(soundReady());
  }, []);
  const toggleSound = () => {
    if (wanted && ready) {
      setSoundWanted(false);
      setWanted(false);
      return;
    }
    unlockSound();
    setSoundWanted(true);
    setWanted(true);
    setReady(true);
    playChime();
  };
  // While a new order or a transfer waits for an answer, ring again every few seconds.
  useEffect(() => {
    if (toAnswer === 0 || !wanted) return;
    const timer = window.setInterval(playChime, RING_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [toAnswer, wanted]);

  const pausedUntil = board.pausadoHasta && Date.parse(board.pausadoHasta) > now ? board.pausadoHasta : null;
  const soundOn = wanted && ready;

  return (
    <div className="ws-page ws-page--wide ws-board-page">
      <PageHeader
        eyebrow="Pedidos"
        title="Pedidos en vivo"
        lead="Aceptá, prepará y despachá cada pedido que entra. Suena cuando llega uno nuevo o una transferencia para confirmar."
        action={<div className="ws-board__tools">
          <span className={`ws-board__status ${pausedUntil ? 'ws-board__status--paused' : ''}`} role="status">
            <span aria-hidden="true" className="ws-board__dot" />
            {pausedUntil ? `Pausado hasta las ${clock(pausedUntil)}` : 'Recibiendo pedidos'}
            {connected ? '' : ' · reconectando'}
          </span>
          {can.confirm ? (
            <Form method="post">
              <input type="hidden" name="intent" value="pause" />
              <input type="hidden" name="minutos" value={pausedUntil ? '0' : '30'} />
              <button type="submit" className="ws-button ws-button--outline" disabled={busy}>
                {pausedUntil ? 'Volver a recibir' : 'Pausar 30 min'}
              </button>
            </Form>
          ) : null}
          <button type="button" className="ws-button ws-button--outline" aria-pressed={soundOn} onClick={toggleSound}>
            {soundOn ? 'Sonido activado' : 'Activar sonido'}
          </button>
        </div>}
      />

      <KpiCards
        label="El tablero ahora"
        items={[
          { icon: BellRing, tone: 'orange', value: waiting, label: 'Nuevos', note: 'esperan que los aceptes' },
          { icon: ChefHat, tone: 'blue', value: columns.preparando.length, label: 'Preparando' },
          { icon: PackageCheck, tone: 'green', value: columns.listos.length, label: 'Listos', note: 'para retirar o despachar' },
          { icon: Truck, tone: 'blue', value: columns.enCamino.length, label: 'En camino' },
          ...(owed ? [{ icon: Bike, tone: 'red' as const, value: formatMoney(owedTotal(owed)), label: 'A pagar a repartidores' }] : []),
        ]}
      />

      {error ? <p className="ws-alert" role="alert">{error}</p> : null}
      {result ? (
        <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
          {result.message}
        </p>
      ) : null}

      {transfers.length > 0 ? (
        <section className="ws-card ws-board__transfers" aria-labelledby="transferencias-titulo">
          <h2 id="transferencias-titulo" className="ws-board__title">
            Transferencias para confirmar · {transfers.length}
          </h2>
          <p className="ws-board__muted">Revisá tu cuenta del banco antes de confirmar. Cada una tiene 30 minutos.</p>
          <TransferList transfers={transfers} now={now} busy={busy} />
        </section>
      ) : null}

      <div className="ws-board">
        {COLUMNS.map((column) => (
          <section key={column.key} className="ws-board__column" aria-label={column.title}>
            <h2 className="ws-board__title">
              {column.title} · {columns[column.key].length}
            </h2>
            {columns[column.key].length === 0 ? <p className="ws-board__empty">Nada por acá.</p> : null}
            {columns[column.key].map((order) =>
              column.key === 'nuevos' ? (
                <NewOrder key={order.id} order={order} now={now} busy={busy} canAccept={can.confirm} canReject={can.cancel} />
              ) : (
                <OrderInProgress key={order.id} order={order} now={now} busy={busy} canMove={can.fulfill} couriers={couriers} />
              ),
            )}
          </section>
        ))}
      </div>

      {owed ? <CourierPayouts owed={owed} busy={busy} /> : null}
    </div>
  );
}

/** Fase 5 (OR-B4-054 #10) — the delivery fee is 100 % the courier's: what the store owes each one. */
function CourierPayouts({ owed, busy }: Readonly<{ owed: CourierOwed[]; busy: boolean }>) {
  return (
    <section className="ws-card ws-board__payouts" aria-labelledby="pagar-titulo">
      <h2 id="pagar-titulo" className="ws-board__title">A pagar a cada repartidor</h2>
      <p className="ws-board__muted">El envío es 100 % del repartidor: entra con el pago del cliente y se le paga a él. Si le pagás en efectivo con la caja abierta, la plata sale de la caja.</p>
      {owed.length === 0 ? (
        <p className="ws-board__empty">No le debés nada a ningún repartidor.</p>
      ) : (
        <div className="ws-board__table">
          <table>
            <thead>
              <tr>
                <th scope="col">Repartidor</th>
                <th scope="col">Envíos</th>
                <th scope="col">A pagar</th>
                <th scope="col"><span className="ws-visually-hidden">Acción</span></th>
              </tr>
            </thead>
            <tbody>
              {owed.map((row) => (
                <tr key={row.repartidorId}>
                  <td>{row.nombre}</td>
                  <td>{row.envios}</td>
                  <td><strong>{formatMoney(row.monto)}</strong></td>
                  <td>
                    <Form method="post" className="ws-board__pay">
                      <input type="hidden" name="intent" value="payCourier" />
                      <input type="hidden" name="usuarioId" value={row.repartidorId} />
                      <button type="submit" name="medio" value="efectivo" className="ws-button ws-button--outline" aria-label={`Pagué en efectivo a ${row.nombre}`} disabled={busy}>
                        Pagué en efectivo
                      </button>
                      <button type="submit" name="medio" value="otro" className="ws-button ws-button--outline" aria-label={`Pagué por otro medio a ${row.nombre}`} disabled={busy}>
                        Pagué por otro medio
                      </button>
                    </Form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Fase 5 — give a ready delivery to a team member (or change who). */
function AssignCourier({ order, couriers, busy }: Readonly<{ order: BoardOrder; couriers: Courier[]; busy: boolean }>) {
  if (couriers.length === 0) {
    return <span className="ws-board__muted">Sumá un repartidor desde Equipo para asignar envíos.</span>;
  }
  return (
    <Form method="post" className="ws-board__assign">
      <input type="hidden" name="intent" value="assign" />
      <input type="hidden" name="orderId" value={order.id} />
      <label className="ws-board__assign-label">
        {order.estado === 'ASIGNADO' ? 'Cambiar repartidor' : 'Repartidor'}
        <select name="usuarioId" defaultValue="" required>
          <option value="" disabled>
            Elegí quién lo lleva
          </option>
          {couriers.map((courier) => (
            <option key={courier.id} value={courier.id}>
              {courierLabel(courier)}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className={`ws-button ${order.estado === 'ASIGNADO' ? 'ws-button--outline' : 'ws-button--primary'}`} disabled={busy}>
        {order.estado === 'ASIGNADO' ? 'Cambiar' : 'Asignar'}
      </button>
    </Form>
  );
}

function clock(at: string) {
  return clockOf(at) ?? '';
}

function OrderHead({ order, now, children }: Readonly<{ order: BoardOrder; now: number; children?: React.ReactNode }>) {
  return (
    <div className="ws-board__head">
      <Link to={`/panel/pedidos/${order.id}`} className="ws-board__number">
        {order.numero ? `N° ${order.numero}` : 'Pedido'}
      </Link>
      {children ?? <span className="ws-board__since">{sinceLabel(order.createdAt, now)}</span>}
    </div>
  );
}

function NewOrder({
  order,
  now,
  busy,
  canAccept,
  canReject,
}: Readonly<{ order: BoardOrder; now: number; busy: boolean; canAccept: boolean; canReject: boolean }>) {
  const left = countdown(order.aceptarAntes, now);
  const paid = Number(order.pagado) > 0;
  if (order.estado === 'REQUIERE_MODIFICACION') {
    return (
      <article className="ws-board__card">
        <OrderHead order={order} now={now} />
        <span className="ws-board__line">
          {deliveryLabel(order)}
          {order.cliente ? ` · ${order.cliente}` : ''}
        </span>
        <strong className="ws-board__muted">Le pediste un cambio: espera la respuesta del cliente (24 horas).</strong>
      </article>
    );
  }
  return (
    <article className="ws-board__card ws-board__card--new">
      <OrderHead order={order} now={now} />
      <span className="ws-board__line">
        {deliveryLabel(order)}
        {order.cliente ? ` · ${order.cliente}` : ''}
        {paid ? <> · <strong className="ws-board__paid">Pagado</strong></> : null}
      </span>
      <ul className="ws-board__items">
        {order.items.map((item) => (
          <li key={item.producto}>
            {item.cantidad} × {item.producto}
          </li>
        ))}
      </ul>
      <span className="ws-board__line">
        Productos {formatMoney(order.total)}
        {Number(order.costoEnvio) > 0 ? <span className="ws-board__muted"> · Envío {formatMoney(order.costoEnvio)} (del repartidor)</span> : null}
      </span>
      {left ? (
        <strong className="ws-board__deadline">{left.late ? 'Se está rechazando…' : `Aceptá en ${left.text}`}</strong>
      ) : null}
      <span className="ws-board__muted">Si no lo aceptás, se cancela y se le devuelve el dinero.</span>
      {canAccept ? (
        <Form method="post" className="ws-board__accept" aria-label="Aceptar el pedido">
          <input type="hidden" name="intent" value="accept" />
          <input type="hidden" name="orderId" value={order.id} />
          <span className="ws-board__accept-label">Aceptar, listo en:</span>
          {PREPARATION_OPTIONS.map((minutes) => (
            <button key={minutes} type="submit" name="minutos" value={minutes} className="ws-button ws-button--primary" disabled={busy} aria-label={`Aceptar, listo en ${minutes} minutos`}>
              {minutes}′
            </button>
          ))}
        </Form>
      ) : null}
      {canAccept ? (
        <details className="ws-board__reject">
          <summary>Pedir un cambio…</summary>
          <Form method="post" className="ws-board__reject-form">
            <input type="hidden" name="intent" value="change" />
            <input type="hidden" name="orderId" value={order.id} />
            <label className="ws-field">
              <span>¿Qué hay que cambiar? El cliente lo acepta o lo cancela</span>
              <input name="motivo" required minLength={3} maxLength={500} className="ws-field__control" placeholder="Ej.: no hay Fernet 750, ¿va Branca?" />
            </label>
            <button type="submit" className="ws-button ws-button--outline" disabled={busy}>
              Pedir cambio
            </button>
          </Form>
        </details>
      ) : null}
      {canReject ? (
        <details className="ws-board__reject">
          <summary>Rechazar…</summary>
          <Form method="post" className="ws-board__reject-form">
            <input type="hidden" name="intent" value="reject" />
            <input type="hidden" name="orderId" value={order.id} />
            <label className="ws-field">
              <span>¿Por qué? Se lo contamos al cliente</span>
              <select name="motivo" defaultValue={REJECT_REASONS[0]} className="ws-field__control">
                {REJECT_REASONS.map((reason) => (
                  <option key={reason}>{reason}</option>
                ))}
              </select>
            </label>
            <button type="submit" className="ws-button ws-button--outline" disabled={busy}>
              Rechazar y devolver el dinero
            </button>
          </Form>
        </details>
      ) : null}
    </article>
  );
}

function OrderInProgress({
  order,
  now,
  busy,
  canMove,
  couriers,
}: Readonly<{ order: BoardOrder; now: number; busy: boolean; canMove: boolean; couriers: Courier[] }>) {
  const ready = ['CONFIRMADO', 'EN_PREPARACION'].includes(order.estado) ? countdown(order.listoEstimado, now) : null;
  const moves = canMove ? (ORDER_MOVES[order.estado as OrderState] ?? []).filter((move) => fitsDelivery(order, move.to)) : [];
  const delivery = order.tipoEntrega === 'ENVIO';
  const assignable = delivery && canMove && ['LISTO', 'ASIGNADO', 'ENTREGA_FALLIDA'].includes(order.estado);
  const units = order.items.reduce((sum, item) => sum + item.cantidad, 0);
  return (
    <article className="ws-board__card">
      <OrderHead order={order} now={now}>
        <span className="ws-board__tag">{deliveryLabel(order)}</span>
      </OrderHead>
      <span className="ws-board__line">
        {units} {units === 1 ? 'producto' : 'productos'}
        {order.cliente ? ` · ${order.cliente}` : ''}
      </span>
      {order.estado === 'ENTREGA_FALLIDA' ? <strong className="ws-board__deadline">No se pudo entregar</strong> : null}
      {order.estado === 'ASIGNADO' && order.repartidor ? (
        <span className="ws-board__line">
          Lo va a llevar <strong>{order.repartidor}</strong> · esperando que salga. <Link to="/panel/entregas">Pantalla de entregas</Link>
        </span>
      ) : null}
      {order.estado === 'EN_CAMINO' && order.repartidor ? (
        <span className="ws-board__line">
          Lleva <strong>{order.repartidor}</strong>
          {order.salioAt ? ` · salió ${clock(order.salioAt)}` : ''}. Se entrega con el código del cliente.
        </span>
      ) : null}
      {ready ? (
        <strong className={ready.late ? 'ws-board__deadline' : 'ws-board__line'}>
          {ready.late ? `Atrasado ${ready.text}` : `Listo en ${ready.text}`}
        </strong>
      ) : null}
      {moves.length > 0 ? (
        <Form method="post" className="ws-board__moves">
          <input type="hidden" name="intent" value="move" />
          <input type="hidden" name="orderId" value={order.id} />
          {moves.slice(0, 2).map((move) => (
            <button
              key={move.to}
              type="submit"
              name="estado"
              value={move.to}
              className={`ws-button ${move.primary ? 'ws-button--primary' : 'ws-button--outline'}`}
              disabled={busy}
            >
              {move.label}
            </button>
          ))}
        </Form>
      ) : null}
      {assignable ? <AssignCourier order={order} couriers={couriers} busy={busy} /> : null}
    </article>
  );
}

/**
 * A pickup is never «on the way». Fase 5 (OR-B4-054 #5): a delivery goes out, is delivered or
 * fails only from its courier's screen (with the customer's code), never from the board.
 */
function fitsDelivery(order: BoardOrder, to: string) {
  if (order.tipoEntrega === 'ENVIO') return !COURIER_ONLY_STATES.has(to);
  return to !== 'EN_CAMINO';
}
