import { describe, expect, it } from 'vitest';
import { firstName, initials, offersBanner, rubroIcon, suggestedStores } from '../app/utils/home';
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
