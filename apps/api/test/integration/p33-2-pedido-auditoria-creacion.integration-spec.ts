import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { OrderDeadlineService, LATE_REJECTION } from '../../src/orders/order-deadline.service';
import { OrdersService } from '../../src/orders/orders.service';
import { buildOrderEventLog } from '../../src/process-intelligence/order-event-log';
import { PrismaService } from '../../src/prisma/prisma.service';
import { StoreService } from '../../src/store/store.service';

/**
 * SSD-ORD-001 D-ORD-03 A (Owner, 2026-12-21). The birth of an order is in the audit trail
 * (PEDIDO_CREADO, no person: the system turns the paid checkout into the order), exactly once.
 * The order that expires unanswered was already audited by the sweep's cancellation, with no
 * person and its reason; this suite pins that too.
 */
describe('P33-2 — auditoría de creación y vencimiento del pedido', () => {
  let prisma: PrismaService;
  let store: StoreService;
  let deadline: OrderDeadlineService;
  let company: string;
  let customer: string;

  const checkout = () =>
    prisma.checkoutPedido.create({
      data: {
        businessId: company,
        clienteId: customer,
        canalOrigen: 'web',
        lineas: [],
        total: 700,
        venceAt: new Date(Date.now() + 60_000),
      },
    });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const scoped = new CompanyScopedPrismaService(prisma);
    const refundQueue = {
      enqueueForOrderInTransaction: () => Promise.resolve(1),
      processDue: () => Promise.resolve(),
    };
    const orders = new OrdersService(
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
        data: { nombre: `P33-2 ${suffix}`, slug: `p33-2-${suffix}`, configuracion: {} },
      })
    ).id;
    customer = (await prisma.cliente.create({ data: { businessId: company, nombre: 'Ana P33-2' } }))
      .id;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { businessId: company } });
    await prisma.checkoutPedido.deleteMany({ where: { businessId: company } });
    await prisma.reembolsoPedido.deleteMany({ where: { businessId: company } });
    await prisma.pago.deleteMany({ where: { businessId: company } });
    await prisma.pedido.deleteMany({ where: { businessId: company } });
    await prisma.cliente.deleteMany({ where: { businessId: company } });
    await prisma.empresa.deleteMany({ where: { id: company } });
    await prisma.$disconnect();
  });

  it('a paid checkout leaves one PEDIDO_CREADO, with no person, even if paid twice', async () => {
    const paid = await checkout();
    const first = await store.closeCheckout(company, paid.id);
    const again = await store.closeCheckout(company, paid.id);
    expect(first.created).toBe(true);
    expect(again.created).toBe(false);
    const rows = await prisma.auditLog.findMany({
      where: { businessId: company, accion: 'PEDIDO_CREADO' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      usuarioId: null,
      entidadAfectada: 'Pedido',
      entidadId: first.order!.id,
    });
    expect(rows[0].valoresPosteriores).toMatchObject({
      numero: first.order!.numero,
      total: 700,
      canalOrigen: 'web',
      checkoutId: paid.id,
    });
  });

  it('the creation entry is not a transition in the process event log', async () => {
    const order = await prisma.pedido.findFirstOrThrow({ where: { businessId: company } });
    const audit = await prisma.auditLog.findMany({
      where: { businessId: company, entidadAfectada: 'Pedido', entidadId: order.id },
    });
    const log = buildOrderEventLog([{ id: order.id, createdAt: order.createdAt }], audit);
    expect(log.map((e) => e.activity)).toEqual(['RECIBIDO']);
    expect(log[0].motivo).toBeUndefined();
  });

  it('an order nobody accepted in time is cancelled by the sweep, audited with no person', async () => {
    const order = await prisma.pedido.findFirstOrThrow({ where: { businessId: company } });
    await prisma.pedido.update({
      where: { id: order.id },
      data: { aceptarAntes: new Date(Date.now() - 1000) },
    });
    await deadline.rejectLate();
    const [cancel] = await prisma.auditLog.findMany({
      where: { businessId: company, entidadId: order.id, accion: 'CANCELAR_ORDEN' },
    });
    expect(cancel).toMatchObject({ usuarioId: null, motivo: LATE_REJECTION });
  });
});
