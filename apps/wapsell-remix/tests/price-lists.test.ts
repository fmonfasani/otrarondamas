import { describe, expect, it } from 'vitest';
import { appliedMessage, columnLetter, columnMapFrom, columnsProblem, reviewGroups, rowChange, type PriceListRow } from '~/utils/price-lists';

describe('PROC-V08 — lista de precios del proveedor en el panel', () => {
  it('names columns as Excel does', () => {
    expect([0, 1, 25, 26, 27].map(columnLetter)).toEqual(['A', 'B', 'Z', 'AA', 'AB']);
  });

  it('reads the chosen columns and needs the code and the cost', () => {
    const form = new FormData();
    form.set('col_codigo', '0');
    form.set('col_costo', '3');
    form.set('col_descripcion', '');
    const map = columnMapFrom(form);
    expect(map).toEqual({ codigo: 0, costo: 3, descripcion: null, gtin: null, caja: null });
    expect(columnsProblem(map)).toBeNull();
    expect(columnsProblem({ ...map, costo: null })).toBe('Elegí la columna del costo.');
    expect(columnsProblem({ ...map, descripcion: 0 })).toBe('Elegiste la misma columna para dos datos.');
  });

  it('groups the review and says the change in percent', () => {
    const row = (accion: PriceListRow['accion'], fila: number) => ({ accion, fila }) as PriceListRow;
    const groups = reviewGroups([row('ACTUALIZAR', 2), row('VINCULAR', 3), row('SUGERIDO', 4), row('SIN_EMPAREJAR', 5), row('IGNORAR', 6)]);
    expect(groups.cambian.map((r) => r.fila)).toEqual([2]);
    expect(groups.nuevos.map((r) => r.fila)).toEqual([3, 4]);
    expect(groups.sinEmparejar.map((r) => r.fila)).toEqual([5]);
    expect(rowChange({ costo: 1500, costoAnterior: 1200 })).toBe(25);
    expect(rowChange({ costo: 1500, costoAnterior: null })).toBeNull();
  });

  it('says what applying did, and that sale prices did not change', () => {
    expect(appliedMessage({ costosActualizados: 1, productosSumados: 2, sinEmparejar: 1 })).toBe(
      'Actualizaste 1 costo, sumaste 2 productos a este proveedor y quedó 1 renglón sin emparejar. Los precios de venta no cambiaron.',
    );
  });
});
