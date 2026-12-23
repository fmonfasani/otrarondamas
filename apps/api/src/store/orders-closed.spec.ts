import { ordersClosedReason } from './orders-closed';

const now = new Date('2026-12-23T15:00:00Z');
const business = (extra: object = {}) => ({
  createdAt: new Date('2026-12-01T00:00:00Z'),
  cuitEstado: null,
  cuitExento: false,
  pedidosPausadosHasta: null,
  suspendidaAt: null,
  ...extra,
});

describe('ordersClosedReason', () => {
  it('says nothing while the store takes orders', () => {
    expect(ordersClosedReason(business(), now)).toBeNull();
    expect(
      ordersClosedReason(business({ pedidosPausadosHasta: new Date('2026-12-23T14:59:00Z') }), now),
    ).toBeNull();
  });

  it('says until when the orders are paused, in Argentine time', () => {
    expect(
      ordersClosedReason(business({ pedidosPausadosHasta: new Date('2026-12-23T18:30:00Z') }), now),
    ).toBe('El negocio no está tomando pedidos ahora. Probá de nuevo después de las 15:30.');
  });

  it('says that Wapsell suspended the store before anything else', () => {
    const suspended = business({
      suspendidaAt: new Date('2026-12-22T10:00:00Z'),
      pedidosPausadosHasta: new Date('2026-12-23T18:30:00Z'),
    });
    expect(ordersClosedReason(suspended, now)).toBe(
      'Esta tienda está suspendida y no toma pedidos nuevos.',
    );
  });

  it('sends to the chat a store that never validated its CUIT', () => {
    const old = business({ createdAt: new Date('2026-06-01T00:00:00Z') });
    expect(ordersClosedReason(old, now)).toContain('no está tomando pedidos online por ahora');
    expect(ordersClosedReason({ ...old, cuitEstado: 'VALIDADO' }, now)).toBeNull();
  });
});
