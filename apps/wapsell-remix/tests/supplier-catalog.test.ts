import { describe, expect, it } from 'vitest';
import { listDateLabel, listIsOld, orderRule, supplierCost, supplierProductPayload } from '~/utils/inventory';

const formOf = (rows: Array<[string, string]>) => {
  const f = new FormData();
  rows.forEach(([k, v]) => f.append(k, v));
  return f;
};

describe('F2b — catálogo del proveedor', () => {
  it('shows the cost per the box the supplier sells in, and its order rule', () => {
    expect(supplierCost({ costoUnitario: 110, presentacion: { nombre: 'Caja x6', factor: 6 } })).toBe(660);
    expect(supplierCost({ costoUnitario: 110, presentacion: null })).toBe(110);
    expect(supplierCost({ costoUnitario: null, presentacion: null })).toBeNull();
    expect(orderRule({ pedidoMinimo: 4, multiplo: 2 })).toBe('mín. 4 · de a 2');
    expect(orderRule({ pedidoMinimo: null, multiplo: null })).toBe('');
  });

  it('flags a list older than 90 days and reads its day in UTC', () => {
    const now = new Date('2026-12-12T12:00:00Z');
    expect(listIsOld('2026-08-01T00:00:00.000Z', now)).toBe(true);
    expect(listIsOld('2026-12-01T00:00:00.000Z', now)).toBe(false);
    expect(listIsOld(null, now)).toBe(false);
    expect(listDateLabel('2026-12-01T00:00:00.000Z')).toBe('01/12/2026');
  });

  it('sends the cost per base unit and only the fields the form carries', () => {
    expect(
      supplierProductPayload(
        formOf([
          ['codigoProveedor', ' YER-6 '], ['presentacionId', 'pr1'], ['factor', '6'], ['costoUnitario', '660'],
          ['pedidoMinimo', '4'], ['multiplo', ''], ['listaFecha', '2026-12-01'],
        ]),
      ),
    ).toEqual({
      ok: true,
      body: { codigoProveedor: 'YER-6', presentacionId: 'pr1', costoUnitario: 110, pedidoMinimo: 4, multiplo: null, listaFecha: '2026-12-01' },
    });
    // «Hacerlo habitual» keeps the box and the rule as they are.
    expect(supplierProductPayload(formOf([['codigoProveedor', 'X'], ['habitual', 'true']]))).toEqual({
      ok: true,
      body: { codigoProveedor: 'X', habitual: true },
    });
    expect(supplierProductPayload(formOf([['pedidoMinimo', '0']])).ok).toBe(false);
    expect(supplierProductPayload(formOf([['costoUnitario', 'mucho']])).ok).toBe(false);
  });
});
