import { describe, expect, it } from 'vitest';
import { purchaseKpis } from '../app/routes/_business.panel.compras';

describe('Compras cards', () => {
  it('counts what is still to receive, drafts, and what was bought in 30 days (drafts excluded)', () => {
    const now = new Date('2026-12-01T18:00:00Z');
    const k = purchaseKpis(
      [
        { estado: 'EMITIDA', total: '1000', fechaOrden: '2026-11-25T12:00:00Z' },
        { estado: 'RECEPCION_PARCIAL', total: '500', fechaOrden: '2026-11-20T12:00:00Z' },
        { estado: 'RECIBIDA', total: '200', fechaOrden: '2026-10-01T12:00:00Z' },
        { estado: 'BORRADOR', total: '999', fechaOrden: '2026-11-30T12:00:00Z' },
      ],
      now,
    );
    expect(k).toEqual({ open: 2, drafts: 1, last30: 1500 });
  });

  it('counts the same days as the list: today and the 29 before, without what was cancelled', () => {
    const order = (estado: 'RECIBIDA' | 'CANCELADA', fechaOrden: string) => ({ estado, total: '100', fechaOrden });
    const k = purchaseKpis(
      [
        order('RECIBIDA', '2026-11-02T03:00:00Z'),
        order('RECIBIDA', '2026-11-02T02:59:00Z'),
        order('CANCELADA', '2026-11-30T12:00:00Z'),
      ],
      new Date('2026-12-01T18:00:00Z'),
    );
    expect(k.last30).toBe(100);
  });
});
