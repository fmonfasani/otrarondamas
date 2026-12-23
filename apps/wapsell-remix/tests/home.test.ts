import { describe, expect, it } from 'vitest';
import { bestDiscount, forYou, initials, offersApart, showingHref, showingOf, showingQuery, suggestedStores } from '../app/utils/home';
import type { ExplorerProduct, ExplorerStore } from '../app/utils/explorer';

const store = (slug: string) => ({ slug, nombre: slug }) as ExplorerStore;

describe('Inicio (I01) helpers', () => {
  it('signs the profile with the initials', () => {
    expect(initials('Ana María Pérez')).toBe('AM');
    expect(initials('  ')).toBe('W');
  });
  it('keeps in the link what it shows: everything, a category or the offers, and how far', () => {
    const at = (href: string) => showingOf(new URL(href, 'https://app.test').searchParams);
    for (const showing of [
      { categoria: null, oferta: false, pagina: 1 },
      { categoria: null, oferta: true, pagina: 1 },
      { categoria: 'Pan & Facturas', oferta: false, pagina: 3 },
    ]) {
      expect(at(showingHref(showing))).toEqual(showing);
    }
    expect(showingHref()).toBe('/explorar');
    // One thing at a time, and never more pages than the API brings together.
    expect(at('/explorar?categoria=Bebidas&oferta=1&pagina=999')).toEqual({ categoria: 'Bebidas', oferta: false, pagina: 10 });
    expect(at('/explorar?pagina=-4').pagina).toBe(1);
    expect(at('/explorar?pagina=dos').pagina).toBe(1);
  });
  it('asks for every store mixed, with the ones in the zone first', () => {
    const zona = { id: 'rosario', nombre: 'Rosario, Santa Fe', centro: { lat: -32.94682, lng: -60.63932 }, tiendas: 2 };
    expect(showingQuery({ categoria: 'Bebidas', oferta: false, pagina: 2 }, zona).toString()).toBe(
      'orden=variado&acumular=1&pagina=2&categoria=Bebidas&cerca=-32.95%2C-60.64',
    );
    expect(showingQuery({ categoria: null, oferta: true, pagina: 1 }, null).toString()).toBe('orden=variado&acumular=1&pagina=1&oferta=1');
  });
  it('gives the offers their own row only when there is plenty more below', () => {
    expect(offersApart(6, 7)).toBe(false);
    expect(offersApart(6, 12)).toBe(true);
    expect(offersApart(0, 40)).toBe(false);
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
