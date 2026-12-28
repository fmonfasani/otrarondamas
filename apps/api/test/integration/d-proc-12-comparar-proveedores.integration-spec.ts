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
 * SSD-PROC-001 D-PROC-12 (Owner, 2026-12-19), PROC-V09, end to end against the real API and
 * database: the suppliers of a product are compared per base unit (a box of 12 at $1.200 is $100
 * each), cheapest first, inactive suppliers last; and the purchase suggestion points out a cheaper
 * active supplier than the usual one. Another business's product is not found.
 */
describe('D-PROC-12 — comparar proveedores de un producto', () => {
  const PORT = '3519';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string };
  let other: { id: string };
  let owner: { usuarioId: string; auth: string };
  let productId: string;
  let foreignProductId: string;
  const suppliers: Record<string, string> = {};

  const api = (path: string) => request(BASE).get(path).set('Authorization', owner.auth);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    const business = (tag: string) =>
      prisma.empresa.create({
        data: {
          nombre: `D-PROC-12 ${tag} ${suffix}`,
          slug: `d-proc-12-${tag}-${suffix}`,
          configuracion: {},
        },
        select: { id: true },
      });
    shop = await business('shop');
    other = await business('other');
    const email = `d-proc-12-owner-${suffix}@example.test`;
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
    // The fixture's product has 5 units on hand; a minimum of 10 puts it in the suggestion.
    productId = (await createStoreProduct(prisma, shop.id, 'D-PROC-12', 'P', suffix)).id;
    await prisma.producto.update({
      where: { id: productId },
      data: { stockMinimo: 10, costo: 120 },
    });
    foreignProductId = (await createStoreProduct(prisma, other.id, 'D-PROC-12', 'X', suffix)).id;
    const box = await prisma.presentacion.create({
      data: {
        businessId: shop.id,
        productoId: productId,
        nombre: 'Caja x12',
        factorConversion: 12,
      },
      select: { id: true },
    });
    for (const [key, activo] of [
      ['usual', true],
      ['box', true],
      ['noCost', true],
      ['inactive', true],
    ] as const) {
      suppliers[key] = (
        await prisma.proveedor.create({
          data: {
            businessId: shop.id,
            nombre: `D-PROC-12 ${key} ${suffix}`,
            activo,
            plazoPagoDias: 30,
          },
          select: { id: true },
        })
      ).id;
    }
    const link = (proveedorId: string, data: object) =>
      prisma.productoProveedor.create({
        data: { businessId: shop.id, productoId: productId, proveedorId, ...data },
      });
    // Usual supplier at $110 each; a box of 12 at $1.200 is $100 each; one without a cost; an
    // inactive supplier at $50 each (it never wins the suggestion).
    await link(suppliers.usual, { habitual: true, costoUnitario: 110 });
    await link(suppliers.box, {
      costoUnitario: 100,
      presentacionId: box.id,
      listaFecha: new Date('2026-10-01'),
    });
    await link(suppliers.noCost, {});
    await link(suppliers.inactive, { costoUnitario: 50 });
    await prisma.proveedor.update({ where: { id: suppliers.inactive }, data: { activo: false } });

    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id, other.id];
    await prisma.productoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuario.deleteMany({ where: { id: owner.usuarioId } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('CP-01: suppliers come cheapest per base unit first; no cost and inactive go last', async () => {
    const res = await api(`/productos/${productId}/proveedores`).expect(200);
    expect(res.body.producto).toMatchObject({ id: productId, stockMinimo: 10, stock: 5 });
    const order = res.body.proveedores.map((row: { proveedorId: string }) => row.proveedorId);
    expect(order).toEqual([suppliers.box, suppliers.usual, suppliers.noCost, suppliers.inactive]);
  });

  it('CP-02 (CA-V09-1): a box of 12 at $1.200 is $100 per base unit', async () => {
    const res = await api(`/productos/${productId}/proveedores`).expect(200);
    const box = res.body.proveedores.find(
      (row: { proveedorId: string }) => row.proveedorId === suppliers.box,
    );
    expect(box).toMatchObject({
      costoUnidadBase: 100,
      costoCaja: 1200,
      presentacion: { nombre: 'Caja x12', factor: 12 },
      habitual: false,
      activo: true,
      plazoPagoDias: 30,
      listaFecha: '2026-10-01T00:00:00.000Z',
    });
  });

  it('CP-03: the suggestion points out the cheaper active supplier, never the inactive one', async () => {
    const res = await api('/sugerencia-compra').expect(200);
    const row = res.body
      .flatMap((group: { productos: Array<{ productoId: string }> }) => group.productos)
      .find((p: { productoId: string }) => p.productoId === productId);
    expect(row.masBarato).toEqual({
      proveedor: { id: suppliers.box, nombre: `D-PROC-12 box ${suffix}` },
      costoUnidadBase: 100,
    });
  });

  it("CP-04: another business's product is not found", async () => {
    await api(`/productos/${foreignProductId}/proveedores`).expect(404);
  });
});
