import { EstadoPedido } from '@prisma/client';

/** OR-B4-055 (Owner, 2026-11-27): the store has 3 minutes to accept a paid order. */
export const ACCEPT_MINUTES = 3;

/** P04-V03 (Owner, 2026-12-10): the customer has 24 hours to answer a change the store asked. */
export const CHANGE_ANSWER_HOURS = 24;

/**
 * #168 (R8-ORD-002 A1, B1, D1, F1) and OR-B4-049: where an order can go from each state.
 * - RECIBIDO is the customer's intent; CONFIRMADO (ORDER_CONFIRM) reserves the stock.
 * - Fulfillment (ORDERS_MANAGE): EN_PREPARACION and LISTO are optional steps; the stock leaves at
 *   the first of EN_CAMINO (delivered orders) and ENTREGADO (picked up in the business).
 * - A failed delivery (ENTREGA_FALLIDA) brings the goods back, still reserved: the order is sent
 *   again, picked up, or cancelled.
 * - CANCELADO (ORDER_CANCEL) only before the stock leaves, or after a failed delivery; it is terminal.
 * - ASIGNADO (OR-B4-054) is reached only by giving a delivery to a courier
 *   (DeliveriesService.assign), from LISTO, ASIGNADO (another courier) or ENTREGA_FALLIDA; the
 *   generic status change does not accept it (ORDER_TRANSITIONS). An order in ASIGNADO behaves like LISTO.
 * - PARCIALMENTE_ENTREGADO is not reachable yet: it needs the quantities delivered per item
 *   (the detailed fulfillment of R8-ORD-002 §14).
 */
export const NEXT_STATES: Readonly<Record<EstadoPedido, readonly EstadoPedido[]>> = {
  RECIBIDO: ['CONFIRMADO', 'REQUIERE_MODIFICACION', 'RECHAZADO', 'CANCELADO'],
  REQUIERE_MODIFICACION: ['RECIBIDO', 'CANCELADO'],
  CONFIRMADO: ['EN_PREPARACION', 'LISTO', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO'],
  EN_PREPARACION: ['LISTO', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO'],
  LISTO: ['ASIGNADO', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO'],
  ASIGNADO: ['ASIGNADO', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO'],
  EN_CAMINO: ['ENTREGADO', 'ENTREGA_FALLIDA'],
  ENTREGA_FALLIDA: ['ASIGNADO', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO'],
  ENTREGADO: [],
  PARCIALMENTE_ENTREGADO: [],
  CANCELADO: [],
  RECHAZADO: [],
};

/** The states of an order in progress: some other state follows. */
export const OPEN_STATES: readonly EstadoPedido[] = (
  Object.keys(NEXT_STATES) as EstadoPedido[]
).filter((state) => NEXT_STATES[state].length > 0);

/** The states an order can be cancelled from: before its stock leaves, or after a failed delivery. */
export const CANCELLABLE_STATES: readonly EstadoPedido[] = (
  Object.keys(NEXT_STATES) as EstadoPedido[]
).filter((state) => NEXT_STATES[state].includes('CANCELADO'));

/** OR-B4-054: the states a delivery can be given (or given again) to a courier from. */
export const ASSIGNABLE_STATES: readonly EstadoPedido[] = (
  Object.keys(NEXT_STATES) as EstadoPedido[]
).filter((state) => NEXT_STATES[state].includes('ASIGNADO'));

/** Once here, the order's stock is out of the business. */
const OUT_STATES: readonly EstadoPedido[] = ['EN_CAMINO', 'ENTREGADO', 'PARCIALMENTE_ENTREGADO'];

/** OR-B4-049: the move that takes the order's stock out of the business. */
export function stockLeaves(from: EstadoPedido, to: EstadoPedido): boolean {
  return (to === 'EN_CAMINO' || to === 'ENTREGADO') && !OUT_STATES.includes(from);
}

/** OR-B4-049: a failed delivery brings the goods back into stock (they stay reserved). */
export function stockReturns(from: EstadoPedido, to: EstadoPedido): boolean {
  return from === 'EN_CAMINO' && to === 'ENTREGA_FALLIDA';
}

/** How the team reads each state in a message. */
export const STATE_NAMES: Readonly<Record<EstadoPedido, string>> = {
  RECIBIDO: 'por confirmar',
  CONFIRMADO: 'confirmado',
  EN_PREPARACION: 'en preparación',
  LISTO: 'listo',
  ASIGNADO: 'asignado',
  EN_CAMINO: 'en camino',
  ENTREGADO: 'entregado',
  PARCIALMENTE_ENTREGADO: 'entregado en parte',
  ENTREGA_FALLIDA: 'con la entrega fallida',
  CANCELADO: 'cancelado',
  REQUIERE_MODIFICACION: 'esperando que el cliente acepte el cambio',
  RECHAZADO: 'rechazado',
};
