import { ROLE_LIBRARY } from '../../src/authorization/role-library';
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createBusinessWithOwner } from '../../src/platform-admin/create-business';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-084 / D-PRO-01 A — a person is given a role stored for their Business (Encargado de local,
 * Cajero, Gerente de compras or a designed one) and from their next request its permissions decide,
 * not those of its base role. Never a role of another Business, never more than the giver holds;
 * whoever keeps one of the five fixed roles sees no change.
 */
describe('P69 — roles asignables', () => {
  const PORT = '3571';
  const BASE = `http://127.0.0.1:${PORT}`;
  const suffix = randomUUID().slice(0, 8);
  const mail = (tag: string) => `p69-${tag}-${suffix}@example.test`;
  const companies: string[] = [];
  let prisma: PrismaService;
  let server: ChildProcess;
  let shop = '';
  let other = '';
  let owner = '';
  let admin = '';
  let seller = '';
  let wapsell = '';
  let sellerMembership = '';
  let adminMembership = '';

  const tokenFor = async (email: string) => {
    const u = await prisma.usuario.findUniqueOrThrow({
      where: { email },
      select: { id: true, businessId: true },
    });
    return `Bearer ${signStaffToken({ sub: u.id, email, nombre: 'P69', businessId: u.businessId, permisos: [] })}`;
  };

  const addPerson = async (tag: string, rol: 'ADMIN' | 'VENDEDOR') => {
    const usuario = await prisma.usuario.create({
      data: { businessId: shop, nombre: tag, email: mail(tag), rol, estadoLegajo: 'APROBADO' },
    });
    const user = await prisma.user.create({
      data: { nombre: tag, email: mail(tag), usuarioId: usuario.id },
    });
    const membership = await prisma.membership.create({
      data: { userId: user.id, businessId: shop, role: rol, status: 'ACTIVE' },
    });
    return membership.id;
  };

  const roleId = async (businessId: string, codigo: string) =>
    (await prisma.rolNegocio.findFirstOrThrow({ where: { businessId, codigo } })).id;

  const design = async (codigo: string, permisos: string[]) => {
    const rol = await prisma.rolNegocio.create({
      data: { businessId: shop, codigo, nombre: codigo, base: 'VENDEDOR', plantilla: false },
    });
    await prisma.rolNegocioPermiso.createMany({
      data: permisos.map((permiso) => ({ businessId: shop, rolId: rol.id, permiso })),
    });
    return rol.id;
  };

  const get = (path: string, auth: string) => request(BASE).get(path).set('Authorization', auth);
  const give = (auth: string, membershipId: string, body: object) =>
    request(BASE).patch(`/memberships/${membershipId}/rol`).set('Authorization', auth).send(body);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    for (const tag of ['a', 'b', 'hq']) {
      const made = await prisma.$transaction((tx) =>
        createBusinessWithOwner(tx, {
          nombre: `P69 ${tag} ${suffix}`,
          slug: `p69-${tag}-${suffix}`,
          ownerNombre: `Owner ${tag}`,
          ownerEmail: mail(tag),
        }),
      );
      companies.push(made.businessId);
    }
    [shop, other] = companies;
    // Room for more people than the first plan's team.
    await prisma.empresa.update({ where: { id: shop }, data: { plan: 'CADENA' } });
    sellerMembership = await addPerson('seller', 'VENDEDOR');
    adminMembership = await addPerson('admin', 'ADMIN');
    owner = await tokenFor(mail('a'));
    wapsell = await tokenFor(mail('hq'));
    admin = await tokenFor(mail('admin'));
    seller = await tokenFor(mail('seller'));
    server = spawnApi({ PORT, PLATFORM_ADMIN_EMAILS: mail('hq') });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const mine = { where: { businessId: { in: companies } } };
    const users = await prisma.usuario.findMany({ ...mine, select: { id: true } });
    await prisma.auditLog.deleteMany(mine);
    await prisma.invitacion.deleteMany(mine);
    await prisma.membership.deleteMany(mine);
    await prisma.userEmpresa.deleteMany(mine);
    await prisma.user.deleteMany({ where: { usuarioId: { in: users.map((u) => u.id) } } });
    await prisma.usuario.deleteMany(mine);
    await prisma.rolNegocioPermiso.deleteMany(mine);
    await prisma.rolNegocio.deleteMany(mine);
    await prisma.caja.deleteMany(mine);
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await prisma.$disconnect();
  });

  it('offers the 3 new templates to the Owner, nothing to an Admin they did not let', async () => {
    const mine = await get('/memberships/roles-asignables', owner).expect(200);
    type Offered = { codigo: string; familia: string | null };
    const templates = (mine.body as Offered[]).filter((r) => !r.familia);
    expect(templates.map((r) => r.codigo).sort((a, b) => a.localeCompare(b))).toEqual([
      'CAJERO',
      'ENCARGADO_LOCAL',
      'GERENTE_COMPRAS',
    ]);
    // The rest are the ready-made profiles that come with the plan (OR-B4-087).
    expect(mine.body).toHaveLength(templates.length + ROLE_LIBRARY.length);
    const his = await get('/memberships/roles-asignables', admin).expect(200);
    expect(his.body).toEqual([]);
    await get('/memberships/roles-asignables', seller).expect(403);
  });

  it('a seller made Cajero loses at once what the base role could do, and keeps the rest', async () => {
    await get('/pedidos', seller).expect(200);
    await give(owner, sellerMembership, { rolNegocioId: await roleId(shop, 'CAJERO') }).expect(200);

    await get('/pedidos', seller).expect(403);
    await get('/clientes', seller).expect(200);
    const me = await get('/auth/me', seller).expect(200);
    expect(me.body).toMatchObject({ rol: 'VENDEDOR', rolNegocio: { nombre: 'Cajero' } });
    expect(me.body.permisosRol).toContain('CASH_OPEN');
    expect(me.body.permisosRol).not.toContain('ORDERS_VIEW');

    // The Membership and the legacy account hold the same role.
    const { rolNegocioId } = await prisma.membership.findUniqueOrThrow({
      where: { id: sellerMembership },
    });
    const account = await prisma.usuario.findUniqueOrThrow({ where: { email: mail('seller') } });
    expect(rolNegocioId).toBeTruthy();
    expect(account.rolNegocioId).toBe(rolNegocioId);
  });

  it("refuses another Business's role, in the API and in the database", async () => {
    const foreign = await roleId(other, 'CAJERO');
    await give(owner, sellerMembership, { rolNegocioId: foreign }).expect(404);
    await expect(
      prisma.membership.update({
        where: { id: sellerMembership },
        data: { rolNegocioId: foreign },
      }),
    ).rejects.toThrow();
  });

  it('refuses the Owner role, a fixed one by id, both choices at once and none', async () => {
    await give(owner, sellerMembership, { rolNegocioId: await roleId(shop, 'OWNER') }).expect(403);
    await give(owner, sellerMembership, { rolNegocioId: await roleId(shop, 'ADMIN') }).expect(403);
    const cajero = await roleId(shop, 'CAJERO');
    await give(owner, sellerMembership, { rol: 'VENDEDOR', rolNegocioId: cajero }).expect(400);
    await give(owner, sellerMembership, {}).expect(400);
  });

  it('an Admin gives lesser roles once allowed, never one that exceeds theirs', async () => {
    const encargado = await roleId(shop, 'ENCARGADO_LOCAL');
    await give(admin, sellerMembership, { rolNegocioId: encargado }).expect(403);
    await prisma.membership.update({
      where: { id: adminMembership },
      data: { asignaRoles: true },
    });
    const money = await design('COBROS', ['PAYMENTS_CONFIGURE']);
    const boss = await design('JEFE', ['USERS_MANAGE']);
    await give(admin, sellerMembership, { rolNegocioId: money }).expect(403);
    await give(admin, sellerMembership, { rolNegocioId: boss }).expect(403);
    await give(admin, adminMembership, { rolNegocioId: encargado }).expect(409);
    await give(admin, sellerMembership, { rolNegocioId: encargado }).expect(200);
    await get('/pedidos', seller).expect(200);
  });

  it('a role somebody holds is not removed; once removed it opens nothing', async () => {
    const turno = await design('TURNO', ['ORDERS_VIEW']);
    await give(owner, sellerMembership, { rolNegocioId: turno }).expect(200);
    await get('/pedidos', seller).expect(200);
    await request(BASE)
      .post(`/platform-admin/businesses/${shop}/roles/${turno}/baja`)
      .set('Authorization', wapsell)
      .expect(409);
    await prisma.rolNegocio.update({ where: { id: turno }, data: { activo: false } });
    await get('/pedidos', seller).expect(403);
  });

  it('inviting with a stored role gives it on activation', async () => {
    const cajero = await roleId(shop, 'CAJERO');
    const invited = await request(BASE)
      .post('/invitaciones')
      .set('Authorization', owner)
      .send({ email: mail('nueva'), rolNegocioId: cajero })
      .expect(201);
    const token = new URL(invited.body.linkActivacion).searchParams.get('token');
    await request(BASE)
      .post('/invitaciones/activar')
      .send({ token, nombre: 'Nueva', password: `A1-${randomUUID()}` })
      .expect(200);
    const person = await prisma.usuario.findUniqueOrThrow({ where: { email: mail('nueva') } });
    expect(person).toMatchObject({ rol: 'VENDEDOR', rolNegocioId: cajero });
    await get('/pedidos', await tokenFor(mail('nueva'))).expect(403);
  });

  it('a ready-made profile comes with the plan and is stored the first time it is given', async () => {
    const codes = async () =>
      (await get('/memberships/roles-asignables', owner).expect(200)).body.map(
        (r: { codigo: string }) => r.codigo,
      );
    const perfil = 'ANALISTA_DE_NEGOCIO';
    await prisma.empresa.update({ where: { id: shop }, data: { plan: 'NEGOCIO' } });
    expect(await codes()).not.toContain(perfil);
    await give(owner, sellerMembership, { perfil }).expect(403);
    await prisma.empresa.update({ where: { id: shop }, data: { plan: 'CADENA' } });
    expect(await codes()).toContain(perfil);
    expect(await prisma.rolNegocio.count({ where: { businessId: shop, codigo: perfil } })).toBe(0);

    await give(owner, sellerMembership, { perfil }).expect(200);
    await get('/pedidos', seller).expect(200);
    await get('/clientes', seller).expect(403);
    const row = await prisma.rolNegocio.findFirstOrThrow({
      where: { businessId: shop, codigo: perfil },
      include: { Permisos: true },
    });
    expect(row.Permisos).toHaveLength(5);
    expect(await prisma.rolNegocio.count({ where: { businessId: other, codigo: perfil } })).toBe(0);
    await give(owner, sellerMembership, { perfil: 'JEFE_SUPREMO' }).expect(400);
  });

  it('going back to a fixed role clears the stored one and the matrix decides again', async () => {
    await give(owner, sellerMembership, { rol: 'VENDEDOR' }).expect(200);
    await get('/pedidos', seller).expect(200);
    const me = await get('/auth/me', seller).expect(200);
    expect(me.body.rolNegocio).toBeNull();
    const changes = await prisma.auditLog.count({
      where: { businessId: shop, accion: 'EQUIPO_ROL_CAMBIADO' },
    });
    expect(changes).toBe(5);
  });
});
