import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-CAT-001 D-CAT-04 A (Owner, 2026-12-21). The price history of a product comes from the audit
 * trail: every price change is already recorded there (OR-B4-041). Whoever sees the catalog sees
 * the history; who made each change follows the audit rule: the Owner sees every name, anyone
 * else only their own.
 */
describe('P20-5 — historial de precios de un producto', () => {
  const PORT = '3514';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: string;
  let other: string;
  let yerba: string;
  let foreign: string;
  const people: Record<string, { usuarioId: string; auth: string; nombre: string }> = {};

  async function person(
    businessId: string,
    role: 'OWNER' | 'ADMIN' | 'VENDEDOR',
    key: string,
    legacy: string[],
  ) {
    const email = `p20-5-${key}-${suffix}@example.test`;
    const nombre = `P20-5 ${key}`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role, status: 'ACTIVE' },
    });
    // In `shadow` the legacy assignment decides the route guards.
    for (const permisoNombre of legacy) {
      const permiso = await prisma.permiso.upsert({
        where: { nombre: permisoNombre },
        update: {},
        create: { nombre: permisoNombre },
        select: { id: true },
      });
      await prisma.usuarioPermiso.create({
        data: { businessId, usuarioId: usuario.id, permisoId: permiso.id },
      });
    }
    people[key] = {
      usuarioId: usuario.id,
      nombre,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId, permisos: [] })}`,
    };
  }

  async function product(businessId: string, name: string) {
    const familia = await prisma.familia.create({
      data: { businessId, nombre: `P20-5 F ${name} ${suffix}`, prefijo: name.slice(0, 2) },
    });
    const subfamilia = await prisma.subfamilia.create({
      data: { businessId, familiaId: familia.id, nombre: 'General', prefijo: 'GEN' },
    });
    const tipo = await prisma.tipo.create({
      data: { businessId, subfamiliaId: subfamilia.id, nombre: 'General', prefijo: 'GEN' },
    });
    const subtipo = await prisma.subtipo.create({
      data: { businessId, tipoId: tipo.id, nombre: 'General', prefijo: 'GEN' },
    });
    return (
      await prisma.producto.create({
        data: {
          businessId,
          nombre: `P20-5 ${name} ${suffix}`,
          codigoInterno: `P205-${name}-${suffix}`,
          familiaId: familia.id,
          subfamiliaId: subfamilia.id,
          tipoId: tipo.id,
          subtipoId: subtipo.id,
          unidadBase: 'UNIDAD',
          costo: 100,
          precioMinorista: 150,
        },
      })
    ).id;
  }

  const setPrice = (who: string, precioMinorista: number) =>
    request(BASE)
      .patch(`/catalogo/productos/${yerba}`)
      .set('Authorization', people[who].auth)
      .send({ precioMinorista })
      .expect(200);

  const history = (who: string, id = yerba) =>
    request(BASE)
      .get(`/catalogo/productos/${id}/historial-precios`)
      .set('Authorization', people[who].auth);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    company = (
      await prisma.empresa.create({
        data: { nombre: `P20-5 ${suffix}`, slug: `p20-5-${suffix}`, configuracion: {} },
      })
    ).id;
    other = (
      await prisma.empresa.create({
        data: { nombre: `P20-5 otro ${suffix}`, slug: `p20-5-otro-${suffix}`, configuracion: {} },
      })
    ).id;
    await person(company, 'OWNER', 'owner', ['productos.gestionar']);
    await person(company, 'ADMIN', 'admin', ['productos.gestionar']);
    await person(company, 'VENDEDOR', 'seller', []);
    yerba = await product(company, 'Yerba');
    foreign = await product(other, 'Ajena');
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
    await setPrice('owner', 180);
    await setPrice('admin', 200);
    // A name change is in the trail too, but it is not a price change.
    await request(BASE)
      .patch(`/catalogo/productos/${yerba}`)
      .set('Authorization', people.owner.auth)
      .send({ marca: 'Playadito' })
      .expect(200);
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const usuarioIds = Object.values(people).map((p) => p.usuarioId);
    for (const businessId of [company, other]) {
      await prisma.auditLog.deleteMany({ where: { businessId } });
      await prisma.producto.deleteMany({ where: { businessId } });
      await prisma.subtipo.deleteMany({ where: { businessId } });
      await prisma.tipo.deleteMany({ where: { businessId } });
      await prisma.subfamilia.deleteMany({ where: { businessId } });
      await prisma.familia.deleteMany({ where: { businessId } });
    }
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.membership.deleteMany({ where: { businessId: company } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where: { businessId: company } });
    await prisma.empresa.deleteMany({ where: { id: { in: [company, other] } } });
    await prisma.$disconnect();
  });

  it('lists the price changes newest first, with who made each one for the Owner', async () => {
    const res = await history('owner').expect(200);
    expect(
      res.body.map((l: { cambios: unknown; persona: { nombre: string } | null }) => [
        l.cambios,
        l.persona?.nombre ?? null,
      ]),
    ).toEqual([
      [[{ campo: 'precioMinorista', antes: 180, despues: 200 }], people.admin.nombre],
      [[{ campo: 'precioMinorista', antes: 150, despues: 180 }], people.owner.nombre],
    ]);
    expect(res.body[0].nombre).toBe('Cambió un precio');
  });

  it('an Admin sees the same changes, with only their own name', async () => {
    const res = await history('admin').expect(200);
    expect(
      res.body.map((l: { persona: { nombre: string } | null }) => l.persona?.nombre ?? null),
    ).toEqual([people.admin.nombre, null]);
  });

  it('a seller sees the prices, never who changed them', async () => {
    const res = await history('seller').expect(200);
    expect(res.body).toHaveLength(2);
    expect(res.body.every((l: { persona: unknown }) => l.persona === null)).toBe(true);
  });

  it('another business’s product is not found', async () => {
    await history('owner', foreign).expect(404);
  });
});
