import { buildSalesEventLog, SALES_ACTIVITIES as A, salesVariants } from './sales-event-log';
import { salesEventLogCsv } from './process-report';

const t = (minute: number) => new Date(Date.UTC(2026, 11, 16, 12, minute));

const sale = (id: string, extra = {}) => ({
  id,
  usuarioId: 'u-sell',
  createdAt: t(0),
  pedidoId: null,
  total: 100,
  costoEnvio: 0,
  anuladaAt: null,
  anuladaPorId: null,
  ...extra,
});
const pay = (id: string, venta: string, monto: number, minute: number, estado = 'APROBADO') => ({
  id,
  ventaId: venta,
  usuarioId: 'u-cash',
  medio: 'efectivo',
  monto,
  estado,
  createdAt: t(minute),
});

describe('sales event log (SSD-SAL-001, D-SAL-11 A step 1)', () => {
  it('rebuilds a sale: recognized, payments, collected when they cover total + delivery', () => {
    const log = buildSalesEventLog(
      [sale('v1', { costoEnvio: 10 })],
      [pay('p2', 'v1', 50, 9), pay('p1', 'v1', 60, 5), pay('px', 'v1', 999, 7, 'RECHAZADO')],
      [],
    );
    expect(log.map((e) => [e.activity, e.source])).toEqual([
      [A.RECOGNIZED, 'Venta:v1'],
      [A.PAYMENT, 'Pago:p1'],
      [A.PAYMENT, 'Pago:p2'],
      [A.COLLECTED, 'Pago:p2'],
    ]);
    expect(log[0].detail).toBe('POS');
  });

  it('a voided sale keeps the payments it had (cancelled later) and ends voided', () => {
    const log = buildSalesEventLog(
      [sale('v1', { anuladaAt: t(20), anuladaPorId: 'u-owner', pedidoId: 'o1' })],
      [pay('p1', 'v1', 100, 0, 'CANCELADO')],
      [],
    );
    expect(log.map((e) => e.activity)).toEqual([A.RECOGNIZED, A.PAYMENT, A.COLLECTED, A.VOIDED]);
    expect(log[0].detail).toBe('ORDER');
    expect(log[3].actorId).toBe('u-owner');
  });

  it('only processed returns of listed sales count; variants group equal sequences', () => {
    const log = buildSalesEventLog(
      [sale('v1'), sale('v2')],
      [pay('p1', 'v1', 100, 1), pay('p2', 'v2', 100, 1), pay('p3', 'other', 100, 1)],
      [
        { id: 'd1', ventaId: 'v1', estado: 'PROCESADA', fechaProcesada: t(30), creadoPorId: 'u' },
        { id: 'd2', ventaId: 'v2', estado: 'SOLICITADA', fechaProcesada: null, creadoPorId: 'u' },
      ],
    );
    expect(log.filter((e) => e.activity === A.RETURNED).map((e) => e.caseId)).toEqual(['v1']);
    const variants = salesVariants(log);
    expect(variants.get([A.RECOGNIZED, A.PAYMENT, A.COLLECTED].join(' > '))).toBe(1);
    expect(variants.get([A.RECOGNIZED, A.PAYMENT, A.COLLECTED, A.RETURNED].join(' > '))).toBe(1);
  });

  it('writes CSV without amounts or free text', () => {
    const log = buildSalesEventLog([sale('v1')], [pay('p1', 'v1', 100, 1)], []);
    const csv = salesEventLogCsv([{ businessId: 'b1', log }]);
    expect(csv.split('\n')[0]).toBe('empresa_id,case_id,activity,detail,timestamp,actor_id,source');
    expect(csv).toContain('b1,v1,SalesPaymentRegistered,efectivo,');
    expect(csv).not.toContain('100');
  });
});
