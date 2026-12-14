import { InventoryService } from '../../src/inventory/inventory.service';
import { OrderDeadlineService } from '../../src/orders/order-deadline.service';
import { OrdersService } from '../../src/orders/orders.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { StoreService } from '../../src/store/store.service';
import { OrderRefundsService } from '../../src/payments/mercadopago/order-refunds.service';

/**
 * P04-V03 (Owner, 2026-12-10): before accepting, the store asks the customer to change the order
 * (they accept it or cancel it within 24 h) or rejects it; the customer's notes reach the order.
 * Real database (enum values, constraints, the deadline sweep).
 */
describe('P33 — pedir cambio, rechazar y observaciones', () => {
  let prisma: PrismaService;
  let orders: OrdersService;
  let store: StoreService;
  let deadline: OrderDeadlineService;
  const refunds: Array<[string, string]> = [];
  let company: string;
  let customer: string;
  let staff: string;

  const paidOrder = () =>
    prisma.pedido
      .create({
        data: {
          businessId: company,
          clienteId: customer,
          estado: 'RECIBIDO',
          canalOrigen: 'web',
          total: 1000,
          aceptarAntes: new Date(Date.now() + 3 * 60_000),
        },
      })
      .then((p) => p.id);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const scoped = new CompanyScopedPrismaService(prisma);
    const refundQueue = {
      enqueueForOrderInTransaction: (
        _tx: unknown,
        _businessId: string,
        id: string,
        why: string,
      ) => {
        refunds.push([id, why]);
        return Promise.resolve(1);
      },
      processDue: () => Promise.resolve(),
    };
    orders = new OrdersService(
      scoped,
      new InventoryService(scoped),
      undefined,
      refundQueue as never,
    );
    store = new StoreService(scoped, new InventoryService(scoped), {} as never, {} as never);
    deadline = new OrderDeadlineService(prisma, orders, refundQueue as never);
    const suffix = Date.now();
    company = (
      await prisma.empresa.create({
        data: { nombre: `P33 ${suffix}`, slug: `p33-${suffix}`, configuracion: {} },
      })
    ).id;
    customer = (await prisma.cliente.create({ data: { businessId: company, nombre: 'Ana P33' } }))
      .id;
    staff = (
      await prisma.usuario.create({
        data: { businessId: company, nombre: 'Equipo P33', email: `p33-${suffix}@example.test` },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { businessId: company } });
    await prisma.checkoutPedido.deleteMany({ where: { businessId: company } });
    await prisma.reembolsoPedido.deleteMany({ where: { businessId: company } });
    await prisma.pago.deleteMany({ where: { businessId: company } });
    await prisma.pedido.deleteMany({ where: { businessId: company } });
    await prisma.cliente.deleteMany({ where: { businessId: company } });
    await prisma.usuario.deleteMany({ where: { businessId: company } });
    await prisma.empresa.deleteMany({ where: { id: company } });
    await prisma.$disconnect();
  });

  it('asks a change: the timer becomes 24 h; accepting brings it back for the store', async () => {
    const id = await paidOrder();
    const asked = await orders.requestChange(id, company, staff, 'No hay Fernet, ¿va Branca?');
    expect(asked).toMatchObject({
      estado: 'REQUIERE_MODIFICACION',
      motivoModificacion: 'No hay Fernet, ¿va Branca?',
    });
    const hours = (asked.aceptarAntes!.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    await expect(orders.requestChange(id, company, staff, 'otra vez')).rejects.toThrow(
      'antes de aceptarlo',
    );

    const back = await orders.acceptChange(id, company);
    expect(back.estado).toBe('RECIBIDO');
    expect(back.aceptarAntes!.getTime() - Date.now()).toBeLessThan(3 * 60_000 + 1000);
    await expect(orders.acceptChange(id, company)).rejects.toThrow('ya no está esperando');
  });

  it('the customer may cancel while answering, and the store may reject before accepting', async () => {
    const changed = await paidOrder();
    await orders.requestChange(changed, company, staff, 'Falta un producto');
    expect((await orders.cancelOrder(changed, company, null, 'No me sirve')).estado).toBe(
      'CANCELADO',
    );

    const rejected = await paidOrder();
    expect((await orders.reject(rejected, company, staff, 'Cerramos por hoy')).estado).toBe(
      'RECHAZADO',
    );
    expect(refunds).toContainEqual([changed, 'No me sirve']);
    expect(refunds).toContainEqual([rejected, 'Cerramos por hoy']);
    await expect(orders.reject(rejected, company, staff)).rejects.toThrow('antes de aceptarlo');
    await expect(orders.cancelOrder(rejected, company, null)).rejects.toThrow();
  });

  it('a change not answered in 24 h is cancelled and refunded by the sweep', async () => {
    const id = await paidOrder();
    await orders.requestChange(id, company, staff, 'Sin stock');
    await prisma.pedido.update({
      where: { id },
      data: { aceptarAntes: new Date(Date.now() - 1000) },
    });
    await deadline.rejectLate();
    expect((await prisma.pedido.findUniqueOrThrow({ where: { id } })).estado).toBe('CANCELADO');
    expect(refunds).toContainEqual([id, expect.stringContaining('24 horas')]);
  });

  it('persists the refund queue in the same transaction as cancel/reject and rolls it back with the transaction', async () => {
    const realRefunds = new OrderRefundsService(prisma, {} as never);
    const realOrders = new OrdersService(
      new CompanyScopedPrismaService(prisma),
      new InventoryService(new CompanyScopedPrismaService(prisma)),
      undefined,
      realRefunds,
    );

    const cancelledId = await paidOrder();
    await prisma.pago.create({
      data: {
        businessId: company,
        pedidoId: cancelledId,
        monto: 1000,
        medio: 'MERCADOPAGO',
        estado: 'APROBADO',
        referencia: 'mercadopago:cancel-atomicity',
      },
    });
    await realOrders.cancelOrder(cancelledId, company, null, 'Cancelación de prueba');
    const cancelledRefund = await prisma.reembolsoPedido.findFirstOrThrow({
      where: { businessId: company, pedidoId: cancelledId },
    });
    expect(cancelledRefund).toMatchObject({
      estado: 'PENDIENTE',
      motivo: 'Cancelación de prueba',
    });
    expect(Number(cancelledRefund.monto)).toBe(1000);

    const rejectedId = await paidOrder();
    await prisma.pago.create({
      data: {
        businessId: company,
        pedidoId: rejectedId,
        monto: 1000,
        medio: 'MERCADOPAGO',
        estado: 'APROBADO',
        referencia: 'mercadopago:reject-atomicity',
      },
    });
    await realOrders.reject(rejectedId, company, staff, 'Rechazo de prueba');
    const rejectedRefund = await prisma.reembolsoPedido.findFirstOrThrow({
      where: { businessId: company, pedidoId: rejectedId },
    });
    expect(rejectedRefund.estado).toBe('PENDIENTE');
    expect(rejectedRefund.motivo).toBe('Rechazo de prueba');

    const rollbackId = await paidOrder();
    await prisma.pago.create({
      data: {
        businessId: company,
        pedidoId: rollbackId,
        monto: 1000,
        medio: 'MERCADOPAGO',
        estado: 'APROBADO',
        referencia: 'mercadopago:rollback-atomicity',
      },
    });
    const scoped = new CompanyScopedPrismaService(prisma).forCompany(company);
    await expect(
      scoped.$transaction(async (tx) => {
        await realRefunds.enqueueForOrderInTransaction(
          tx as never,
          company,
          rollbackId,
          'Debe revertirse con la transacción',
        );
        throw new Error('forced transaction rollback');
      }),
    ).rejects.toThrow('forced transaction rollback');
    expect(
      await prisma.reembolsoPedido.count({
        where: { businessId: company, pedidoId: rollbackId },
      }),
    ).toBe(0);
  });

  it('the notes of the checkout reach the order, and the database caps them at 500', async () => {
    const checkout = await prisma.checkoutPedido.create({
      data: {
        businessId: company,
        clienteId: customer,
        canalOrigen: 'web',
        lineas: [],
        total: 500,
        observaciones: 'Sin hielo, timbre 2B',
        venceAt: new Date(Date.now() + 60_000),
      },
    });
    await store.closeCheckout(company, checkout.id);
    const order = await prisma.pedido.findFirstOrThrow({
      where: { idempotencyKey: `checkout:${checkout.id}` },
    });
    expect(order.observaciones).toBe('Sin hielo, timbre 2B');
    await expect(
      prisma.pedido.update({ where: { id: order.id }, data: { observaciones: 'x'.repeat(501) } }),
    ).rejects.toThrow();
  });
});
