import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { CatalogStructureService } from '../../src/catalog/catalog-structure.service';
import { BaseCatalogAdminService } from '../../src/platform-admin/catalogos-base/base-catalog-admin.service';
import { BaseCatalogAdoptService } from '../../src/catalog/base/base-catalog-adopt.service';
import { BaseCatalogUpdatesService } from '../../src/catalog/base/base-catalog-updates.service';
import { writeXlsx } from '../../src/catalog/import/xlsx';
import { deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * F1e E4 (Owner 2026-12-11) — a reload keeps each base product's identity; a business that copied
 * a product that changed sees the update and decides; prices are never touched.
 */
describe('P47 — avisos de cambios del catálogo base (F1e E4)', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let admin: BaseCatalogAdminService;
  let adoption: BaseCatalogAdoptService;
  let updates: BaseCatalogUpdatesService;
  let suffix: number;
  let shop: string;
  let user: string;
  let catalogId: string;

  const excel = (rows: Array<Array<string | null>>) =>
    ({ buffer: Buffer.from(writeXlsx([{ name: 'P', rows }])), size: 1 }) as Express.Multer.File;
  const header = ['Nombre', 'Categoría', 'GTIN', 'Marca', 'Presentaciones'];
  const productOf = (nombre: string) =>
    system.producto.findFirstOrThrow({
      where: { businessId: shop, nombre: { startsWith: nombre } },
      include: { Presentacion: true },
    });

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    app = new TenantPrismaService();
    await app.$connect();
    const scoped = new CompanyScopedPrismaService(app);
    admin = new BaseCatalogAdminService(system);
    adoption = new BaseCatalogAdoptService(scoped, new CatalogStructureService());
    updates = new BaseCatalogUpdatesService(scoped);
    suffix = Date.now();
    shop = (
      await system.empresa.create({
        data: { nombre: `P47 ${suffix}`, slug: `p47-${suffix}`, configuracion: {} },
        select: { id: true },
      })
    ).id;
    user = (
      await system.usuario.create({
        data: {
          businessId: shop,
          nombre: 'P47',
          email: `p47-${suffix}@example.test`,
          activo: true,
          rol: 'OWNER',
        },
        select: { id: true },
      })
    ).id;
    catalogId = (await admin.create({ nombre: `P47 Base ${suffix}`, tipo: 'MARCA' })).id;
    await admin.loadItems(
      catalogId,
      excel([
        header,
        ['Alfajor', 'Golosinas P47', '7790580100018', 'Arcor', ''],
        ['Caramelos', 'Golosinas P47', '', 'Arcor', ''],
      ]),
    );
    await admin.update(catalogId, { estado: 'PUBLICADO' });
    const items = await system.catalogoBaseItem.findMany({ where: { catalogoId: catalogId } });
    await adoption.adopt(shop, user, catalogId, {
      items: items.map((i) => ({ itemId: i.id, costo: 10, precioMinorista: 20 })),
    });
  }, 60000);

  afterAll(async () => {
    await system.auditLog.deleteMany({ where: { businessId: shop } });
    await system.usuario.deleteMany({ where: { id: user } });
    await deleteStoreCompanies(system, [shop]);
    await system.catalogoBase.deleteMany({ where: { nombre: { startsWith: 'P47 ' } } });
    await app.$disconnect();
    await system.$disconnect();
  });

  it('a reload keeps identities; only what changed is announced', async () => {
    const before = await system.catalogoBaseItem.findMany({
      where: { catalogoId: catalogId },
      orderBy: { orden: 'asc' },
    });
    expect(await updates.pending(shop)).toEqual([]);
    // The alfajor gets a new name and a box; the caramels stay the same.
    await admin.loadItems(
      catalogId,
      excel([
        header,
        ['Alfajor triple', 'Golosinas P47', '7790580100018', 'Arcor', 'Caja x24 (24)'],
        ['Caramelos', 'Golosinas P47', '', 'Arcor', ''],
      ]),
    );
    const after = await system.catalogoBaseItem.findMany({
      where: { catalogoId: catalogId },
      orderBy: { orden: 'asc' },
    });
    expect(after.map((i) => i.id)).toEqual(before.map((i) => i.id));
    expect(after.map((i) => i.versionCambio)).toEqual([3, before[1].versionCambio]);

    const pending = await updates.pending(shop);
    expect(pending).toEqual([
      expect.objectContaining({
        actual: expect.objectContaining({ nombre: 'Alfajor' }),
        nuevo: expect.objectContaining({ nombre: 'Alfajor triple' }),
        packsNuevos: ['Caja x24'],
      }),
    ]);
  });

  it('applying updates name and packs but never the price; keeping it just clears the notice', async () => {
    const alfajor = await productOf('Alfajor');
    expect(await updates.resolve(shop, user, alfajor.id, true)).toMatchObject({ aplicado: true });
    const updated = await productOf('Alfajor');
    expect(updated.nombre).toBe('Alfajor triple');
    expect(Number(updated.precioMinorista)).toBe(20);
    expect(updated.Presentacion.map((p) => p.nombre)).toEqual(['Caja x24']);
    expect(await updates.pending(shop)).toEqual([]);

    // Another change, kept as it is by the business.
    await admin.loadItems(
      catalogId,
      excel([
        header,
        ['Alfajor triple XL', 'Golosinas P47', '7790580100018', 'Arcor', 'Caja x24 (24)'],
        ['Caramelos', 'Golosinas P47', '', 'Arcor', ''],
      ]),
    );
    expect(await updates.pending(shop)).toHaveLength(1);
    expect(await updates.resolve(shop, user, alfajor.id, false)).toEqual({ aplicado: false });
    expect((await productOf('Alfajor')).nombre).toBe('Alfajor triple');
    expect(await updates.pending(shop)).toEqual([]);
  });
});
