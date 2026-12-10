import { describe, expect, it } from 'vitest';
import { CUSTOMER_TABS, customerTabOf } from '~/components/customer/CustomerNav';

// App Cliente — root destinations (Owner, 2026-12-09): Inicio · Compras · Chat · Tiendas · Ofertas.
describe('customer navigation', () => {
  it('has the five destinations of the Owner, with Chat in the middle', () => {
    expect(CUSTOMER_TABS.map((t) => t.label)).toEqual(['Inicio', 'Compras', 'Chat', 'Tiendas', 'Ofertas']);
    expect(CUSTOMER_TABS.map((t) => t.to)).toEqual(['/explorar', '/compras', '/chats', '/tiendas', '/ofertas']);
  });

  it('marks the destination each screen belongs to', () => {
    expect(customerTabOf('/explorar')).toBe('inicio');
    expect(customerTabOf('/buscar')).toBe('inicio');
    expect(customerTabOf('/compras')).toBe('compras');
    expect(customerTabOf('/tienda/kiosco/pedido/abc')).toBe('compras');
    expect(customerTabOf('/chats')).toBe('chat');
    expect(customerTabOf('/ofertas')).toBe('ofertas');
    expect(customerTabOf('/tiendas')).toBe('tiendas');
    expect(customerTabOf('/tienda/kiosco')).toBe('tiendas');
    expect(customerTabOf('/tienda/kiosco/producto/1')).toBe('tiendas');
    expect(customerTabOf('/mapa')).toBe('tiendas');
    // Mi perfil, with the Carrito and Favoritos, lives inside Inicio.
    expect(customerTabOf('/cuenta')).toBe('inicio');
    expect(customerTabOf('/carrito')).toBe('inicio');
    expect(customerTabOf('/favoritos/')).toBe('inicio');
    expect(customerTabOf('/cuentas-raras')).toBeNull();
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
