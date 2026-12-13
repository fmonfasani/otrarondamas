import { PrismaService } from '../../src/prisma/prisma.service';
import { createStoreProduct, deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * T-12, phase 3, domain «catálogo» (D1 §4.4): the Prisma field businessId is now the column
 * "businessId". "empresaId" stays nullable, filled by the phase 2 trigger, so the previous image
 * (which writes only "empresaId") keeps working. Foreign keys and plain indexes moved to
 * "businessId"; the unique indexes on "empresaId" stay until phase 4 for the previous image's upsert.
 * Foreign keys from other domains (orders, sales, purchases, stock, returns, suppliers, cart) keep
 * their own column and now point at ("businessId", "id") of the catalog table.
 */
/** In byte order, the order of `COLLATE "C"` in the queries below. */
const DOMAIN = [
  'Familia',
  'ImportacionCatalogo',
  'Oferta',
  'OfertaProducto',
  'Presentacion',
  'Producto',
  'ProductoFoto',
  'PropuestaCatalogoBase',
  'ReglaFidelizacion',
  'Subfamilia',
  'Subtipo',
  'Tipo',
];

describe('T12-3 — el catálogo usa la columna businessId (fase 3)', () => {
  let system: PrismaService;
  let suffix: number;
  let A: string;
  let B: string;

  type Pair = { empresaId: string | null; businessId: string | null };
  const familyPair = async (id: string) => {
    const rows = await system.$queryRaw<Pair[]>`
      SELECT "empresaId", "businessId" FROM "Familia" WHERE "id" = ${id}`;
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
  });

  afterAll(async () => {
    await deleteStoreCompanies(system, [A, B].filter(Boolean));
    await system.$disconnect();
  });

  it('"businessId" is required and "empresaId" optional in the 12 tables', async () => {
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

  it('no foreign key or plain index of the domain uses "empresaId"; fourteen unique indexes still do', async () => {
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
      'Familia_empresaId_id_key',
      'Familia_empresaId_nombre_key',
      'Familia_empresaId_prefijo_key',
      'ImportacionCatalogo_empresaId_id_key',
      'Oferta_empresaId_id_key',
      'Presentacion_empresaId_codigoBarras_key',
      'Presentacion_empresaId_id_key',
      'Producto_empresaId_codigoInterno_key',
      'Producto_empresaId_id_key',
      'PropuestaCatalogoBase_empresaId_id_key',
      'ReglaFidelizacion_empresaId_id_key',
      'Subfamilia_empresaId_id_key',
      'Subtipo_empresaId_id_key',
      'Tipo_empresaId_id_key',
    ]);
  });

  it('every foreign key that points at the catalog points at its "businessId" column', async () => {
    const fks = await system.$queryRaw<Array<{ name: string }>>`
      SELECT c.conname::text AS name
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.confrelid
      JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = ANY(c.confkey)
      WHERE c.contype = 'f' AND t.relname::text = ANY(${DOMAIN}) AND a.attname = 'empresaId'`;
    expect(fks).toEqual([]);
  });

  it('the API writes "businessId" and the trigger fills "empresaId"; its upsert works', async () => {
    const nombre = `T12-3C api ${suffix}`;
    const where = { businessId_nombre: { businessId: A, nombre } };
    const created = await system.familia.upsert({
      where,
      create: { businessId: A, nombre, prefijo: 'TCA' },
      update: { orden: 1 },
    });
    expect(await familyPair(created.id)).toEqual({ empresaId: A, businessId: A });
    const updated = await system.familia.upsert({
      where,
      create: { businessId: A, nombre, prefijo: 'TCA' },
      update: { orden: 1 },
    });
    expect(updated).toMatchObject({ id: created.id, orden: 1 });
  });

  it('the previous image still works: it writes only "empresaId" and upserts on the old index', async () => {
    const nombre = `T12-3C vieja ${suffix}`;
    const upsertAsBefore = () => system.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "Familia" ("id", "empresaId", "nombre", "prefijo", "updatedAt")
      VALUES (gen_random_uuid()::text, ${A}, ${nombre}, 'TCV', now())
      ON CONFLICT ("empresaId", "nombre") DO UPDATE SET "orden" = 2
      RETURNING "id"`;
    const [{ id }] = await upsertAsBefore();
    expect(await familyPair(id)).toEqual({ empresaId: A, businessId: A });
    const [again] = await upsertAsBefore();
    expect(again.id).toBe(id);
  });

  it('the new composite keys refuse another business, inside the catalog and from another domain', async () => {
    const familyOfB = await system.familia.create({
      data: { businessId: B, nombre: `T12-3C de B ${suffix}`, prefijo: 'TCB' },
      select: { id: true },
    });
    expect(
      await rejection(
        system.subfamilia.create({
          data: {
            businessId: A,
            familiaId: familyOfB.id,
            nombre: 'T12-3C intrusa',
            prefijo: 'TCI',
          },
        }),
      ),
    ).toBe('P2003');

    // Lote is in the stock domain: since its own phase 3 it also carries "businessId", and its
    // target is Producto("businessId", "id").
    const productOfA = await createStoreProduct(system, A, 'T12-3C', 'A', suffix);
    const productOfB = await createStoreProduct(system, B, 'T12-3C', 'B', suffix);
    const lot = (empresaId: string, productoId: string, numeroLote: string) =>
      system.lote.create({ data: { businessId: empresaId, productoId, numeroLote, cantidad: 1 } });
    expect(await rejection(lot(A, productOfB.id, `T12-3C-I-${suffix}`))).toBe('P2003');
    expect(await rejection(lot(A, productOfA.id, `T12-3C-P-${suffix}`))).toBe('written');
  });
});
