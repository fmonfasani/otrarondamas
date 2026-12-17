import { Prisma } from '@prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { forPersonWithRls } from '../../src/prisma/person-context';

/**
 * SSD-PRF-001 / D-RED-05 — the person tables of Wapsell Red (NetworkProfile, UserCapability,
 * AliasHistorial) are locked by person: as `wapsell_app`, each person reads and writes only their
 * own rows, and with no person fixed nothing is seen or written. The database also enforces the
 * alias format and the allowed values. Real PostgreSQL, no API.
 */
describe('SSD-PRF-001 — perfiles de la Red con cerradura por persona', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let suffix: string;
  let ana: string;
  let beto: string;

  const failure = async (op: Promise<unknown>) => {
    try {
      await op;
      return 'ok';
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code;
      return (error as Error).message;
    }
  };

  beforeAll(async () => {
    system = new PrismaService();
    app = new TenantPrismaService();
    await Promise.all([system.$connect(), app.$connect()]);
    suffix = Date.now().toString(36);
    ana = (
      await system.user.create({ data: { email: `p50-ana-${suffix}@example.test`, nombre: 'Ana' } })
    ).id;
    beto = (
      await system.user.create({
        data: { email: `p50-beto-${suffix}@example.test`, nombre: 'Beto' },
      })
    ).id;
  });

  afterAll(async () => {
    const ids = [ana, beto].filter(Boolean);
    await system.aliasHistorial.deleteMany({ where: { userId: { in: ids } } });
    await system.userCapability.deleteMany({ where: { userId: { in: ids } } });
    await system.networkProfile.deleteMany({ where: { userId: { in: ids } } });
    await system.user.deleteMany({ where: { id: { in: ids } } });
    await Promise.all([system.$disconnect(), app.$disconnect()]);
  });

  it('each person writes and reads only their own profile; it is born private', async () => {
    const asAna = forPersonWithRls(app, ana);
    const created = await asAna.networkProfile.create({
      data: { userId: ana, alias: `ana.${suffix}`, nombreVisible: 'Ana' },
    });
    expect(created.visibilidad).toBe('PRIVADO');
    await forPersonWithRls(app, beto).networkProfile.create({
      data: { userId: beto, alias: `beto_${suffix}`, nombreVisible: 'Beto' },
    });
    const seenByAna = await asAna.networkProfile.findMany({
      where: { userId: { in: [ana, beto] } },
    });
    expect(seenByAna.map((p) => p.userId)).toEqual([ana]);
  });

  it('a person cannot write a row for someone else, nor change another person’s row', async () => {
    const asAna = forPersonWithRls(app, ana);
    expect(
      await failure(asAna.userCapability.create({ data: { userId: beto, tipo: 'CREADOR' } })),
    ).toMatch(/row-level security|42501|P2010|P2004/);
    const updated = await asAna.networkProfile.updateMany({
      where: { userId: beto },
      data: { bio: 'hackeado' },
    });
    expect(updated.count).toBe(0);
    const beto_ = await system.networkProfile.findUniqueOrThrow({ where: { userId: beto } });
    expect(beto_.bio).toBe('');
  });

  it('with no person fixed, wapsell_app sees nothing (fails closed)', async () => {
    const rows = await app.networkProfile.findMany({ where: { userId: { in: [ana, beto] } } });
    expect(rows).toEqual([]);
  });

  it('interactive transactions keep the person', async () => {
    const asBeto = forPersonWithRls(app, beto);
    const capability = await asBeto.$transaction(async (tx) => {
      const made = await tx.userCapability.create({ data: { userId: beto, tipo: 'CANDIDATO' } });
      const mine = await tx.networkProfile.findMany({ where: { userId: { in: [ana, beto] } } });
      expect(mine.map((p) => p.userId)).toEqual([beto]);
      return made;
    });
    expect(capability.estado).toBe('ACTIVA');
  });

  it('the database refuses a bad alias, an unknown value or a repeated capability', async () => {
    const asAna = forPersonWithRls(app, ana);
    for (const alias of ['Ana', 'ab', '.ana', 'ana.', 'a..na', 'ana-x']) {
      expect(
        await failure(system.networkProfile.update({ where: { userId: ana }, data: { alias } })),
      ).not.toBe('ok');
    }
    expect(
      await failure(
        system.networkProfile.update({ where: { userId: ana }, data: { visibilidad: 'AMIGOS' } }),
      ),
    ).not.toBe('ok');
    expect(
      await failure(asAna.userCapability.create({ data: { userId: ana, tipo: 'SPONSOR' } })),
    ).not.toBe('ok');
    await asAna.userCapability.create({ data: { userId: ana, tipo: 'CREADOR' } });
    expect(
      await failure(asAna.userCapability.create({ data: { userId: ana, tipo: 'CREADOR' } })),
    ).toBe('P2002');
  });

  it('an alias is unique on the platform, even when the other row is not visible', async () => {
    const taken = await failure(
      forPersonWithRls(app, beto).networkProfile.update({
        where: { userId: beto },
        data: { alias: `ana.${suffix}` },
      }),
    );
    expect(taken).toBe('P2002');
  });

  it('a person-only User with a profile cannot be deleted by accident (Restrict)', async () => {
    expect(await failure(system.user.delete({ where: { id: ana } }))).toBe('P2003');
  });
});
