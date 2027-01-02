import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createBusinessWithOwner } from '../../src/platform-admin/create-business';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-088 D-PRO-03/04 A — a person holds profiles besides their main role and the permissions
 * add up, from their next request and until the profile is taken back or its last day passes.
 * Never your own, never one of another Business; a risky sum asks the Owner for a reason.
 */
describe('P70 — varios perfiles por persona', () => {
  const PORT = '3574';
  const BASE = `http://127.0.0.1:${PORT}`;
  const suffix = randomUUID().slice(0, 8);
  const mail = (tag: string) => `p70-${tag}-${suffix}@example.test`;
  const companies: string[] = [];
  let prisma: PrismaService;
  let server: ChildProcess;
  let shop = '';
  let other = '';
  let owner = '';
  let admin = '';
  let courier = '';
  let courierMembership = '';
  let adminMembership = '';

  const tokenFor = async (email: string) => {
    const u = await prisma.usuario.findUniqueOrThrow({
      where: { email },
      select: { id: true, businessId: true },
    });
    return `Bearer ${signStaffToken({ sub: u.id, email, nombre: 'P70', businessId: u.businessId, permisos: [] })}`;
  };

  const addPerson = async (tag: string, rol: 'ADMIN' | 'REPARTIDOR') => {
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

  const get = (path: string, auth: string) => request(BASE).get(path).set('Authorization', auth);
  const post = (path: string, auth: string, body: object = {}) =>
    request(BASE).post(path).set('Authorization', auth).send(body);
  const add = (auth: string, membershipId: string, body: object) =>
    post(`/memberships/${membershipId}/perfiles`, auth, body);
  const take = (auth: string, perfilId: string) =>
    post(`/memberships/${courierMembership}/perfiles/${perfilId}/baja`, auth);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    for (const tag of ['a', 'b']) {
      const made = await prisma.$transaction((tx) =>
        createBusinessWithOwner(tx, {
          nombre: `P70 ${tag} ${suffix}`,
          slug: `p70-${tag}-${suffix}`,
          ownerNombre: `Owner ${tag}`,
          ownerEmail: mail(tag),
        }),
      );
      companies.push(made.businessId);
    }
    [shop, other] = companies;
    await prisma.empresa.update({ where: { id: shop }, data: { plan: 'CADENA' } });
    courierMembership = await addPerson('courier', 'REPARTIDOR');
    adminMembership = await addPerson('admin', 'ADMIN');
    owner = await tokenFor(mail('a'));
    admin = await tokenFor(mail('admin'));
    courier = await tokenFor(mail('courier'));
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const mine = { where: { businessId: { in: companies } } };
    const users = await prisma.usuario.findMany({ ...mine, select: { id: true } });
    await prisma.auditLog.deleteMany(mine);
    await prisma.membershipPerfil.deleteMany(mine);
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

  it('the permissions add up at once and end at once', async () => {
    await get('/clientes', courier).expect(403);
    const added = await add(owner, courierMembership, {
      rolNegocioId: await roleId(shop, 'CAJERO'),
    }).expect(201);
    await get('/clientes', courier).expect(200);
    // What the courier could do stays.
    await get('/entregas/mias', courier).expect(200);
    const me = await get('/auth/me', courier).expect(200);
    expect(me.body).toMatchObject({ rol: 'REPARTIDOR', perfiles: [{ nombre: 'Cajero' }] });
    expect(me.body.permisosRol).toEqual(expect.arrayContaining(['CASH_OPEN', 'DELIVERIES_OWN']));
    const team = await get('/memberships', owner).expect(200);
    const row = team.body.find(
      (m: { membershipId: string }) => m.membershipId === courierMembership,
    );
    expect(row.perfiles).toEqual([expect.objectContaining({ nombre: 'Cajero', hasta: null })]);

    await add(owner, courierMembership, { rolNegocioId: await roleId(shop, 'CAJERO') }).expect(409);
    await take(owner, added.body.id).expect(200);
    await get('/clientes', courier).expect(403);
    await take(owner, added.body.id).expect(404);
  });

  it('one with an end date stops counting when it passes', async () => {
    await add(owner, courierMembership, { rol: 'VENDEDOR', hasta: '2020-01-31' }).expect(400);
    await add(owner, courierMembership, { rol: 'VENDEDOR', hasta: '2099-02-31' }).expect(400);
    const added = await add(owner, courierMembership, {
      rol: 'VENDEDOR',
      hasta: '2099-01-31',
    }).expect(201);
    await get('/pedidos', courier).expect(200);
    await prisma.membershipPerfil.update({
      where: { id: added.body.id },
      data: { hasta: new Date(Date.now() - 1000) },
    });
    await get('/pedidos', courier).expect(403);
    // Given again: the expired one ends first.
    const again = await add(owner, courierMembership, { rol: 'VENDEDOR' }).expect(201);
    await get('/pedidos', courier).expect(200);
    await take(owner, again.body.id).expect(200);
  });

  it('a risky sum asks the Owner why, and the reason is audited', async () => {
    const asked = await add(owner, courierMembership, { rol: 'GESTOR_DE_STOCK' }).expect(409);
    expect(asked.body.code).toBe('COMBINACION_RIESGOSA');
    const added = await add(owner, courierMembership, {
      rol: 'GESTOR_DE_STOCK',
      motivo: 'Somos dos en el local',
    }).expect(201);
    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { businessId: shop, accion: 'EQUIPO_PERFIL_SUMADO' },
      orderBy: { createdAt: 'desc' },
    });
    expect(JSON.stringify(entry)).toContain('Somos dos en el local');
    await take(owner, added.body.id).expect(200);
  });

  it('nobody gives one to themselves, and an Administrador only what the Owner let them', async () => {
    await add(courier, courierMembership, { rol: 'VENDEDOR' }).expect(403);
    await add(admin, courierMembership, { rol: 'VENDEDOR' }).expect(403);
    await prisma.membership.update({ where: { id: adminMembership }, data: { asignaRoles: true } });
    await add(admin, adminMembership, { rol: 'VENDEDOR' }).expect(409);
    await add(admin, courierMembership, { rol: 'VENDEDOR', hasta: '2099-01-31' }).expect(403);
    await add(admin, courierMembership, { rol: 'GESTOR_DE_STOCK', motivo: 'porque sí' }).expect(
      403,
    );
    await add(owner, adminMembership, { rol: 'VENDEDOR' }).expect(400);
    const added = await add(admin, courierMembership, { rol: 'VENDEDOR' }).expect(201);
    await take(admin, added.body.id).expect(200);
  });

  it("refuses another Business's profile, in the API and in the database", async () => {
    const foreign = await roleId(other, 'CAJERO');
    await add(owner, courierMembership, { rolNegocioId: foreign }).expect(404);
    const stranger = await tokenFor(mail('b'));
    await add(stranger, courierMembership, { rol: 'VENDEDOR' }).expect(404);
    const asignadoPorId = (
      await prisma.usuario.findUniqueOrThrow({ where: { email: mail('a') }, select: { id: true } })
    ).id;
    await expect(
      prisma.membershipPerfil.create({
        data: { businessId: shop, membershipId: courierMembership, rolId: foreign, asignadoPorId },
      }),
    ).rejects.toThrow();
  });

  it('becoming Administrador, or leaving the team, ends the added profiles', async () => {
    const open = () =>
      prisma.membershipPerfil.count({ where: { membershipId: courierMembership, bajaAt: null } });
    const role = (body: object) =>
      request(BASE)
        .patch(`/memberships/${courierMembership}/rol`)
        .set('Authorization', owner)
        .send(body);
    await add(owner, courierMembership, { rol: 'VENDEDOR' }).expect(201);
    await role({ rol: 'ADMIN' }).expect(200);
    expect(await open()).toBe(0);
    await role({ rol: 'REPARTIDOR' }).expect(200);
    await get('/pedidos', courier).expect(403);
    await add(owner, courierMembership, { rol: 'VENDEDOR' }).expect(201);
    await post(`/memberships/${courierMembership}/baja`, owner).expect(200);
    expect(await open()).toBe(0);
  });
});
