import { ORDER_TRANSITIONS } from './dto/update-order-status.dto';
import { ASSIGNABLE_STATES, CANCELLABLE_STATES, NEXT_STATES } from './order-states';

describe('order states (P-01: one source for every transition)', () => {
  it('a courier is given the delivery from LISTO, ASIGNADO or ENTREGA_FALLIDA, as before', () => {
    expect([...ASSIGNABLE_STATES].sort()).toEqual(['ASIGNADO', 'ENTREGA_FALLIDA', 'LISTO']);
  });

  it('the generic status change cannot reach ASIGNADO: only the courier assignment does', () => {
    expect(ORDER_TRANSITIONS).not.toContain('ASIGNADO');
  });

  it('an assigned order moves on like a ready one', () => {
    for (const next of NEXT_STATES.LISTO.filter((s) => s !== 'ASIGNADO')) {
      expect(NEXT_STATES.ASIGNADO).toContain(next);
    }
  });

  it('the cancellable states did not change', () => {
    expect([...CANCELLABLE_STATES].sort()).toEqual(
      // P04-V03 (Owner, 2026-12-10): the customer may cancel while answering a change.
      [
        'ASIGNADO',
        'CONFIRMADO',
        'EN_PREPARACION',
        'ENTREGA_FALLIDA',
        'LISTO',
        'RECIBIDO',
        'REQUIERE_MODIFICACION',
      ].sort(),
    );
  });

  it('every target is a known state and terminal states go nowhere', () => {
    const states = Object.keys(NEXT_STATES);
    for (const targets of Object.values(NEXT_STATES)) {
      for (const t of targets) expect(states).toContain(t);
    }
    expect(NEXT_STATES.ENTREGADO).toEqual([]);
    expect(NEXT_STATES.CANCELADO).toEqual([]);
    expect(NEXT_STATES.RECHAZADO).toEqual([]);
  });

  it('P04-V03: asking a change or rejecting never goes through the generic status change', () => {
    for (const s of ['REQUIERE_MODIFICACION', 'RECHAZADO', 'RECIBIDO']) {
      expect(ORDER_TRANSITIONS).not.toContain(s);
    }
    expect(NEXT_STATES.RECIBIDO).toEqual(
      expect.arrayContaining(['REQUIERE_MODIFICACION', 'RECHAZADO']),
    );
    expect([...NEXT_STATES.REQUIERE_MODIFICACION].sort((a, b) => a.localeCompare(b))).toEqual([
      'CANCELADO',
      'RECIBIDO',
    ]);
  });
});
