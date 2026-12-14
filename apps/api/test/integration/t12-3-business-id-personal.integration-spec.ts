import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * T-12, phase 3, domain «personal y permisos» (D1 §4.4): the Prisma field businessId is now the
 * column "businessId". "empresaId" stays nullable, filled by the phase 2 trigger, so the previous
 * image (which writes only "empresaId") keeps working. Foreign keys and plain indexes moved to
 * "businessId"; the unique indexes on "empresaId" stay until phase 4 for the previous image's upsert.
 * The keys towards Usuario and Cliente keep their target ("empresaId") until those domains move.
 * ArqueoCaja and AuditLog keep their own column and now point at Autorizacion("businessId", "id").
 * RoleTemplate is global: both columns stay nullable.
 */
/** In byte order, the order of `COLLATE "C"` in the queries below. */
const DOMAIN = [
  'Autorizacion',
  'DocumentoLegajo',
  'Invitacion',
  'Legajo',
  'RolNegocio',
  'RolNegocioPermiso',
  'UsuarioPermiso',
];
const GLOBAL = 'RoleTemplate';
/** DOMAIN plus GLOBAL, in the same byte order: "RoleTemplate" sorts before "UsuarioPermiso". */
const ALL = [...DOMAIN.slice(0, 6), GLOBAL, ...DOMAIN.slice(6)];

describe('T12-3 — personal y permisos usan la columna businessId (fase 3)', () => {
  let system: PrismaService;
  let suffix: number;
  let A: { id: string; usuario: string };
  let B: { id: string; usuario: string };

  type Pair = { empresaId: string | null; businessId: string | null };
  const rolePair = async (id: string) => {
    const rows = await system.$queryRaw<Pair[]>`
      SELECT "empresaId", "businessId" FROM "RolNegocio" WHERE "id" = ${id}`;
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
          nombre: `T12-3P ${label} ${suffix}`,
          slug: `t12-3p-${label}-${suffix}`,
          configuracion: {},
        },
        select: { id: true },
      });
      const usuario = await system.usuario.create({
        data: {
          businessId: id,
          nombre: `T12-3P ${label}`,
          email: `t12-3p-${label}-${suffix}@example.test`,
        },
        select: { id: true },
      });
      return { id, usuario: usuario.id };
    };
    A = await business('a');
    B = await business('b');
  });

  afterAll(async () => {
    const ids = [A?.id, B?.id].filter(Boolean) as string[];
    const businessId = { in: ids };
    await system.auditLog.deleteMany({ where: { businessId: businessId } });
    await system.rolNegocioPermiso.deleteMany({ where: { businessId } });
    await system.rolNegocio.deleteMany({ where: { businessId } });
    await system.autorizacion.deleteMany({ where: { businessId } });
    await system.usuario.deleteMany({ where: { businessId: businessId } });
    await system.empresa.deleteMany({ where: { id: businessId } });
    await system.$disconnect();
  });

  it('"businessId" is required and "empresaId" optional in the 7 tables; RoleTemplate keeps both optional', async () => {
    const columns = await system.$queryRaw<
      Array<{ table: string; column: string; nullable: string }>
    >`
      SELECT table_name::text AS table, column_name::text AS column, is_nullable::text AS nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ANY(${ALL})
        AND column_name IN ('empresaId', 'businessId')
      ORDER BY table_name::text COLLATE "C", column_name::text COLLATE "C"`;
    expect(columns).toEqual(
      ALL.flatMap((table) => [
        { table, column: 'businessId', nullable: table === GLOBAL ? 'YES' : 'NO' },
        { table, column: 'empresaId', nullable: 'YES' },
      ]),
    );
  });

  it('no foreign key or plain index of the domain uses "empresaId"; six unique indexes still do', async () => {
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
      'Autorizacion_empresaId_id_key',
      'Legajo_clienteId_empresaId_key',
      'Legajo_empresaId_id_key',
      'Legajo_empresaId_usuarioId_key',
      'RolNegocio_empresaId_codigo_key',
      'RolNegocio_empresaId_id_key',
    ]);
  });

  it('every foreign key that points at the domain points at its "businessId" column', async () => {
    const fks = await system.$queryRaw<Array<{ name: string }>>`
      SELECT c.conname::text AS name
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.confrelid
      JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = ANY(c.confkey)
      WHERE c.contype = 'f' AND t.relname::text = ANY(${DOMAIN}) AND a.attname = 'empresaId'`;
    expect(fks).toEqual([]);
  });

  it('the API writes "businessId" and the trigger fills "empresaId"; its upsert works', async () => {
    const codigo = `t12_3p_api_${suffix}`;
    const where = { businessId_codigo: { businessId: A.id, codigo } };
    const create = { businessId: A.id, codigo, nombre: 'T12-3P api', base: 'VENDEDOR' as const };
    const created = await system.rolNegocio.upsert({ where, create, update: { activo: false } });
    expect(await rolePair(created.id)).toEqual({ empresaId: A.id, businessId: A.id });
    const updated = await system.rolNegocio.upsert({ where, create, update: { activo: false } });
    expect(updated).toMatchObject({ id: created.id, activo: false });
  });

  it('the previous image still works: it writes only "empresaId" and upserts on the old index', async () => {
    const codigo = `t12_3p_vieja_${suffix}`;
    const upsertAsBefore = () => system.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "RolNegocio" ("id", "empresaId", "codigo", "nombre", "base", "updatedAt")
      VALUES (gen_random_uuid()::text, ${A.id}, ${codigo}, 'T12-3P vieja', 'VENDEDOR', now())
      ON CONFLICT ("empresaId", "codigo") DO UPDATE SET "activo" = false
      RETURNING "id"`;
    const [{ id }] = await upsertAsBefore();
    expect(await rolePair(id)).toEqual({ empresaId: A.id, businessId: A.id });
    const [again] = await upsertAsBefore();
    expect(again.id).toBe(id);
  });

  it('the new composite keys refuse another business, inside the domain and from another domain', async () => {
    const roleOfB = await system.rolNegocio.create({
      data: {
        businessId: B.id,
        codigo: `t12_3p_b_${suffix}`,
        nombre: 'T12-3P B',
        base: 'VENDEDOR',
      },
      select: { id: true },
    });
    expect(
      await rejection(
        system.rolNegocioPermiso.create({
          data: { businessId: A.id, rolId: roleOfB.id, permiso: 'T12_3P' },
        }),
      ),
    ).toBe('P2003');

    // AuditLog is in another domain: its column is still "empresaId", its target is now
    // Autorizacion("businessId", "id").
    const authorization = (businessId: string, autorizadorId: string) =>
      system.autorizacion.create({
        data: { businessId, autorizadorId, operacion: 'T12-3P' },
        select: { id: true },
      });
    const ofA = await authorization(A.id, A.usuario);
    const ofB = await authorization(B.id, B.usuario);
    const audit = (autorizacionId: string) =>
      system.auditLog.create({
        data: {
          businessId: A.id,
          accion: 'T12-3P',
          entidadAfectada: 'Autorizacion',
          autorizacionId,
        },
      });
    expect(await rejection(audit(ofB.id))).toBe('P2003');
    expect(await rejection(audit(ofA.id))).toBe('written');
  });
});
