import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createBusinessWithOwner } from '../../src/platform-admin/create-business';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-060 C3b (Owner 2026-12-03: «the Owner assigns, Wapsell designs») — the Wapsell team
 * designs a Business's roles from the platform admin. Never the Owner's role, catalogue
 * permissions only, templates are edited but not removed, every change in the Business's audit
 * log; a Business Owner cannot do it.
 */
describe('P31 — diseño de roles desde Wapsell', () => {
  const PORT = '3474';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  const suffix = Date.now();
  const companies: string[] = [];
  let shop = '';
  let wapsell = '';
  let owner = '';

  const tokenFor = async (empresaId: string, email: string) => {
    const u = await prisma.usuario.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return `Bearer ${signStaffToken({ sub: u.id, email, nombre: 'Equipo Wapsell', businessId: empresaId, permisos: [] })}`;
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const make = (tag: string) =>
      prisma.$transaction((tx) =>
        createBusinessWithOwner(tx, {
          nombre: `P31 ${tag} ${suffix}`,
          slug: `p31-${tag}-${suffix}`,
          ownerNombre: `Owner ${tag}`,
          ownerEmail: `p31-${tag}-${suffix}@example.test`,
        }),
      );
    const hq = await make('hq');
    const a = await make('a');
    companies.push(hq.businessId, a.businessId);
    shop = a.businessId;
    wapsell = await tokenFor(hq.businessId, `p31-hq-${suffix}@example.test`);
    owner = await tokenFor(a.businessId, `p31-a-${suffix}@example.test`);
    server = spawnApi({ PORT, PLATFORM_ADMIN_EMAILS: `p31-hq-${suffix}@example.test` });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const users = await prisma.usuario.findMany({
      where: { businessId: { in: companies } },
      select: { id: true },
    });
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.rolNegocioPermiso.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.rolNegocio.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.userEmpresa.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: users.map((u) => u.id) } } });
    await prisma.usuario.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.caja.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await prisma.$disconnect();
  });

  const roles = (auth: string) =>
    request(BASE).get(`/platform-admin/businesses/${shop}/roles`).set('Authorization', auth);
  let cajero = '';
  let vendedor = '';
  let ownerRole = '';
  let nuevo = '';

  it("lists the Business's 8 templates and the catalogue; a Business Owner cannot", async () => {
    await roles(owner).expect(403);
    const res = await roles(wapsell).expect(200);
    expect(res.body.roles).toHaveLength(8);
    expect(res.body.areas.length).toBeGreaterThan(5);
    const byCode = (c: string) => res.body.roles.find((r: { codigo: string }) => r.codigo === c);
    cajero = byCode('CAJERO').id;
    vendedor = byCode('VENDEDOR').id;
    ownerRole = byCode('OWNER').id;
  });

  it('creates a role copying another, never from the Owner, never twice', async () => {
    const create = (body: object) =>
      request(BASE)
        .post(`/platform-admin/businesses/${shop}/roles`)
        .set('Authorization', wapsell)
        .send(body);
    await create({ nombre: 'Cajero sábado', base: 'OWNER' }).expect(400);
    await create({ nombre: 'Cajero sábado', base: 'VENDEDOR', copiarDe: ownerRole }).expect(403);
    await create({ nombre: 'Cajero', base: 'VENDEDOR' }).expect(409); // a template's name
    const res = await create({
      nombre: 'Cajero sábado',
      base: 'VENDEDOR',
      copiarDe: cajero,
    }).expect(201);
    expect(res.body).toMatchObject({ codigo: 'CAJERO_SABADO', plantilla: false });
    expect(res.body.permisos).toContain('CASH_OPEN');
    nuevo = res.body.id;
    await create({ nombre: 'Cajero sábado', base: 'VENDEDOR' }).expect(409);
  });

  it('edits permissions with catalogue codes only, and never the Owner role', async () => {
    const put = (id: string, body: object) =>
      request(BASE)
        .put(`/platform-admin/businesses/${shop}/roles/${id}`)
        .set('Authorization', wapsell)
        .send(body);
    await put(nuevo, { permisos: ['SALES_CREATE', 'PLATFORM_BUSINESSES_MANAGE'] }).expect(400);
    await put(ownerRole, { permisos: ['SALES_VIEW'] }).expect(403);
    const res = await put(nuevo, {
      nombre: 'Cajero de sábados',
      permisos: ['SALES_CREATE', 'CASH_OPEN', 'CASH_CLOSE'],
    }).expect(200);
    expect(res.body).toMatchObject({ nombre: 'Cajero de sábados' });
    const rows = await prisma.rolNegocioPermiso.findMany({
      where: { rolId: nuevo },
      select: { permiso: true },
    });
    expect(rows.map((r) => r.permiso).sort((x, y) => x.localeCompare(y))).toEqual([
      'CASH_CLOSE',
      'CASH_OPEN',
      'SALES_CREATE',
    ]);
  });

  it('removes only designed roles (logically); templates stay; all audited', async () => {
    const baja = (id: string) =>
      request(BASE)
        .post(`/platform-admin/businesses/${shop}/roles/${id}/baja`)
        .set('Authorization', wapsell);
    await baja(vendedor).expect(409);
    await baja(nuevo).expect(200);
    await baja(nuevo).expect(409);
    const row = await prisma.rolNegocio.findUniqueOrThrow({ where: { id: nuevo } });
    expect(row).toMatchObject({ activo: false });
    expect(row.bajaAt).toBeTruthy();
    const audits = await prisma.auditLog.findMany({
      where: { businessId: shop, accion: { in: ['PLATFORM_ROL_DISENADO', 'PLATFORM_ROL_BAJA'] } },
      select: { accion: true },
    });
    expect(audits.map((a) => a.accion).sort((x, y) => x.localeCompare(y))).toEqual([
      'PLATFORM_ROL_BAJA',
      'PLATFORM_ROL_DISENADO',
      'PLATFORM_ROL_DISENADO',
    ]);
  });
});
