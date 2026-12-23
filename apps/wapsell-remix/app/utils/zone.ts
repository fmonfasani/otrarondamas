import type { LatLng } from '~/utils/map';

/**
 * Inicio I06 — the buyer's zone, chosen by hand (Owner, 2026-12-10: «Elegir la zona»). The list
 * comes from where the stores are: one zone per city, its center being the middle of that city's
 * stores. No GPS is used. It is saved only on this phone, in a cookie: that way Inicio already
 * comes with the products nearby first (OR-B4-062), and Wapsell keeps no record of it.
 */
export type Zone = { id: string; nombre: string; centro: LatLng; tiendas: number };

const YEAR = 60 * 60 * 24 * 365;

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

/** The zone among the cookies: the request's on the server, the page's in the browser. */
export function zoneOf(cookies: string | null | undefined): Zone | null {
  try {
    const raw = /(?:^|;\s*)wapsell_zona=([^;]+)/.exec(cookies ?? '')?.[1];
    const z = raw ? (JSON.parse(decodeURIComponent(raw)) as Zone) : null;
    return z && typeof z.nombre === 'string' && Math.abs(z.centro.lat) <= 90 && Math.abs(z.centro.lng) <= 180 ? z : null;
  } catch {
    return null;
  }
}

/** A preference, not a credential. Null forgets it. */
export const zoneCookie = (zone: Zone | null) =>
  `wapsell_zona=${zone ? encodeURIComponent(JSON.stringify(zone)) : ''}; Path=/; Max-Age=${zone ? YEAR : 0}; SameSite=Lax; Secure`;

export const readZone = () => zoneOf(document.cookie);

export function saveZone(zone: Zone | null): void {
  document.cookie = zoneCookie(zone);
}

/** Only an internal path is accepted as the place to go back to. */
export const safeBack = (value: string | null) => (value && value.startsWith('/') && !value.startsWith('//') ? value : '/explorar');
