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
 * SSD-PROC-001 D-PROC-03 and D-PROC-09 (Owner, 2026-12-19), end to end against the real API and
 * database: an order gets a number per business when it is issued (trigger Compra_numerar), a
 * draft can be edited, a draft or an issued order with nothing received can be cancelled with a
 * reason, and a partly received order can be closed with goods missing, keeping its saldo.
 */
describe('D-PROC-09 — número de orden, editar, cancelar y cerrar', () => {
  const PORT = '3512';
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
      data: { nombre: `D-PROC-09 ${suffix}`, slug: `d-proc-09-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    const email = `d-proc-09-owner-${suffix}@example.test`;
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
    productId = (await createStoreProduct(prisma, shop.id, 'D-PROC-09', 'P', suffix)).id;

    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id];
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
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

  it('NC-01: a draft has no number; issuing numbers the orders 1, 2… within the business', async () => {
    const draft = await draftOrder(1, 10);
    expect((await purchaseRow(draft)).numero).toBeNull();
    const first = await issuedOrder(1, 10);
    const second = await issuedOrder(1, 10);
    expect((await purchaseRow(first.id)).numero).toBe(1);
    expect((await purchaseRow(second.id)).numero).toBe(2);
    // Whatever path writes an issued order, the database numbers it.
    const direct = await prisma.compra.create({
      data: {
        businessId: shop.id,
        proveedorId: supplierId,
        usuarioId: owner.usuarioId,
        estado: 'EMITIDA',
        total: 0,
      },
    });
    expect(direct.numero).toBe(3);
  });

  it('NC-02: issuing the same order twice at once issues it once, with one number', async () => {
    const draft = await draftOrder(1, 10);
    const results = await Promise.all([1, 2].map(() => api('post', `/compras/${draft}/emitir`)));
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 400]);
    const numbers = await prisma.compra.findMany({
      where: { businessId: shop.id, numero: { not: null } },
      select: { numero: true },
    });
    expect(new Set(numbers.map((n) => n.numero)).size).toBe(numbers.length);
  });

  it('NC-03: a draft is edited (lines replaced, total recomputed); an issued order is not', async () => {
    const draft = await draftOrder(2, 100);
    const edited = await api('patch', `/compras/${draft}`)
      .send({ items: [{ productoId: productId, cantidadPedida: 5, costoUnitario: 30 }] })
      .expect(200);
    expect(edited.body.CompraItem).toHaveLength(1);
    expect(Number(edited.body.CompraItem[0].cantidadPedida)).toBe(5);
    expect((await purchaseRow(draft)).total.toString()).toBe('150');

    const issued = await issuedOrder(1, 10);
    await api('patch', `/compras/${issued.id}`)
      .send({ fechaRecepcionEsperada: '2027-01-10' })
      .expect(400);
  });

  it('NC-04: a draft is cancelled with a reason and never gets a number', async () => {
    const draft = await draftOrder(1, 10);
    await api('post', `/compras/${draft}/cancelar`).send({ motivo: 'ok' }).expect(400);
    const res = await api('post', `/compras/${draft}/cancelar`)
      .send({ motivo: '  Pedido duplicado  ' })
      .expect(200);
    expect(res.body.estado).toBe('CANCELADA');
    const row = await purchaseRow(draft);
    expect(row.motivoCierre).toBe('Pedido duplicado');
    expect(row.canceladaAt).not.toBeNull();
    expect(row.numero).toBeNull();
    await api('post', `/compras/${draft}/emitir`).expect(400);
  });

  it('NC-05: an issued order with nothing received is cancelled, keeps its number and cannot be received', async () => {
    const order = await issuedOrder(4, 10);
    const numero = (await purchaseRow(order.id)).numero;
    await api('post', `/compras/${order.id}/cancelar`)
      .send({ motivo: 'El proveedor no tiene stock' })
      .expect(200);
    const row = await purchaseRow(order.id);
    expect(row.estado).toBe('CANCELADA');
    expect(row.numero).toBe(numero);
    await api('post', `/compras/${order.id}/recepciones`)
      .send({ items: [{ compraItemId: order.itemId, cantidadRecibida: 1 }] })
      .expect(400);
  });

  it('NC-06: with goods received it cannot be cancelled; closed with goods missing it keeps its saldo', async () => {
    const order = await issuedOrder(10, 100);
    await api('post', `/compras/${order.id}/recepciones`)
      .send({ items: [{ compraItemId: order.itemId, cantidadRecibida: 6 }] })
      .expect(201);
    await api('post', `/compras/${order.id}/cancelar`)
      .send({ motivo: 'Ya no lo quiero' })
      .expect(400);

    const res = await api('post', `/compras/${order.id}/cerrar`)
      .send({ motivo: 'El resto no llega' })
      .expect(200);
    expect(res.body.estado).toBe('CERRADA');
    const row = await purchaseRow(order.id);
    expect(row.saldo.toString()).toBe('600');
    expect(row.cerradaAt).not.toBeNull();
    await api('post', `/compras/${order.id}/recepciones`)
      .send({ items: [{ compraItemId: order.itemId, cantidadRecibida: 1 }] })
      .expect(400);
    // What was received is still owed and can be paid.
    await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 600, medioPago: 'Transferencia', referencia: 'OP-1' })
      .expect(201);
  });

  it('NC-07: a fully received order is not closed', async () => {
    const order = await issuedOrder(2, 10);
    await api('post', `/compras/${order.id}/recepciones`)
      .send({ items: [{ compraItemId: order.itemId, cantidadRecibida: 2 }] })
      .expect(201);
    await api('post', `/compras/${order.id}/cerrar`).send({ motivo: 'No corresponde' }).expect(400);
  });
});
