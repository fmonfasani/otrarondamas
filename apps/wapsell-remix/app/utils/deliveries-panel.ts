/** Entregas (panel): the shape of GET /pedidos/entregas and its states and cards. */
import type { StreetRoute } from './map';
import { dayKey, dayKeyBefore } from './panel-list';

export interface DeliveryRow {
  id: string;
  numero: number | null;
  estado: string;
  createdAt: string;
  direccion: string | null;
  km: number | null;
  cliente: string | null;
  repartidorId: string | null;
  repartidor: string | null;
  salioAt: string | null;
  entregadoAt: string | null;
}

/** States that no longer wait for a courier. */
const CLOSED = new Set(['ENTREGADO', 'PARCIALMENTE_ENTREGADO', 'CANCELADO']);

/** A delivery's state as the Entregas screen names it. */
export function deliveryState(d: Pick<DeliveryRow, 'estado' | 'repartidorId'>): { key: string; label: string; tone: string } {
  if (d.estado === 'ENTREGADO') return { key: 'entregada', label: 'Entregada', tone: 'success' };
  if (d.estado === 'PARCIALMENTE_ENTREGADO') return { key: 'entregada', label: 'Entrega parcial', tone: 'warning' };
  if (d.estado === 'CANCELADO') return { key: 'cancelada', label: 'Cancelada', tone: 'danger' };
  if (d.estado === 'ENTREGA_FALLIDA') return { key: 'fallida', label: 'Con inconveniente', tone: 'danger' };
  if (d.estado === 'EN_CAMINO') return { key: 'en-reparto', label: 'En reparto', tone: 'secondary' };
  if (!d.repartidorId) return { key: 'por-asignar', label: 'Por asignar', tone: 'warning' };
  return { key: 'asignada', label: 'Asignada', tone: 'secondary' };
}

export const DELIVERY_FILTERS = [
  { value: '', label: 'Todos los estados' },
  { value: 'por-asignar', label: 'Por asignar' },
  { value: 'asignada', label: 'Asignadas' },
  { value: 'en-reparto', label: 'En reparto' },
  { value: 'entregada', label: 'Entregadas' },
  { value: 'fallida', label: 'Con inconveniente' },
  { value: 'cancelada', label: 'Canceladas' },
];

/** The cards: deliveries ordered today (and yesterday, to compare), waiting for a courier, on the way, delivered today, failed. */
export function deliveryKpis(rows: readonly DeliveryRow[], now = new Date()) {
  const today = dayKey(now);
  const yesterday = dayKeyBefore(now, 1);
  const live = rows.filter((d) => d.estado !== 'CANCELADO');
  return {
    today: live.filter((d) => dayKey(d.createdAt) === today).length,
    yesterday: live.filter((d) => dayKey(d.createdAt) === yesterday).length,
    unassigned: rows.filter((d) => !d.repartidorId && !CLOSED.has(d.estado) && d.estado !== 'ENTREGA_FALLIDA').length,
    onTheWay: rows.filter((d) => d.estado === 'EN_CAMINO').length,
    deliveredToday: rows.filter((d) => d.estado === 'ENTREGADO' && d.entregadoAt && dayKey(d.entregadoAt) === today).length,
    failed: rows.filter((d) => d.estado === 'ENTREGA_FALLIDA').length,
  };
}

/** SSD-FUL-001 FUL-V05 — what the live map reads (GET /pedidos/entregas/en-camino). */
export interface LiveDeliveries {
  local: { nombre: string; lat: number; lng: number } | null;
  entregas: Array<{
    id: string;
    numero: number | null;
    repartidor: string | null;
    direccion: string | null;
    salioAt: string | null;
    destino: { lat: number; lng: number } | null;
    posicion: { lat: number; lng: number; at: string } | null;
    /** The likely way left along the streets; null when it could not be planned. */
    trayecto?: StreetRoute | null;
  }>;
}
