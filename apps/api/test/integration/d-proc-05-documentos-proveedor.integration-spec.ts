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
 * SPEC-PROC-001 D-PROC-05 and D-PROC-20 (Owner, 2026-12-19) with D-DOC-13, D-DOC-15 and D-DOC-17
 * (Owner, 2026-12-28), end to end against the real API and database: a supplier document is
 * applied to its orders and fixes what is owed, an invoice replaces the delivery note, a credit
 * note does not take off twice what a return already took off, the number is unique, and the
 * orders to pay are grouped by due date.
 */
describe('D-PROC-05/20 — documentos del proveedor y «A pagar»', () => {
  const PORT = '3516';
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

  const audit = (entidadId: string) =>
    prisma.auditLog.findMany({
      where: { businessId: shop.id, entidadId },
      orderBy: { createdAt: 'asc' },
    });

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
      data: { nombre: `D-PROC-05 ${suffix}`, slug: `d-proc-05-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    const email = `d-proc-05-owner-${suffix}@example.test`;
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
        data: { businessId: shop.id, nombre: `Distribuidora ${suffix}`, plazoPagoDias: 30 },
        select: { id: true },
      })
    ).id;
    productId = (await createStoreProduct(prisma, shop.id, 'D-PROC-05', 'P', suffix)).id;

    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id];
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.documentoProveedorCompra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.documentoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.pagoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.devolucionProveedorItem.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.devolucionProveedor.deleteMany({ where: { businessId: { in: companies } } });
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

  /** An issued order of `cantidad` units at `costo`, with `recibir` of them received. */
  async function receivedOrder(cantidad: number, costo: number, recibir: number) {
    const order = await issuedOrder(cantidad, costo);
    const reception = await api('post', `/compras/${order.id}/recepciones`)
      .send({ items: [{ compraItemId: order.itemId, cantidadRecibida: recibir }] })
      .expect(201);
    return { ...order, lote: reception.body.MovimientoStock[0].loteId as string };
  }

  const saldo = async (id: string) =>
    Number((await prisma.compra.findUniqueOrThrow({ where: { id } })).saldo);

  let numero = 100;
  const doc = (compras: Array<{ compraId: string; importeAplicado: number }>, extra = {}) => {
    numero += 1;
    return {
      tipo: 'FACTURA',
      letra: 'A',
      puntoVenta: 8,
      numero,
      fecha: '2026-12-20',
      importe: compras.reduce((s, c) => s + c.importeAplicado, 0),
      compras,
      ...extra,
    };
  };

  it('DP-01: an invoice equal to what was received keeps the debt and is due in the supplier days (CA-V11-2)', async () => {
    const order = await receivedOrder(10, 100, 10);
    const res = await api('post', `/proveedores/${supplierId}/documentos`)
      .send(doc([{ compraId: order.id, importeAplicado: 1000 }]))
      .expect(201);
    expect(res.body.etiqueta).toMatch(/^Factura A 0008-\d{8}$/);
    expect(res.body.vencimiento).toBe('2027-01-19');
    expect(await saldo(order.id)).toBe(1000);
    const listed = await api('get', `/compras/${order.id}/documentos`).expect(200);
    expect(listed.body.map((d: { id: string }) => d.id)).toEqual([res.body.id]);
    const trail = await audit(res.body.id);
    expect(trail.map((e) => e.accion)).toEqual(['DOCUMENTO_PROVEEDOR_CARGADO']);
  });

  it('DP-02: a different amount needs a reason and then fixes the debt (CA-V11-1)', async () => {
    const order = await receivedOrder(100, 100, 100);
    const body = doc([{ compraId: order.id, importeAplicado: 10500 }]);
    const refused = await api('post', `/proveedores/${supplierId}/documentos`)
      .send(body)
      .expect(400);
    expect(refused.body.code).toBe('DOCUMENT_ADJUSTMENT_REASON_REQUIRED');
    await api('post', `/proveedores/${supplierId}/documentos`)
      .send({ ...body, motivo: 'Flete' })
      .expect(201);
    expect(await saldo(order.id)).toBe(10500);
  });

  it('DP-03: the same number of the same supplier and type is refused (D-DOC-13, BR-PROC-028)', async () => {
    const order = await receivedOrder(2, 100, 2);
    const body = doc([{ compraId: order.id, importeAplicado: 200 }]);
    await api('post', `/proveedores/${supplierId}/documentos`).send(body).expect(201);
    const again = await api('post', `/proveedores/${supplierId}/documentos`).send(body).expect(409);
    expect(again.body.code).toBe('DOCUMENT_NUMBER_DUPLICATE');
    expect(await saldo(order.id)).toBe(200);
  });

  it('DP-04: the invoice replaces the delivery note (D-DOC-17)', async () => {
    const order = await receivedOrder(1, 100, 1);
    await api('post', `/proveedores/${supplierId}/documentos`)
      .send(
        doc([{ compraId: order.id, importeAplicado: 98 }], {
          tipo: 'REMITO',
          letra: 'X',
          motivo: 'Redondeo',
        }),
      )
      .expect(201);
    expect(await saldo(order.id)).toBe(98);
    await api('post', `/proveedores/${supplierId}/documentos`)
      .send(doc([{ compraId: order.id, importeAplicado: 105 }], { motivo: 'Precio nuevo' }))
      .expect(201);
    expect(await saldo(order.id)).toBe(105);
  });

  it('DP-05: a credit note does not take off again what a return took off (D-DOC-17)', async () => {
    const order = await receivedOrder(10, 100, 10);
    await api('post', `/compras/${order.id}/devoluciones`)
      .send({
        motivo: 'Vino roto',
        items: [{ productoId: productId, loteId: order.lote, cantidad: 2, costoUnitario: 100 }],
      })
      .expect(201);
    expect(await saldo(order.id)).toBe(800);
    await api('post', `/proveedores/${supplierId}/documentos`)
      .send(
        doc([{ compraId: order.id, importeAplicado: 300 }], {
          tipo: 'NOTA_CREDITO',
          motivo: 'Bonificación',
        }),
      )
      .expect(201);
    expect(await saldo(order.id)).toBe(700);
  });

  it('DP-06: one invoice over two orders must add up, and an order of another supplier is not found', async () => {
    const a = await receivedOrder(1, 50, 1);
    const b = await receivedOrder(1, 70, 1);
    const wrong = await api('post', `/proveedores/${supplierId}/documentos`)
      .send({
        ...doc([
          { compraId: a.id, importeAplicado: 50 },
          { compraId: b.id, importeAplicado: 70 },
        ]),
        importe: 100,
      })
      .expect(400);
    expect(wrong.body.code).toBe('DOCUMENT_AMOUNT_MISMATCH');
    await api('post', `/proveedores/${supplierId}/documentos`)
      .send(
        doc([
          { compraId: a.id, importeAplicado: 50 },
          { compraId: b.id, importeAplicado: 70 },
        ]),
      )
      .expect(201);
    const other = await prisma.proveedor.create({
      data: { businessId: shop.id, nombre: `Otro ${suffix}` },
      select: { id: true },
    });
    await api('post', `/proveedores/${other.id}/documentos`)
      .send(doc([{ compraId: a.id, importeAplicado: 50 }]))
      .expect(404);
  });

  it('DP-07: an invoice of an order with nothing received, or a saldo in favour, is refused', async () => {
    const order = await issuedOrder(1, 100);
    const nothing = await api('post', `/proveedores/${supplierId}/documentos`)
      .send(doc([{ compraId: order.id, importeAplicado: 100 }]))
      .expect(409);
    expect(nothing.body.code).toBe('DOCUMENT_NOTHING_RECEIVED');
    const paid = await receivedOrder(1, 100, 1);
    await api('post', `/compras/${paid.id}/pagos`)
      .send({ monto: 100, medioPago: 'Transferencia', referencia: 'OP-9' })
      .expect(201);
    const favour = await api('post', `/proveedores/${supplierId}/documentos`)
      .send(doc([{ compraId: paid.id, importeAplicado: 90 }], { motivo: 'Descuento' }))
      .expect(409);
    expect(favour.body.code).toBe('DOCUMENT_EXCEEDS_BALANCE');
  });

  it('DP-08: «A pagar» lists the orders with saldo by due date (CA-V14-1, CA-V14-2)', async () => {
    const res = await api('get', '/compras/a-pagar').expect(200);
    const rows = res.body.ordenes as Array<{ saldo: string; vencimiento: string; grupo: string }>;
    expect(rows.length).toBeGreaterThan(0);
    const total = rows.reduce((s, r) => s + Number(r.saldo), 0);
    expect(Number(res.body.total)).toBeCloseTo(total, 2);
    expect(rows.every((r) => Number(r.saldo) > 0)).toBe(true);
    const sorted = [...rows].map((r) => r.vencimiento).sort((a, b) => a.localeCompare(b));
    expect(rows.map((r) => r.vencimiento)).toEqual(sorted);
    // The invoices dated 2026-12-20 with 30 days are due 2027-01-19.
    expect(rows.some((r) => r.vencimiento === '2027-01-19')).toBe(true);
  });
});
