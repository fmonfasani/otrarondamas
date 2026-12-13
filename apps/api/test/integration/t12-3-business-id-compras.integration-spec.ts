import { PrismaService } from '../../src/prisma/prisma.service';
import { createStoreProduct, deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * T-12, phase 3, domain «compras e inventario» (D1 §4.4): the Prisma field businessId is now the
 * column "businessId". "empresaId" stays nullable, filled by the phase 2 trigger, so the previous
 * image (which writes only "empresaId") keeps working. Foreign keys moved to "businessId"; the
 * unique indexes on "empresaId" stay until phase 4 for the previous image's upsert, and so does the
 * partial index that allows one main location per business, which now has a "businessId" twin.
 * The keys towards Usuario keep their target ("empresaId") until that domain moves. No table of
 * another domain points at these, and the domain has no plain index on "empresaId".
 */
/** In byte order, the order of `COLLATE "C"` in the queries below. */
const DOMAIN = [
  'Compra',
  'CompraItem',
  'DevolucionProveedor',
  'DevolucionProveedorItem',
  'Lote',
  'MovimientoStock',
  'PagoProveedor',
  'ProductoProveedor',
  'Proveedor',
  'RecepcionCompra',
  'Ubicacion',
];

describe('T12-3 — compras e inventario usan la columna businessId (fase 3)', () => {
  let system: PrismaService;
  let suffix: number;
  let A: string;
  let B: string;

  type Pair = { empresaId: string | null; businessId: string | null };
  const supplierPair = async (id: string) => {
    const rows = await system.$queryRaw<Pair[]>`
      SELECT "empresaId", "businessId" FROM "Proveedor" WHERE "id" = ${id}`;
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
          nombre: `T12-3K ${label} ${suffix}`,
          slug: `t12-3k-${label}-${suffix}`,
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
    const companies = [A, B].filter(Boolean);
    await system.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await deleteStoreCompanies(system, companies);
    await system.$disconnect();
  });

  it('"businessId" is required and "empresaId" optional in the 11 tables', async () => {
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

  it('no foreign key or plain index of the domain uses "empresaId"; ten unique indexes still do', async () => {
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
      'Compra_empresaId_id_key',
      'DevolucionProveedor_empresaId_id_key',
      'Lote_empresaId_id_key',
      'Lote_productoId_numeroLote_empresaId_key',
      'Proveedor_empresaId_id_key',
      'Proveedor_empresaId_nombre_key',
      'RecepcionCompra_empresaId_id_key',
      'Ubicacion_empresaId_id_key',
      'Ubicacion_empresaId_nombre_key',
      'Ubicacion_una_principal_por_negocio',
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
      ['Compra', 'DevolucionProveedor', 'MovimientoStock', 'PagoProveedor', 'RecepcionCompra'].map(
        (table) => ({ name: `${table}_businessId_usuarioId_fkey`, target: 'Usuario' }),
      ),
    );
  });

  it('the API writes "businessId" and the trigger fills "empresaId"; its upsert works', async () => {
    const nombre = `T12-3K api ${suffix}`;
    const where = { businessId_nombre: { businessId: A, nombre } };
    const create = { businessId: A, nombre };
    const created = await system.proveedor.upsert({ where, create, update: { plazoPagoDias: 30 } });
    expect(await supplierPair(created.id)).toEqual({ empresaId: A, businessId: A });
    const updated = await system.proveedor.upsert({ where, create, update: { plazoPagoDias: 30 } });
    expect(updated).toMatchObject({ id: created.id, plazoPagoDias: 30 });
  });

  it('the previous image still works: it writes only "empresaId" and upserts on the old index', async () => {
    const nombre = `T12-3K vieja ${suffix}`;
    const upsertAsBefore = () => system.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "Proveedor" ("id", "empresaId", "nombre", "updatedAt")
      VALUES (gen_random_uuid()::text, ${A}, ${nombre}, now())
      ON CONFLICT ("empresaId", "nombre") DO UPDATE SET "plazoPagoDias" = 15
      RETURNING "id"`;
    const [{ id }] = await upsertAsBefore();
    expect(await supplierPair(id)).toEqual({ empresaId: A, businessId: A });
    const [again] = await upsertAsBefore();
    expect(again.id).toBe(id);
  });

  it('a lot written with "businessId" only lands in its main location; one main location each', async () => {
    const product = await createStoreProduct(system, A, 'T12-3K', 'A', suffix);
    const lot = await system.lote.create({
      data: { businessId: A, productoId: product.id, numeroLote: `T12-3K-${suffix}`, cantidad: 1 },
      select: { ubicacionId: true },
    });
    const main = await system.ubicacion.findFirstOrThrow({
      where: { businessId: A, principal: true },
      select: { id: true },
    });
    expect(lot.ubicacionId).toBe(main.id);

    expect(
      await rejection(
        system.ubicacion.create({
          data: { businessId: A, nombre: `T12-3K otra principal ${suffix}`, principal: true },
        }),
      ),
    ).toBe('P2002');
  });

  it('the composite keys refuse a location of another business', async () => {
    const product = await system.producto.findFirstOrThrow({
      where: { businessId: A },
      select: { id: true },
    });
    const locationOfB = await system.ubicacion.findFirstOrThrow({
      where: { businessId: B, principal: true },
      select: { id: true },
    });
    expect(
      await rejection(
        system.lote.create({
          data: {
            businessId: A,
            productoId: product.id,
            numeroLote: `T12-3K-I-${suffix}`,
            cantidad: 1,
            ubicacionId: locationOfB.id,
          },
        }),
      ),
    ).toBe('P2003');
  });
});
