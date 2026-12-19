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
 * SSD-PROC-001 D-PROC-04, 13 and 14 (Owner, 2026-12-19), end to end against the real API and
 * database: the debt with the supplier is born when the goods arrive (what was received, at the
 * line's cost), so a purchase created and received through the API can be paid; amounts are
 * Decimal; a retried receipt or payment with the same key records nothing new; two receipts at
 * once never exceed what was ordered.
 *
 * Before this change a purchase was created with saldo 0 and every payment was refused with
 * «supera el saldo pendiente ($0.00)» (purchases.service.ts, `saldo ?? total` on a Decimal 0).
 */
describe('D-PROC-04 — saldo con el proveedor, pagos e idempotencia', () => {
  const PORT = '3511';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string };
  let owner: { usuarioId: string; auth: string };
  let supplierId: string;
  let productId: string;

  const api = (method: 'get' | 'post', path: string) =>
    request(BASE)[method](path).set('Authorization', owner.auth);

  const purchaseRow = (id: string) => prisma.compra.findUniqueOrThrow({ where: { id } });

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
      data: { nombre: `D-PROC-04 ${suffix}`, slug: `d-proc-04-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    const email = `d-proc-04-owner-${suffix}@example.test`;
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
    productId = (await createStoreProduct(prisma, shop.id, 'D-PROC-04', 'P', suffix)).id;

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

  it('SP-01: an order with nothing received owes nothing, so a payment is refused', async () => {
    const order = await issuedOrder(10, 1000);
    const row = await purchaseRow(order.id);
    expect(row.total.toString()).toBe('10000');
    expect(row.saldo.toString()).toBe('0');
    const refused = await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 1, medioPago: 'Transferencia', referencia: 'OP-1' })
      .expect(400);
    expect(refused.body.message).toContain('supera el saldo pendiente ($0.00)');
    expect(await prisma.pagoProveedor.count({ where: { compraId: order.id } })).toBe(0);
  });

  it('SP-02: each receipt adds what arrived at the line cost; payments lower the saldo', async () => {
    const order = await issuedOrder(10, 1000);
    await api('post', `/compras/${order.id}/recepciones`)
      .send({ items: [{ compraItemId: order.itemId, cantidadRecibida: 4 }] })
      .expect(201);
    expect((await purchaseRow(order.id)).saldo.toString()).toBe('4000');

    await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 2500, medioPago: 'Transferencia', referencia: 'OP-1' })
      .expect(201);
    let row = await purchaseRow(order.id);
    expect(row.saldo.toString()).toBe('1500');
    expect(row.totalPagado.toString()).toBe('2500');

    await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 1500.01, medioPago: 'Transferencia', referencia: 'OP-1' })
      .expect(400);

    await api('post', `/compras/${order.id}/recepciones`)
      .send({ items: [{ compraItemId: order.itemId, cantidadRecibida: 6 }] })
      .expect(201);
    row = await purchaseRow(order.id);
    expect(row.estado).toBe('RECIBIDA');
    expect(row.saldo.toString()).toBe('7500');

    await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 7500, medioPago: 'Cheque', referencia: 'CH-1' })
      .expect(201);
    row = await purchaseRow(order.id);
    expect(row.saldo.toString()).toBe('0');
    expect(row.totalPagado.toString()).toBe('10000');
  });

  it('SP-03: cents add up exactly (Decimal, no floating-point leftovers)', async () => {
    const order = await issuedOrder(3, 0.1);
    await api('post', `/compras/${order.id}/recepciones`)
      .send({ items: [{ compraItemId: order.itemId, cantidadRecibida: 3 }] })
      .expect(201);
    expect((await purchaseRow(order.id)).saldo.toString()).toBe('0.3');
    await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 0.1, medioPago: 'Transferencia', referencia: 'OP-1' })
      .expect(201);
    await api('post', `/compras/${order.id}/pagos`)
      .send({ monto: 0.2, medioPago: 'Transferencia', referencia: 'OP-1' })
      .expect(201);
    expect((await purchaseRow(order.id)).saldo.toString()).toBe('0');
  });

  it('SP-04: the same key twice records one receipt and one payment', async () => {
    const order = await issuedOrder(10, 100);
    const receipt = {
      items: [{ compraItemId: order.itemId, cantidadRecibida: 5 }],
      idempotencyKey: `rec-${suffix}`,
    };
    const first = await api('post', `/compras/${order.id}/recepciones`).send(receipt).expect(201);
    const again = await api('post', `/compras/${order.id}/recepciones`).send(receipt).expect(201);
    expect(again.body.id).toBe(first.body.id);
    expect(await prisma.recepcionCompra.count({ where: { compraId: order.id } })).toBe(1);
    expect(
      await prisma.movimientoStock.count({ where: { referenciaId: order.id, motivo: 'Compra' } }),
    ).toBe(1);
    let row = await purchaseRow(order.id);
    expect(row.saldo.toString()).toBe('500');

    const payment = {
      monto: 200,
      medioPago: 'Transferencia',
      referencia: 'OP-1',
      idempotencyKey: `pay-${suffix}`,
    };
    const paid = await api('post', `/compras/${order.id}/pagos`).send(payment).expect(201);
    const repaid = await api('post', `/compras/${order.id}/pagos`).send(payment).expect(201);
    expect(repaid.body.id).toBe(paid.body.id);
    expect(await prisma.pagoProveedor.count({ where: { compraId: order.id } })).toBe(1);
    row = await purchaseRow(order.id);
    expect(row.saldo.toString()).toBe('300');

    // The same key on another purchase is not a retry.
    const other = await issuedOrder(1, 100);
    await api('post', `/compras/${other.id}/recepciones`)
      .send({ ...receipt, items: [{ compraItemId: other.itemId, cantidadRecibida: 1 }] })
      .expect(409);
  });

  it('SP-05: two receipts at once never exceed what was ordered', async () => {
    const order = await issuedOrder(10, 100);
    const results = await Promise.all(
      [1, 2].map(() =>
        api('post', `/compras/${order.id}/recepciones`).send({
          items: [{ compraItemId: order.itemId, cantidadRecibida: 8 }],
        }),
      ),
    );
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 400]);
    const item = await prisma.compraItem.findUniqueOrThrow({ where: { id: order.itemId } });
    expect(Number(item.cantidadRecibida)).toBe(8);
    expect((await purchaseRow(order.id)).saldo.toString()).toBe('800');
  });

  it('SP-06: two payments at once never add up to more than the saldo', async () => {
    const order = await issuedOrder(10, 100);
    await api('post', `/compras/${order.id}/recepciones`)
      .send({ items: [{ compraItemId: order.itemId, cantidadRecibida: 10 }] })
      .expect(201);
    const results = await Promise.all(
      [1, 2].map(() =>
        api('post', `/compras/${order.id}/pagos`).send({
          monto: 700,
          medioPago: 'Transferencia',
          referencia: 'OP-1',
        }),
      ),
    );
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 400]);
    const row = await purchaseRow(order.id);
    expect(row.saldo.toString()).toBe('300');
    expect(row.totalPagado.toString()).toBe('700');
  });
});
