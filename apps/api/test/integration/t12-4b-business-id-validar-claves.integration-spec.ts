import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * T-12, phase 4b (D1 §4.4): the foreign keys that phase 3 created over "businessId" with
 * NOT VALID are validated, so Postgres has checked every existing row and not only the new ones.
 */
describe('T12-4b — las claves foráneas de businessId están validadas (fase 4b)', () => {
  let system: PrismaService;

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
  });

  afterAll(async () => {
    await system.$disconnect();
  });

  it('no foreign key of the database is left NOT VALID', async () => {
    const keys = await system.$queryRaw<Array<{ key: string }>>`
      SELECT conname::text AS key
      FROM pg_constraint
      WHERE contype = 'f' AND NOT convalidated AND connamespace = 'public'::regnamespace
      ORDER BY conname COLLATE "C"`;
    expect(keys).toEqual([]);
  });

  it('every foreign key that starts from "businessId" is validated', async () => {
    const counts = await system.$queryRaw<Array<{ total: number; validated: number }>>`
      SELECT count(*)::int AS total, count(*) FILTER (WHERE c.convalidated)::int AS validated
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
        AND a.attname = 'businessId'`;
    expect(counts[0].total).toBeGreaterThanOrEqual(196);
    expect(counts[0].validated).toBe(counts[0].total);
  });
});
