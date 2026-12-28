import { describe, expect, it } from 'vitest';
import { buyerHome, workDestination } from '~/utils/entrada';

// SSD-IAM-003 PR 3 — after the work key, always the team's side (never a customer place).
describe('after the work key', () => {
  it('goes to the panel', () => {
    expect(workDestination(null)).toBe('/panel');
  });

  it('never opens a customer place: the person enters Wapsell with its own sign-in', () => {
    expect(workDestination('/tienda/almacen-lucia/chat')).toBe('/panel');
    expect(workDestination('/cuenta')).toBe('/panel');
    expect(workDestination('/carrito')).toBe('/panel');
  });

  it('goes to what was asked inside the site, never elsewhere', () => {
    expect(workDestination('/panel/pedidos')).toBe('/panel/pedidos');
    expect(workDestination('//evil.example')).toBe('/panel');
    expect(workDestination('https://evil.example')).toBe('/panel');
  });
});

describe('a customer home', () => {
  it('only the stores or the account', () => {
    expect(buyerHome('/tienda/x')).toBe('/tienda/x');
    expect(buyerHome('/explorar?rubro=Almac%C3%A9n')).toBe('/explorar?rubro=Almac%C3%A9n');
    expect(buyerHome('/panel')).toBe('/explorar');
    expect(buyerHome(null)).toBe('/explorar');
    // Step 3b: back to the search or the favorites after signing in to tap a heart.
    expect(buyerHome('/buscar?q=yerba')).toBe('/buscar?q=yerba');
    expect(buyerHome('/favoritos')).toBe('/favoritos');
    expect(buyerHome('/mapa?rubro=Kiosco')).toBe('/mapa?rubro=Kiosco');
    expect(buyerHome('/buscarX')).toBe('/explorar');
  });
});

describe('buyerHome — every App Cliente place (P04 fix)', () => {
  it('brings the buyer back to the inbox, purchases, cart and the other customer pages', () => {
    for (const path of ['/chats', '/compras?ver=recientes', '/carrito', '/tiendas?rubro=Kioscos', '/ofertas', '/para-vos', '/zona?volver=%2Fexplorar', '/reportar?tienda=demo']) {
      expect(buyerHome(path)).toBe(path);
    }
  });
  it('still refuses the panel and lookalike paths', () => {
    expect(buyerHome('/panel')).toBe('/explorar');
    expect(buyerHome('/chatsx')).toBe('/explorar');
  });
});
