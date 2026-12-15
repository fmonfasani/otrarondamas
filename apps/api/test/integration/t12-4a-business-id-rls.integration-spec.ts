import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * T-12, phase 4a (D1 §4.4): row-level security by business reads "businessId". Every policy that
 * compared "empresaId" with app.business_id was dropped and created again, with the same name,
 * command and roles, over "businessId". The previous image still writes some rows naming only
 * "empresaId" in raw SQL: the phase 2 trigger fills "businessId" before the WITH CHECK runs, so
 * those writes keep working, and a write for another business is still refused.
 */
describe('T12-4a — la seguridad por negocio lee businessId (fase 4a)', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let scoped: CompanyScopedPrismaService;
  let suffix: number;
  let A: string;
  let B: string;

  const failure = async (promise: Promise<unknown>) => {
    try {
      await promise;
      return 'written';
    } catch (error) {
      return String((error as Error).message);
    }
  };

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    app = new TenantPrismaService();
    await app.$connect();
    scoped = new CompanyScopedPrismaService(app);
    suffix = Date.now();
    const business = async (label: string) =>
      (
        await system.empresa.create({
          data: {
            nombre: `T12-4A ${label} ${suffix}`,
            slug: `t12-4a-${label}-${suffix}`,
            configuracion: {},
          },
          select: { id: true },
        })
      ).id;
    A = await business('a');
    B = await business('b');
  });

  afterAll(async () => {
    await deleteStoreCompanies(system, [A, B].filter(Boolean));
    await app.$disconnect();
    await system.$disconnect();
  });

  it('no policy of the database reads "empresaId"', async () => {
    const policies = await system.$queryRaw<Array<{ table: string; policy: string }>>`
      SELECT tablename::text AS table, policyname::text AS policy
      FROM pg_policies
      WHERE schemaname = 'public'
        AND (qual LIKE '%"empresaId"%' OR with_check LIKE '%"empresaId"%')
      ORDER BY tablename COLLATE "C", policyname COLLATE "C"`;
    expect(policies).toEqual([]);
  });

  it('every table with a "businessId" column has RLS and a policy over it, except DevTicket', async () => {
    const tables = await system.$queryRaw<Array<{ table: string }>>`
      SELECT c.relname::text AS table
      FROM pg_class c
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'businessId' AND NOT a.attisdropped
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
        AND NOT (c.relrowsecurity AND EXISTS (
          SELECT 1 FROM pg_policies p
          WHERE p.schemaname = 'public' AND p.tablename = c.relname
            AND (p.qual LIKE '%"businessId"%' OR p.with_check LIKE '%"businessId"%')))
      ORDER BY c.relname COLLATE "C"`;
    // DevTicket keeps its deny-all policy for the app role (20261208010000): it is a platform table.
    expect(tables.map((t) => t.table)).toEqual(['DevTicket']);
  });

  it('a write that names only "empresaId" passes for its own business and is refused for another', async () => {
    const db = scoped.forCompany(A);
    const own = `T12-4A propia ${suffix}`;
    expect(
      await db.$executeRaw`INSERT INTO "Familia" ("id", "empresaId", "nombre", "prefijo", "updatedAt")
                           VALUES (gen_random_uuid()::text, ${A}, ${own}, 'PRO', now())`,
    ).toBe(1);
    const written = await system.familia.findFirstOrThrow({
      where: { nombre: own },
      select: { businessId: true },
    });
    expect(written.businessId).toBe(A);
    expect(await db.familia.count({ where: { nombre: own } })).toBe(1);

    expect(
      await failure(
        db.$executeRaw`INSERT INTO "Familia" ("id", "empresaId", "nombre", "prefijo", "updatedAt")
                       VALUES (gen_random_uuid()::text, ${B}, ${`T12-4A intrusa ${suffix}`}, 'INT', now())`,
      ),
    ).toMatch(/row-level security/);
    expect(
      await failure(
        db.$executeRaw`UPDATE "Familia" SET "businessId" = ${B} WHERE "nombre" = ${own}`,
      ),
    ).toMatch(/row-level security|foreign key/);
    expect(await system.familia.count({ where: { businessId: B } })).toBe(0);
  });
});
