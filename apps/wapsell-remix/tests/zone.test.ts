import { describe, expect, it } from 'vitest';
import { safeBack, zoneCookie, zoneOf, zonesOf } from '../app/utils/zone';

describe('zonesOf (I06 manual zone)', () => {
  it('groups stores by city, centers each zone on its stores, most stores first', () => {
    const z = zonesOf([
      { ciudad: 'Río Cuarto', provincia: 'Córdoba', ubicacion: { lat: -33, lng: -64 } },
      { ciudad: 'Río Cuarto', provincia: 'Córdoba', ubicacion: { lat: -33.2, lng: -64.2 } },
      { ciudad: 'CABA', provincia: null, ubicacion: { lat: -34.6, lng: -58.4 } },
      { ciudad: 'Sin mapa', provincia: null, ubicacion: null },
      { ciudad: null, provincia: null, ubicacion: { lat: 0, lng: 0 } },
    ]);
    expect(z.map((x) => x.nombre)).toEqual(['Río Cuarto, Córdoba', 'CABA']);
    expect(z[0].centro.lat).toBeCloseTo(-33.1);
    expect(z[0].tiendas).toBe(2);
  });
  it('is kept in a cookie that both the browser and the server read', () => {
    const [zona] = zonesOf([{ ciudad: 'Río Cuarto', provincia: 'Córdoba', ubicacion: { lat: -33.12, lng: -64.35 } }]);
    const kept = zoneCookie(zona);
    expect(kept).toContain('SameSite=Lax; Secure');
    expect(zoneOf(`a=1; ${kept.split(';')[0]}; b=2`)).toEqual(zona);
    expect(zoneCookie(null)).toBe('wapsell_zona=; Path=/; Max-Age=0; SameSite=Lax; Secure');
  });
  it('ignores a cookie that is not a zone', () => {
    const cookie = (value: unknown) => `wapsell_zona=${encodeURIComponent(JSON.stringify(value))}`;
    for (const bad of [null, '', 'a=1', 'wapsell_zona=', 'wapsell_zona=%', cookie('Rosario'), cookie({ nombre: 'x' }), cookie({ nombre: 'x', centro: { lat: 'a', lng: 1 } }), cookie({ nombre: 'x', centro: { lat: 99, lng: 1 } })]) {
      expect(zoneOf(bad)).toBeNull();
    }
  });
  it('only goes back to an internal path', () => {
    expect(safeBack('/tiendas')).toBe('/tiendas');
    expect(safeBack('//evil.com')).toBe('/explorar');
    expect(safeBack('https://x')).toBe('/explorar');
    expect(safeBack(null)).toBe('/explorar');
  });
});
