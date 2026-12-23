import { describe, expect, it } from 'vitest';
import { CREATOR_TABS, CUSTOMER_TABS, creatorTabOf, customerTabOf } from '~/components/customer/CustomerNav';

// App Cliente — decision D01 (Pantallas_UX_UI v2, Owner 2026-12-10): Inicio · Compras · Tiendas · Chat · Carrito.
describe('customer navigation', () => {
  it('has the five destinations of decision D01, in order', () => {
    expect(CUSTOMER_TABS.map((t) => t.label)).toEqual(['Inicio', 'Compras', 'Tiendas', 'Chat', 'Carrito']);
    expect(CUSTOMER_TABS.map((t) => t.to)).toEqual(['/explorar', '/compras', '/tiendas', '/chats', '/carrito']);
  });

  it('marks the destination each screen belongs to', () => {
    expect(customerTabOf('/explorar')).toBe('inicio');
    expect(customerTabOf('/para-vos')).toBe('inicio');
    expect(customerTabOf('/buscar')).toBe('tiendas');
    expect(customerTabOf('/compras')).toBe('compras');
    expect(customerTabOf('/tienda/kiosco/pedido/abc')).toBe('compras');
    expect(customerTabOf('/chats')).toBe('chat');
    expect(customerTabOf('/ofertas')).toBe('tiendas');
    expect(customerTabOf('/carrito')).toBe('carrito');
    expect(customerTabOf('/tiendas')).toBe('tiendas');
    expect(customerTabOf('/tienda/kiosco')).toBe('tiendas');
    expect(customerTabOf('/tienda/kiosco/producto/1')).toBe('tiendas');
    expect(customerTabOf('/mapa')).toBe('tiendas');
    // Mi perfil (D07, from the header) and Favoritos belong to Inicio.
    expect(customerTabOf('/cuenta')).toBe('inicio');
    expect(customerTabOf('/favoritos/')).toBe('inicio');
    expect(customerTabOf('/cuentas-raras')).toBeNull();
  });

  it('keeps the bar with Chat marked inside a store chat (P04 mockups)', () => {
    expect(customerTabOf('/tienda/kiosco/chat')).toBe('chat');
  });

  it('steps aside in checkout and payment', () => {
    expect(customerTabOf('/tienda/kiosco/chat/avisos')).toBeNull();
    expect(customerTabOf('/tienda/kiosco/envio')).toBeNull();
    expect(customerTabOf('/tienda/kiosco/pagar/123')).toBeNull();
  });

  it('never shows on the business panel or the platform', () => {
    expect(customerTabOf('/panel')).toBeNull();
    expect(customerTabOf('/es/platform-admin')).toBeNull();
    expect(customerTabOf('/')).toBeNull();
  });
});

describe('creator navigation («Modo creador»)', () => {
  it('marks each screen of the creator space', () => {
    expect(CREATOR_TABS.map((t) => t.label)).toEqual(['Mi perfil', 'Vidriera', 'Chats', 'Comprar']);
    expect(creatorTabOf('/cuenta/red')).toBe('perfil');
    expect(creatorTabOf('/cuenta/red/vidriera')).toBe('vidriera');
    expect(creatorTabOf('/cuenta/red/chats/abc')).toBe('chats');
  });

  it('leaves the rest of the account to the customer bar', () => {
    expect(creatorTabOf('/cuenta')).toBeNull();
    expect(creatorTabOf('/cuenta/redes')).toBeNull();
    expect(creatorTabOf('/explorar')).toBeNull();
  });
});
