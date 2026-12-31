import { describe, expect, it } from 'vitest';
import { afterSignIn } from '../app/routes/_customer.tienda_.$slug_.cuenta';
import { arrivalOf, arrivalText, isActive, minutesUntil, orderToTrack, refundText, trackingHeadline, trackingSteps, trackingStepTimes, type TrackedOrder } from '../app/utils/tracking';

const ORDER_ID = '7d8f2c1e-4b6a-4c3d-9e2f-1a2b3c4d5e6f';
const order = (extra: Partial<TrackedOrder>): TrackedOrder => ({
  id: ORDER_ID,
  numero: 12,
  estado: 'RECIBIDO',
  total: '13100',
  costoEnvio: '3500',
  tipoEntrega: 'ENVIO',
  direccionEntrega: 'Av. Colón 1234',
  indicacionesEntrega: null,
  destino: { lat: -38, lng: -57.5 },
  creadoAt: '2026-11-29T15:00:00.000Z',
  aceptarAntes: '2026-11-29T15:03:00.000Z',
  listoEstimado: null,
  aceptadoAt: null,
  listoAt: null,
  salioAt: null,
  entregadoAt: null,
  reembolsos: [],
  items: [],
  ...extra,
});

// Fase 4 (OR-B4-054) — the customer follows their order.
describe('order tracking', () => {
  it('shows five steps for a delivery and four for a pickup', () => {
    expect(trackingSteps(order({ estado: 'EN_CAMINO' }))).toEqual({
      labels: ['Pagado', 'Aceptado', 'Preparado', 'En camino', 'Entregado'],
      reached: 3,
    });
    expect(trackingSteps(order({ estado: 'LISTO', tipoEntrega: 'RETIRO' }))).toEqual({
      labels: ['Pagado', 'Aceptado', 'Listo para retirar', 'Retirado'],
      reached: 2,
    });
    expect(trackingSteps(order({ estado: 'CANCELADO' })).reached).toBe(-1);
  });

  it('says what happens in each state, in Argentina time', () => {
    const now = Date.parse('2026-11-29T15:10:00.000Z');
    expect(trackingHeadline(order({}), now).detail).toBe(
      'Si no lo acepta antes de las 12:03, se cancela y te devolvemos el dinero.',
    );
    const preparing = trackingHeadline(order({ estado: 'CONFIRMADO', listoEstimado: '2026-11-29T15:22:00.000Z' }), now);
    expect(preparing).toEqual({ title: 'Listo en 12 min', detail: 'Hora estimada 12:22', chip: 'Preparando' });
    expect(trackingHeadline(order({ estado: 'LISTO', tipoEntrega: 'RETIRO' }), now).title).toBe('Listo para retirar');
    expect(trackingHeadline(order({ estado: 'EN_CAMINO', salioAt: '2026-11-29T15:05:00.000Z' }), now).detail).toBe(
      'Salió del local a las 12:05.',
    );
    expect(
      trackingHeadline(order({ estado: 'CANCELADO', reembolsos: [{ estado: 'REALIZADO', monto: '16600' }] }), now).detail,
    ).toBe('Te devolvimos $ 16.600,00 por Mercado Pago.');
    expect(trackingHeadline(order({ estado: 'CANCELADO' }), now).detail).toBe('No se cobró nada.');
  });

  it('counts the minutes left, and stops once the time passed', () => {
    const now = Date.parse('2026-11-29T15:00:00.000Z');
    expect(minutesUntil('2026-11-29T15:11:30.000Z', now)).toBe(12);
    expect(minutesUntil('2026-11-29T14:59:00.000Z', now)).toBeNull();
    expect(minutesUntil(null, now)).toBeNull();
  });

  it('keeps listening only while the order is on its way', () => {
    expect(isActive('EN_CAMINO')).toBe(true);
    expect(isActive('ENTREGADO')).toBe(false);
    expect(isActive('CANCELADO')).toBe(false);
  });

  it('comes back to the tracking page after signing in, only for an order id', () => {
    expect(orderToTrack(`pedido:${ORDER_ID}`)).toBe(ORDER_ID);
    expect(orderToTrack('pedido:https://evil.example')).toBeNull();
    expect(afterSignIn('almacen', `pedido:${ORDER_ID}`)).toBe(`/tienda/almacen/pedido/${ORDER_ID}`);
  });
});

describe('trackingStepTimes (P04-V04)', () => {
  it('shows a time only for the steps already reached, never invented', () => {
    const times = trackingStepTimes(
      order({ estado: 'EN_PREPARACION', creadoAt: '2026-12-10T13:00:00Z', aceptadoAt: '2026-12-10T13:05:00Z', listoAt: null, salioAt: null, entregadoAt: null }),
    );
    expect(times[0]).toBeTruthy();
    expect(times[1]).toBeTruthy();
    expect(times.slice(2).every((t) => t === null)).toBe(true);
  });
});

// SSD-FUL-001 v0.4 — how long the courier takes, always as an estimate.
describe('courier arrival', () => {
  const now = Date.parse('2026-12-30T15:00:00.000Z');
  const home = { lat: -32.95, lng: -60.65 };
  const north = (km: number) => ({ lat: home.lat + km / 111.19, lng: home.lng });

  it('estimates minutes and kilometres over the straight line', () => {
    const arrival = arrivalOf(north(2), home, '2026-12-30T14:59:50.000Z', now);
    expect(arrival).toMatchObject({ minutes: 8, arriving: false, staleMinutes: null });
    expect(arrival?.km).toBeCloseTo(2.6, 1);
    expect(arrivalText(arrival!)).toBe('Llega en unos 8 min');
    expect(trackingHeadline(order({ estado: 'EN_CAMINO' }), now, arrival).title).toBe('Llega en unos 8 min');
  });

  it('measures over the streets when the way is known', () => {
    const arrival = arrivalOf(north(2), home, '2026-12-30T14:59:50.000Z', now, 4);
    expect(arrival).toMatchObject({ km: 4, minutes: 12 });
    expect(arrivalOf(north(2), home, '2026-12-30T14:59:50.000Z', now, null)?.minutes).toBe(8);
  });

  it('says it is arriving within 250 m', () => {
    expect(arrivalText(arrivalOf(north(0.2), home, '2026-12-30T15:00:00.000Z', now)!)).toBe('Está llegando');
  });

  it('promises nothing with an old position', () => {
    const arrival = arrivalOf(north(0.1), home, '2026-12-30T14:52:00.000Z', now);
    expect(arrival).toMatchObject({ minutes: null, arriving: false, staleMinutes: 8 });
    expect(arrivalText(arrival!)).toBe('Última ubicación hace 8 min');
    expect(trackingHeadline(order({ estado: 'EN_CAMINO' }), now, arrival).title).toBe('En camino');
  });

  it('is null without a position or a destination', () => {
    expect(arrivalOf(null, home, null, now)).toBeNull();
    expect(arrivalOf(home, null, null, now)).toBeNull();
  });
});

describe('refundText (OR-B4-055, BR-PAY-040)', () => {
  it('says Mercado Pago gives it back by itself', () => {
    expect(refundText([{ estado: 'PENDIENTE', monto: '1000', medio: 'MERCADOPAGO' }])).toBe('Te estamos devolviendo $ 1.000,00 por Mercado Pago.');
    expect(refundText([{ estado: 'REALIZADO', monto: '1000', medio: 'MERCADOPAGO' }])).toBe('Te devolvimos $ 1.000,00 por Mercado Pago.');
    // An API that does not say the method yet: Mercado Pago, as before.
    expect(refundText([{ estado: 'REALIZADO', monto: '1000' }])).toBe('Te devolvimos $ 1.000,00 por Mercado Pago.');
  });

  it('says the store gives a transfer back by hand, and when it did', () => {
    expect(refundText([{ estado: 'PENDIENTE_MANUAL', monto: '3000', medio: 'transferencia' }])).toBe(
      'El negocio te va a devolver $ 3.000,00 por transferencia, a la cuenta desde la que pagaste.',
    );
    expect(refundText([{ estado: 'REALIZADO', monto: '3000', medio: 'transferencia' }])).toBe('Te devolvimos $ 3.000,00 por transferencia.');
  });

  it('asks to write to the store when Mercado Pago could not', () => {
    expect(refundText([{ estado: 'FALLIDO', monto: '1000', medio: 'MERCADOPAGO' }])).toBe('No pudimos devolverte $ 1.000,00 solos: escribile al negocio.');
  });
});
