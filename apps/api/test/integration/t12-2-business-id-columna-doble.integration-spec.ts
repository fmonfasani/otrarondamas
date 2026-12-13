import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * T-12, phase 2 (D1 §4.4): the 77 tables that name their business "empresaId" also carry
 * "businessId", and a trigger keeps the two equal whichever one a writer sets. The previous image
 * writes only "empresaId"; phase 3 will write only "businessId". Raw SQL is used on purpose: the
 * API does not read the new column yet, so what is checked here is the database alone.
 */
describe('T12-2 — businessId como columna doble sincronizada (fase 2)', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let scoped: CompanyScopedPrismaService;
  let suffix: number;
  let A: string;
  let B: string;

  type Pair = { empresaId: string | null; businessId: string | null };
  const pair = async (id: string) => {
    const rows = await system.$queryRaw<Pair[]>`
      SELECT "empresaId", "businessId" FROM "Familia" WHERE "id" = ${id}`;
    return rows[0];
  };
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
    const business = async (label: string) => {
      const { id } = await system.empresa.create({
        data: {
          nombre: `T12-2 ${label} ${suffix}`,
          slug: `t12-2-${label}-${suffix}`,
          configuracion: {},
        },
        select: { id: true },
      });
      return id;
    };
    A = await business('a');
    B = await business('b');
  });

  afterAll(async () => {
    await deleteStoreCompanies(system, [A, B].filter(Boolean));
    await app.$disconnect();
    await system.$disconnect();
  });

  it('every table with "empresaId" has "businessId", its trigger, and equal values', async () => {
    const tables = await system.$queryRaw<Array<{ table: string; trigger: boolean }>>`
      SELECT k.table_name::text AS table,
             EXISTS (SELECT 1 FROM pg_trigger t
                     WHERE t.tgrelid = format('%I', k.table_name)::regclass
                       AND t.tgname = k.table_name || '_sincronizar_business_id') AS trigger
      FROM information_schema.columns k
      WHERE k.table_schema = 'public' AND k.column_name = 'empresaId'
      ORDER BY 1`;
    expect(tables).toHaveLength(77);
    expect(tables.filter((t) => !t.trigger).map((t) => t.table)).toEqual([]);

    const withoutCopy = await system.$queryRaw<Array<{ table: string }>>`
      SELECT k.table_name::text AS table
      FROM information_schema.columns k
      WHERE k.table_schema = 'public' AND k.column_name = 'empresaId'
        AND NOT EXISTS (SELECT 1 FROM information_schema.columns c
                        WHERE c.table_schema = 'public' AND c.table_name = k.table_name
                          AND c.column_name = 'businessId')`;
    expect(withoutCopy).toEqual([]);

    for (const { table } of tables) {
      const [{ n }] = await system.$queryRawUnsafe<Array<{ n: number }>>(
        `SELECT count(*)::int AS n FROM "${table}"
         WHERE "businessId" IS DISTINCT FROM "empresaId"`,
      );
      expect({ table, n }).toEqual({ table, n: 0 });
    }
  });

  it('an insert that sets only "empresaId" (the previous image) fills "businessId"', async () => {
    const { id } = await system.familia.create({
      data: { businessId: A, nombre: `T12-2 vieja ${suffix}`, prefijo: 'TVJ' },
      select: { id: true },
    });
    expect(await pair(id)).toEqual({ empresaId: A, businessId: A });
  });

  it('an insert that sets only "businessId" (phase 3 on) fills "empresaId"', async () => {
    const [{ id }] = await system.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "Familia" ("id", "businessId", "nombre", "prefijo", "updatedAt")
      VALUES (gen_random_uuid()::text, ${A}, ${`T12-2 nueva ${suffix}`}, 'TNV', now())
      RETURNING "id"`;
    expect(await pair(id)).toEqual({ empresaId: A, businessId: A });
  });

  it('an update of either column carries the other; two different values are refused', async () => {
    const { id } = await system.familia.create({
      data: { businessId: A, nombre: `T12-2 mover ${suffix}`, prefijo: 'TMV' },
      select: { id: true },
    });
    await system.$executeRaw`UPDATE "Familia" SET "empresaId" = ${B} WHERE "id" = ${id}`;
    expect(await pair(id)).toEqual({ empresaId: B, businessId: B });
    await system.$executeRaw`UPDATE "Familia" SET "businessId" = ${A} WHERE "id" = ${id}`;
    expect(await pair(id)).toEqual({ empresaId: A, businessId: A });
    // On UPDATE the trigger cannot tell "set to its current value" from "not set": a column that
    // keeps its value counts as untouched. So the refusal needs both columns to change, apart.
    expect(
      await failure(
        system.$executeRaw`UPDATE "Familia" SET "empresaId" = ${B}, "businessId" = 'otro'
                           WHERE "id" = ${id}`,
      ),
    ).toMatch(/empresaId y businessId difieren en Familia/);
    expect(await pair(id)).toEqual({ empresaId: A, businessId: A });
  });

  it('a row with no business at all is still refused', async () => {
    expect(
      await failure(
        system.$executeRaw`INSERT INTO "Familia" ("id", "nombre", "prefijo", "updatedAt")
                           VALUES (gen_random_uuid()::text, 'T12-2 sin negocio', 'TSN', now())`,
      ),
    ).toMatch(/23502/); // not_null_violation ("businessId" since phase 3 of the catalog)
  });

  it('RLS still applies to the copied business: wapsell_app writes only its own', async () => {
    const db = scoped.forCompany(A);
    const [{ id }] = await db.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "Familia" ("id", "businessId", "nombre", "prefijo", "updatedAt")
      VALUES (gen_random_uuid()::text, ${A}, ${`T12-2 propia ${suffix}`}, 'TPR', now())
      RETURNING "id"`;
    expect(await pair(id)).toEqual({ empresaId: A, businessId: A });
    expect(
      await failure(
        db.$executeRaw`INSERT INTO "Familia" ("id", "businessId", "nombre", "prefijo", "updatedAt")
                       VALUES (gen_random_uuid()::text, ${B}, 'T12-2 intrusa', 'TIN', now())`,
      ),
    ).toMatch(/row-level security/);
  });
});
