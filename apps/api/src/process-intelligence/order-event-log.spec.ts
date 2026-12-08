import { AuditRow, buildOrderEventLog, transitionCounts } from './order-event-log';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 8, 12, minute));
const row = (over: Partial<AuditRow>): AuditRow => ({
  entidadId: 'p1',
  accion: 'PEDIDO_ESTADO',
  usuarioId: 'u1',
  createdAt: at(1),
  motivo: null,
  valoresAnteriores: null,
  valoresPosteriores: null,
  ...over,
});

describe('buildOrderEventLog', () => {
  it('starts every case at RECIBIDO and adds each audited state change in time order', () => {
    const log = buildOrderEventLog(
      [{ id: 'p1', createdAt: at(0) }],
      [
        row({
          createdAt: at(5),
          valoresAnteriores: { estado: 'CONFIRMADO' },
          valoresPosteriores: { estado: 'LISTO' },
        }),
        row({
          createdAt: at(2),
          valoresAnteriores: { estado: 'RECIBIDO' },
          valoresPosteriores: { estado: 'CONFIRMADO' },
        }),
      ],
    );
    expect(log.map((e) => [e.from, e.activity])).toEqual([
      [null, 'RECIBIDO'],
      ['RECIBIDO', 'CONFIRMADO'],
      ['CONFIRMADO', 'LISTO'],
    ]);
    expect(log[1]).toMatchObject({ caseId: 'p1', actorId: 'u1', source: 'PEDIDO_ESTADO' });
  });

  it('treats a row without a state as a note on the current step, not as a transition', () => {
    const log = buildOrderEventLog(
      [{ id: 'p1', createdAt: at(0) }],
      [
        row({
          createdAt: at(2),
          valoresAnteriores: { estado: 'RECIBIDO' },
          valoresPosteriores: { estado: 'EN_CAMINO' },
        }),
        row({
          createdAt: at(3),
          valoresAnteriores: { estado: 'EN_CAMINO' },
          valoresPosteriores: { estado: 'ENTREGA_FALLIDA' },
        }),
        row({
          createdAt: at(3),
          accion: 'ENTREGA_NO_REALIZADA',
          valoresPosteriores: { motivo: 'No estaba' },
        }),
      ],
    );
    expect(log).toHaveLength(3);
    expect(log[2]).toMatchObject({ activity: 'ENTREGA_FALLIDA', motivo: 'No estaba' });
  });

  it('keeps the cancellation reason and ignores rows of other orders', () => {
    const log = buildOrderEventLog(
      [{ id: 'p1', createdAt: at(0) }],
      [
        row({
          accion: 'CANCELAR_ORDEN',
          motivo: 'Sin stock',
          valoresAnteriores: { estado: 'RECIBIDO' },
          valoresPosteriores: { estado: 'CANCELADO' },
        }),
        row({ entidadId: 'other', valoresPosteriores: { estado: 'CONFIRMADO' } }),
        row({ entidadId: null, valoresPosteriores: { estado: 'CONFIRMADO' } }),
      ],
    );
    expect(log.map((e) => e.activity)).toEqual(['RECIBIDO', 'CANCELADO']);
    expect(log[1]).toMatchObject({ source: 'CANCELAR_ORDEN', motivo: 'Sin stock' });
  });

  it('counts transitions for a transition matrix', () => {
    const log = buildOrderEventLog(
      [
        { id: 'p1', createdAt: at(0) },
        { id: 'p2', createdAt: at(0) },
      ],
      [
        row({
          entidadId: 'p1',
          valoresAnteriores: { estado: 'RECIBIDO' },
          valoresPosteriores: { estado: 'CONFIRMADO' },
        }),
        row({
          entidadId: 'p2',
          valoresAnteriores: { estado: 'RECIBIDO' },
          valoresPosteriores: { estado: 'CONFIRMADO' },
        }),
        row({
          entidadId: 'p2',
          createdAt: at(4),
          valoresAnteriores: { estado: 'CONFIRMADO' },
          valoresPosteriores: { estado: 'CANCELADO' },
        }),
      ],
    );
    expect(Object.fromEntries(transitionCounts(log))).toEqual({
      'RECIBIDO->CONFIRMADO': 2,
      'CONFIRMADO->CANCELADO': 1,
    });
  });
});
