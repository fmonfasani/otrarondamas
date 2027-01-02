import {
  ATTRIBUTION_ACTIVITIES as A,
  CODE_ACTIVITIES as C,
  attributionAnalysis,
  buildAttributionEventLog,
  buildCodeEventLog,
} from './attribution-event-log';
import { attributionEventLogCsv } from './process-report';

const t = (minute: number) => new Date(Date.UTC(2027, 0, 1, 12, minute));
const NOW = t(59);
const trail = (id: string, entidadId: string, accion: string, minute: number) => ({
  id,
  entidadId,
  accion: `ATRIBUCION_CODIGO_${accion}`,
  fechaHora: t(minute),
});
const capture = (
  id: string,
  origenTipo: string,
  origenId: string,
  via = 'LINK',
  codeId = 'k1',
) => ({
  id,
  origenTipo,
  origenId,
  codeId,
  via,
  capturadoAt: t(0),
});
const sale = (id: string, minute = 1, pedidoId: string | null = null) => ({
  id,
  pedidoId,
  createdAt: t(minute),
});
const record = (ventaId: string, over: object = {}) => ({
  id: `r-${ventaId}`,
  ventaId,
  codeId: 'k1',
  montoAtribuido: '100.00',
  estado: 'VIGENTE',
  createdAt: t(1),
  AttributionAdjustment: [],
  ...over,
});
const steps = (log: { caseId: string; activity: string }[], id: string) =>
  log.filter((e) => e.caseId === id).map((e) => e.activity);

describe('attribution event logs (SSD-ATR-001 §28)', () => {
  it('rebuilds the life of each code from its trail, in order', () => {
    const log = buildCodeEventLog([
      trail('3', 'k1', 'PAUSADO', 30),
      trail('1', 'k1', 'PROPUESTO', 0),
      trail('2', 'k1', 'ACEPTADO', 10),
      trail('5', 'k2', 'RECHAZADO', 5),
      trail('4', 'k2', 'PROPUESTO', 5),
      { id: 'x', entidadId: 'k1', accion: 'OTRA_COSA', fechaHora: t(1) },
    ]);
    expect(steps(log, 'k1')).toEqual([C.PROPOSED, C.ACCEPTED, C.PAUSED]);
    expect(steps(log, 'k2')).toEqual([C.PROPOSED, C.REJECTED]);
  });

  it('follows a capture to its sale, by the counter or by its order, and to what was taken off', () => {
    const log = buildAttributionEventLog(
      [capture('c1', 'VENTA', 'v1', 'CODIGO_MOSTRADOR'), capture('c2', 'PEDIDO', 'o2')],
      [sale('v1'), sale('v2', 1, 'o2')],
      [
        record('v1'),
        record('v2', {
          estado: 'REVERTIDA',
          AttributionAdjustment: [
            { id: 'a2', monto: '-60.00', createdAt: t(20) },
            { id: 'a1', monto: '-40.00', createdAt: t(10) },
          ],
        }),
      ],
      new Map(),
      NOW,
    );
    expect(steps(log, 'v1')).toEqual([A.CAPTURED, A.RECORDED]);
    expect(steps(log, 'v2')).toEqual([A.CAPTURED, A.RECORDED, A.ADJUSTED, A.ADJUSTED, A.REVERSED]);
    expect(log.filter((e) => e.caseId === 'v2').map((e) => e.monto)).toEqual([
      null,
      100,
      -40,
      -60,
      null,
    ]);
  });

  it('a paid checkout and its order are one capture; an order without a sale is a lost one', () => {
    const log = buildAttributionEventLog(
      [
        capture('c1', 'CHECKOUT', 'ch1'),
        capture('c2', 'PEDIDO', 'o1'),
        capture('c3', 'CHECKOUT', 'ch-unpaid'),
      ],
      [],
      [],
      new Map([['ch1', 'o1']]),
      NOW,
    );
    expect(log.map((e) => [e.caseId, e.activity])).toEqual([
      ['o1', A.CAPTURED],
      ['ch-unpaid', A.CAPTURED],
    ]);
  });

  it('a sale left without a record is rejected only once the recorder had its time', () => {
    const log = buildAttributionEventLog(
      [capture('c1', 'VENTA', 'old'), capture('c2', 'VENTA', 'new')],
      [sale('old', 1), sale('new', 58)],
      [],
      new Map(),
      NOW,
    );
    expect(steps(log, 'old')).toEqual([A.CAPTURED, A.REJECTED]);
    expect(steps(log, 'new')).toEqual([A.CAPTURED]);
  });

  it('measures the wait to accept, link or code, conversion and reversals by code', () => {
    const codes = buildCodeEventLog([
      trail('1', 'k1', 'PROPUESTO', 0),
      trail('2', 'k1', 'ACEPTADO', 30),
      trail('3', 'k2', 'PROPUESTO', 0),
      trail('4', 'k2', 'ACEPTADO', 54),
      trail('5', 'k3', 'PROPUESTO', 0),
    ]);
    const sales = buildAttributionEventLog(
      [
        capture('c1', 'VENTA', 'v1'),
        capture('c2', 'VENTA', 'v2', 'CODIGO_MOSTRADOR'),
        capture('c3', 'PEDIDO', 'lost'),
        capture('c4', 'VENTA', 'v4', 'LINK', 'k2'),
      ],
      [sale('v1'), sale('v2'), sale('v4')],
      [record('v1'), record('v2', { estado: 'REVERTIDA' }), record('v4', { codeId: 'k2' })],
      new Map(),
      NOW,
    );
    expect(attributionAnalysis(codes, sales)).toEqual({
      horasHastaAceptar: 0.7,
      capturas: 4,
      porcentajeLink: 75,
      atribuidas: 3,
      porcentajeAtribuidas: 75,
      reversionPorCodigo: [
        { codeId: 'k1', atribuidas: 2, revertidas: 1, porcentaje: 50 },
        { codeId: 'k2', atribuidas: 1, revertidas: 0, porcentaje: 0 },
      ],
    });
    expect(attributionAnalysis([], [])).toMatchObject({
      horasHastaAceptar: null,
      porcentajeAtribuidas: 0,
    });
    expect(attributionEventLogCsv([{ businessId: 'b', log: sales.slice(0, 2) }])).toBe(
      'empresa_id,case_id,activity,via,monto,timestamp,source\n' +
        'b,v1,CaptureRecorded,LINK,,2027-01-01T12:00:00.000Z,AttributionCapture:c1\n' +
        'b,v1,AttributionRecorded,,100,2027-01-01T12:01:00.000Z,AttributionRecord:r-v1\n',
    );
  });
});
