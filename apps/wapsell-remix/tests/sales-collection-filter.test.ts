import { describe, expect, it } from 'vitest';
import { byCollectionState, COLLECTION_OPTIONS } from '../app/utils/sales';

const sales = [
  { id: 'a', estadoCobro: 'COBRADA' },
  { id: 'b', estadoCobro: 'PENDIENTE' },
  { id: 'c', estadoCobro: 'PARCIAL' },
  { id: 'd', estadoCobro: 'COBRADA' },
];

describe('Ventas de hoy: filter by collection state', () => {
  it('keeps every sale with no state or an unknown one', () => {
    expect(byCollectionState(sales, '').map((s) => s.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(byCollectionState(sales, 'OTRO').map((s) => s.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keeps only the sales in the chosen state, in their order', () => {
    expect(byCollectionState(sales, 'COBRADA').map((s) => s.id)).toEqual(['a', 'd']);
    expect(byCollectionState(sales, 'PENDIENTE').map((s) => s.id)).toEqual(['b']);
  });

  it('offers «all» first and the same three states as Historial', () => {
    expect(COLLECTION_OPTIONS.map((o) => o.value)).toEqual(['', 'PENDIENTE', 'PARCIAL', 'COBRADA']);
  });
});
