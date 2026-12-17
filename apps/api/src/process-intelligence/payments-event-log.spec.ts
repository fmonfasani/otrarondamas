import {
  buildPaymentsEventLog,
  PAYMENTS_ACTIVITIES as A,
  paymentsVariants,
} from './payments-event-log';
import { paymentsEventLogCsv } from './process-report';

const t = (minute: number) => new Date(Date.UTC(2026, 11, 17, 12, minute));
const payment = (over: Partial<Parameters<typeof buildPaymentsEventLog>[0][number]>) => ({
  id: 'p1',
  usuarioId: 'u1',
  ventaId: 'v1',
  pedidoId: null,
  medio: 'efectivo',
  estado: 'APROBADO',
  createdAt: t(0),
  updatedAt: t(0),
  ventaCreatedAt: t(0),
  ...over,
});
const sequence = (log: ReturnType<typeof buildPaymentsEventLog>, caseId: string) =>
  log.filter((e) => e.caseId === caseId).map((e) => e.activity);

describe('Payments event log (SSD-PAY-001, D-PAY-12)', () => {
  it('a payment by hand is registered and approved at once, by who took it', () => {
    const log = buildPaymentsEventLog([payment({})], [], [], []);
    expect(sequence(log, 'p1')).toEqual([A.REGISTERED, A.APPROVED]);
    expect(log[0]).toMatchObject({ actorId: 'u1', detail: 'efectivo', source: 'Pago:p1' });
  });

  it('a Mercado Pago payment of an order: notified, approved, moved to the sale, then refunded', () => {
    const log = buildPaymentsEventLog(
      [
        payment({
          id: 'p2',
          medio: 'MERCADOPAGO',
          usuarioId: null,
          pedidoId: 'o1',
          estado: 'REEMBOLSADO_TOTAL',
          ventaCreatedAt: t(30),
          updatedAt: t(40),
        }),
      ],
      [],
      [],
      [],
    );
    expect(sequence(log, 'p2')).toEqual([
      A.PROVIDER_NOTIFIED,
      A.APPROVED,
      A.REASSIGNED,
      A.REFUNDED,
    ]);
    expect(log.every((e) => e.actorId === null)).toBe(true);
  });

  it('a rejected provider payment fails; a voided sale cancels its payment', () => {
    const log = buildPaymentsEventLog(
      [
        payment({
          id: 'p3',
          medio: 'MERCADOPAGO',
          usuarioId: null,
          estado: 'RECHAZADO',
          updatedAt: t(2),
        }),
        payment({ id: 'p4', estado: 'CANCELADO', updatedAt: t(5) }),
      ],
      [],
      [],
      [],
    );
    expect(sequence(log, 'p3')).toEqual([A.PROVIDER_NOTIFIED, A.FAILED]);
    expect(sequence(log, 'p4')).toEqual([A.REGISTERED, A.APPROVED, A.CANCELLED]);
  });

  it('checkouts are created and, unpaid, expire', () => {
    const log = buildPaymentsEventLog(
      [],
      [
        { id: 'c1', estado: 'PAGADO', createdAt: t(0), venceAt: t(30) },
        { id: 'c2', estado: 'VENCIDO', createdAt: t(0), venceAt: t(30) },
      ],
      [],
      [],
    );
    expect(sequence(log, 'c1')).toEqual([A.CHECKOUT_CREATED]);
    expect(sequence(log, 'c2')).toEqual([A.CHECKOUT_CREATED, A.CHECKOUT_EXPIRED]);
  });

  it('refunds: automatic, confirmed by hand, failed, and by the register', () => {
    const log = buildPaymentsEventLog(
      [],
      [],
      [
        {
          id: 'r1',
          estado: 'REALIZADO',
          referenciaMp: '999',
          createdAt: t(0),
          updatedAt: t(1),
          realizadoAt: t(1),
        },
        {
          id: 'r2',
          estado: 'REALIZADO',
          referenciaMp: 'manual:OP-1',
          createdAt: t(0),
          updatedAt: t(9),
          realizadoAt: t(9),
        },
        {
          id: 'r3',
          estado: 'FALLIDO',
          referenciaMp: null,
          createdAt: t(0),
          updatedAt: t(5),
          realizadoAt: null,
        },
      ],
      [
        {
          id: 'r4',
          estado: 'EXITO',
          metodoReembolso: 'efectivo',
          createdAt: t(0),
          updatedAt: t(0),
          procesadoEn: t(0),
        },
        {
          id: 'r5',
          estado: 'PENDIENTE_MANUAL',
          metodoReembolso: 'transferencia',
          createdAt: t(0),
          updatedAt: t(0),
          procesadoEn: null,
        },
      ],
    );
    const done = (id: string) =>
      log.find((e) => e.caseId === id && e.activity === A.REFUND_COMPLETED)?.detail;
    expect(done('r1')).toBe('AUTO');
    expect(done('r2')).toBe('MANUAL');
    expect(sequence(log, 'r3')).toEqual([A.REFUND_REQUESTED, A.REFUND_FAILED]);
    expect(done('r4')).toBe('CAJA');
    expect(sequence(log, 'r5')).toEqual([A.REFUND_REQUESTED]);
  });

  it('counts variants and writes a CSV without amounts', () => {
    const log = buildPaymentsEventLog([payment({}), payment({ id: 'p9' })], [], [], []);
    expect(paymentsVariants(log).get(`${A.REGISTERED} > ${A.APPROVED}`)).toBe(2);
    const csv = paymentsEventLogCsv([{ businessId: 'b1', log }]);
    expect(csv.split('\n')[0]).toBe('empresa_id,case_id,activity,detail,timestamp,actor_id,source');
    expect(csv).toContain(
      'b1,p1,PaymentsPaymentRegistered,efectivo,2026-12-17T12:00:00.000Z,u1,Pago:p1',
    );
  });
});
