import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * T-12, phase 3, domain «identidad» (D1 §4.4): the Prisma field businessId is now the column
 * "businessId" in Usuario, UserEmpresa, AuditLog, PedidoWapsell and DevTicket. "empresaId" stays
 * nullable, filled by the phase 2 trigger, so the previous image (which writes only "empresaId")
 * keeps working. Foreign keys and the plain index moved to "businessId"; the unique indexes on
 * "empresaId" stay until phase 4 for the previous image's upsert. The keys of the other domains
 * that point at Usuario now point at its "businessId" column, so no foreign key of the database
 * uses "empresaId" any more. DevTicket keeps both columns optional: internal tickets have no
 * business.
 */
/** In byte order, the order of `COLLATE "C"` in the queries below. */
const DOMAIN = ['AuditLog', 'DevTicket', 'PedidoWapsell', 'UserEmpresa', 'Usuario'];

describe('T12-3 — identidad usa la columna businessId (fase 3)', () => {
  let system: PrismaService;
  let suffix: number;
  let A: string;
  let B: string;

  type Pair = { empresaId: string | null; businessId: string | null };
  const pair = async (table: 'Usuario' | 'UserEmpresa', id: string) => {
    const rows = await system.$queryRawUnsafe<Pair[]>(
      `SELECT "empresaId", "businessId" FROM "${table}" WHERE "id" = $1`,
      id,
    );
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
  const user = (businessId: string, label: string) =>
    system.usuario.create({
      data: {
        businessId,
        nombre: `T12-3I ${label}`,
        email: `t12-3i-${label}-${suffix}@example.test`,
      },
      select: { id: true },
    });

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    suffix = Date.now();
    const business = async (label: string) => {
      const { id } = await system.empresa.create({
        data: {
          nombre: `T12-3I ${label} ${suffix}`,
          slug: `t12-3i-${label}-${suffix}`,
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
    const businessId = { in: [A, B].filter(Boolean) };
    await system.userEmpresa.deleteMany({ where: { businessId } });
    await system.usuario.deleteMany({ where: { businessId } });
    await system.empresa.deleteMany({ where: { id: businessId } });
    await system.$disconnect();
  });

  it('"businessId" is required and "empresaId" optional in 4 tables; DevTicket keeps both optional', async () => {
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
        { table, column: 'businessId', nullable: table === 'DevTicket' ? 'YES' : 'NO' },
        { table, column: 'empresaId', nullable: 'YES' },
      ]),
    );
  });

  it('no foreign key or plain index of the domain uses "empresaId"; three unique indexes still do', async () => {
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
      'PedidoWapsell_empresaId_id_key',
      'UserEmpresa_usuarioId_empresaId_key',
      'Usuario_empresaId_id_key',
    ]);
  });

  it('no foreign key of the database uses an "empresaId" column, on either side', async () => {
    const fks = await system.$queryRaw<Array<{ name: string }>>`
      SELECT c.conname::text AS name
      FROM pg_constraint c
      JOIN pg_attribute a
        ON (a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey))
        OR (a.attrelid = c.confrelid AND a.attnum = ANY(c.confkey))
      WHERE c.contype = 'f' AND a.attname = 'empresaId'
      ORDER BY c.conname::text COLLATE "C"`;
    expect(fks).toEqual([]);
  });

  it('the API writes "businessId" and the trigger fills "empresaId"; its upsert works', async () => {
    const created = await user(A, 'api');
    expect(await pair('Usuario', created.id)).toEqual({ empresaId: A, businessId: A });

    const where = { usuarioId_businessId: { usuarioId: created.id, businessId: A } };
    const membership = await system.userEmpresa.upsert({
      where,
      create: { usuarioId: created.id, businessId: A },
      update: { role: 'admin' },
      select: { id: true },
    });
    expect(await pair('UserEmpresa', membership.id)).toEqual({ empresaId: A, businessId: A });
    const again = await system.userEmpresa.upsert({
      where,
      create: { usuarioId: created.id, businessId: A },
      update: { role: 'admin' },
      select: { id: true, role: true },
    });
    expect(again).toEqual({ id: membership.id, role: 'admin' });
  });

  it('the previous image still works: it writes only "empresaId" and upserts on the old index', async () => {
    const created = await user(B, 'vieja');
    const upsertAsBefore = () => system.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "UserEmpresa" ("id", "usuarioId", "empresaId", "updatedAt")
      VALUES (gen_random_uuid()::text, ${created.id}, ${B}, now())
      ON CONFLICT ("usuarioId", "empresaId") DO UPDATE SET "role" = 'admin'
      RETURNING "id"`;
    const [{ id }] = await upsertAsBefore();
    expect(await pair('UserEmpresa', id)).toEqual({ empresaId: B, businessId: B });
    const [again] = await upsertAsBefore();
    expect(again.id).toBe(id);
  });

  it('the composite keys refuse a membership of one business for a user of another', async () => {
    const userOfA = await user(A, 'propio');
    const userOfB = await user(B, 'ajeno');
    const membership = (usuarioId: string) =>
      system.userEmpresa.create({ data: { usuarioId, businessId: A }, select: { id: true } });
    expect(await rejection(membership(userOfB.id))).toBe('P2003');
    expect(await rejection(membership(userOfA.id))).toBe('written');
  });
});
