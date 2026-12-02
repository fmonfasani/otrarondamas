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
});
