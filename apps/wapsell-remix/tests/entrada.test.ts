import { describe, expect, it } from 'vitest';
import { buyerHome, workDestination } from '~/utils/entrada';

// Login por rol — where each person goes after signing in with the work key.
describe('after the work key', () => {
  it('asks «¿Cómo querés entrar?» the first time', () => {
    expect(workDestination(null, null)).toBe('/entrar');
  });

  it('goes where the last choice was', () => {
    expect(workDestination(null, 'a=1; wapsell_entrada=negocio')).toBe('/panel');
    expect(workDestination(null, 'wapsell_entrada=cliente')).toBe('/entrar?como=cliente');
  });

  it('enters as a customer when the person was going to a store', () => {
    expect(workDestination('/tienda/almacen-lucia/chat', 'wapsell_entrada=negocio')).toBe(
      '/entrar?como=cliente&volver=%2Ftienda%2Falmacen-lucia%2Fchat',
    );
    expect(workDestination('/cuenta', null)).toBe('/entrar?como=cliente&volver=%2Fcuenta');
  });

  it('goes to what was asked inside the site, never elsewhere', () => {
    expect(workDestination('/panel/pedidos', null)).toBe('/panel/pedidos');
    expect(workDestination('//evil.example', null)).toBe('/entrar');
    expect(workDestination('https://evil.example', null)).toBe('/entrar');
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
