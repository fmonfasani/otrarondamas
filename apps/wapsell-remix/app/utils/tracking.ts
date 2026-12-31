/**
 * Fase 4 (OR-B4-054) — what the customer reads while they wait for their order. Pure helpers:
 * the steps bar and the headline of each state. The API decides what each customer may see.
 */

import { distanceKm, type LatLng, type StreetRoute } from './map';

export interface TrackedOrder {
  id: string;
  numero: number | null;
  estado: string;
  total: string;
  costoEnvio: string;
  tipoEntrega: string | null;
  direccionEntrega: string | null;
  indicacionesEntrega: string | null;
  /** P04-V03: the customer's notes, and what the store asked to change. */
  observaciones?: string | null;
  motivoModificacion?: string | null;
  destino: { lat: number; lng: number } | null;
  creadoAt: string;
  aceptarAntes: string | null;
  listoEstimado: string | null;
  aceptadoAt: string | null;
  listoAt: string | null;
  salioAt: string | null;
  entregadoAt: string | null;
  reembolsos: RefundOfOrder[];
  items: Array<{ producto: string; cantidad: number }>;
  /** Fase 5: who brings it (first name), the code to tell them, and the path they did. */
  repartidor?: string | null;
  codigoEntrega?: string | null;
  recorrido?: Array<{ lat: number; lng: number }>;
  /** The likely way left along the streets; null when it could not be planned. */
  trayecto?: StreetRoute | null;
  /** When the last position arrived. */
  ultimaPosicionAt?: string | null;
}

/** Streets are not a straight line: about a third longer in a city's grid. */
const STREET_FACTOR = 1.3;
/** A bike or a motorbike with corners and traffic lights. */
const CITY_KMH = 20;
/** This close, the courier is arriving. */
const ARRIVING_KM = 0.25;
/** Older than this, the position no longer says where the courier is. */
const STALE_MIN = 3;

export interface Arrival {
  /** Estimated minutes, or null when the last position is too old to say. */
  minutes: number | null;
  km: number;
  arriving: boolean;
  /** How old the last position is, only when it is old enough to tell. */
  staleMinutes: number | null;
}

/**
 * How far the courier is and about how long it takes, over the streets when the way is known and
 * over the straight line otherwise. Without traffic, so the screens always say «unos». Null without
 * a position or a destination.
 */
export function arrivalOf(from: LatLng | null, to: LatLng | null, at: string | null | undefined, now: number, streetKm?: number | null): Arrival | null {
  if (!from || !to) return null;
  const straight = distanceKm(from, to);
  const age = at ? Math.floor((now - Date.parse(at)) / 60_000) : 0;
  const stale = age >= STALE_MIN;
  const km = streetKm ?? straight * STREET_FACTOR;
  return {
    km,
    arriving: !stale && straight <= ARRIVING_KM,
    minutes: stale ? null : Math.max(1, Math.round((km / CITY_KMH) * 60)),
    staleMinutes: stale ? age : null,
  };
}

/** «Llega en unos 8 min», «Está llegando», or how old the last position is. */
export function arrivalText(arrival: Arrival): string {
  if (arrival.staleMinutes !== null) return `Última ubicación hace ${ageText(arrival.staleMinutes)}`;
  if (arrival.arriving) return 'Está llegando';
  return `Llega en unos ${arrival.minutes} min`;
}

const ageText = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`);

const DELIVERY_STEPS = ['Pagado', 'Aceptado', 'Preparado', 'En camino', 'Entregado'];
const PICKUP_STEPS = ['Pagado', 'Aceptado', 'Listo para retirar', 'Retirado'];

/** Which step each state reaches (index in the steps). */
const DELIVERY_REACHED: Record<string, number> = {
  RECIBIDO: 0,
  CONFIRMADO: 1,
  EN_PREPARACION: 1,
  LISTO: 2,
  ASIGNADO: 2,
  EN_CAMINO: 3,
  ENTREGA_FALLIDA: 3,
  ENTREGADO: 4,
};
const PICKUP_REACHED: Record<string, number> = {
  RECIBIDO: 0,
  CONFIRMADO: 1,
  EN_PREPARACION: 1,
  LISTO: 2,
  ASIGNADO: 2,
  ENTREGADO: 3,
};

export const isDelivery = (order: Pick<TrackedOrder, 'tipoEntrega'>) => order.tipoEntrega === 'ENVIO';

/** The steps bar: its labels and how far the order got (-1 when cancelled). */
export function trackingSteps(order: Pick<TrackedOrder, 'estado' | 'tipoEntrega'>) {
  const delivery = isDelivery(order);
  const labels = delivery ? DELIVERY_STEPS : PICKUP_STEPS;
  const reached = (delivery ? DELIVERY_REACHED : PICKUP_REACHED)[order.estado];
  return { labels, reached: reached ?? -1 };
}

/** «18:42» in Argentina's time. */
export function clockOf(at: string | null): string | null {
  if (!at) return null;
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
}

/** «en 12 min» until a moment, or null once it passed. */
export function minutesUntil(at: string | null, now: number): number | null {
  if (!at) return null;
  const left = Math.ceil((Date.parse(at) - now) / 60_000);
  return Number.isNaN(left) || left < 1 ? null : left;
}

/** The big line, the line under it, and the chip of each state. */
export function trackingHeadline(order: TrackedOrder, now: number, arrival: Arrival | null = null): { title: string; detail: string; chip: string } {
  const delivery = isDelivery(order);
  const ready = clockOf(order.listoEstimado);
  const readyIn = minutesUntil(order.listoEstimado, now);
  switch (order.estado) {
    case 'RECIBIDO':
      return {
        title: 'Esperando al negocio',
        detail: `Si no lo acepta antes de las ${clockOf(order.aceptarAntes) ?? '…'}, se cancela y te devolvemos el dinero.`,
        chip: 'Pagado',
      };
    case 'REQUIERE_MODIFICACION':
      return {
        title: 'El negocio te pide un cambio',
        detail: `Aceptalo como queda o cancelalo y te devolvemos el dinero. Tenés hasta ${dayClockOf(order.aceptarAntes)}.`,
        chip: 'Te pide un cambio',
      };
    case 'CONFIRMADO':
    case 'EN_PREPARACION':
      return {
        title: readyIn ? `Listo en ${readyIn} min` : 'Lo están preparando',
        detail: ready ? `Hora estimada ${ready}` : 'El negocio ya aceptó tu pedido.',
        chip: 'Preparando',
      };
    case 'LISTO':
    case 'ASIGNADO':
      if (!delivery) return { title: 'Listo para retirar', detail: 'Pasá a buscarlo cuando quieras.', chip: 'Listo' };
      return {
        title: 'Listo, por salir',
        detail: order.repartidor ? `${order.repartidor} lo va a buscar al local.` : 'En un rato sale hacia tu dirección.',
        chip: 'Listo',
      };
    case 'EN_CAMINO': {
      const left = `salió del local a las ${clockOf(order.salioAt) ?? '…'}.`;
      return {
        title: arrival && arrival.staleMinutes === null ? arrivalText(arrival) : 'En camino',
        detail: order.repartidor ? `${order.repartidor} lo lleva: ${left}` : `${left.charAt(0).toUpperCase()}${left.slice(1)}`,
        chip: 'En camino',
      };
    }
    case 'ENTREGA_FALLIDA':
      return { title: 'No pudimos entregarlo', detail: 'Escribile al negocio para coordinar.', chip: 'Sin entregar' };
    case 'ENTREGADO':
      return {
        title: delivery ? 'Entregado' : 'Lo retiraste',
        detail: clockOf(order.entregadoAt) ? `A las ${clockOf(order.entregadoAt)}. ¡Que lo disfrutes!` : '¡Que lo disfrutes!',
        chip: 'Entregado',
      };
    case 'CANCELADO':
      return { title: 'Pedido cancelado', detail: refundLine(order), chip: 'Cancelado' };
    case 'RECHAZADO':
      return { title: 'El negocio no pudo tomarlo', detail: refundLine(order), chip: 'Rechazado' };
    default:
      return { title: 'Tu pedido', detail: '', chip: order.estado };
  }
}

/** «mañana 14:30» / «14:30»: the customer's 24 hours to answer a change. */
function dayClockOf(iso: string | null): string {
  if (!iso) return '…';
  const when = new Date(iso);
  const day = (d: Date) => d.toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' });
  const clock = clockOf(iso) ?? '…';
  return day(when) === day(new Date()) ? `las ${clock}` : `mañana a las ${clock}`;
}

function refundLine(order: TrackedOrder): string {
  if (order.reembolsos.length === 0) return 'No se cobró nada.';
  return refundText(order.reembolsos);
}

/** One refund of a cancelled order, as the customer's order says it (BR-PAY-040: `medio`). */
export interface RefundOfOrder {
  estado: string;
  monto: string;
  /** MERCADOPAGO (Wapsell gives it back) or transferencia (the store gives it back by hand). */
  medio?: string;
}

/**
 * OR-B4-055 + BR-PAY-040 — where the money of a rejected or cancelled order is: Mercado Pago gives
 * it back by itself; a transfer, the store gives back by hand.
 */
export function refundText(refunds: RefundOfOrder[]): string {
  const total = refunds.reduce((sum, r) => sum + Number(r.monto), 0);
  const money = `$ ${total.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const byHand = refunds.some((r) => r.medio && r.medio !== 'MERCADOPAGO');
  const via = byHand ? 'por transferencia' : 'por Mercado Pago';
  if (refunds.every((r) => r.estado === 'REALIZADO')) return `Te devolvimos ${money} ${via}.`;
  if (refunds.some((r) => r.estado === 'FALLIDO')) return `No pudimos devolverte ${money} solos: escribile al negocio.`;
  if (byHand) return `El negocio te va a devolver ${money} por transferencia, a la cuenta desde la que pagaste.`;
  return `Te estamos devolviendo ${money} por Mercado Pago.`;
}

/** The order is still on its way to the customer: the screen keeps listening. */
export const isActive = (estado: string) => !['ENTREGADO', 'CANCELADO', 'RECHAZADO', 'PARCIALMENTE_ENTREGADO'].includes(estado);

/** `volver=pedido:<uuid>`: the tracking page asked to sign in first. */
export function orderToTrack(volver: string | null): string | null {
  const match = /^pedido:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(volver ?? '');
  return match ? match[1] : null;
}

/** P04-V04 — the time each step happened (null when it did not yet, or the API does not say). */
export function trackingStepTimes(order: TrackedOrder): Array<string | null> {
  const delivery = isDelivery(order);
  const times = delivery
    ? [order.creadoAt, order.aceptadoAt, order.listoAt, order.salioAt, order.entregadoAt]
    : [order.creadoAt, order.aceptadoAt, order.listoAt, order.entregadoAt];
  const { reached } = trackingSteps(order);
  return times.map((at, index) => (index <= reached ? clockOf(at) : null));
}
