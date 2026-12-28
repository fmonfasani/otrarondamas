import {
  buildPurchasesEventLog,
  PURCHASES_ACTIVITIES as A,
  purchasesVariants,
} from './purchases-event-log';
import { purchasesEventLogCsv } from './process-report';

const t = (minute: number) => new Date(Date.UTC(2026, 11, 28, 12, minute));

const order = (id: string, extra = {}) => ({
  id,
  usuarioId: 'u-buyer',
  createdAt: t(0),
  fechaOrden: t(0),
  numero: null as number | null,
  canceladaAt: null as Date | null,
  cerradaAt: null as Date | null,
  ...extra,
});

describe('purchase event log (SSD-PROC-001 §25, D-PROC-16 B)', () => {
  it('rebuilds an order: drafted, issued, received, invoiced, paid, returned, in time order', () => {
    const log = buildPurchasesEventLog(
      [order('c1', { numero: 1 })],
      [{ id: 'a1', entidadId: 'c1', usuarioId: 'u-boss', fechaHora: t(5) }],
      [{ id: 'r1', compraId: 'c1', usuarioId: 'u-stock', fechaRecepcion: t(30) }],
      [{ id: 'd1', compraId: 'c1', createdAt: t(31), tipo: 'FACTURA', usuarioId: 'u-stock' }],
      [{ id: 'p1', compraId: 'c1', usuarioId: 'u-boss', fecha: t(60), medio: 'TRANSFERENCIA' }],
      [{ id: 'x1', compraId: 'c1', usuarioId: 'u-stock', fecha: t(45) }],
    );
    expect(log.map((e) => [e.activity, e.detail, e.source])).toEqual([
      [A.DRAFTED, null, 'Compra:c1'],
      [A.ISSUED, null, 'AuditLog:a1'],
      [A.RECEIVED, null, 'RecepcionCompra:r1'],
      [A.DOCUMENT, 'FACTURA', 'DocumentoProveedorCompra:d1'],
      [A.RETURNED, null, 'DevolucionProveedor:x1'],
      [A.PAID, 'TRANSFERENCIA', 'PagoProveedor:p1'],
    ]);
    expect(log[1].actorId).toBe('u-boss');
  });

  it('an order issued before the audit trail takes its date and says so', () => {
    const log = buildPurchasesEventLog(
      [order('c2', { numero: 7, fechaOrden: t(2) })],
      [],
      [],
      [],
      [],
      [],
    );
    expect(log[1]).toMatchObject({
      activity: A.ISSUED,
      at: t(2),
      actorId: null,
      detail: 'FECHA_ORDEN',
    });
  });

  it('a draft never issued has no issue; cancelled and closed orders end with that', () => {
    const log = buildPurchasesEventLog(
      [
        order('c3'),
        order('c4', { numero: 2, canceladaAt: t(9) }),
        order('c5', { numero: 3, cerradaAt: t(50) }),
      ],
      [],
      [{ id: 'r5', compraId: 'c5', usuarioId: 'u', fechaRecepcion: t(20) }],
      [],
      [],
      [],
    );
    const variants = purchasesVariants(log);
    expect([...variants.keys()].sort()).toEqual(
      [
        A.DRAFTED,
        [A.DRAFTED, A.ISSUED, A.CANCELLED].join(' > '),
        [A.DRAFTED, A.ISSUED, A.RECEIVED, A.CLOSED].join(' > '),
      ].sort(),
    );
  });

  it('ignores rows of orders not listed (another business) and writes no amounts', () => {
    const log = buildPurchasesEventLog(
      [order('c6')],
      [{ id: 'a9', entidadId: 'ajena', usuarioId: null, fechaHora: t(1) }],
      [{ id: 'r9', compraId: 'ajena', usuarioId: 'u', fechaRecepcion: t(1) }],
      [],
      [{ id: 'p9', compraId: 'ajena', usuarioId: 'u', fecha: t(1), medio: 'EFECTIVO' }],
      [],
    );
    expect(log.map((e) => e.caseId)).toEqual(['c6']);
    expect(purchasesEventLogCsv([{ businessId: 'b1', log }])).toBe(
      'empresa_id,case_id,activity,detail,timestamp,actor_id,source\n' +
        `b1,c6,${A.DRAFTED},,${t(0).toISOString()},u-buyer,Compra:c6\n`,
    );
  });
});
