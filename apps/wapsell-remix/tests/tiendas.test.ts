import { describe, expect, it } from 'vitest';
import { favouriteStores, nearStores, ratingLabel, storeSample } from '~/utils/tiendas';
import { rubroIcon } from '~/components/tiendas/TiendasParts';
import type { ExplorerStore } from '~/utils/explorer';

const store = (slug: string, rubro: string | null, ubicacion: { lat: number; lng: number } | null): ExplorerStore => ({
  nombre: slug, slug, rubro, ciudad: null, provincia: null, descripcion: null, abiertoAhora: null, portada: null, ofertas: 0,
  ubicacion: ubicacion ? { ...ubicacion, zona: false } : null,
});

// P02 — Descubrimiento de tiendas.
describe('P02 helpers', () => {
  it('orders stores by distance and never hides the ones without a pin', () => {
    const me = { lat: -34.6, lng: -58.4 };
    const list = nearStores([store('lejos', null, { lat: -34.7, lng: -58.5 }), store('sin-pin', null, null), store('cerca', null, { lat: -34.601, lng: -58.401 })], me);
    expect(list.map((s) => s.slug)).toEqual(['cerca', 'lejos', 'sin-pin']);
    expect(list[2].km).toBeNull();
  });

  it('keeps the explorer order and no distance without a location', () => {
    const list = nearStores([store('a', null, { lat: -34, lng: -58 }), store('b', null, null)], null);
    expect(list.map((s) => [s.slug, s.km])).toEqual([['a', null], ['b', null]]);
  });

  it('derives favourite stores from favourite products', () => {
    const stores = [store('a', null, null), store('b', null, null)];
    expect(favouriteStores(stores, [{ tienda: { slug: 'b' } }]).map((s) => s.slug)).toEqual(['b']);
  });

  it('D06: the sample is marked, stable per store and plausible', () => {
    const s = storeSample('panaderia-norte');
    expect(s.muestra).toBe(true);
    expect(storeSample('panaderia-norte')).toEqual(s);
    expect(s.rating).toBeGreaterThanOrEqual(4);
    expect(s.rating).toBeLessThanOrEqual(4.9);
    expect(s.etaMax).toBe(s.etaMin + 10);
    expect(ratingLabel(4.5)).toBe('4,5');
  });

  it('gives each rubro an icon, a shop when none fits', () => {
    expect(rubroIcon('Panaderías')).not.toBe(rubroIcon('Farmacia'));
    expect(rubroIcon('Algo raro')).toBe(rubroIcon('Kiosco'));
  });
});
