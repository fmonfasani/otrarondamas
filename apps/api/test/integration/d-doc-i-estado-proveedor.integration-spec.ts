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
 * Plan v2 stage I end to end: each load read with AI keeps how many lines were corrected, and the
 * supplier's standing says how far it was learned; another business cannot read it.
 */
describe('D-DOC I — estado de cada proveedor', () => {
  const PORT = '3536';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string };
  let other: { id: string };
  let owner: { usuarioId: string; auth: string };
  let stranger: { usuarioId: string; auth: string };
  let supplierId: string;
  let cola: string;

  const as = (who: { auth: string }, method: 'get' | 'post', url: string) =>
    request(BASE)[method](url).set('Authorization', who.auth);

  async function makeStaff(businessId: string, tag: string) {
    const email = `d-doc-i-${tag}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre: tag, email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: tag, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role: 'OWNER', status: 'ACTIVE' },
    });
    const legacy = ['compras.gestionar', 'compras.ver', 'productos.gestionar', 'productos.ver'];
    await seedUsuarioPermissions(prisma, [usuario.id], legacy);
    return {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: tag, businessId, permisos: legacy })}`,
    };
  }

  const load = (numero: number, extra: Record<string, unknown> = {}) =>
    as(owner, 'post', `/proveedores/${supplierId}/documentos/cargar`)
      .send({
        tipo: 'FACTURA',
        letra: 'B',
        puntoVenta: 9,
        numero,
        fecha: '2026-12-20',
        importe: 600,
        renglones: [
          {
            productoId: cola,
            codigoProveedor: 'C-225',
            cantidad: 6,
            costoUnitario: 100,
            recibido: 6,
          },
        ],
        ...extra,
      })
      .expect(201);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    [shop, other] = await Promise.all(
      ['a', 'b'].map((tag) =>
        prisma.empresa.create({
          data: {
            nombre: `D-DOC-I ${tag} ${suffix}`,
            slug: `d-doc-i-${tag}-${suffix}`,
            configuracion: {},
          },
          select: { id: true },
        }),
      ),
    );
    owner = await makeStaff(shop.id, 'owner');
    stranger = await makeStaff(other.id, 'ajeno');
    supplierId = (
      await prisma.proveedor.create({
        data: { businessId: shop.id, nombre: `Fargo ${suffix}` },
        select: { id: true },
      })
    ).id;
    cola = (await createStoreProduct(prisma, shop.id, 'DOCI', 'C', suffix)).id;
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id, other.id];
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.documentoProveedorCompra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.documentoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.recepcionCompra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compraItem.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.identificadorProducto.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.productoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.formatoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    const staff = [owner.usuarioId, stranger.usuarioId];
    await prisma.user.deleteMany({ where: { usuarioId: { in: staff } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: staff } } });
    await prisma.usuario.deleteMany({ where: { id: { in: staff } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('DI-01: before any document there is nothing learned', async () => {
    const res = await as(owner, 'get', `/proveedores/${supplierId}/estado`).expect(200);
    expect(res.body).toMatchObject({
      etapa: 'SIN_DOCUMENTOS',
      documentos: 0,
      aprendido: { codigos: 0, combos: 0, formato: null },
    });
  });

  it('DI-02: a load by hand keeps no reading, one read with AI keeps its corrections', async () => {
    const byHand = await load(900001);
    const read = await load(900002, { correccionesLectura: 2 });
    const docs = await prisma.documentoProveedor.findMany({
      where: { id: { in: [byHand.body.documento.id, read.body.documento.id] } },
      select: { id: true, correccionesLectura: true },
    });
    const byId = new Map(docs.map((d) => [d.id, d.correccionesLectura]));
    expect(byId.get(byHand.body.documento.id)).toBeNull();
    expect(byId.get(read.body.documento.id)).toBe(2);
    await as(owner, 'post', `/proveedores/${supplierId}/documentos/cargar`)
      .send({
        tipo: 'FACTURA',
        letra: 'B',
        puntoVenta: 9,
        numero: 900009,
        fecha: '2026-12-20',
        importe: 600,
        correccionesLectura: -1,
        renglones: [],
      })
      .expect(400);
  });

  it('DI-03: three readings in a row as read and it loads on its own', async () => {
    for (const numero of [900003, 900004]) await load(numero, { correccionesLectura: 0 });
    let res = await as(owner, 'get', `/proveedores/${supplierId}/estado`).expect(200);
    expect(res.body).toMatchObject({ etapa: 'APRENDIENDO', seguidasSinCorregir: 2 });
    await load(900005, { correccionesLectura: 0 });
    res = await as(owner, 'get', `/proveedores/${supplierId}/estado`).expect(200);
    expect(res.body).toMatchObject({
      etapa: 'ENTRA_SOLO',
      documentos: 5,
      leidosConIa: 4,
      sinCorrecciones: 3,
      seguidasSinCorregir: 3,
      aprendido: { codigos: 1 },
    });
  });

  it('DI-04: another business cannot read it', async () => {
    await as(stranger, 'get', `/proveedores/${supplierId}/estado`).expect(404);
  });
});
