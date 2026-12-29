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

type Suggestion = { productoId: string; razon: string; motivo: string };

/**
 * Plan v2 stage H «Conteo diario sugerido» end to end: a count with no difference still keeps the
 * day it was counted; the suggestion puts first what came in through a purchase, then what had a
 * difference a week ago or more, then what was never counted; what was counted today is left out,
 * and another business sees none of it.
 */
describe('D-INV H — conteo diario sugerido', () => {
  const PORT = '3535';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string };
  let other: { id: string };
  let owner: { usuarioId: string; auth: string };
  let stranger: { usuarioId: string; auth: string };
  let supplierId: string;
  let bought: string;
  let differed: string;
  let never: string;
  let today: string;

  const as = (who: { auth: string }, method: 'get' | 'post', url: string) =>
    request(BASE)[method](url).set('Authorization', who.auth);

  async function makeStaff(businessId: string, tag: string) {
    const email = `d-inv-h-${tag}-${suffix}@example.test`;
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

  const count = (productoId: string, sistema: number, contada: number) =>
    as(owner, 'post', '/inventario/conteos')
      .send({ items: [{ productoId, cantidadSistema: sistema, cantidadContada: contada }] })
      .expect(201);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    [shop, other] = await Promise.all(
      ['a', 'b'].map((tag) =>
        prisma.empresa.create({
          data: {
            nombre: `D-INV-H ${tag} ${suffix}`,
            slug: `d-inv-h-${tag}-${suffix}`,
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
    [bought, differed, never, today] = await Promise.all(
      ['B', 'D', 'N', 'T'].map(
        async (tag) => (await createStoreProduct(prisma, shop.id, 'INVH', tag, suffix)).id,
      ),
    );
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
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    const staff = [owner.usuarioId, stranger.usuarioId];
    await prisma.user.deleteMany({ where: { usuarioId: { in: staff } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: staff } } });
    await prisma.usuario.deleteMany({ where: { id: { in: staff } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('DC-01: a count with no difference still keeps the day it was counted', async () => {
    const res = await count(today, 5, 5);
    expect(res.body).toMatchObject({ contados: 1, ajustados: 0 });
    const row = await prisma.producto.findUniqueOrThrow({ where: { id: today } });
    expect(row.contadoEn && argentinaDay(row.contadoEn)).toBe(argentinaDay(new Date()));
  });

  it('DC-02: purchases first, then an old difference, then never counted; not today', async () => {
    // A difference counted ten days ago: the count moved the stock, then a week passed.
    await count(differed, 5, 3);
    await prisma.producto.update({
      where: { id: differed },
      data: { contadoEn: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) },
    });
    // Counted before, then a purchase came in.
    await prisma.producto.update({
      where: { id: bought },
      data: { contadoEn: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) },
    });
    await as(owner, 'post', `/proveedores/${supplierId}/documentos/cargar`)
      .send({
        tipo: 'FACTURA',
        letra: 'B',
        puntoVenta: 9,
        numero: 800001,
        fecha: argentinaDay(new Date()),
        importe: 600,
        renglones: [{ productoId: bought, cantidad: 6, costoUnitario: 100, recibido: 6 }],
      })
      .expect(201);

    const res = await as(owner, 'get', '/inventario/conteo/sugerido').expect(200);
    const picked = res.body as Suggestion[];
    expect(picked.map((p) => [p.productoId, p.razon])).toEqual([
      [bought, 'COMPRA'],
      [differed, 'DIFERENCIA'],
      [never, 'ANTIGUO'],
    ]);
    expect(picked[2].motivo).toBe('Nunca se contó');
  });

  it('DC-03: another business sees none of it', async () => {
    const res = await as(stranger, 'get', '/inventario/conteo/sugerido').expect(200);
    expect(res.body).toEqual([]);
  });
});
