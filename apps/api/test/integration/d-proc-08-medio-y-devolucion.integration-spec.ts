import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * SSD-PROC-001 D-PROC-07 and D-PROC-08 (Owner, 2026-12-19), end to end against the real API and
 * database: a supplier payment is one of four methods (a cheque or a transfer carries its
 * number, the old free text is still read), and a return to the supplier lowers the order's
 * saldo by what was returned at the purchase line's cost, once per key, never below 0.
 */
describe('D-PROC-07/08 — medio de pago y devolución que baja el saldo', () => {
  const PORT = '3513';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string };
  let owner: { usuarioId: string; auth: string };
  let supplierId: string;
  let productId: string;

  const api = (method: 'get' | 'post' | 'patch', path: string) =>
    request(BASE)[method](path).set('Authorization', owner.auth);

  const purchaseRow = (id: string) => prisma.compra.findUniqueOrThrow({ where: { id } });

  /** Creates a draft order of `cantidad` units at `costo` each; returns its id. */
  async function draftOrder(cantidad: number, costo: number) {
    const created = await api('post', '/compras')
      .send({
        proveedorId: supplierId,
        items: [{ productoId: productId, cantidadPedida: cantidad, costoUnitario: costo }],
      })
      .expect(201);
    return created.body.id as string;
  }

  /** Creates and issues an order of `cantidad` units at `costo` each; returns ids. */
  async function issuedOrder(cantidad: number, costo: number) {
    const created = await api('post', '/compras')
      .send({
        proveedorId: supplierId,
        items: [{ productoId: productId, cantidadPedida: cantidad, costoUnitario: costo }],
      })
      .expect(201);
    await api('post', `/compras/${created.body.id}/emitir`).expect(200);
    return { id: created.body.id as string, itemId: created.body.CompraItem[0].id as string };
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    shop = await prisma.empresa.create({
      data: { nombre: `D-PROC-08 ${suffix}`, slug: `d-proc-08-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    const email = `d-proc-08-owner-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: shop.id, nombre: 'owner', email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: 'owner', usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: shop.id, role: 'OWNER', status: 'ACTIVE' },
    });
    const legacy = ['compras.gestionar', 'compras.ver'];
    await seedUsuarioPermissions(prisma, [usuario.id], legacy);
    owner = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: 'owner', businessId: shop.id, permisos: legacy })}`,
    };
    supplierId = (
      await prisma.proveedor.create({
        data: { businessId: shop.id, nombre: `Distribuidora ${suffix}` },
        select: { id: true },
      })
    ).id;
    productId = (await createStoreProduct(prisma, shop.id, 'D-PROC-08', 'P', suffix)).id;

    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id];
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.devolucionProveedorItem.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.devolucionProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.pagoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.recepcionCompra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compraItem.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.productoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuario.deleteMany({ where: { id: owner.usuarioId } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  /** An issued order with all of it received; returns ids. */
  async function receivedOrder(cantidad: number, costo: number) {
    const order = await issuedOrder(cantidad, costo);
    await api('post', `/compras/${order.id}/recepciones`)
      .send({ items: [{ compraItemId: order.itemId, cantidadRecibida: cantidad }] })
      .expect(201);
    return order;
  }

  /** The lot the order's receipt created (a return names the lot it takes from). */
  const lotOf = async (orderId: string) =>
    (
      await prisma.movimientoStock.findFirstOrThrow({
        where: { referenciaId: orderId, motivo: 'Compra' },
        select: { loteId: true },
      })
    ).loteId as string;

  const returnOf = async (orderId: string, cantidad: number, extra: object = {}) => ({
    motivo: 'Llegó vencido',
    // The client's cost is not what lowers the saldo (D-PROC-08 uses the purchase line's cost).
    items: [{ productoId: productId, loteId: await lotOf(orderId), cantidad, costoUnitario: 1 }],
    ...extra,
  });

  it('MD-01: a cheque or a transfer needs its number; the typed method is kept', async () => {
    const order = await receivedOrder(5, 100);
    const refused = await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 100, medio: 'CHEQUE' })
      .expect(400);
    expect(refused.body.message).toBe('Indicá el número de cheque.');
    await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 100, medio: 'TRANSFERENCIA' })
      .expect(400);
    await api('post', `/compras/${order.id}/pagos`).send({ monto: 100 }).expect(400);
    await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 100, medio: 'BITCOIN' })
      .expect(400);

    const paid = await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 100, medio: 'CHEQUE', referencia: ' 00012345 ' })
      .expect(201);
    expect(paid.body).toMatchObject({
      medio: 'CHEQUE',
      medioPago: 'Cheque',
      referencia: '00012345',
    });
  });

  it('MD-02: the old free text is still accepted and read as a method', async () => {
    const order = await receivedOrder(5, 100);
    const other = await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 50, medioPago: 'Mercado Pago' })
      .expect(201);
    expect(other.body).toMatchObject({ medio: 'OTRO', medioPago: 'Mercado Pago' });
    const transfer = await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 50, medioPago: 'transferencia', referencia: 'OP-9' })
      .expect(201);
    expect(transfer.body.medio).toBe('TRANSFERENCIA');
  });

  it('DV-01: a return lowers the saldo at the line cost and keeps the amount', async () => {
    const order = await receivedOrder(10, 100);
    expect((await purchaseRow(order.id)).saldo.toString()).toBe('1000');
    const res = await api('post', `/compras/${order.id}/devoluciones`)
      .send(await returnOf(order.id, 3))
      .expect(201);
    expect(Number(res.body.importe)).toBe(300);
    expect((await purchaseRow(order.id)).saldo.toString()).toBe('700');
  });

  it('DV-02: the same key twice records one return and lowers the saldo once', async () => {
    const order = await receivedOrder(10, 100);
    const body = await returnOf(order.id, 2, { idempotencyKey: `dev-${suffix}` });
    const first = await api('post', `/compras/${order.id}/devoluciones`).send(body).expect(201);
    const again = await api('post', `/compras/${order.id}/devoluciones`).send(body).expect(201);
    expect(again.body.id).toBe(first.body.id);
    expect(await prisma.devolucionProveedor.count({ where: { compraId: order.id } })).toBe(1);
    expect((await purchaseRow(order.id)).saldo.toString()).toBe('800');
  });

  it('DV-03: after paying, a return never leaves the saldo below 0', async () => {
    const order = await receivedOrder(10, 100);
    await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 900, medio: 'TRANSFERENCIA', referencia: 'OP-2' })
      .expect(201);
    await api('post', `/compras/${order.id}/devoluciones`)
      .send(await returnOf(order.id, 4))
      .expect(201);
    expect((await purchaseRow(order.id)).saldo.toString()).toBe('0');
  });

  it("DV-04: a return without a lot takes it from this order's lot (PROC-V13)", async () => {
    const order = await receivedOrder(10, 100);
    const lot = await lotOf(order.id);
    const before = await prisma.lote.findUniqueOrThrow({ where: { id: lot } });
    const res = await api('post', `/compras/${order.id}/devoluciones`)
      .send({
        motivo: 'Llegó roto',
        items: [{ productoId: productId, cantidad: 2, costoUnitario: 100 }],
      })
      .expect(201);
    expect(res.body.DevolucionProveedorItem[0].loteId).toBe(lot);
    const after = await prisma.lote.findUniqueOrThrow({ where: { id: lot } });
    expect(Number(before.cantidad) - Number(after.cantidad)).toBe(2);
    expect((await purchaseRow(order.id)).saldo.toString()).toBe('800');
  });

  it("DV-05: a return of more than this order's lot holds is refused and changes nothing", async () => {
    const order = await receivedOrder(3, 100);
    await api('post', `/compras/${order.id}/devoluciones`)
      .send({
        motivo: 'Llegó roto',
        items: [{ productoId: productId, cantidad: 4, costoUnitario: 100 }],
      })
      .expect(400);
    expect(await prisma.devolucionProveedor.count({ where: { compraId: order.id } })).toBe(0);
    expect((await purchaseRow(order.id)).saldo.toString()).toBe('300');
  });
});
