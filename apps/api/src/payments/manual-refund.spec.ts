import { Prisma } from '@prisma/client';
import { OrderRefundsService } from './mercadopago/order-refunds.service';
import { RefundsTrayService } from './refunds-tray.service';
import { OrderNoticeService } from '../customer-notices/order-notice.service';

/** BR-PAY-040 — a transfer is given back by the store, by hand; Mercado Pago never tries it. */
describe('BR-PAY-040 — devolución manual de una transferencia', () => {
  const dec = (n: number) => new Prisma.Decimal(n);

  function enqueue(pagos: Array<{ id: string; monto: number; medio: string }>, salio = false) {
    const created: unknown[] = [];
    const tx = {
      pago: {
        findMany: jest.fn(({ where }: { where: { medio: { in: string[] } } }) =>
          Promise.resolve(
            pagos
              .filter((p) => where.medio.in.includes(p.medio))
              .map((p) => ({ ...p, monto: dec(p.monto) })),
          ),
        ),
      },
      pedido: {
        findFirst: jest.fn(() =>
          Promise.resolve({ salioAt: salio ? new Date() : null, costoEnvio: dec(500) }),
        ),
      },
      reembolsoPedido: {
        createMany: jest.fn(({ data }: { data: unknown[] }) => {
          created.push(...data);
          return Promise.resolve({ count: data.length });
        }),
      },
    };
    const service = new OrderRefundsService({} as never, {} as never);
    return service
      .enqueueForOrderInTransaction(tx as never, 'biz', 'ped', 'El negocio canceló el pedido')
      .then((count) => ({ count, created }));
  }

  it('queues a transfer as a refund to give back by hand, and Mercado Pago as before', async () => {
    const { count, created } = await enqueue([
      { id: 'mp', monto: 1000, medio: 'MERCADOPAGO' },
      { id: 'tr', monto: 3000, medio: 'transferencia' },
      { id: 'cash', monto: 200, medio: 'efectivo' },
    ]);
    expect(count).toBe(2);
    expect(created).toEqual([
      expect.not.objectContaining({ estado: expect.anything() }),
      expect.objectContaining({ pagoId: 'tr', monto: dec(3000), estado: 'PENDIENTE_MANUAL' }),
    ]);
    expect(created[0]).toMatchObject({ pagoId: 'mp', monto: dec(1000) });
  });

  it('keeps the delivery fee once the courier went out, as with Mercado Pago', async () => {
    const { created } = await enqueue([{ id: 'tr', monto: 3500, medio: 'transferencia' }], true);
    expect(created).toEqual([
      expect.objectContaining({ pagoId: 'tr', monto: dec(3000), estado: 'PENDIENTE_MANUAL' }),
    ]);
  });

  function notices(manual: number | null) {
    const notify = jest.fn(() => Promise.resolve());
    const prisma = {
      reembolsoPedido: {
        aggregate: jest.fn(() =>
          Promise.resolve({ _sum: { monto: manual === null ? null : dec(manual) } }),
        ),
      },
    };
    return { service: new OrderNoticeService({ notify } as never, prisma as never), notify };
  }
  const order = { id: 'ped', clienteId: 'cli', total: 3000, numero: 7 };
  const textOf = (notify: jest.Mock) => (notify.mock.calls[0] as unknown[])[3];

  it('tells the customer the store gives the transfer back, and how much', async () => {
    const { service, notify } = notices(3000);
    await service.cancelled('biz', order, 'Sin stock');
    expect(textOf(notify)).toBe(
      'Cancelamos tu pedido N° 7. Motivo: Sin stock Te vamos a devolver $ 3.000,00 por transferencia, a la cuenta desde la que pagaste; te avisamos cuando lo hagamos.',
    );
  });

  it('says nothing of a transfer when there is none to give back', async () => {
    const { service, notify } = notices(null);
    await service.cancelled('biz', order, 'Sin stock');
    expect(textOf(notify)).toBe('Cancelamos tu pedido N° 7. Motivo: Sin stock');
  });

  it('words the money given back by its method', async () => {
    const mp = notices(null);
    await mp.service.refunded('biz', order, 'r1', { monto: 1000, medio: 'MERCADOPAGO' });
    expect(textOf(mp.notify)).toBe(
      'Te devolvimos $ 1.000,00 por Mercado Pago del pedido N° 7. Puede tardar unos días en verse en tu cuenta.',
    );
    const tr = notices(null);
    await tr.service.refunded('biz', order, 'r2', {
      monto: 3000,
      medio: 'transferencia',
      referencia: 'DEV-1',
    });
    expect(textOf(tr.notify)).toBe(
      'Te devolvimos $ 3.000,00 del pedido N° 7 por transferencia (N.º de operación DEV-1).',
    );
  });

  it('lists a transfer to give back by hand in the tray, and a failed Mercado Pago one to retry', async () => {
    const row = (id: string, estado: string, medio: string) => ({
      id,
      monto: dec(3000),
      estado,
      motivo: 'El negocio canceló el pedido',
      ultimoError: null,
      intentos: 0,
      referenciaMp: null,
      createdAt: new Date(),
      realizadoAt: null,
      pedidoId: 'ped',
      Pedido: { numero: 7 },
      Pago: { medio },
    });
    const orders = jest.fn(() =>
      Promise.resolve([
        row('a', 'PENDIENTE_MANUAL', 'transferencia'),
        row('b', 'FALLIDO', 'MERCADOPAGO'),
      ]),
    );
    const tx = {
      reembolso: { findMany: jest.fn(() => Promise.resolve([])) },
      reembolsoPedido: { findMany: orders },
    };
    const db = { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) };
    const tray = new RefundsTrayService({ forCompany: () => db } as never);
    const rows = await tray.list('biz');
    expect(orders).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { businessId: 'biz', estado: { in: ['PENDIENTE_MANUAL', 'FALLIDO'] } },
      }),
    );
    expect(rows.map((r) => [r.id, r.medio, r.accion])).toEqual(
      expect.arrayContaining([
        ['a', 'transferencia', 'manual'],
        ['b', 'MERCADOPAGO', 'reintentar'],
      ]),
    );
  });
});
