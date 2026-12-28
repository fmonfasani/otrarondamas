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

type Component = { producto: { id: string }; cantidad: number };
type SavedComponent = { Producto: { id: string }; cantidad: string };

/**
 * SSD-PROC-DOC-001 D-DOC-11, end to end: a supplier's combo is mapped once to its components;
 * a line with its code matches the combo (not a product) with the components to split it into;
 * a combo code cannot be a product's code of the same supplier; a load never gives the combo's
 * code to a component; every change is audited; and another Business is never reached.
 */
describe('D-DOC-11 — combos del proveedor', () => {
  const PORT = '3524';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string };
  let other: { id: string };
  let owner: { usuarioId: string; auth: string };
  let supplierId: string;
  let foreignSupplierId: string;
  let fernet: string;
  let cola: string;
  let foreignProduct: string;
  let comboId: string;

  const api = (method: 'get' | 'post' | 'delete', url: string) =>
    request(BASE)[method](url).set('Authorization', owner.auth);
  const save = (body: Record<string, unknown>, supplier = supplierId) =>
    api('post', `/proveedores/${supplier}/combos`).send(body);
  const match = (codigo: string) =>
    api('post', `/proveedores/${supplierId}/documentos/emparejar`).send({
      renglones: [{ codigo, descripcion: 'COMBO FERNET + COLA' }],
    });
  const pair = (a: string, b: string) => [
    { productoId: a, cantidad: 1 },
    { productoId: b, cantidad: 1 },
  ];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    [shop, other] = await Promise.all(
      ['a', 'b'].map((tag) =>
        prisma.empresa.create({
          data: {
            nombre: `D-DOC-11 ${tag} ${suffix}`,
            slug: `d-doc-11-${tag}-${suffix}`,
            configuracion: {},
          },
          select: { id: true },
        }),
      ),
    );
    const email = `d-doc-11-owner-${suffix}@example.test`;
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
    const legacy = ['compras.gestionar', 'compras.ver', 'productos.gestionar', 'productos.ver'];
    await seedUsuarioPermissions(prisma, [usuario.id], legacy);
    owner = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: 'owner', businessId: shop.id, permisos: legacy })}`,
    };
    supplierId = (
      await prisma.proveedor.create({
        data: { businessId: shop.id, nombre: `Impersur ${suffix}` },
        select: { id: true },
      })
    ).id;
    foreignSupplierId = (
      await prisma.proveedor.create({
        data: { businessId: other.id, nombre: `Ajeno ${suffix}` },
        select: { id: true },
      })
    ).id;
    fernet = (await createStoreProduct(prisma, shop.id, 'DOC11', 'F', suffix)).id;
    cola = (await createStoreProduct(prisma, shop.id, 'DOC11', 'C', suffix)).id;
    foreignProduct = (await createStoreProduct(prisma, other.id, 'DOC11', 'X', suffix)).id;
    // The supplier already calls the cola «C-2»: that code cannot be a combo too.
    await prisma.productoProveedor.create({
      data: {
        businessId: shop.id,
        productoId: cola,
        proveedorId: supplierId,
        codigoProveedor: 'C-2',
      },
    });
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id, other.id];
    const scope = { where: { businessId: { in: companies } } };
    await prisma.auditLog.deleteMany(scope);
    await prisma.comboProveedorComponente.deleteMany(scope);
    await prisma.comboProveedor.deleteMany(scope);
    await prisma.documentoProveedorCompra.deleteMany(scope);
    await prisma.documentoProveedor.deleteMany(scope);
    await prisma.movimientoStock.deleteMany(scope);
    await prisma.recepcionCompra.deleteMany(scope);
    await prisma.compraItem.deleteMany(scope);
    await prisma.compra.deleteMany(scope);
    await prisma.productoProveedor.deleteMany(scope);
    await prisma.proveedor.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.legajo.deleteMany(scope);
    await prisma.user.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuario.deleteMany({ where: { id: owner.usuarioId } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('CB-01: maps a combo once to its components, audited', async () => {
    const res = await save({
      codigo: ' cmb-7 ',
      descripcion: 'Combo Fernet + Cola',
      componentes: [
        { productoId: fernet, cantidad: 1 },
        { productoId: cola, cantidad: 2 },
      ],
    }).expect(200);
    comboId = res.body.id;
    expect(res.body).toMatchObject({
      codigoProveedor: 'CMB-7',
      descripcion: 'Combo Fernet + Cola',
    });
    const parts = (res.body.ComboProveedorComponente as SavedComponent[]).map((c) => [
      c.Producto.id,
      Number(c.cantidad),
    ]);
    expect(parts).toEqual(
      expect.arrayContaining([
        [fernet, 1],
        [cola, 2],
      ]),
    );
    const list = await api('get', `/proveedores/${supplierId}/combos`).expect(200);
    expect(list.body.map((c: { id: string }) => c.id)).toEqual([comboId]);
    const audit = await prisma.auditLog.findFirst({
      where: { businessId: shop.id, accion: 'COMBO_PROVEEDOR_GUARDADO', entidadId: comboId },
    });
    expect(audit?.usuarioId).toBe(owner.usuarioId);
  });

  it('CB-02: a line with its code matches the combo and its components, not a product', async () => {
    const res = await match('cmb-7').expect(200);
    expect(res.body[0]).toMatchObject({
      producto: null,
      via: 'COMBO',
      combo: { id: comboId, codigo: 'CMB-7' },
    });
    const parts = (res.body[0].combo.componentes as Component[]).map((c) => [
      c.producto.id,
      c.cantidad,
    ]);
    expect(parts).toEqual(
      expect.arrayContaining([
        [fernet, 1],
        [cola, 2],
      ]),
    );
    expect((await match('C-2').expect(200)).body[0]).toMatchObject({
      via: 'CODIGO_PROVEEDOR',
      combo: null,
    });
  });

  it('CB-03: a product code of the supplier cannot be a combo, and the same code replaces the combo', async () => {
    const taken = await save({ codigo: 'c-2', descripcion: 'X', componentes: pair(fernet, cola) });
    expect(taken.status).toBe(409);
    expect(taken.body.code).toBe('COMBO_CODIGO_DE_PRODUCTO');
    await save({ codigo: 'CMB-7', descripcion: 'Dos', componentes: pair(fernet, fernet) }).expect(
      400,
    );
    const replaced = await save({
      codigo: 'CMB-7',
      descripcion: 'Combo Fernet + 3 Colas',
      componentes: [
        { productoId: fernet, cantidad: 1 },
        { productoId: cola, cantidad: 3 },
      ],
    }).expect(200);
    expect(replaced.body.id).toBe(comboId);
    expect(await prisma.comboProveedorComponente.count({ where: { comboId } })).toBe(2);
  });

  it('CB-04: another Business’s supplier or product is never reached', async () => {
    await api('get', `/proveedores/${foreignSupplierId}/combos`).expect(404);
    await save(
      { codigo: 'Z', descripcion: 'Z', componentes: pair(fernet, cola) },
      foreignSupplierId,
    ).expect(404);
    await save({ codigo: 'Z', descripcion: 'Z', componentes: pair(fernet, foreignProduct) }).expect(
      404,
    );
    expect(await prisma.comboProveedor.count({ where: { codigoProveedor: 'Z' } })).toBe(0);
  });

  it('CB-05: a load with the combo split into its components never gives them the combo code', async () => {
    await api('post', `/proveedores/${supplierId}/documentos/cargar`)
      .send({
        tipo: 'FACTURA',
        letra: 'A',
        puntoVenta: 3,
        numero: 77,
        fecha: '2026-12-20',
        importe: 1300,
        renglones: [
          {
            productoId: fernet,
            codigoProveedor: 'CMB-7',
            cantidad: 1,
            costoUnitario: 1000,
            recibido: 1,
          },
          {
            productoId: cola,
            codigoProveedor: 'CMB-7',
            cantidad: 3,
            costoUnitario: 100,
            recibido: 3,
          },
        ],
      })
      .expect(201);
    const links = await prisma.productoProveedor.findMany({
      where: { proveedorId: supplierId },
      select: { productoId: true, codigoProveedor: true },
    });
    expect(links.find((l) => l.productoId === cola)?.codigoProveedor).toBe('C-2');
    expect(links.find((l) => l.productoId === fernet)?.codigoProveedor ?? null).toBeNull();
  });

  it('CB-06: deleting it is audited and the code no longer matches a combo', async () => {
    await api('delete', `/proveedores/${supplierId}/combos/${comboId}`).expect(200);
    expect((await match('CMB-7').expect(200)).body[0]).toMatchObject({ combo: null });
    const audit = await prisma.auditLog.findFirst({
      where: { businessId: shop.id, accion: 'COMBO_PROVEEDOR_BORRADO', entidadId: comboId },
    });
    expect(audit).not.toBeNull();
    await api('delete', `/proveedores/${supplierId}/combos/${comboId}`).expect(404);
  });
});
