import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * T-12, phase 6b (D1 §4.4, last row): the old column "empresaId" is gone from the 77 tables, with
 * the trigger and function that kept it equal to "businessId". The trigger functions that still
 * named it, and the CHECK of DevTicket, now read "businessId". What is checked here is the database
 * alone: nothing in the schema, in a constraint, in an index, in a policy or in a function names
 * "empresaId" any more, and the triggers that used it still do their job.
 */
describe('T12-6b — la columna empresaId ya no existe (fase 6b)', () => {
  let system: PrismaService;
  let business: string;

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    const suffix = Date.now();
    ({ id: business } = await system.empresa.create({
      data: { nombre: `T12-6b ${suffix}`, slug: `t12-6b-${suffix}`, configuracion: {} },
      select: { id: true },
    }));
  });

  afterAll(async () => {
    await system.ubicacion.deleteMany({ where: { businessId: business } });
    await system.empresa.deleteMany({ where: { id: business } });
    await system.$disconnect();
  });

  it('no table has an "empresaId" column, nor the trigger that copied it', async () => {
    const columns = await system.$queryRaw<Array<{ table: string }>>`
      SELECT table_name::text AS table FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'empresaId'`;
    expect(columns).toEqual([]);

    const triggers = await system.$queryRaw<Array<{ name: string }>>`
      SELECT tgname::text AS name FROM pg_trigger
      WHERE NOT tgisinternal AND tgname LIKE '%sincronizar_business_id'`;
    expect(triggers).toEqual([]);
  });

  it('no function, constraint, index or policy names "empresaId"', async () => {
    const functions = await system.$queryRaw<Array<{ name: string }>>`
      SELECT p.proname::text AS name FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND (p.proname = 'wapsell_sincronizar_business_id' OR p.prosrc LIKE '%empresaId%')`;
    expect(functions).toEqual([]);

    const constraints = await system.$queryRaw<Array<{ name: string }>>`
      SELECT conname::text AS name FROM pg_constraint
      WHERE connamespace = 'public'::regnamespace
        AND (conname::text LIKE '%empresaId%' OR pg_get_constraintdef(oid) LIKE '%empresaId%')`;
    expect(constraints).toEqual([]);

    const indexes = await system.$queryRaw<Array<{ name: string }>>`
      SELECT indexname::text AS name FROM pg_indexes
      WHERE schemaname = 'public' AND (indexname LIKE '%empresaId%' OR indexdef LIKE '%empresaId%')`;
    expect(indexes).toEqual([]);

    const policies = await system.$queryRaw<Array<{ name: string }>>`
      SELECT policyname::text AS name FROM pg_policies
      WHERE schemaname = 'public'
        AND (coalesce(qual, '') LIKE '%empresaId%' OR coalesce(with_check, '') LIKE '%empresaId%')`;
    expect(policies).toEqual([]);
  });

  it('the DevTicket CHECK reads "businessId"', async () => {
    const [{ definition }] = await system.$queryRaw<Array<{ definition: string }>>`
      SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conname = 'DevTicket_interno_check'`;
    expect(definition).toContain('"businessId" IS NULL');
  });

  it('a new business still gets its main location, on "businessId"', async () => {
    const locations = await system.ubicacion.findMany({
      where: { businessId: business },
      select: { principal: true },
    });
    expect(locations).toEqual([{ principal: true }]);
  });
});
