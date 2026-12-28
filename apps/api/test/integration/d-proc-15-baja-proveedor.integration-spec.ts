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
import { isValidCuit } from '../../src/purchases/cuit';

/**
 * SPEC-PROC-001 D-PROC-15 and D-PROC-17 (Owner, 2026-12-19), end to end against the real API and
 * database: a supplier is deactivated with a reason and reactivated; while inactive it cannot get
 * a new order nor group the purchase suggestion, and its open orders go on; the CUIT is unique
 * per business (BR-PROC-003); every supplier write leaves its audit entry.
 */
describe('D-PROC-15/17 — baja de proveedor, CUIT único y auditoría de Compras', () => {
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

  /** The first valid CUIT after `from` (11 digits; the last one is the check digit). */
  function validCuit(from: number) {
    for (let n = from; ; n += 1) {
      const cuit = `20${String(n).padStart(8, '0')}`;
      for (let digit = 0; digit <= 9; digit += 1) {
        if (isValidCuit(`${cuit}${digit}`)) return `${cuit}${digit}`;
      }
    }
  }

  const audit = (entidadId: string) =>
    prisma.auditLog.findMany({
      where: { businessId: shop.id, entidadId },
      orderBy: { createdAt: 'asc' },
    });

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
      data: { nombre: `D-PROC-15 ${suffix}`, slug: `d-proc-15-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    const email = `d-proc-15-owner-${suffix}@example.test`;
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
    productId = (await createStoreProduct(prisma, shop.id, 'D-PROC-15', 'P', suffix)).id;

    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id];
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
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

  it('BP-01: creating and editing a supplier leaves its audit entry, with before and after', async () => {
    const created = await api('post', '/proveedores')
      .send({ nombre: `Mayorista ${suffix}`, plazoPagoDias: 15 })
      .expect(201);
    await api('patch', `/proveedores/${created.body.id}`).send({ plazoPagoDias: 30 }).expect(200);
    const entries = await audit(created.body.id);
    expect(entries.map((e) => e.accion)).toEqual(['PROVEEDOR_CREADO', 'PROVEEDOR_EDITADO']);
    expect(entries[0].usuarioId).toBe(owner.usuarioId);
    expect(entries[1].valoresAnteriores).toMatchObject({ plazoPagoDias: 15 });
    expect(entries[1].valoresPosteriores).toMatchObject({ plazoPagoDias: 30 });
  });

  it('BP-02: a CUIT already used by another supplier of the business answers 409 naming it', async () => {
    const cuit = validCuit(suffix % 90_000_000);
    const first = await api('post', '/proveedores')
      .send({ nombre: `Con CUIT ${suffix}`, cuit })
      .expect(201);
    const again = await api('post', '/proveedores')
      .send({ nombre: `Otro con CUIT ${suffix}`, cuit })
      .expect(409);
    expect(again.body).toMatchObject({ code: 'PROVEEDOR_CUIT_DUPLICADO' });
    expect(again.body.message).toContain(`Con CUIT ${suffix}`);
    await api('patch', `/proveedores/${supplierId}`).send({ cuit }).expect(409);
    // Two at once with a new CUIT: the database index lets one in, the other gets the same 409.
    const fresh = validCuit((suffix % 90_000_000) + 7);
    const both = await Promise.all(
      ['A', 'B'].map((tag) =>
        api('post', '/proveedores').send({ nombre: `A la vez ${tag} ${suffix}`, cuit: fresh }),
      ),
    );
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 409)?.body).toMatchObject({
      code: 'PROVEEDOR_CUIT_DUPLICADO',
    });
    // Its own CUIT again is not a duplicate.
    await api('patch', `/proveedores/${first.body.id}`).send({ cuit }).expect(200);
  });

  it('BP-03: an inactive supplier gets no new order; its open order is still received', async () => {
    const open = await api('post', '/compras')
      .send({
        proveedorId: supplierId,
        items: [{ productoId: productId, cantidadPedida: 2, costoUnitario: 10 }],
      })
      .expect(201);
    await api('post', `/compras/${open.body.id}/emitir`).expect(200);

    await api('post', `/proveedores/${supplierId}/baja`).send({ motivo: 'x' }).expect(400);
    const off = await api('post', `/proveedores/${supplierId}/baja`)
      .send({ motivo: 'Dejó de vendernos' })
      .expect(200);
    expect(off.body).toMatchObject({ activo: false, bajaMotivo: 'Dejó de vendernos' });
    await api('post', `/proveedores/${supplierId}/baja`).send({ motivo: 'Otra vez' }).expect(409);

    await api('post', '/compras')
      .send({
        proveedorId: supplierId,
        items: [{ productoId: productId, cantidadPedida: 1, costoUnitario: 10 }],
      })
      .expect(409);
    await api('post', `/compras/${open.body.id}/recepciones`)
      .send({ items: [{ compraItemId: open.body.CompraItem[0].id, cantidadRecibida: 2 }] })
      .expect(201);

    const listed = await api('get', '/proveedores').expect(200);
    expect(listed.body.find((s: { id: string }) => s.id === supplierId)).toMatchObject({
      activo: false,
    });
  });

  it('BP-04: the suggestion does not group by an inactive usual supplier', async () => {
    await prisma.producto.update({ where: { id: productId }, data: { stockMinimo: 1000 } });
    await prisma.productoProveedor.upsert({
      where: { productoId_proveedorId: { productoId: productId, proveedorId: supplierId } },
      create: {
        businessId: shop.id,
        productoId: productId,
        proveedorId: supplierId,
        habitual: true,
      },
      update: { habitual: true },
    });
    const groups = await api('get', '/sugerencia-compra').expect(200);
    const product = groups.body.find((g: { productos: Array<{ productoId: string }> }) =>
      g.productos.some((p) => p.productoId === productId),
    );
    expect(product?.proveedor).toBeNull();
  });

  it('BP-05: reactivating brings it back, and every step is in the audit trail', async () => {
    const on = await api('post', `/proveedores/${supplierId}/reactivar`).expect(200);
    expect(on.body).toMatchObject({ activo: true, bajaMotivo: null });
    await api('post', `/proveedores/${supplierId}/reactivar`).expect(409);
    await api('post', '/compras')
      .send({
        proveedorId: supplierId,
        items: [{ productoId: productId, cantidadPedida: 1, costoUnitario: 10 }],
      })
      .expect(201);
    const entries = await audit(supplierId);
    const baja = entries.find((e) => e.accion === 'PROVEEDOR_BAJA');
    expect(baja?.motivo).toBe('Dejó de vendernos');
    expect(entries.map((e) => e.accion)).toContain('PROVEEDOR_REACTIVADO');
  });

  it('BP-06: an order leaves an audit entry at every step, with its actor and reason', async () => {
    const created = await api('post', '/compras')
      .send({
        proveedorId: supplierId,
        items: [{ productoId: productId, cantidadPedida: 4, costoUnitario: 25 }],
      })
      .expect(201);
    const id = created.body.id as string;
    await api('patch', `/compras/${id}`)
      .send({ items: [{ productoId: productId, cantidadPedida: 3, costoUnitario: 25 }] })
      .expect(200);
    await api('post', `/compras/${id}/emitir`).expect(200);
    const order = await api('get', `/compras/${id}`).expect(200);
    const reception = await api('post', `/compras/${id}/recepciones`)
      .send({ items: [{ compraItemId: order.body.CompraItem[0].id, cantidadRecibida: 2 }] })
      .expect(201);
    const payment = await api('post', `/compras/${id}/pagos`)
      .send({ monto: 20, medioPago: 'Transferencia', referencia: 'OP-2' })
      .expect(201);
    const lote = reception.body.MovimientoStock[0].loteId as string;
    const back = await api('post', `/compras/${id}/devoluciones`)
      .send({
        motivo: 'Vino roto',
        items: [{ productoId: productId, loteId: lote, cantidad: 1, costoUnitario: 25 }],
      })
      .expect(201);
    await api('post', `/compras/${id}/cerrar`).send({ motivo: 'No mandan el resto' }).expect(200);

    const orderTrail = await audit(id);
    expect(orderTrail.map((e) => e.accion)).toEqual([
      'COMPRA_CREADA',
      'COMPRA_EDITADA',
      'COMPRA_EMITIDA',
      'COMPRA_CERRADA',
    ]);
    expect(orderTrail.every((e) => e.usuarioId === owner.usuarioId)).toBe(true);
    expect(orderTrail[3].motivo).toBe('No mandan el resto');
    expect((await audit(reception.body.id)).map((e) => e.accion)).toEqual(['COMPRA_RECIBIDA']);
    expect((await audit(payment.body.id)).map((e) => e.accion)).toEqual(['PAGO_PROVEEDOR']);
    const returned = await audit(back.body.id);
    expect(returned.map((e) => e.accion)).toEqual(['DEVOLUCION_PROVEEDOR']);
    expect(returned[0].motivo).toBe('Vino roto');

    const draft = await api('post', '/compras')
      .send({
        proveedorId: supplierId,
        items: [{ productoId: productId, cantidadPedida: 1, costoUnitario: 25 }],
      })
      .expect(201);
    await api('post', `/compras/${draft.body.id}/cancelar`)
      .send({ motivo: 'Me equivoqué' })
      .expect(200);
    const cancelled = await audit(draft.body.id);
    expect(cancelled.map((e) => e.accion)).toEqual(['COMPRA_CREADA', 'COMPRA_CANCELADA']);
    expect(cancelled[1].motivo).toBe('Me equivoqué');
  });
});
