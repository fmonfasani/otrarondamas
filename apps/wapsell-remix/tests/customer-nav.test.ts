import { describe, expect, it } from 'vitest';
import { CUSTOMER_TABS, customerTabOf } from '~/components/customer/CustomerNav';

// App Cliente — the five root destinations of Wapsell_Cliente_02_Pantallas_UX_UI.
describe('customer navigation', () => {
  it('has the agreed five destinations, in order', () => {
    expect(CUSTOMER_TABS.map((t) => t.label)).toEqual(['Inicio', 'Compras', 'Carrito', 'Tiendas', 'Mi perfil']);
    expect(CUSTOMER_TABS.map((t) => t.to)).toEqual(['/explorar', '/compras', '/carrito', '/tiendas', '/cuenta']);
  });

  it('marks the destination each screen belongs to', () => {
    expect(customerTabOf('/explorar')).toBe('inicio');
    expect(customerTabOf('/buscar')).toBe('inicio');
    expect(customerTabOf('/compras')).toBe('compras');
    expect(customerTabOf('/tienda/kiosco/pedido/abc')).toBe('compras');
    expect(customerTabOf('/carrito')).toBe('carrito');
    expect(customerTabOf('/tiendas')).toBe('tiendas');
    expect(customerTabOf('/tienda/kiosco')).toBe('tiendas');
    expect(customerTabOf('/tienda/kiosco/producto/1')).toBe('tiendas');
    expect(customerTabOf('/mapa')).toBe('tiendas');
    expect(customerTabOf('/cuenta')).toBe('perfil');
    expect(customerTabOf('/favoritos/')).toBe('perfil');
  });

  it('steps aside in chat, checkout and payment', () => {
    expect(customerTabOf('/tienda/kiosco/chat')).toBeNull();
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
