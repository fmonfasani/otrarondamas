import { describe, expect, it } from 'vitest';
import { navItems } from '../app/components/panel/AppShell';
import { courierLabel, courierPaidMessage, currentJob, isDeliveryCode, navigationLinks, validPosition, type CourierJob } from '../app/utils/deliveries';
import { trackingHeadline, type TrackedOrder } from '../app/utils/tracking';

const job = (id: string, estado: string): CourierJob => ({
  id,
  numero: 1,
  estado,
  cliente: 'Ana',
  telefono: null,
  direccion: 'Av. Pellegrini 1234',
  indicaciones: null,
  destino: { lat: -32.94, lng: -60.64 },
  costoEnvio: '4000',
  intentosRestantes: 5,
  items: [],
});

// Fase 5 (OR-B4-054) — couriers.
describe('courier screen', () => {
  it('works first on the delivery already on its way', () => {
    expect(currentJob([job('a', 'ASIGNADO'), job('b', 'EN_CAMINO')])?.id).toBe('b');
    expect(currentJob([job('a', 'ASIGNADO'), job('c', 'ASIGNADO')])?.id).toBe('a');
    expect(currentJob([])).toBeNull();
  });

  it('opens the destination in Google Maps or Waze', () => {
    expect(navigationLinks({ lat: -32.94, lng: -60.64 })).toEqual({
      google: 'https://www.google.com/maps/dir/?api=1&destination=-32.94%2C-60.64',
      waze: 'https://waze.com/ul?ll=-32.94%2C-60.64&navigate=yes',
    });
  });

  it('sends only real positions, and takes only a four-number code', () => {
    expect(validPosition('-32.9', '-60.6')).toEqual({ lat: -32.9, lng: -60.6 });
    expect(validPosition('100', '0')).toBeNull();
    expect(validPosition('x', '0')).toBeNull();
    expect(isDeliveryCode(' 0427 ')).toBe(true);
    expect(isDeliveryCode('427')).toBe(false);
    expect(isDeliveryCode('04a7')).toBe(false);
  });

  it('says who is free to carry an order', () => {
    expect(courierLabel({ id: '1', nombre: 'Martín', rol: 'REPARTIDOR', llevando: 0 })).toBe('Martín · disponible');
    expect(courierLabel({ id: '1', nombre: 'Martín', rol: 'REPARTIDOR', llevando: 2 })).toBe('Martín · lleva 2');
  });

  it('gives a courier only «Mis entregas» in the menu', () => {
    expect(navItems('es', 'REPARTIDOR').map((item) => item.label)).toEqual(['Mis entregas']);
    expect(navItems('es', 'OWNER').some((item) => item.label === 'Mis entregas')).toBe(false);
  });

  it('tells the customer who brings it', () => {
    const order = {
      estado: 'EN_CAMINO',
      tipoEntrega: 'ENVIO',
      salioAt: '2026-11-29T15:05:00.000Z',
      repartidor: 'Martín',
      reembolsos: [],
    } as unknown as TrackedOrder;
    expect(trackingHeadline(order, Date.now()).detail).toBe('Martín lo lleva: salió del local a las 12:05.');
    expect(trackingHeadline({ ...order, estado: 'ASIGNADO' }, Date.now()).detail).toBe('Martín lo va a buscar al local.');
    expect(trackingHeadline({ ...order, repartidor: null }, Date.now()).detail).toBe('Salió del local a las 12:05.');
  });
});

// D-FUL-04 — the answer says whether the cash left the register.
describe('courier payment message', () => {
  const paid = { envios: 1, monto: '3500.00', deCaja: true };

  it('says the cash left the register', () => {
    expect(courierPaidMessage(paid, true)).toContain('de 1 envío. La plata salió de la caja.');
  });

  it('says it did not when no shift was open', () => {
    expect(courierPaidMessage({ ...paid, envios: 3, deCaja: false }, true)).toMatch(/de 3 envíos\. No había un turno de caja abierto/);
  });

  it('says nothing of the register when it was paid another way', () => {
    expect(courierPaidMessage({ ...paid, deCaja: false }, false)).not.toContain('caja');
  });
});
