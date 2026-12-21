import { NotFoundException } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { OrdersService } from '../../src/orders/orders.service';
import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * SSD-ORD-001 D-ORD-06 A (Owner, 2026-12-21). The steps of an order come from the audit trail,
 * as the process event log reads them: the order's arrival, then every change of state with
 * who made it. Names follow the audit rule; another business's order is not found.
 */
describe('P33-3 — historial de estados del pedido', () => {
  let prisma: PrismaService;
  let orders: OrdersService;
  let company: string;
  let other: string;
  let staff: string;
  let order: string;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const scoped = new CompanyScopedPrismaService(prisma);
    orders = new OrdersService(scoped, new InventoryService(scoped));
    const suffix = Date.now();
    company = (
      await prisma.empresa.create({
        data: { nombre: `P33-3 ${suffix}`, slug: `p33-3-${suffix}`, configuracion: {} },
      })
    ).id;
    other = (
      await prisma.empresa.create({
        data: { nombre: `P33-3 otro ${suffix}`, slug: `p33-3-otro-${suffix}`, configuracion: {} },
      })
    ).id;
    staff = (
      await prisma.usuario.create({
        data: { businessId: company, nombre: 'Ana P33-3', email: `p33-3-${suffix}@example.test` },
      })
    ).id;
    const customer = (
      await prisma.cliente.create({ data: { businessId: company, nombre: 'Cliente P33-3' } })
    ).id;
    order = (
      await prisma.pedido.create({
        data: {
          businessId: company,
          clienteId: customer,
          estado: 'RECIBIDO',
          canalOrigen: 'web',
          total: 500,
        },
      })
    ).id;
    await orders.updateStatus(order, company, { estado: 'CONFIRMADO' } as never, staff);
  });

  afterAll(async () => {
    for (const businessId of [company, other]) {
      await prisma.auditLog.deleteMany({ where: { businessId } });
      await prisma.pedido.deleteMany({ where: { businessId } });
      await prisma.cliente.deleteMany({ where: { businessId } });
      await prisma.usuario.deleteMany({ where: { businessId } });
    }
    await prisma.empresa.deleteMany({ where: { id: { in: [company, other] } } });
    await prisma.$disconnect();
  });

  it('lists the arrival and the confirmation, with who confirmed it', async () => {
    const steps = await orders.history(order, company, { usuarioId: staff, todo: false });
    expect(steps.map((s) => [s.desde, s.estado, s.persona?.nombre ?? null])).toEqual([
      [null, 'RECIBIDO', null],
      ['RECIBIDO', 'CONFIRMADO', 'Ana P33-3'],
    ]);
  });

  it('someone else without the whole trail sees the step, not the name', async () => {
    const steps = await orders.history(order, company, { usuarioId: 'otra', todo: false });
    expect(steps[1]).toMatchObject({ estado: 'CONFIRMADO', persona: null });
  });

  it('another business’s order is not found', async () => {
    await expect(orders.history(order, other, { usuarioId: staff, todo: true })).rejects.toThrow(
      NotFoundException,
    );
  });
});
