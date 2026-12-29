import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { BaseCatalogService } from '../../src/catalog/base/base-catalog.service';
import { BaseCatalogAdminService } from '../../src/platform-admin/catalogos-base/base-catalog-admin.service';
import { writeXlsx } from '../../src/catalog/import/xlsx';

/**
 * F1e E1 (Owner 2026-12-11) — shared base catalogs. Wapsell (system role) loads and publishes
 * them; a business (wapsell_app, RLS) only reads the published ones and can write nothing.
 */
describe('P45 — catálogos base compartidos (F1e E1)', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let admin: BaseCatalogAdminService;
  let catalogs: BaseCatalogService;
  let scoped: CompanyScopedPrismaService;
  let suffix: number;
  let business: string;
  let published: string;
  let draft: string;

  const excel = (rows: Array<Array<string | null>>) =>
    ({
      buffer: Buffer.from(writeXlsx([{ name: 'Productos', rows }])),
      size: 1,
    }) as Express.Multer.File;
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
    admin = new BaseCatalogAdminService(system);
    catalogs = new BaseCatalogService(scoped);
    suffix = Date.now();
    business = (
      await system.empresa.create({
        data: { nombre: `P45 ${suffix}`, slug: `p45-${suffix}`, configuracion: {} },
        select: { id: true },
      })
    ).id;
    published = (
      await admin.create({ nombre: `P45 Arcor ${suffix}`, tipo: 'MARCA', rubros: ['Kiosco'] })
    ).id;
    draft = (await admin.create({ nombre: `P45 Borrador ${suffix}`, tipo: 'PLANTILLA_RUBRO' })).id;
  });

  afterAll(async () => {
    await system.catalogoBase.deleteMany({ where: { nombre: { startsWith: 'P45 ' } } });
    await system.empresa.deleteMany({ where: { id: business } });
    await app.$disconnect();
    await system.$disconnect();
  });

  it('loads an Excel all or nothing, raises the version and only then publishes', async () => {
    await expect(admin.update(published, { estado: 'PUBLICADO' })).rejects.toThrow(
      /Cargá productos/,
    );
    // One bad row: nothing is loaded.
    await expect(
      admin.loadItems(
        published,
        excel([
          ['Nombre', 'Categoría', 'GTIN'],
          ['Alfajor', 'Golosinas', '7790580100018'],
          ['Malo', 'Golosinas', '7790580100019'],
        ]),
      ),
    ).rejects.toThrow(/no se cargó nada/);
    expect(await system.catalogoBaseItem.count({ where: { catalogoId: published } })).toBe(0);

    const loaded = await admin.loadItems(
      published,
      excel([
        ['Nombre', 'Categoría', 'GTIN', 'Marca', 'Presentaciones'],
        ['Alfajor triple', 'Golosinas', '7790580100018', 'Arcor', 'Caja x24 (24)'],
        ['Caramelos', 'Golosinas', '', 'Arcor', ''],
      ]),
    );
    expect(loaded).toMatchObject({ productos: 2, version: 2 });
    await admin.loadItems(
      draft,
      excel([
        ['Nombre', 'Categoría'],
        ['Zapatilla modelo', 'Calzado'],
      ]),
    );
    expect((await admin.update(published, { estado: 'PUBLICADO' })).estado).toBe('PUBLICADO');
  });

  it('a business sees only published catalogs and their products, filtered by store type', async () => {
    const names = (await catalogs.published(business)).map((c) => c.nombre);
    expect(names).toContain(`P45 Arcor ${suffix}`);
    expect(names).not.toContain(`P45 Borrador ${suffix}`);
    expect((await catalogs.published(business, 'kiosco')).map((c) => c.id)).toContain(published);
    expect((await catalogs.published(business, 'ropa')).map((c) => c.id)).not.toContain(published);

    const page = await catalogs.items(business, published, { q: 'alfajor' });
    expect(page.items).toEqual([
      expect.objectContaining({
        nombre: 'Alfajor triple',
        gtin: '7790580100018',
        presentaciones: [{ nombre: 'Caja x24', factor: 24, gtin: null }],
      }),
    ]);
    await expect(catalogs.items(business, draft, {})).rejects.toThrow(/no encontrado/);
  });

  it('inside a business the database itself refuses every write and hides drafts', async () => {
    const db = scoped.forCompany(business);
    const seen = await db.$queryRaw<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM "CatalogoBaseItem" WHERE "catalogoId" IN (${published}, ${draft})`;
    expect(Number(seen[0].n)).toBe(2);
    expect(
      await failure(
        db.$executeRaw`UPDATE "CatalogoBase" SET "nombre" = 'robado' WHERE "id" = ${published}`,
      ),
    ).toMatch(/permission denied/);
    expect(
      await failure(
        db.$executeRaw`DELETE FROM "CatalogoBaseItem" WHERE "catalogoId" = ${published}`,
      ),
    ).toMatch(/permission denied/);
    expect(
      await failure(
        db.$executeRaw`INSERT INTO "CatalogoBase" ("id", "nombre", "tipo", "updatedAt") VALUES (gen_random_uuid()::text, 'P45 intruso', 'MARCA', now())`,
      ),
    ).toMatch(/permission denied/);
    expect(
      await system.catalogoBase.count({ where: { id: published, nombre: `P45 Arcor ${suffix}` } }),
    ).toBe(1);
  });
});
