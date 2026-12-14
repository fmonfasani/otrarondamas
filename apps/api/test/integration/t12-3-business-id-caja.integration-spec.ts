import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * T-12, phase 3, domain «caja» (D1 §4.4): the Prisma field businessId is now the column
 * "businessId". "empresaId" stays nullable, filled by the phase 2 trigger, so the previous image
 * (which writes only "empresaId" and locks the register with raw SQL on "empresaId") keeps working.
 * Foreign keys moved to "businessId"; the unique indexes on "empresaId" stay until phase 4 for the
 * previous image's upsert, including the one register per business. The keys towards Usuario keep
 * their target ("empresaId") until that domain moves. No table of another domain points at these,
 * and the domain has no plain index on "empresaId".
 */
/** In byte order, the order of `COLLATE "C"` in the queries below. */
const DOMAIN = ['AperturaCaja', 'ArqueoCaja', 'Caja', 'CierreCaja', 'MovimientoCaja'];

describe('T12-3 — caja usa la columna businessId (fase 3)', () => {
  let system: PrismaService;
  let suffix: number;
  let A: string;
  let B: string;
  let userOfA: string;

  type Pair = { empresaId: string | null; businessId: string | null };
  const registerPair = async (id: string) => {
    const rows = await system.$queryRaw<Pair[]>`
      SELECT "empresaId", "businessId" FROM "Caja" WHERE "id" = ${id}`;
    return rows[0];
  };
  const rejection = async (promise: Promise<unknown>) => {
    try {
      await promise;
      return 'written';
    } catch (error) {
      return (error as { code?: string }).code ?? String((error as Error).message);
    }
  };

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    suffix = Date.now();
    const business = async (label: string) => {
      const { id } = await system.empresa.create({
        data: {
          nombre: `T12-3C ${label} ${suffix}`,
          slug: `t12-3c-${label}-${suffix}`,
          configuracion: {},
        },
        select: { id: true },
      });
      return id;
    };
    A = await business('a');
    B = await business('b');
    const user = await system.usuario.create({
      data: { businessId: A, nombre: 'T12-3C User A', email: `t12-3c-a-${suffix}@example.test` },
      select: { id: true },
    });
    userOfA = user.id;
  });

  afterAll(async () => {
    const businessId = { in: [A, B].filter(Boolean) };
    await system.aperturaCaja.deleteMany({ where: { businessId } });
    await system.caja.deleteMany({ where: { businessId } });
    await system.usuario.deleteMany({ where: { businessId: businessId } });
    await system.empresa.deleteMany({ where: { id: businessId } });
    await system.$disconnect();
  });

  it('"businessId" is required and "empresaId" optional in the 5 tables', async () => {
    const columns = await system.$queryRaw<
      Array<{ table: string; column: string; nullable: string }>
    >`
      SELECT table_name::text AS table, column_name::text AS column, is_nullable::text AS nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ANY(${DOMAIN})
        AND column_name IN ('empresaId', 'businessId')
      ORDER BY table_name::text COLLATE "C", column_name::text COLLATE "C"`;
    expect(columns).toEqual(
      DOMAIN.flatMap((table) => [
        { table, column: 'businessId', nullable: 'NO' },
        { table, column: 'empresaId', nullable: 'YES' },
      ]),
    );
  });

  it('no foreign key or plain index of the domain uses "empresaId"; four unique indexes still do', async () => {
    const fks = await system.$queryRaw<Array<{ name: string }>>`
      SELECT c.conname::text AS name
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
      WHERE c.contype = 'f' AND t.relname::text = ANY(${DOMAIN}) AND a.attname = 'empresaId'`;
    expect(fks).toEqual([]);

    const indexes = await system.$queryRaw<Array<{ name: string; unique: boolean }>>`
      SELECT i.relname::text AS name, x.indisunique AS unique
      FROM pg_index x
      JOIN pg_class i ON i.oid = x.indexrelid
      JOIN pg_class t ON t.oid = x.indrelid
      JOIN pg_attribute a ON a.attrelid = x.indrelid AND a.attnum = ANY(x.indkey)
      WHERE t.relname::text = ANY(${DOMAIN}) AND a.attname = 'empresaId'
      ORDER BY i.relname::text COLLATE "C"`;
    expect(indexes.filter((index) => !index.unique)).toEqual([]);
    expect(indexes.map((index) => index.name)).toEqual([
      'AperturaCaja_empresaId_id_key',
      'Caja_empresaId_id_key',
      'Caja_empresaId_key',
      'CierreCaja_empresaId_aperturaCajaId_key',
    ]);
  });

  it('only the keys towards Usuario still point at an "empresaId" column', async () => {
    const fks = await system.$queryRaw<Array<{ name: string; target: string }>>`
      SELECT c.conname::text AS name, r.relname::text AS target
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_class r ON r.oid = c.confrelid
      JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = ANY(c.confkey)
      WHERE c.contype = 'f' AND a.attname = 'empresaId'
        AND (t.relname::text = ANY(${DOMAIN}) OR r.relname::text = ANY(${DOMAIN}))
      ORDER BY c.conname::text COLLATE "C"`;
    expect(fks).toEqual(
      [
        'AperturaCaja_businessId_usuarioId_fkey',
        'ArqueoCaja_businessId_usuarioEntranteId_fkey',
        'ArqueoCaja_businessId_usuarioId_fkey',
        'CierreCaja_businessId_usuarioId_fkey',
        'MovimientoCaja_businessId_usuarioId_fkey',
      ].map((name) => ({ name, target: 'Usuario' })),
    );
  });

  it('the API writes "businessId" and the trigger fills "empresaId"; one register per business', async () => {
    const register = await system.caja.create({ data: { businessId: A, fondoFijo: 0 } });
    expect(await registerPair(register.id)).toEqual({ empresaId: A, businessId: A });
    expect(
      await system.caja.findUnique({ where: { businessId: A }, select: { id: true } }),
    ).toEqual({ id: register.id });
    expect(await rejection(system.caja.create({ data: { businessId: A, fondoFijo: 0 } }))).toBe(
      'P2002',
    );
  });

  it('the previous image still works: it writes only "empresaId", upserts and locks on it', async () => {
    const upsertAsBefore = () => system.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "Caja" ("id", "empresaId", "fondoFijo", "updatedAt")
      VALUES (gen_random_uuid()::text, ${B}, 0, now())
      ON CONFLICT ("empresaId") DO UPDATE SET "fondoFijo" = 10
      RETURNING "id"`;
    const [{ id }] = await upsertAsBefore();
    expect(await registerPair(id)).toEqual({ empresaId: B, businessId: B });
    const [again] = await upsertAsBefore();
    expect(again.id).toBe(id);

    const locked = await system.$transaction(
      (tx) => tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Caja" WHERE "empresaId" = ${B} FOR UPDATE`,
    );
    expect(locked).toEqual([{ id }]);
  });

  it('the composite keys refuse a cash opening on the register of another business', async () => {
    const registerOfB = await system.caja.findUniqueOrThrow({
      where: { businessId: B },
      select: { id: true },
    });
    expect(
      await rejection(
        system.aperturaCaja.create({
          data: { businessId: A, cajaId: registerOfB.id, usuarioId: userOfA, montoInicial: 0 },
        }),
      ),
    ).toBe('P2003');

    const registerOfA = await system.caja.findUniqueOrThrow({
      where: { businessId: A },
      select: { id: true },
    });
    const opening = await system.aperturaCaja.create({
      data: { businessId: A, cajaId: registerOfA.id, usuarioId: userOfA, montoInicial: 0 },
      select: { id: true },
    });
    const rows = await system.$queryRaw<Pair[]>`
      SELECT "empresaId", "businessId" FROM "AperturaCaja" WHERE "id" = ${opening.id}`;
    expect(rows[0]).toEqual({ empresaId: A, businessId: A });
  });
});
