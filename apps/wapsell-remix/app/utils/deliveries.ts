import { formatMoney } from './format';
import type { StreetRoute } from './map';
/**
 * Fase 5 (OR-B4-054) — the courier's screen and the store's couriers. Pure helpers; the API checks
 * every step again (only the courier given the order reaches it).
 */

export interface CourierJob {
  id: string;
  numero: number | null;
  estado: 'ASIGNADO' | 'EN_CAMINO' | string;
  cliente: string | null;
  telefono: string | null;
  direccion: string | null;
  indicaciones: string | null;
  destino: { lat: number; lng: number } | null;
  /** The likely way left along the streets; null when it could not be planned. */
  trayecto?: StreetRoute | null;
  costoEnvio: string;
  intentosRestantes: number;
  items: Array<{ producto: string; cantidad: number }>;
}

export interface CourierDay {
  negocio: string;
  aCobrar: { envios: number; monto: string };
  entregas: CourierJob[];
}

export interface Courier {
  id: string;
  nombre: string;
  rol: string;
  llevando: number;
}

export interface CourierOwed {
  repartidorId: string;
  nombre: string;
  envios: number;
  monto: string;
}

/** The delivery the courier works on now: one on its way first, else the oldest given. */
export function currentJob(jobs: readonly CourierJob[]): CourierJob | null {
  return jobs.find((job) => job.estado === 'EN_CAMINO') ?? jobs[0] ?? null;
}

/** Open the destination in the courier's navigation app (their phone opens it). */
export function navigationLinks(to: { lat: number; lng: number }) {
  const at = `${to.lat},${to.lng}`;
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(at)}`,
    waze: `https://waze.com/ul?ll=${encodeURIComponent(at)}&navigate=yes`,
  };
}

/** A position worth sending: on Earth, and not the same spot as the last one sent. */
export function validPosition(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  const a = Number(lat);
  const b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  return { lat: a, lng: b };
}

/** The four numbers the customer tells the courier. */
export const isDeliveryCode = (value: string) => /^\d{4}$/.test(value.trim());

/** «Martín · disponible» / «Martín · lleva 2». */
export function courierLabel(courier: Courier): string {
  const state = courier.llevando > 0 ? `lleva ${courier.llevando}` : 'disponible';
  return `${courier.nombre} · ${state}`;
}

/** The steps a store may still take on a delivery from the panel (the rest are the courier's). */
export const COURIER_ONLY_STATES = new Set(['EN_CAMINO', 'ENTREGADO', 'ENTREGA_FALLIDA']);

/** What the API answers when the store pays a courier. */
export type CourierPaid = { envios: number; monto: string; deCaja: boolean };

/** D-FUL-04 — says whether the cash left the register, so the count never surprises. */
export function courierPaidMessage(paid: CourierPaid, cash: boolean): string {
  const base = `Pagado: ${formatMoney(paid.monto)} de ${paid.envios === 1 ? '1 envío' : `${paid.envios} envíos`}.`;
  if (paid.deCaja) return `${base} La plata salió de la caja.`;
  return cash ? `${base} No había un turno de caja abierto: quedó anotado el pago, sin tocar la caja.` : base;
}
