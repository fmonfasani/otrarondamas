import {
  COLLABORATION_ACTIVITIES as A,
  buildCollaborationsEventLog,
  collaborationsAnalysis,
} from './collaborations-event-log';
import { collaborationsEventLogCsv } from './process-report';

const at = (hour: number) => new Date(Date.UTC(2027, 0, 1, hour));
let next = 0;
const row = (entidadId: string, accion: string, hour: number, valoresPosteriores: object = {}) => ({
  id: `t${(next += 1)}`,
  entidadId,
  accion,
  fechaHora: at(hour),
  valoresPosteriores,
});
const agreement = (id: string, ...deliverables: string[]) => ({
  id,
  campaignId: 'c1',
  Deliverable: deliverables.map((d) => ({ id: d })),
});
const analyse = (trail: ReturnType<typeof row>[], now = 1000, sent: boolean[] = []) =>
  collaborationsAnalysis(
    buildCollaborationsEventLog(trail, [agreement('a1', 'd1'), agreement('a2', 'd2')]),
    sent.map((tarde) => ({ enviado: true, tarde })),
    at(now),
  );

describe('collaborations event log (SSD-COL-001 §28)', () => {
  beforeEach(() => {
    next = 0;
  });

  it('joins an agreement and its deliverables in one case, in order, and leaves the rest out', () => {
    const log = buildCollaborationsEventLog(
      [
        // The last approval and the fulfilment are one transaction.
        row('a1', 'ACUERDO_CUMPLIDO', 9),
        row('d1', 'ENTREGABLE_APROBADO', 9),
        row('d1', 'ENTREGABLE_ENVIADO', 5),
        row('a1', 'ACUERDO_PROPUESTO', 0, { creador: 'juana' }),
        row('a1', 'ACUERDO_ACEPTADO', 2, { estado: 'EN_CURSO', por: 'CREADOR' }),
        row('a1', 'OTRA_COSA', 3),
        row('ajeno', 'ACUERDO_PROPUESTO', 3),
      ],
      [agreement('a1', 'd1')],
    );
    expect(log.map((e) => [e.activity, e.actor])).toEqual([
      [A.PROPOSED, 'COMERCIO'],
      [A.ACCEPTED, 'CREADOR'],
      [A.STARTED, 'SISTEMA'],
      [A.SUBMITTED, 'CREADOR'],
      [A.APPROVED, 'COMERCIO'],
      [A.FULFILLED, 'SISTEMA'],
    ]);
    expect(new Set(log.map((e) => e.caseId))).toEqual(new Set(['a1']));
    expect(JSON.stringify(log)).not.toContain('juana');
    expect(collaborationsEventLogCsv([{ businessId: 'b', log: log.slice(3, 4) }])).toBe(
      'empresa_id,case_id,campaign_id,activity,entity_id,actor,timestamp,source\n' +
        'b,a1,c1,DeliverableSubmitted,d1,CREADOR,2027-01-01T05:00:00.000Z,AuditLog:t3\n',
    );
  });

  it('measures each side’s time, what was late and how agreements end', () => {
    expect(
      analyse(
        [
          row('a1', 'ACUERDO_PROPUESTO', 0),
          row('a1', 'ACUERDO_CONTRAPROPUESTO', 4, { por: 'CREADOR' }),
          row('a1', 'ACUERDO_ACEPTADO', 10, { estado: 'ACEPTADO', por: 'COMERCIO' }),
          row('a1', 'ACUERDO_INICIADO', 12),
          row('d1', 'ENTREGABLE_ENVIADO', 20),
          row('d1', 'ENTREGABLE_CAMBIOS', 22),
          row('d1', 'ENTREGABLE_ENVIADO', 30),
          row('d1', 'ENTREGABLE_APROBADO', 130),
          row('a1', 'ACUERDO_CUMPLIDO', 130),
          row('a2', 'ACUERDO_PROPUESTO', 0),
          row('a2', 'ACUERDO_ACEPTADO', 5, { estado: 'ACEPTADO', por: 'CREADOR' }),
          row('a2', 'ACUERDO_CANCELADO', 6, { por: 'CREADOR' }),
        ],
        1000,
        [false, true],
      ),
    ).toEqual({
      horasHastaAceptar: 7.5,
      contrapropuestas: 1,
      aceptados: 2,
      entregasATiempo: 1,
      entregasTarde: 1,
      horasDeRevision: 51,
      revisionesLentas: 1,
      porcentajeIncumplidos: 0,
      porcentajeCanceladosPorComercio: 0,
      porcentajeCanceladosPorCreador: 50,
      conformidad: { aceptadosSinTurno: 0, aprobadosSinEnvio: 0 },
      variantes: [
        { secuencia: `${A.PROPOSED} > ${A.ACCEPTED} > ${A.CANCELLED}`, acuerdos: 1 },
        {
          secuencia: [A.PROPOSED, A.COUNTERED, A.ACCEPTED, A.STARTED, A.FULFILLED].join(' > '),
          acuerdos: 1,
        },
      ],
    });
  });

  it('a review still waiting is slow after three days, unless the agreement already ended', () => {
    const sent = [row('a1', 'ACUERDO_PROPUESTO', 0), row('d1', 'ENTREGABLE_ENVIADO', 1)];
    expect(analyse(sent, 73).revisionesLentas).toBe(0);
    expect(analyse(sent, 74)).toMatchObject({ revisionesLentas: 1, horasDeRevision: null });
    expect(
      analyse([...sent, row('a1', 'ACUERDO_CANCELADO', 2, { por: 'COMERCIO' })]).revisionesLentas,
    ).toBe(0);
  });

  it('shows what should never happen: accepting one’s own offer, approving what nobody sent', () => {
    expect(
      analyse([
        row('a1', 'ACUERDO_PROPUESTO', 0),
        row('a1', 'ACUERDO_ACEPTADO', 1, { por: 'COMERCIO' }),
        row('d1', 'ENTREGABLE_APROBADO', 2),
      ]).conformidad,
    ).toEqual({ aceptadosSinTurno: 1, aprobadosSinEnvio: 1 });
  });

  it('says nothing when there is nothing', () => {
    expect(analyse([])).toMatchObject({ horasHastaAceptar: null, aceptados: 0, variantes: [] });
  });
});
