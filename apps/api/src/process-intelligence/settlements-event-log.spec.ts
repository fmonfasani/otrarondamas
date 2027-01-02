import { settlementsEventLogCsv } from './process-report';
import {
  buildSettlementsEventLog,
  SETTLEMENT_ACTIVITIES as A,
  settlementsAnalysis,
} from './settlements-event-log';

const day = (n: number) => new Date(Date.UTC(2027, 0, 1 + n));
const row = (entidadId: string, accion: string, n: number, valoresPosteriores: object = {}) => ({
  id: `${entidadId}-${n}`,
  entidadId,
  accion,
  fechaHora: day(n),
  valoresPosteriores,
});
const account = (id: string) => ({ id, createdAt: day(0) });
const DUE = { estado: 'A_PAGAR', total: '999.00' };

describe('settlements event log (SSD-STL-001 §28)', () => {
  const trail = [
    row('s1', 'LIQUIDACION_CONFIRMADA', 14),
    row('s1', 'LIQUIDACION_PAGO_INFORMADO', 12, { monto: '999.00' }),
    row('s1', 'LIQUIDACION_CERRADA', 10, DUE),
    row('s1', 'LIQUIDACION_AVISO', 10),
    row('s2', 'LIQUIDACION_CERRADA', 10, DUE),
    row('s2', 'LIQUIDACION_PAGO_INFORMADO', 16),
    row('s2', 'LIQUIDACION_NO_RECIBIDA', 17),
    row('s2', 'LIQUIDACION_PAGO_INFORMADO', 18),
    row('s2', 'LIQUIDACION_CONFIRMADA', 20),
    row('s3', 'LIQUIDACION_CERRADA', 10, DUE),
    row('s4', 'LIQUIDACION_CERRADA', 10, { estado: 'SIN_PAGO' }),
    row('other', 'LIQUIDACION_CERRADA', 10, DUE),
  ];
  const log = buildSettlementsEventLog(trail, ['s1', 's2', 's3', 's4', 's5'].map(account));

  it('tells each account in order, with the party and no amounts', () => {
    expect(log.filter((e) => e.caseId === 's1').map((e) => [e.activity, e.actor])).toEqual([
      [A.OPENED, 'SISTEMA'],
      [A.DUE, 'SISTEMA'],
      [A.REPORTED, 'COMERCIO'],
      [A.CONFIRMED, 'CREADOR'],
    ]);
    expect(log.some((e) => e.caseId === 'other')).toBe(false);
    expect(JSON.stringify(log)).not.toContain('999');
    expect(settlementsEventLogCsv([{ businessId: 'b', log: log.slice(1, 2) }])).toBe(
      'empresa_id,case_id,activity,actor,timestamp,source\n' +
        'b,s1,SettlementDue,SISTEMA,2027-01-11T00:00:00.000Z,AuditLog:s1-10\n',
    );
  });

  it('measures how long until it is settled, what did not arrive and what is late', () => {
    expect(settlementsAnalysis(log, day(41))).toEqual({
      diasHastaInformar: 4,
      diasHastaConfirmar: 7,
      porcentajeEnDisputa: 50,
      atrasadas: 1,
      conformidad: { pagosSinCierre: 0, confirmadasSinPago: 0 },
      variantes: [
        { secuencia: [A.DUE].join(), cuentas: 1 },
        { secuencia: [A.DUE, A.REPORTED, A.CONFIRMED].join(' > '), cuentas: 1 },
        {
          secuencia: [A.DUE, A.REPORTED, A.DISPUTED, A.REPORTED, A.CONFIRMED].join(' > '),
          cuentas: 1,
        },
        { secuencia: A.NOTHING_DUE, cuentas: 1 },
      ],
    });
    expect(settlementsAnalysis(log, day(40)).atrasadas).toBe(0);
  });

  it('shows what should never happen', () => {
    const odd = buildSettlementsEventLog(
      [row('s1', 'LIQUIDACION_CONFIRMADA', 2), row('s2', 'LIQUIDACION_PAGO_INFORMADO', 2)],
      [account('s1'), account('s2')],
    );
    expect(settlementsAnalysis(odd, day(3)).conformidad).toEqual({
      pagosSinCierre: 1,
      confirmadasSinPago: 1,
    });
    expect(settlementsAnalysis([], day(3))).toMatchObject({
      diasHastaConfirmar: null,
      variantes: [],
    });
  });
});
