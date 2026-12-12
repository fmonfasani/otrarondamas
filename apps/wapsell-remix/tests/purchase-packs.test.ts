import { describe, expect, it } from 'vitest';
import { packCost, packOf, packQuantityLabel, pendingInPacks, receiptItemsFrom, type PurchaseItem } from '~/utils/inventory';

const box: PurchaseItem = {
  id: 'i1',
  productoId: 'p1',
  cantidadPedida: '48',
  cantidadRecibida: '24',
  costoUnitario: '41.6667',
  presentacionId: 'pr1',
  factor: '24',
  Presentacion: { nombre: 'Caja x24' },
};
const unit: PurchaseItem = { id: 'i2', productoId: 'p2', cantidadPedida: '10', cantidadRecibida: '0', costoUnitario: '5' };

const formOf = (rows: Array<[string, string]>) => {
  const f = new FormData();
  rows.forEach(([k, v]) => f.append(k, v));
  return f;
};

describe('F1c — recepción de compras en cajas', () => {
  it('tells quantities and cost in the box the line was bought in', () => {
    expect(packOf(box)).toEqual({ nombre: 'Caja x24', factor: 24 });
    expect(packQuantityLabel(48, box)).toBe('2 Caja x24 (48 u.)');
    expect(pendingInPacks(box)).toBe(1);
    expect(packCost(box)).toBe(1000);
    // By unit, nothing changes.
    expect(packOf(unit)).toBeNull();
    expect(packQuantityLabel(10, unit)).toBe('10');
    expect(packCost(unit)).toBe(5);
  });

  it('sends base units: boxes × factor, snapping to what was pending', () => {
    const parsed = receiptItemsFrom(
      formOf([
        ['compraItemId', 'i1'], ['factor', '24'], ['pendiente', '24'], ['controlaVencimiento', '0'], ['recibido', '1'], ['lote', ''], ['vencimiento', ''],
        ['compraItemId', 'i3'], ['factor', '24'], ['pendiente', '5'], ['controlaVencimiento', '0'], ['recibido', '0.2083'], ['lote', ''], ['vencimiento', ''],
        ['compraItemId', 'i2'], ['factor', '1'], ['pendiente', '10'], ['controlaVencimiento', '0'], ['recibido', '3'], ['lote', ''], ['vencimiento', ''],
      ]),
    );
    expect(parsed).toEqual({
      ok: true,
      items: [
        { compraItemId: 'i1', cantidadRecibida: 24 },
        { compraItemId: 'i3', cantidadRecibida: 5 },
        { compraItemId: 'i2', cantidadRecibida: 3 },
      ],
    });
  });
});
