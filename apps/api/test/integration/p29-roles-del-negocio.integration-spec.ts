import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { createBusinessWithOwner } from '../../src/platform-admin/create-business';
import { ROLE_TEMPLATES } from '../../src/authorization/role-templates';
import { BusinessRolesShadow, ensureRoleTemplates } from '../../src/authorization/business-roles';
import { PERMISSIONS, ROLES, type Permission } from '../../src/authorization/canonical-permissions';
import { evaluate } from '../../src/authorization/authorization-engine';

/**
 * OR-B4-060 stage C1 — each Business's roles. A Business created the real way gets the 8
 * templates, identical to role-templates.ts; reading them inside the Business (RLS) the shadow
 * finds no difference with the current matrix for any role and permission; another Business's
 * roles stay invisible.
 */
describe('P29 — roles del negocio (OR-B4-060 C1)', () => {
  let prisma: PrismaService;
  let app: TenantPrismaService;
  let scoped: CompanyScopedPrismaService;
  const suffix = randomUUID().slice(0, 8);
  const ids: string[] = [];

  const create = async (tag: string) => {
    const result = await prisma.$transaction((tx) =>
      createBusinessWithOwner(tx, {
        nombre: `P29 ${tag} ${suffix}`,
        slug: `p29-${tag}-${suffix}`,
        ownerNombre: `Owner ${tag}`,
        ownerEmail: `p29-${tag}-${suffix}@roles.test`,
      }),
    );
    ids.push(result.businessId);
    return result.businessId;
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    app = new TenantPrismaService();
    await app.$connect();
    scoped = new CompanyScopedPrismaService(app);
  });

  afterAll(async () => {
    await prisma.membership.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.userEmpresa.deleteMany({ where: { businessId: { in: ids } } });
    const users = await prisma.usuario.findMany({
      where: { businessId: { in: ids } },
      select: { id: true },
    });
    await prisma.user.deleteMany({ where: { usuarioId: { in: users.map((u) => u.id) } } });
    await prisma.usuario.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.caja.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.rolNegocioPermiso.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.rolNegocio.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.empresa.deleteMany({ where: { id: { in: ids } } });
    await app.$disconnect();
    await prisma.$disconnect();
  });

  it('a new Business gets the 8 templates, identical to the code', async () => {
    const id = await create('a');
    const roles = await scoped.forCompany(id).rolNegocio.findMany({
      select: {
        codigo: true,
        nombre: true,
        base: true,
        fijo: true,
        plantilla: true,
        Permisos: true,
      },
    });
    expect(roles).toHaveLength(8);
    for (const t of ROLE_TEMPLATES) {
      const row = roles.find((r) => r.codigo === t.codigo);
      expect(row).toMatchObject({ nombre: t.nombre, base: t.base, fijo: t.fijo, plantilla: true });
      const byName = (a: string, b: string) => a.localeCompare(b);
      expect(row?.Permisos.map((p) => p.permiso).sort(byName)).toEqual(
        [...t.permisos].sort(byName),
      );
    }
  });

  it('giving the templates again changes nothing (idempotent)', async () => {
    const id = await create('b');
    await prisma.$transaction((tx) => ensureRoleTemplates(tx, id));
    expect(await prisma.rolNegocio.count({ where: { businessId: id } })).toBe(8);
    const expected = ROLE_TEMPLATES.reduce((n, t) => n + t.permisos.length, 0);
    expect(await prisma.rolNegocioPermiso.count({ where: { businessId: id } })).toBe(expected);
  });

  it('the shadow finds no difference for any role and permission, reading inside the Business', async () => {
    const id = ids[0];
    const shadow = new BusinessRolesShadow(scoped);
    const checks = ROLES.flatMap((role) =>
      PERMISSIONS.map((code) =>
        shadow.compare({
          businessId: id,
          legacyRole: role,
          principalId: 'p29',
          evaluation: evaluate({
            code,
            legacyRole: role,
            active: true,
            declared: code as Permission,
          }),
        }),
      ),
    );
    const divergences = (await Promise.all(checks)).filter(Boolean);
    expect(divergences).toEqual([]);
  });

  it("one Business never sees another's roles, even asking for them (scope + RLS)", async () => {
    const [a, b] = ids;
    const fromA = await scoped.forCompany(a).rolNegocio.findMany({ where: { businessId: b } });
    // The scope replaces the business with the one fixed for the request: only A's rows.
    expect(fromA.length).toBe(8);
    expect(fromA.every((r) => r.businessId === a)).toBe(true);
    const perms = await scoped
      .forCompany(a)
      .rolNegocioPermiso.findMany({ where: { businessId: b } });
    expect(perms.some((p) => p.businessId === b)).toBe(false);
  });
});
