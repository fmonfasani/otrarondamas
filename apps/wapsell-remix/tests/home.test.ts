import { describe, expect, it } from 'vitest';
import { bestDiscount, forYou, firstName, initials, offersBanner, rubroIcon, suggestedStores } from '../app/utils/home';
import type { ExplorerProduct, ExplorerStore } from '../app/utils/explorer';

const store = (slug: string) => ({ slug, nombre: slug }) as ExplorerStore;
const offer = (slug: string) => ({ tienda: { slug, nombre: slug } }) as ExplorerProduct;

describe('Inicio (I01) helpers', () => {
  it('picks an icon family from the rubro words, store by default', () => {
    expect(rubroIcon('Supermercado')).toBe('super');
    expect(rubroIcon('Panadería')).toBe('panaderia');
    expect(rubroIcon('Ferretería')).toBe('tienda');
  });
  it('greets by the first name only and never invents one', () => {
    expect(firstName('Ana María Pérez')).toBe('Ana');
    expect(firstName(null)).toBeNull();
    expect(firstName('  ')).toBeNull();
    expect(initials('Ana Pérez')).toBe('AP');
  });
  it('builds the banner only from real offers', () => {
    expect(offersBanner([])).toBeNull();
    expect(offersBanner([offer('a'), offer('a'), offer('b')])?.detail).toBe('3 productos con descuento en 2 negocios');
  });
  it('suggests most-ordered stores first, without repeats', () => {
    expect(suggestedStores([store('b')], [store('a'), store('b'), store('c')], 3).map((s) => s.slug)).toEqual(['b', 'a', 'c']);
  });
});

describe('forYou (I02)', () => {
  const p = (id: string, slug: string) => ({ productoId: id, tienda: { slug, nombre: slug } }) as ExplorerProduct;
  const explorer = {
    negocios: [store('a'), store('b')],
    carruseles: { masVendidos: [p('1', 'a'), p('2', 'b')], ofertas: [p('2', 'b'), p('3', 'b')], masPedidos: [store('a')] },
  };
  it('is general and says so without favorites', () => {
    const r = forYou(explorer, []);
    expect(r.personal).toBe(false);
    expect(r.reason).toBe('Lo más elegido en Wapsell');
    expect(r.products.map((x) => x.productoId)).toEqual(['1', '2', '3']);
    expect(r.stores.map((s) => s.slug)).toEqual(['a', 'b']);
  });
  it('puts the stores the customer saved from first and skips what is already saved', () => {
    const r = forYou(explorer, [{ productoId: '3', tienda: { slug: 'b' } }]);
    expect(r.personal).toBe(true);
    expect(r.products.map((x) => x.productoId)).toEqual(['2', '1']);
    expect(r.stores[0].slug).toBe('b');
  });
});

describe('bestDiscount (I04)', () => {
  it('uses the real best percentage and none when there is none', () => {
    expect(bestDiscount([{ descuentoPorcentaje: 15 }, { descuentoPorcentaje: 20.4 }, {}])).toBe(20);
    expect(bestDiscount([{}, { descuentoPorcentaje: null }])).toBeNull();
    expect(bestDiscount([])).toBeNull();
  });
});
