import { describe, expect, it } from 'vitest';
import { countState } from '../app/routes/_business.panel.caja_.turnos.$id';
import { billsFromForm, canReverse, countsAlone, pendingAuthorization, shiftTotals } from '../app/routes/_business.panel.caja';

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

  it('counts a cash refund as money that left the drawer', () => {
    const totals = shiftTotals(10000, [
      { tipo: 'Venta', monto: '5000' },
      { tipo: 'Devolucion', monto: '2000' },
    ]);
    expect(totals).toEqual({ inflow: 5000, outflow: 2000, expected: 13000 });
  });

  it('counts a supplier paid in cash as money that left the drawer (D-CASH-23)', () => {
    const totals = shiftTotals(10000, [
      { tipo: 'Venta', monto: '5000' },
      { tipo: 'PagoProveedor', monto: '3000' },
    ]);
    expect(totals).toEqual({ inflow: 5000, outflow: 3000, expected: 12000 });
  });

  it('counts a courier paid in cash as money that left the drawer (D-FUL-04)', () => {
    const totals = shiftTotals(10000, [
      { tipo: 'Venta', monto: '5000' },
      { tipo: 'PagoRepartidor', monto: '3500' },
    ]);
    expect(totals).toEqual({ inflow: 5000, outflow: 3500, expected: 11500 });
  });
});

describe('Caja authorization', () => {
  it('asks for an authorization only when the count needs one', () => {
    expect(pendingAuthorization(undefined)).toBeUndefined();
    expect(pendingAuthorization({ requiereAutorizacion: false, count: { id: 'a1' } })).toBeUndefined();
    expect(pendingAuthorization({ requiereAutorizacion: true, count: { id: 'a1' } })).toBe('a1');
  });

  it('keeps the pending count after a failed authorization', () => {
    expect(pendingAuthorization({ pendingCountId: 'a1' })).toBe('a1');
  });
});

describe('Caja: reversal and count by bill (D-CASH-08, D-CASH-11)', () => {
  const mv = (id: string, tipo: string, revierteMovimientoId: string | null = null) => ({
    id,
    tipo,
    monto: '100',
    descripcion: null,
    createdAt: '2026-12-15T10:00:00Z',
    revierteMovimientoId,
  });

  it('only manual movements, once, and never a reversal', () => {
    const list = [mv('a', 'Gasto'), mv('b', 'Venta'), mv('c', 'Ingreso', 'a'), mv('d', 'Retiro')];
    expect(canReverse(list[0], list)).toBe(false); // already reversed by c
    expect(canReverse(list[1], list)).toBe(false); // a sale is corrected in Ventas
    expect(canReverse(list[2], list)).toBe(false); // a reversal
    expect(canReverse(list[3], list)).toBe(true);
  });

  it('reads the bills typed and adds them up', () => {
    const form = new FormData();
    form.set('billete_20000', '2');
    form.set('billete_100', '3');
    form.set('billete_50', '');
    expect(billsFromForm(form)).toEqual({
      error: false,
      lines: [
        { denominacion: 20000, cantidad: 2 },
        { denominacion: 100, cantidad: 3 },
      ],
      total: 40300,
    });
    form.set('billete_10', '1.5');
    expect(billsFromForm(form).error).toBe(true);
  });
});

describe('Caja: shift detail', () => {
  it('names how each count ended', () => {
    expect(countState('AUTORIZADO')).toEqual({ tone: 'success', label: 'Diferencia autorizada' });
    expect(countState('RECHAZADO')).toEqual({ tone: 'danger', label: 'Diferencia rechazada' });
    expect(countState('SIN_DECISION').label).toBe('Sin autorización');
  });

  it('marks a count done alone (BR-CASH-041)', () => {
    expect(countState('SIN_DECISION', true)).toEqual({ tone: 'secondary', label: 'Sin relevo' });
  });
});

describe('Caja: counting alone (BR-CASH-041)', () => {
  it('counts alone only when nobody else may open the register', () => {
    expect(countsAlone([])).toBe(true);
    expect(countsAlone([{ id: 'u-2', nombre: 'Ana', puedeAbrirCaja: false }])).toBe(true);
    expect(countsAlone([{ id: 'u-2', nombre: 'Ana', puedeAbrirCaja: false }, { id: 'u-3', nombre: 'Leo', puedeAbrirCaja: true }])).toBe(false);
  });
});
