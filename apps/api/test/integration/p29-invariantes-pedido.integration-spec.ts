import { InventoryService } from '../../src/inventory/inventory.service';
import { OrdersService } from '../../src/orders/orders.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { transitionCounts } from '../../src/process-intelligence/order-event-log';
import { OrderIntegrityService } from '../../src/process-intelligence/order-integrity.service';
import { businessReport, eventLogCsv } from '../../src/process-intelligence/process-report';
import { deleteOrderSales } from './helpers/store-catalog.fixture';

/**
 * Process Platform, phase 0 addendum 2 (A2.2, A2.3): the Order to Cash invariants hold after the
 * real flows (delivered, cancelled, failed delivery then cancelled), the checker catches a
 * planted violation, and the event log rebuilt from AuditLog matches what happened.
 */
describe('P29 — invariantes del pedido y event log (Process Platform)', () => {
  let prisma: PrismaService;
  let orders: OrdersService;
  let integrity: OrderIntegrityService;
  let suffix: number;
  let company: string;
  let user: string;
  let customer: string;
  let product: string;
  let lot: string;

  type Target = 'CONFIRMADO' | 'EN_CAMINO' | 'ENTREGADO' | 'ENTREGA_FALLIDA';
  const move = (orderId: string, estado: Target) =>
    orders.updateStatus(orderId, company, { estado }, user);

  const order = async (cantidad: number) =>
    (
      await prisma.pedido.create({
        data: {
          businessId: company,
          clienteId: customer,
          estado: 'RECIBIDO',
          canalOrigen: 'web',
          total: cantidad * 20,
          PedidoItem: { create: [{ productoId: product, cantidad, precioUnitario: 20 }] },
        },
      })
    ).id;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const scoped = new CompanyScopedPrismaService(prisma);
    orders = new OrdersService(scoped, new InventoryService(scoped));
    integrity = new OrderIntegrityService(scoped);
    suffix = Date.now();
    company = (
      await prisma.empresa.create({
        data: { nombre: `P29 ${suffix}`, slug: `p29-${suffix}`, configuracion: {} },
      })
    ).id;
    user = (
      await prisma.usuario.create({
        data: { businessId: company, nombre: 'P29', email: `p29-${suffix}@example.test` },
      })
    ).id;
    customer = (
      await prisma.cliente.create({
        data: {
          businessId: company,
          nombre: 'Cliente P29',
          email: `cliente-p29-${suffix}@example.test`,
        },
      })
    ).id;
    const familia = await prisma.familia.create({
      data: { businessId: company, nombre: `P29 F ${suffix}`, prefijo: 'PF' },
    });
    const subfamilia = await prisma.subfamilia.create({
      data: { businessId: company, familiaId: familia.id, nombre: 'General', prefijo: 'GEN' },
    });
    const tipo = await prisma.tipo.create({
      data: { businessId: company, subfamiliaId: subfamilia.id, nombre: 'General', prefijo: 'GEN' },
    });
    const subtipo = await prisma.subtipo.create({
      data: { businessId: company, tipoId: tipo.id, nombre: 'General', prefijo: 'GEN' },
    });
    product = (
      await prisma.producto.create({
        data: {
          businessId: company,
          nombre: `P29 Yerba ${suffix}`,
          codigoInterno: `P29-${suffix}`,
          familiaId: familia.id,
          subfamiliaId: subfamilia.id,
          tipoId: tipo.id,
          subtipoId: subtipo.id,
          unidadBase: 'UNIDAD',
          costo: 10,
          precioMinorista: 20,
          publicado: true,
        },
      })
    ).id;
    // As a stock entry does it: the lot and the movement that brought it (INV-4).
    lot = (
      await prisma.lote.create({
        data: { businessId: company, productoId: product, numeroLote: 'L-P29', cantidad: 20 },
      })
    ).id;
    await prisma.movimientoStock.create({
      data: {
        businessId: company,
        productoId: product,
        loteId: lot,
        tipoMovimiento: 'ENTRADA',
        causa: 'CARGA_INICIAL',
        cantidad: 20,
        motivo: 'Carga inicial P29',
        usuarioId: user,
        costoUnitario: 10,
      },
    });
  });

  afterAll(async () => {
    const empresaId = company;
    await prisma.auditLog.deleteMany({ where: { businessId: empresaId } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: empresaId } });
    await prisma.pago.deleteMany({ where: { businessId: empresaId } });
    await prisma.ventaItem.deleteMany({ where: { Venta: { businessId: empresaId } } });
    await deleteOrderSales(prisma, [empresaId]);
    await prisma.venta.deleteMany({ where: { businessId: empresaId } });
    await prisma.pedidoItem.deleteMany({ where: { businessId: empresaId } });
    await prisma.pedido.deleteMany({ where: { businessId: empresaId } });
    await prisma.cliente.deleteMany({ where: { businessId: empresaId } });
    await prisma.lote.deleteMany({ where: { businessId: empresaId } });
    await prisma.producto.deleteMany({ where: { businessId: empresaId } });
    await prisma.subtipo.deleteMany({ where: { businessId: empresaId } });
    await prisma.tipo.deleteMany({ where: { businessId: empresaId } });
    await prisma.subfamilia.deleteMany({ where: { businessId: empresaId } });
    await prisma.familia.deleteMany({ where: { businessId: empresaId } });
    await prisma.usuario.deleteMany({ where: { businessId: empresaId } });
    await prisma.empresa.deleteMany({ where: { id: empresaId } });
    await prisma.$disconnect();
  });

  it('the invariants hold after the real flows, and the event log tells what happened', async () => {
    const delivered = await order(2);
    await move(delivered, 'CONFIRMADO');
    await move(delivered, 'EN_CAMINO');
    // Paid online before delivery: on delivery the payment moves onto the order's sale (INV-2).
    await prisma.pago.create({
      data: {
        businessId: company,
        pedidoId: delivered,
        monto: 40,
        medio: 'MERCADOPAGO',
        estado: 'APROBADO',
      },
    });
    await move(delivered, 'ENTREGADO');

    const cancelled = await order(1);
    await move(cancelled, 'CONFIRMADO');
    await orders.cancelOrder(cancelled, company, user, 'El cliente ya no lo quiere');

    const failed = await order(3);
    await move(failed, 'CONFIRMADO');
    await move(failed, 'EN_CAMINO');
    await move(failed, 'ENTREGA_FALLIDA');
    await orders.cancelOrder(failed, company, user, 'No se pudo entregar');

    const pending = await order(1);

    expect(await integrity.check(company)).toEqual([]);

    const log = await integrity.eventLog(company);
    const path = (id: string) => log.filter((e) => e.caseId === id).map((e) => e.activity);
    expect(path(delivered)).toEqual(['RECIBIDO', 'CONFIRMADO', 'EN_CAMINO', 'ENTREGADO']);
    expect(path(cancelled)).toEqual(['RECIBIDO', 'CONFIRMADO', 'CANCELADO']);
    expect(path(failed)).toEqual([
      'RECIBIDO',
      'CONFIRMADO',
      'EN_CAMINO',
      'ENTREGA_FALLIDA',
      'CANCELADO',
    ]);
    expect(path(pending)).toEqual(['RECIBIDO']);
    expect(log.find((e) => e.caseId === cancelled && e.activity === 'CANCELADO')).toMatchObject({
      motivo: 'El cliente ya no lo quiere',
      actorId: user,
    });
    expect(transitionCounts(log).get('RECIBIDO->CONFIRMADO')).toBe(3);
  });

  it('catches an order marked delivered behind the services back', async () => {
    const forged = (
      await prisma.pedido.create({
        data: {
          businessId: company,
          clienteId: customer,
          estado: 'ENTREGADO',
          canalOrigen: 'web',
          total: 20,
          PedidoItem: { create: [{ productoId: product, cantidad: 1, precioUnitario: 20 }] },
        },
      })
    ).id;

    const found = (await integrity.check(company)).filter((v) => v.id === forged);
    expect(found.map((v) => v.invariant).sort((a, b) => a.localeCompare(b))).toEqual([
      'INV-1',
      'INV-3',
    ]);

    await prisma.pedidoItem.deleteMany({ where: { pedidoId: forged } });
    await prisma.pedido.delete({ where: { id: forged } });
  });

  it('catches an overpaid sale and a lot that drifted from its movements', async () => {
    const sale = await prisma.venta.findFirstOrThrow({
      where: { businessId: company, pedidoId: { not: null } },
    });
    const extra = await prisma.pago.create({
      data: {
        businessId: company,
        ventaId: sale.id,
        monto: 1,
        medio: 'efectivo',
        estado: 'APROBADO',
      },
    });
    await prisma.lote.update({ where: { id: lot }, data: { cantidad: { increment: 1 } } });

    const found = await integrity.check(company);
    expect(found).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ invariant: 'INV-2', id: sale.id }),
        expect.objectContaining({ invariant: 'INV-4', id: lot }),
      ]),
    );

    await prisma.pago.delete({ where: { id: extra.id } });
    await prisma.lote.update({ where: { id: lot }, data: { cantidad: { decrement: 1 } } });
    expect(await integrity.check(company)).toEqual([]);
  });

  it('reports a Business and exports its event log as CSV, with no personal data', async () => {
    const { report, log } = await businessReport(integrity, company);
    expect(report).toMatchObject({ businessId: company, violaciones: {}, detalle: [] });
    expect(report.pedidos).toBeGreaterThanOrEqual(4);
    expect(report.eventos).toBe(log.length);

    const text = eventLogCsv([{ businessId: company, log }]);
    const csv = text.trim().split(/\n/);
    expect(csv[0]).toBe('empresa_id,case_id,activity,from_state,timestamp,actor_id,source');
    expect(csv).toHaveLength(log.length + 1);
    expect(text).not.toContain('El cliente ya no lo quiere');
  });
});
