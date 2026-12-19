import { describe, expect, it } from 'vitest';
import { PURCHASE_STATES, purchaseActions, purchaseNumberLabel } from '../app/utils/inventory';

describe('purchase orders (SSD-PROC-001 D-PROC-03, D-PROC-09)', () => {
  it('names an issued order by its number and a draft as a draft', () => {
    expect(purchaseNumberLabel({ numero: 12 })).toBe('OC 12');
    expect(purchaseNumberLabel({ numero: null })).toBe('Borrador');
    expect(purchaseNumberLabel({})).toBe('Borrador');
  });

  it('has a label for every state, the new ones included', () => {
    expect(PURCHASE_STATES.CANCELADA.label).toBe('Cancelada');
    expect(PURCHASE_STATES.CERRADA.label).toBe('Cerrada con faltante');
  });

  it('offers cancel for a draft or an issued order with nothing received, close for a partial one', () => {
    expect(purchaseActions({ estado: 'BORRADOR' })).toEqual({ cancel: true, close: false });
    expect(purchaseActions({ estado: 'EMITIDA', RecepcionCompra: [] })).toEqual({ cancel: true, close: false });
    expect(purchaseActions({ estado: 'EMITIDA', RecepcionCompra: [{ id: 'r1', createdAt: '' }] })).toEqual({ cancel: false, close: false });
    expect(purchaseActions({ estado: 'RECEPCION_PARCIAL' })).toEqual({ cancel: false, close: true });
    for (const estado of ['RECIBIDA', 'CANCELADA', 'CERRADA'] as const) {
      expect(purchaseActions({ estado })).toEqual({ cancel: false, close: false });
    }
  });
});
