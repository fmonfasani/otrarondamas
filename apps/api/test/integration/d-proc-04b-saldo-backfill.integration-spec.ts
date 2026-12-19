import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createStoreProduct, deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * SSD-PROC-001 D-PROC-04, paso 1b: migration 20261219130000_compras_saldo_backfill recalculates
 * the debt of purchases received under the old rule (receipts before 20261219010000, when saldo
 * stayed at 0). It runs here as the table owner, like `prisma migrate deploy` in production, on
 * purchases seeded to look like each case: old rule, old + new rule, new rule only, nothing
 * received, and paid more than received.
 */
// Jest runs from apps/api (ESM: no __dirname).
const MIGRATION = join(
  process.cwd(),
  'prisma/migrations/20261219130000_compras_saldo_backfill/migration.sql',
);
const statement = readFileSync(MIGRATION, 'utf8')
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('--'))
  .join('\n')
  .trim();

describe('D-PROC-04 paso 1b — recálculo del saldo de las compras viejas', () => {
  let prisma: PrismaService;
  let owner: PrismaClient;
  let shop: { id: string };
  let usuarioId: string;
  let supplierId: string;
  let productId: string;
  let cutoff: Date;

  /** A purchase of one line, with receipts at the given times; saldo and totalPagado as given. */
  async function purchase(opts: {
    pedida: number;
    recibida: number;
    costo: string;
    saldo: string;
    pagado: string;
    receipts: Date[];
  }) {
    const compra = await prisma.compra.create({
      data: {
        businessId: shop.id,
        proveedorId: supplierId,
        usuarioId,
        estado: opts.recibida === 0 ? 'EMITIDA' : 'RECEPCION_PARCIAL',
        total: new Prisma.Decimal(opts.costo).times(opts.pedida).toDecimalPlaces(2),
        saldo: opts.saldo,
        totalPagado: opts.pagado,
        CompraItem: {
          create: {
            productoId: productId,
            cantidadPedida: opts.pedida,
            cantidadRecibida: opts.recibida,
            costoUnitario: opts.costo,
          },
        },
      },
      select: { id: true },
    });
    for (const createdAt of opts.receipts) {
      await prisma.recepcionCompra.create({
        data: { businessId: shop.id, compraId: compra.id, usuarioId, createdAt },
      });
    }
    return compra.id;
  }

  const saldoOf = async (id: string) =>
    (
      await prisma.compra.findUniqueOrThrow({ where: { id }, select: { saldo: true } })
    ).saldo.toFixed(2);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const ownerUrl = process.env.OWNER_DATABASE_URL;
    if (!ownerUrl)
      throw new Error('OWNER_DATABASE_URL is required: the migration runs as the table owner');
    owner = new PrismaClient({ datasourceUrl: ownerUrl });
    const rows = await owner.$queryRaw<Array<{ at: Date }>>`
      SELECT MAX("finished_at") AS at FROM "_prisma_migrations"
      WHERE "migration_name" = '20261219010000_compras_idempotencia' AND "rolled_back_at" IS NULL`;
    cutoff = rows[0].at;
    const suffix = Date.now();
    shop = await prisma.empresa.create({
      data: { nombre: `D-PROC-04b ${suffix}`, slug: `d-proc-04b-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    usuarioId = (
      await prisma.usuario.create({
        data: {
          businessId: shop.id,
          nombre: 'owner',
          email: `d-proc-04b-${suffix}@example.test`,
          activo: true,
          rol: 'OWNER',
        },
        select: { id: true },
      })
    ).id;
    supplierId = (
      await prisma.proveedor.create({
        data: { businessId: shop.id, nombre: `Distribuidora ${suffix}` },
        select: { id: true },
      })
    ).id;
    productId = (await createStoreProduct(prisma, shop.id, 'D-PROC-04b', 'P', suffix)).id;
  }, 60000);

  afterAll(async () => {
    const companies = [shop.id];
    await prisma.recepcionCompra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compraItem.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.usuario.deleteMany({ where: { id: usuarioId } });
    await deleteStoreCompanies(prisma, companies);
    await owner.$disconnect();
    await prisma.$disconnect();
  });

  it('is one DO block that reads the cut-off of migration 20261219010000', () => {
    expect(cutoff).toBeInstanceOf(Date);
    expect(statement.startsWith('DO $$')).toBe(true);
    expect(statement.endsWith('END $$;')).toBe(true);
    expect(statement).toContain("'20261219010000_compras_idempotencia'");
  });

  it('recalculates only purchases received under the old rule, and twice gives the same', async () => {
    const before = new Date(cutoff.getTime() - 60 * 60 * 1000);
    const after = new Date(cutoff.getTime() + 60 * 60 * 1000);
    const old = await purchase({
      pedida: 10,
      recibida: 10,
      costo: '1000',
      saldo: '0',
      pagado: '0',
      receipts: [before],
    });
    const rounding = await purchase({
      pedida: 3,
      recibida: 3,
      costo: '33.3333',
      saldo: '0',
      pagado: '0',
      receipts: [before],
    });
    // Received 5 under the old rule and 10 under the new one (which added 1000), then paid 200.
    const mixed = await purchase({
      pedida: 20,
      recibida: 15,
      costo: '100',
      saldo: '800',
      pagado: '200',
      receipts: [before, after],
    });
    const newOnly = await purchase({
      pedida: 5,
      recibida: 5,
      costo: '10',
      saldo: '123.45',
      pagado: '0',
      receipts: [after],
    });
    const nothing = await purchase({
      pedida: 4,
      recibida: 0,
      costo: '10',
      saldo: '0',
      pagado: '0',
      receipts: [],
    });
    const overpaid = await purchase({
      pedida: 2,
      recibida: 2,
      costo: '50',
      saldo: '0',
      pagado: '150',
      receipts: [before],
    });

    for (let run = 0; run < 2; run++) {
      await owner.$executeRawUnsafe(statement);
      expect(await saldoOf(old)).toBe('10000.00');
      expect(await saldoOf(rounding)).toBe('100.00'); // 99.9999 rounded to 2
      expect(await saldoOf(mixed)).toBe('1300.00'); // 1500 received − 200 paid
      expect(await saldoOf(newOnly)).toBe('123.45'); // new rule only: untouched
      expect(await saldoOf(nothing)).toBe('0.00');
      expect(await saldoOf(overpaid)).toBe('0.00'); // never negative
    }
  });
});
