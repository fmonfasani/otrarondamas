import { describe, expect, it } from 'vitest';
import { deliveryKpis, deliveryState, type DeliveryRow } from '../app/utils/deliveries-panel';

const now = new Date('2026-12-01T18:00:00Z'); // 15:00 in Argentina
const row = (over: Partial<DeliveryRow>): DeliveryRow => ({
  id: Math.random().toString(36),
  numero: 1,
  estado: 'LISTO',
  createdAt: '2026-12-01T15:00:00Z',
  direccion: 'Av. Santa Fe 2567',
  km: 2,
  cliente: 'Ana',
  repartidorId: null,
  repartidor: null,
  salioAt: null,
  entregadoAt: null,
  ...over,
});

describe('Entregas states', () => {
  it('names each delivery the way the screen shows it', () => {
    expect(deliveryState(row({})).label).toBe('Por asignar');
    expect(deliveryState(row({ repartidorId: 'u1' })).label).toBe('Asignada');
    expect(deliveryState(row({ estado: 'EN_CAMINO', repartidorId: 'u1' })).label).toBe('En reparto');
    expect(deliveryState(row({ estado: 'ENTREGADO', repartidorId: 'u1' })).label).toBe('Entregada');
    expect(deliveryState(row({ estado: 'ENTREGA_FALLIDA', repartidorId: 'u1' })).label).toBe('Con inconveniente');
    expect(deliveryState(row({ estado: 'CANCELADO' })).label).toBe('Cancelada');
  });
});

describe('Entregas cards', () => {
  it('counts today, unassigned, on the way, delivered today and failed', () => {
    const k = deliveryKpis(
      [
        row({}),
        row({ estado: 'EN_CAMINO', repartidorId: 'u1' }),
        row({ estado: 'ENTREGADO', repartidorId: 'u1', entregadoAt: '2026-12-01T16:00:00Z' }),
        row({ estado: 'ENTREGADO', repartidorId: 'u1', createdAt: '2026-11-30T15:00:00Z', entregadoAt: '2026-11-30T16:00:00Z' }),
        row({ estado: 'ENTREGA_FALLIDA', repartidorId: 'u1' }),
        row({ estado: 'CANCELADO' }),
      ],
      now,
    );
    expect(k).toEqual({ today: 4, yesterday: 1, unassigned: 1, onTheWay: 1, deliveredToday: 1, failed: 1 });
  });
});
