import { describe, expect, it } from 'vitest';
import { shiftTotals } from '../app/routes/_business.panel.caja';

describe('Caja cards', () => {
  it('adds what came in and what went out, and the cash the drawer should hold', () => {
    const totals = shiftTotals(50000, [
      { tipo: 'Venta', monto: '3272.50' },
      { tipo: 'Ingreso', monto: '1000' },
      { tipo: 'Gasto', monto: '1500' },
      { tipo: 'Retiro', monto: '20000' },
      { tipo: 'Egreso', monto: '500' },
    ]);
    expect(totals).toEqual({ inflow: 4272.5, outflow: 22000, expected: 32272.5 });
  });

  it('is just the initial amount without movements', () => {
    expect(shiftTotals(50000, [])).toEqual({ inflow: 0, outflow: 0, expected: 50000 });
  });
});
