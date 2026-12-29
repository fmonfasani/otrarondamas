import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { argentinaDay } from '../../src/sales/sale-daily-counters';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/** An EAN-13 with its check digit, from 12 digits. */
function ean13(digits: string): string {
  const base = digits.padStart(12, '0').slice(-12);
  const sum = [...base].reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return `${base}${(10 - (sum % 10)) % 10}`;
}

/** A day `n` days before today, in Argentina. */
function daysAgo(n: number): string {
  return argentinaDay(new Date(Date.now() - n * 24 * 60 * 60 * 1000));
}

/**
 * Plan v2 stage H end to end: a box's barcode scanned while unloading says what product it is and
 * how many units it brings, inside the business only; the day the goods arrived is kept apart from
 * the document's date, and a day to come is refused before anything is written.
 */
describe('D-DOC H — recepción escaneando y fecha de recepción', () => {
  const PORT = '3534';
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
  let boxCode: string;

  const as = (who: { auth: string }, method: 'get' | 'post', url: string) =>
    request(BASE)[method](url).set('Authorization', who.auth);

  async function makeStaff(businessId: string, tag: string) {
    const email = `d-doc-h-${tag}-${suffix}@example.test`;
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
    as(owner, 'post', `/proveedores/${supplierId}/documentos/cargar`).send({
      tipo: 'FACTURA',
      letra: 'B',
      puntoVenta: 9,
      numero,
      fecha: daysAgo(5),
      importe: 600,
      renglones: [{ productoId: cola, cantidad: 6, costoUnitario: 100, recibido: 6 }],
      ...extra,
    });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    [shop, other] = await Promise.all(
      ['a', 'b'].map((tag) =>
        prisma.empresa.create({
          data: {
            nombre: `D-DOC-H ${tag} ${suffix}`,
            slug: `d-doc-h-${tag}-${suffix}`,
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
    cola = (await createStoreProduct(prisma, shop.id, 'DOCH', 'C', suffix)).id;
    boxCode = ean13(`779${String(suffix).slice(-9)}`);
    await prisma.presentacion.create({
      data: {
        businessId: shop.id,
        productoId: cola,
        nombre: 'Pack x6',
        factorConversion: 6,
        codigoBarras: boxCode,
      },
    });
    await prisma.productoProveedor.create({
      data: {
        businessId: shop.id,
        productoId: cola,
        proveedorId: supplierId,
        codigoProveedor: 'C-225',
      },
    });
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
    await prisma.productoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.formatoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.presentacion.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    const staff = [owner.usuarioId, stranger.usuarioId];
    await prisma.user.deleteMany({ where: { usuarioId: { in: staff } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: staff } } });
    await prisma.usuario.deleteMany({ where: { id: { in: staff } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('DH-01: a box barcode counts its units, a supplier code counts one', async () => {
    const box = await as(owner, 'post', '/compras/documentos/escanear')
      .send({ codigo: boxCode })
      .expect(200);
    expect(box.body).toEqual({
      productoId: cola,
      nombre: expect.any(String),
      presentacion: 'Pack x6',
      unidades: 6,
    });
    const unit = await as(owner, 'post', '/compras/documentos/escanear')
      .send({ codigo: ' C-225 ' })
      .expect(200);
    expect(unit.body).toMatchObject({ productoId: cola, presentacion: null, unidades: 1 });
  });

  it('DH-02: an unknown code, or another business code, names nothing', async () => {
    const unknown = await as(owner, 'post', '/compras/documentos/escanear')
      .send({ codigo: 'NO-EXISTE-123' })
      .expect(404);
    expect(unknown.body.code).toBe('CODIGO_NO_ENCONTRADO');
    await as(stranger, 'post', '/compras/documentos/escanear')
      .send({ codigo: boxCode })
      .expect(404);
    await as(owner, 'post', '/compras/documentos/escanear').send({ codigo: '' }).expect(400);
  });

  it('DH-03: the day the goods arrived is kept apart from the document date', async () => {
    const arrived = daysAgo(2);
    const res = await load(700001, { fechaRecepcion: arrived }).expect(201);
    const reception = await prisma.recepcionCompra.findFirstOrThrow({
      where: { compraId: res.body.compra.id },
    });
    expect(argentinaDay(reception.fechaRecepcion)).toBe(arrived);
    const doc = await prisma.documentoProveedor.findUniqueOrThrow({
      where: { id: res.body.documento.id },
    });
    expect(argentinaDay(doc.fecha)).toBe(daysAgo(5));
  });

  it('DH-04: without it the reception is today; a day to come writes nothing', async () => {
    const res = await load(700002).expect(201);
    const reception = await prisma.recepcionCompra.findFirstOrThrow({
      where: { compraId: res.body.compra.id },
    });
    expect(argentinaDay(reception.fechaRecepcion)).toBe(daysAgo(0));
    const before = await prisma.documentoProveedor.count({ where: { businessId: shop.id } });
    const refused = await load(700003, { fechaRecepcion: daysAgo(-2) }).expect(400);
    expect(refused.body.message).toMatch(/después de hoy/);
    expect(await prisma.documentoProveedor.count({ where: { businessId: shop.id } })).toBe(before);
  });
});
