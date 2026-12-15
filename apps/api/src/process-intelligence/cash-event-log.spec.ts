import { buildCashEventLog, CASH_ACTIVITIES as A, cashVariants } from './cash-event-log';
import { cashEventLogCsv } from './process-report';

const t = (minute: number) => new Date(Date.UTC(2026, 11, 15, 12, minute));

const shift = (id: string, closedAt?: number) => ({
  id,
  usuarioId: 'u-open',
  fechaApertura: t(0),
  CierreCaja:
    closedAt === undefined
      ? null
      : { id: `c-${id}`, usuarioId: 'u-close', fechaCierre: t(closedAt) },
});
const move = (id: string, apertura: string | null, tipo: string, minute: number) => ({
  id,
  aperturaCajaId: apertura,
  usuarioId: 'u-cash',
  tipo,
  createdAt: t(minute),
});
const count = (id: string, apertura: string, diferencia: number, minute: number, extra = {}) => ({
  id,
  aperturaCajaId: apertura,
  usuarioId: 'u-count',
  diferencia,
  fechaArqueo: t(minute),
  rechazadoPorId: null,
  rechazadoAt: null,
  Autorizacion: null,
  ...extra,
});

describe('cash event log (SSD-CASH-001 §28.2, phase 0)', () => {
  it('rebuilds a shift in process order: open, movements by type, count, close', () => {
    const log = buildCashEventLog(
      [shift('s1', 30)],
      [
        move('m2', 's1', 'Gasto', 10),
        move('m1', 's1', 'Venta', 5),
        move('m3', 's1', 'Devolucion', 12),
        move('m4', 's1', 'Retiro', 14),
        move('m5', 's1', 'Ingreso', 15),
      ],
      [count('a1', 's1', 0, 20)],
      5000,
    );
    expect(log.map((e) => e.activity)).toEqual([
      A.A01,
      A.A05,
      A.A03,
      A.A06,
      A.A04,
      A.A02,
      A.A08,
      A.A13,
    ]);
    expect(log[0]).toMatchObject({ caseId: 's1', actorId: 'u-open', source: 'AperturaCaja:s1' });
    expect(log.at(-1)).toMatchObject({ actorId: 'u-close', source: 'CierreCaja:c-s1' });
  });

  it('marks a difference over the threshold, and its authorization or rejection', () => {
    const log = buildCashEventLog(
      [shift('s1', 40)],
      [],
      [
        count('a1', 's1', 9000, 10, {
          rechazadoPorId: 'u-boss',
          rechazadoAt: t(12),
        }),
        count('a2', 's1', -6000, 20, {
          Autorizacion: { autorizadorId: 'u-boss', fechaAutorizacion: t(25) },
        }),
      ],
      5000,
    );
    expect(log.map((e) => e.activity)).toEqual([
      A.A01,
      A.A08,
      A.A09,
      A.A11,
      A.A08,
      A.A09,
      A.A10,
      A.A13,
    ]);
    expect(log.find((e) => e.activity === A.A11)?.actorId).toBe('u-boss');
  });

  it('uses a strict comparison with the threshold, as the cash module does', () => {
    const log = buildCashEventLog([shift('s1')], [], [count('a1', 's1', 5000, 10)], 5000);
    expect(log.map((e) => e.activity)).toEqual([A.A01, A.A08]);
  });

  it('ignores rows of other shifts and keeps unknown movement types visible', () => {
    const log = buildCashEventLog(
      [shift('s1')],
      [move('m1', null, 'Venta', 1), move('m2', 'other', 'Venta', 2), move('m3', 's1', 'Raro', 3)],
      [count('a1', 'other', 0, 4)],
      5000,
    );
    expect(log.map((e) => e.activity)).toEqual([A.A01, 'Movimiento Raro']);
  });

  it('counts variants per shift and writes a CSV without amounts or free text', () => {
    const log = buildCashEventLog(
      [shift('s1', 30), shift('s2', 30), shift('s3')],
      [],
      [count('a1', 's1', 0, 10), count('a2', 's2', 0, 10)],
      5000,
    );
    expect([...cashVariants(log)]).toEqual([
      [`${A.A01} > ${A.A08} > ${A.A13}`, 2],
      [A.A01, 1],
    ]);
    const csv = cashEventLogCsv([{ businessId: 'b1', log }]);
    expect(csv.split('\n')[0]).toBe('empresa_id,case_id,activity,timestamp,actor_id,source');
    expect(csv).toContain(`b1,s1,${A.A01},2026-12-15T12:00:00.000Z,u-open,AperturaCaja:s1`);
  });
});
