import { describe, expect, it } from 'vitest';
import { salesKpis } from '../app/utils/sales';
import { reasonLabel, wasRefunded } from '../app/utils/returns';

describe('Ventas cards', () => {
  it('adds up today: billed, still owed, collected and the average ticket', () => {
    const k = salesKpis([
      { total: '1000', saldo: '0' },
      { total: '500', saldo: '200' },
      { total: '300', saldo: '-5' }, // never a negative debt
    ]);
    expect(k).toEqual({ count: 3, billed: 1800, pending: 200, collected: 1600, average: 600 });
  });

  it('has no average without sales', () => {
    expect(salesKpis([])).toEqual({ count: 0, billed: 0, pending: 0, collected: 0, average: 0 });
  });
});

describe('Devoluciones cards', () => {
  it('counts as refunded only a closed return whose refund went through', () => {
    expect(wasRefunded({ estado: 'PROCESADA', reembolso: { estado: 'EXITO', metodo: null, monto: '10', resultado: null } })).toBe(true);
    expect(wasRefunded({ estado: 'PROCESADA', reembolso: { estado: 'RECHAZADO', metodo: null, monto: '10', resultado: 'Cancelada' } })).toBe(false);
    expect(wasRefunded({ estado: 'RECIBIDA', reembolso: null })).toBe(false);
  });

  it('names the reason, and keeps a free one as written', () => {
    expect(reasonLabel('ROTO')).toBe('Roto o dañado');
    expect(reasonLabel('Me equivoqué de talle')).toBe('Me equivoqué de talle');
  });
});
