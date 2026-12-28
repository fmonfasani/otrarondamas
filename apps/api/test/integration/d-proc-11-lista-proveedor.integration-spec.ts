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
 * SSD-PROC-001 D-PROC-11 (Owner, 2026-12-19), PROC-V08, end to end against the real API and
 * database: a supplier's CSV list is read, each row matched by the supplier's code (CA-V08-1), a
 * barcode, or a name that is only suggested (CA-V08-2); applying it once updates costs and codes
 * and never creates a product nor touches a sale price (CA-V08-3, CA-V08-4, BR-PROC-040).
 */
describe('D-PROC-11 — importar la lista de precios del proveedor', () => {
  const PORT = '3521';
  const BASE = `http://127.0.0.1:${PORT}`;
  const EAN = '7791234567898';
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string };
  let other: { id: string };
  let owner: { usuarioId: string; auth: string };
  let supplierId: string;
  let foreignSupplierId: string;
  const products: Record<string, { id: string; nombre: string }> = {};

  const as = (auth: string) => ({
    get: (path: string) => request(BASE).get(path).set('Authorization', auth),
    post: (path: string) => request(BASE).post(path).set('Authorization', auth),
    patch: (path: string) => request(BASE).patch(path).set('Authorization', auth),
  });
  const api = () => as(owner.auth);

  /** The CSV a supplier sends: its code, a description, the barcode and the price. */
  const csv = () =>
    Buffer.from(
      [
        'Cód. Art.;Descripción;EAN;Precio',
        'YER-1;Yerba de la casa;;1.500,00',
        `GAL-9;Galletitas surtidas;${EAN};800`,
        `MIEL-3;${products.miel.nombre} frasco;;2.000`,
        'NADA-7;Algo que nadie vende;;10',
        ';Sin código;;5',
      ].join('\r\n'),
      'utf8',
    );

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    const business = (tag: string) =>
      prisma.empresa.create({
        data: {
          nombre: `D-PROC-11 ${tag} ${suffix}`,
          slug: `d-proc-11-${tag}-${suffix}`,
          configuracion: {},
        },
        select: { id: true },
      });
    shop = await business('shop');
    other = await business('other');
    const email = `d-proc-11-owner-${suffix}@example.test`;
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
    for (const [key, tag] of [
      ['yerba', 'Y'],
      ['galletitas', 'G'],
      ['miel', 'M'],
    ] as const) {
      products[key] = await createStoreProduct(prisma, shop.id, 'D-PROC-11', tag, suffix);
    }
    await prisma.producto.update({
      where: { id: products.galletitas.id },
      data: { codigoBarras: EAN },
    });
    supplierId = (
      await prisma.proveedor.create({
        data: { businessId: shop.id, nombre: `D-PROC-11 Distribuidora ${suffix}` },
        select: { id: true },
      })
    ).id;
    foreignSupplierId = (
      await prisma.proveedor.create({
        data: { businessId: other.id, nombre: `D-PROC-11 Ajeno ${suffix}` },
        select: { id: true },
      })
    ).id;
    // The supplier already sells the yerba as YER-1, in a box of 10 at $1.200 ($120 each).
    const box = await prisma.presentacion.create({
      data: {
        businessId: shop.id,
        productoId: products.yerba.id,
        nombre: 'Caja x10',
        factorConversion: 10,
      },
      select: { id: true },
    });
    await prisma.productoProveedor.create({
      data: {
        businessId: shop.id,
        productoId: products.yerba.id,
        proveedorId: supplierId,
        codigoProveedor: 'YER-1',
        costoUnitario: 120,
        presentacionId: box.id,
      },
    });
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id, other.id];
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.importacionListaProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.productoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuario.deleteMany({ where: { id: owner.usuarioId } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  let listId: string;

  it('LP-01: the columns are found from the headers', async () => {
    const res = await api()
      .post(`/proveedores/${supplierId}/listas/columnas`)
      .attach('archivo', csv(), 'lista.csv')
      .expect(200);
    expect(res.body.columnas).toEqual({ codigo: 0, descripcion: 1, gtin: 2, caja: null, costo: 3 });
    expect(res.body.renglones).toBe(5);
  });

  it('LP-02 (CA-V08-1, CA-V08-2): each row is matched; a name is only suggested', async () => {
    const res = await api()
      .post(`/proveedores/${supplierId}/listas`)
      .field('listaFecha', '2026-12-20')
      .attach('archivo', csv(), 'lista.csv')
      .expect(201);
    listId = res.body.id;
    const rowOf = (codigo: string) =>
      res.body.renglones.find((r: { codigo: string }) => r.codigo === codigo);
    expect(rowOf('YER-1')).toMatchObject({
      productoId: products.yerba.id,
      via: 'CODIGO_PROVEEDOR',
      accion: 'ACTUALIZAR',
      factor: 10,
      unidad: 'Caja x10',
      costoAnterior: 1200,
      costo: 1500,
    });
    expect(rowOf('GAL-9')).toMatchObject({
      productoId: products.galletitas.id,
      via: 'CODIGO_BARRAS',
      accion: 'VINCULAR',
    });
    expect(rowOf('MIEL-3')).toMatchObject({ via: 'NOMBRE', accion: 'SUGERIDO' });
    expect(rowOf('MIEL-3').sugerencias.map((p: { id: string }) => p.id)).toContain(
      products.miel.id,
    );
    expect(rowOf('NADA-7')).toMatchObject({ productoId: null, accion: 'SIN_EMPAREJAR' });
    expect(res.body.omitidas).toEqual([{ fila: 6, motivo: 'Sin código' }]);
    expect(res.body.pendientes).toBe(1);
  });

  it('LP-03: a suggested row blocks applying until a person decides it', async () => {
    await api().post(`/proveedores/${supplierId}/listas/${listId}/aplicar`).expect(400);
    const res = await api()
      .patch(`/proveedores/${supplierId}/listas/${listId}/renglones/4`)
      .send({ productoId: products.miel.id })
      .expect(200);
    expect(res.body.pendientes).toBe(0);
    expect(res.body.renglones.find((r: { fila: number }) => r.fila === 4)).toMatchObject({
      via: 'PERSONA',
      accion: 'VINCULAR',
    });
  });

  it('LP-04 (CA-V08-3, CA-V08-4): applying once updates costs and codes, never products nor sale prices', async () => {
    const productsBefore = await prisma.producto.count({ where: { businessId: shop.id } });
    const prices = await prisma.producto.findMany({
      where: { businessId: shop.id },
      select: { id: true, precioMinorista: true },
    });
    const first = await api()
      .post(`/proveedores/${supplierId}/listas/${listId}/aplicar`)
      .expect(200);
    expect(first.body.estado).toBe('APLICADA');
    expect(first.body.resultado).toMatchObject({
      costosActualizados: 1,
      productosSumados: 2,
      sinEmparejar: 1,
    });
    const again = await api()
      .post(`/proveedores/${supplierId}/listas/${listId}/aplicar`)
      .expect(200);
    expect(again.body.resultado).toEqual(first.body.resultado);

    const links = await prisma.productoProveedor.findMany({
      where: { proveedorId: supplierId },
      orderBy: { codigoProveedor: 'asc' },
    });
    expect(links.map((l) => [l.codigoProveedor, Number(l.costoUnitario)])).toEqual([
      ['GAL-9', 800],
      ['MIEL-3', 2000],
      ['YER-1', 150], // $1.500 the box of 10
    ]);
    expect(links.every((l) => l.listaFecha?.toISOString() === '2026-12-20T00:00:00.000Z')).toBe(
      true,
    );
    expect(await prisma.producto.count({ where: { businessId: shop.id } })).toBe(productsBefore);
    const after = await prisma.producto.findMany({
      where: { businessId: shop.id },
      select: { id: true, precioMinorista: true },
    });
    expect(after.map((p) => [p.id, String(p.precioMinorista)]).sort()).toEqual(
      prices.map((p) => [p.id, String(p.precioMinorista)]).sort(),
    );
    expect(
      await prisma.auditLog.count({
        where: { businessId: shop.id, accion: 'LISTA_PROVEEDOR_APLICADA' },
      }),
    ).toBe(1);
  });

  it('LP-05: an applied list takes no more decisions; a bad file is refused', async () => {
    await api()
      .patch(`/proveedores/${supplierId}/listas/${listId}/renglones/5`)
      .send({ ignorar: true })
      .expect(409);
    await api()
      .post(`/proveedores/${supplierId}/listas`)
      .attach('archivo', Buffer.from('Precio\n10\n'), 'lista.csv')
      .expect(400);
    await api()
      .post(`/proveedores/${supplierId}/listas`)
      .field('listaFecha', '2099-01-01')
      .attach('archivo', csv(), 'lista.csv')
      .expect(400);
  });

  it("LP-06: another business's supplier and list are not found", async () => {
    await api()
      .post(`/proveedores/${foreignSupplierId}/listas`)
      .attach('archivo', csv(), 'lista.csv')
      .expect(404);
    await api().get(`/proveedores/${foreignSupplierId}/listas/${listId}`).expect(404);
  });
});
