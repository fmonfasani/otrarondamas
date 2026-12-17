import { describe, expect, it } from 'vitest';
import { refundReference, refundSource, refundStateLabel, refundView } from '../app/utils/refunds';

const formOf = (entries: Array<[string, string]>) => {
  const form = new FormData();
  for (const [k, v] of entries) form.append(k, v);
  return form;
};

describe('Bandeja de reembolsos (D-PAY-05, D-PAY-13)', () => {
  it('asks for the operation number before confirming', () => {
    expect(refundReference(formOf([['referencia', ' OP-55 '], ['nota', '']]))).toEqual({ ok: true, referencia: 'OP-55' });
    expect(refundReference(formOf([['referencia', 'OP-55'], ['nota', 'desde la cuenta del local']]))).toEqual({
      ok: true,
      referencia: 'OP-55',
      nota: 'desde la cuenta del local',
    });
    expect(refundReference(formOf([['referencia', 'ab']]))).toMatchObject({ ok: false });
    expect(refundReference(formOf([['referencia', 'x'.repeat(101)]]))).toMatchObject({ ok: false });
  });

  it('names what each refund is for and its state', () => {
    expect(refundSource({ origen: 'pedido', numero: 7, origenId: 'p1' })).toEqual({ label: 'Pedido N.º 7', to: '/panel/pedidos/p1' });
    expect(refundSource({ origen: 'devolucion', numero: null, origenId: 'd1' })).toEqual({ label: 'Devolución', to: '/panel/devoluciones/d1' });
    expect(refundStateLabel({ estado: 'PENDIENTE_MANUAL', accion: 'manual' }).label).toBe('Para devolver a mano');
    expect(refundStateLabel({ estado: 'FALLIDO', accion: 'reintentar' }).label).toBe('Mercado Pago no pudo');
    expect(refundStateLabel({ estado: 'EXITO', accion: null }).label).toBe('Hecho');
  });

  it('opens the pending view unless done is asked for', () => {
    expect(refundView(null)).toBe('pendientes');
    expect(refundView('hechos')).toBe('hechos');
    expect(refundView('otra')).toBe('pendientes');
  });
});
