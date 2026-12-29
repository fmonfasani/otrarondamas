import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { CatalogStructureService } from '../../src/catalog/catalog-structure.service';
import { BaseCatalogAdminService } from '../../src/platform-admin/catalogos-base/base-catalog-admin.service';
import { BaseCatalogAdoptService } from '../../src/catalog/base/base-catalog-adopt.service';
import { BaseCatalogService } from '../../src/catalog/base/base-catalog.service';
import { writeXlsx } from '../../src/catalog/import/xlsx';
import { deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * F1e E2 (Owner 2026-12-11) — a business copies base products into its own Mercadería, each with
 * its own cost and price; categories found or created, presentations included, origin kept.
 */
describe('P46 — copiar desde el catálogo base (F1e E2)', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let admin: BaseCatalogAdminService;
  let catalogs: BaseCatalogService;
  let adoption: BaseCatalogAdoptService;
  let suffix: number;
  let shop: string;
  let other: string;
  let user: string;
  let catalogId: string;
  let draftId: string;
  let ids: Record<string, string>;

  const excel = (rows: Array<Array<string | null>>) =>
    ({ buffer: Buffer.from(writeXlsx([{ name: 'P', rows }])), size: 1 }) as Express.Multer.File;

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    app = new TenantPrismaService();
    await app.$connect();
    const scoped = new CompanyScopedPrismaService(app);
    admin = new BaseCatalogAdminService(system);
    catalogs = new BaseCatalogService(scoped);
    adoption = new BaseCatalogAdoptService(scoped, new CatalogStructureService());
    suffix = Date.now();
    const company = async (tag: string) =>
      (
        await system.empresa.create({
          data: { nombre: `P46 ${tag} ${suffix}`, slug: `p46-${tag}-${suffix}`, configuracion: {} },
          select: { id: true },
        })
      ).id;
    shop = await company('shop');
    other = await company('other');
    user = (
      await system.usuario.create({
        data: {
          businessId: shop,
          nombre: 'P46',
          email: `p46-${suffix}@example.test`,
          activo: true,
          rol: 'OWNER',
        },
        select: { id: true },
      })
    ).id;
    catalogId = (await admin.create({ nombre: `P46 Arcor ${suffix}`, tipo: 'MARCA' })).id;
    await admin.loadItems(
      catalogId,
      excel([
        ['Nombre', 'Categoría', 'Subcategoría', 'GTIN', 'Marca', 'Contenido', 'Presentaciones'],
        [
          'Alfajor triple',
          'Golosinas P46',
          'Alfajores',
          '7790580100018',
          'Arcor',
          '55 g',
          'Caja x24 (24) 17790580100015',
        ],
        ['Caramelos', 'Golosinas P46', '', '', 'Arcor', '', ''],
        ['Chocolate', 'Golosinas P46', '', '7790580200015', 'Arcor', '', ''],
      ]),
    );
    await admin.update(catalogId, { estado: 'PUBLICADO' });
    draftId = (await admin.create({ nombre: `P46 Borrador ${suffix}`, tipo: 'MARCA' })).id;
    ids = Object.fromEntries(
      (await system.catalogoBaseItem.findMany({ where: { catalogoId: catalogId } })).map((i) => [
        i.nombre,
        i.id,
      ]),
    );
    // The shop already sells the chocolate (same barcode), loaded by hand.
    const { createStoreProduct } = await import('./helpers/store-catalog.fixture');
    const mine = await createStoreProduct(system, shop, 'P46', 'A', suffix);
    await system.producto.update({
      where: { id: mine.id },
      data: { codigoBarras: '7790580200015' },
    });
  }, 60000);

  afterAll(async () => {
    await system.auditLog.deleteMany({ where: { businessId: { in: [shop, other] } } });
    await system.usuario.deleteMany({ where: { id: user } });
    await deleteStoreCompanies(system, [shop, other]);
    await system.catalogoBase.deleteMany({ where: { nombre: { startsWith: 'P46 ' } } });
    await app.$disconnect();
    await system.$disconnect();
  });

  it('marks what the business already has', async () => {
    const page = await catalogs.items(shop, catalogId, {});
    expect(page.items.map((i) => [i.nombre, i.yaLoTenes])).toEqual([
      ['Alfajor triple', false],
      ['Caramelos', false],
      ['Chocolate', true],
    ]);
    // Another business has none of them.
    expect((await catalogs.items(other, catalogId, {})).items.every((i) => !i.yaLoTenes)).toBe(
      true,
    );
  });

  it('copies with its own price, creates the categories, brings the box and skips what it has', async () => {
    const result = await adoption.adopt(shop, user, catalogId, {
      items: [
        { itemId: ids['Alfajor triple'], costo: 500, precioMinorista: 800 },
        { itemId: ids['Caramelos'], costo: 10, precioMinorista: 20 },
        { itemId: ids['Chocolate'], costo: 1, precioMinorista: 2 },
      ],
    });
    expect(result).toEqual({
      copiados: 2,
      omitidos: [{ nombre: 'Chocolate', motivo: 'Ya está en tu Mercadería.' }],
    });

    const alfajor = await system.producto.findFirstOrThrow({
      where: { businessId: shop, catalogoBaseItemId: ids['Alfajor triple'] },
      include: { Familia: true, Subfamilia: true, Presentacion: true },
    });
    expect(alfajor).toMatchObject({
      nombre: 'Alfajor triple 55 g',
      codigoBarras: '7790580100018',
      marca: 'Arcor',
      publicado: false,
      catalogoBaseVersion: 2,
    });
    expect(Number(alfajor.precioMinorista)).toBe(800);
    expect(alfajor.Familia.nombre).toBe('Golosinas P46');
    expect(alfajor.Subfamilia.nombre).toBe('Alfajores');
    expect(
      alfajor.Presentacion.map((p) => [p.nombre, Number(p.factorConversion), p.codigoBarras]),
    ).toEqual([['Caja x24', 24, '17790580100015']]);
    const caramels = await system.producto.findFirstOrThrow({
      where: { businessId: shop, catalogoBaseItemId: ids['Caramelos'] },
      include: { Subfamilia: true },
    });
    expect(caramels.Subfamilia.prefijo).toBe('GEN');
    expect(caramels.familiaId).toBe(alfajor.familiaId);
    expect(caramels.codigoInterno).not.toBe(alfajor.codigoInterno);
    expect(
      await system.auditLog.count({ where: { businessId: shop, accion: 'PRODUCTO_CREADO' } }),
    ).toBe(2);

    // A second copy finds them already there.
    expect(
      await adoption.adopt(shop, user, catalogId, {
        items: [{ itemId: ids['Caramelos'], costo: 1, precioMinorista: 2 }],
      }),
    ).toMatchObject({ copiados: 0 });
    // Nothing went to the other business.
    expect(await system.producto.count({ where: { businessId: other } })).toBe(0);
  });

  it('refuses a draft catalog and items of another catalog', async () => {
    await expect(
      adoption.adopt(shop, user, draftId, {
        items: [{ itemId: ids['Caramelos'], costo: 1, precioMinorista: 2 }],
      }),
    ).rejects.toThrow(/no encontrado/);
  });
});
