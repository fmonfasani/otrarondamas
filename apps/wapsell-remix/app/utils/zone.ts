import type { LatLng } from '~/utils/map';

/**
 * Inicio I06 — the buyer's zone, chosen by hand (Owner, 2026-12-10: «Elegir la zona»). The list
 * comes from where the stores are: one zone per city, its center being the middle of that city's
 * stores. It is saved only on this phone; nothing is sent to Wapsell and no GPS is used.
 */
export type Zone = { id: string; nombre: string; centro: LatLng; tiendas: number };

const KEY = 'wapsell.zona';

export function zonesOf(
  stores: Array<{ ciudad: string | null; provincia: string | null; ubicacion?: (LatLng & { zona?: boolean }) | null }>,
): Zone[] {
  const groups = new Map<string, { nombre: string; lat: number; lng: number; n: number }>();
  for (const s of stores) {
    if (!s.ubicacion || !s.ciudad?.trim()) continue;
    const nombre = [s.ciudad.trim(), s.provincia?.trim()].filter(Boolean).join(', ');
    const id = nombre.toLowerCase();
    const g = groups.get(id) ?? { nombre, lat: 0, lng: 0, n: 0 };
    g.lat += s.ubicacion.lat;
    g.lng += s.ubicacion.lng;
    g.n += 1;
    groups.set(id, g);
  }
  return [...groups.entries()]
    .map(([id, g]) => ({ id, nombre: g.nombre, centro: { lat: g.lat / g.n, lng: g.lng / g.n }, tiendas: g.n }))
    .sort((a, b) => b.tiendas - a.tiendas || a.nombre.localeCompare(b.nombre, 'es'));
}

export function readZone(): Zone | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const z = JSON.parse(raw) as Zone;
    return typeof z?.centro?.lat === 'number' && typeof z?.centro?.lng === 'number' && typeof z.nombre === 'string' ? z : null;
  } catch {
    return null;
  }
}

export function saveZone(zone: Zone | null): void {
  try {
    if (zone) window.localStorage.setItem(KEY, JSON.stringify(zone));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Private mode or blocked storage: the zone just is not remembered.
  }
}

/** Only an internal path is accepted as the place to go back to. */
export const safeBack = (value: string | null) => (value && value.startsWith('/') && !value.startsWith('//') ? value : '/explorar');
