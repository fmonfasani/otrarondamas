import { describe, expect, it } from 'vitest';
import { safeBack, zonesOf } from '../app/utils/zone';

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
  it('only goes back to an internal path', () => {
    expect(safeBack('/tiendas')).toBe('/tiendas');
    expect(safeBack('//evil.com')).toBe('/explorar');
    expect(safeBack('https://x')).toBe('/explorar');
    expect(safeBack(null)).toBe('/explorar');
  });
});
