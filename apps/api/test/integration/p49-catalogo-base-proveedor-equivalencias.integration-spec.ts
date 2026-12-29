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
 * D-CATB-01..03 (Owner 2026-12-23) — the base product says who makes it and how the maker
 * categorises it; the business picks its distributor and the place of each Wapsell category among
 * its own Familia + Subfamilia, which is remembered. Nothing crosses to another business.
 */
describe('P49 — catálogo base: fabricante, distribuidor y equivalencias (D-CATB)', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let scoped: CompanyScopedPrismaService;
  let admin: BaseCatalogAdminService;
  let catalogs: BaseCatalogService;
  let adoption: BaseCatalogAdoptService;
  let structure: CatalogStructureService;
  let suffix: number;
  let shop: string;
  let other: string;
  let user: string;
  let otherUser: string;
  let catalogId: string;
  let ids: Record<string, string>;
  let distributor: string;
  let foreignDistributor: string;

  const excel = (rows: Array<Array<string | null>>) =>
    ({ buffer: Buffer.from(writeXlsx([{ name: 'P', rows }])), size: 1 }) as Express.Multer.File;
  const one = (itemId: string) => ({ itemId, costo: 10, precioMinorista: 20 });

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    app = new TenantPrismaService();
    await app.$connect();
    scoped = new CompanyScopedPrismaService(app);
    structure = new CatalogStructureService();
    admin = new BaseCatalogAdminService(system);
    catalogs = new BaseCatalogService(scoped);
    adoption = new BaseCatalogAdoptService(scoped, structure);
    suffix = Date.now();
    const company = async (tag: string) =>
      (
        await system.empresa.create({
          data: { nombre: `P49 ${tag} ${suffix}`, slug: `p49-${tag}-${suffix}`, configuracion: {} },
          select: { id: true },
        })
      ).id;
    const person = async (businessId: string, tag: string) =>
      (
        await system.usuario.create({
          data: {
            businessId,
            nombre: 'P49',
            email: `p49-${tag}-${suffix}@example.test`,
            activo: true,
            rol: 'OWNER',
          },
          select: { id: true },
        })
      ).id;
    shop = await company('shop');
    other = await company('other');
    user = await person(shop, 'shop');
    otherUser = await person(other, 'other');
    distributor = (
      await system.proveedor.create({
        data: { businessId: shop, nombre: `Borselli ${suffix}` },
        select: { id: true },
      })
    ).id;
    foreignDistributor = (
      await system.proveedor.create({
        data: { businessId: other, nombre: `Ajeno ${suffix}` },
        select: { id: true },
      })
    ).id;
    catalogId = (await admin.create({ nombre: `P49 Arcor ${suffix}`, tipo: 'MARCA' })).id;
    await admin.loadItems(
      catalogId,
      excel([
        [
          'Nombre',
          'Categoría',
          'Subcategoría',
          'Fabricante',
          'Código fabricante',
          'Categoría proveedor',
          'Subcategoría proveedor',
        ],
        ['Bon o Bon', 'Golosinas P49', 'Bombones', 'Arcor', 'ARC-1', 'Chocolates', 'Bocaditos'],
        ['Mogul', 'Golosinas P49', 'Gomitas', 'Arcor', 'ARC-2', 'Caramelos', 'Gomas'],
        ['Rocklets', 'Golosinas P49', 'Bombones', 'Arcor', 'ARC-3', 'Chocolates', 'Grageas'],
        ['Topline', 'Golosinas P49', 'Chicles', 'Arcor', 'ARC-4', 'Chicles', ''],
      ]),
    );
    await admin.update(catalogId, { estado: 'PUBLICADO' });
    ids = Object.fromEntries(
      (await system.catalogoBaseItem.findMany({ where: { catalogoId: catalogId } })).map((i) => [
        i.nombre,
        i.id,
      ]),
    );
  }, 60000);

  afterAll(async () => {
    const both = { businessId: { in: [shop, other] } };
    await system.auditLog.deleteMany({ where: both });
    await system.productoProveedor.deleteMany({ where: both });
    await system.proveedor.deleteMany({ where: both });
    await system.usuario.deleteMany({ where: { id: { in: [user, otherUser] } } });
    await deleteStoreCompanies(system, [shop, other]);
    await system.catalogoBase.deleteMany({ where: { nombre: { startsWith: 'P49 ' } } });
    await app.$disconnect();
    await system.$disconnect();
  });

  it('keeps the maker, its code and its own category next to the Wapsell one', async () => {
    const page = await catalogs.items(shop, catalogId, {});
    expect(page.items.find((i) => i.nombre === 'Bon o Bon')).toMatchObject({
      categoria: 'Golosinas P49',
      subcategoria: 'Bombones',
      fabricante: 'Arcor',
      codigoFabricante: 'ARC-1',
      categoriaProveedor: 'Chocolates',
      subcategoriaProveedor: 'Bocaditos',
    });
    // Found by the maker's code too.
    expect(
      (await catalogs.items(shop, catalogId, { q: 'ARC-2' })).items.map((i) => i.nombre),
    ).toEqual(['Mogul']);
    // Nothing is in the business yet: every category would be new.
    expect(page.categorias.map((c) => [c.subcategoria, c.origen])).toEqual([
      ['Bombones', 'NUEVA'],
      ['Gomitas', 'NUEVA'],
      ['Chicles', 'NUEVA'],
    ]);
  });

  it('copies with the distributor and saves where the category went', async () => {
    const result = await adoption.adopt(shop, user, catalogId, {
      items: [one(ids['Bon o Bon'])],
      proveedorId: distributor,
    });
    expect(result).toMatchObject({ copiados: 1 });
    const bonobon = await system.producto.findFirstOrThrow({
      where: { businessId: shop, catalogoBaseItemId: ids['Bon o Bon'] },
      include: { Familia: true, Subfamilia: true, ProductoProveedor: true },
    });
    expect(bonobon.Familia.nombre).toBe('Golosinas P49');
    expect(bonobon.Subfamilia.nombre).toBe('Bombones');
    expect(bonobon.ProductoProveedor).toEqual([
      expect.objectContaining({ proveedorId: distributor, habitual: true, codigoProveedor: null }),
    ]);
    expect(
      await system.equivalenciaCategoria.findMany({
        where: { businessId: shop },
        select: { categoria: true, subcategoria: true, subfamiliaId: true },
      }),
    ).toEqual([
      { categoria: 'golosinas p49', subcategoria: 'bombones', subfamiliaId: bonobon.subfamiliaId },
    ]);
    expect((await catalogs.items(shop, catalogId, {})).categorias[0]).toMatchObject({
      subcategoria: 'Bombones',
      origen: 'GUARDADA',
      subfamiliaId: bonobon.subfamiliaId,
    });
  });

  it('uses the owner’s choice, remembers it, and the next copy goes there by itself', async () => {
    // The owner keeps gummies in their own «Kiosco › Caramelos».
    const kiosco = await structure.createCategory(scoped.forCompany(shop), shop, 'Kiosco P49');
    const caramelos = await structure.createSubcategory(
      scoped.forCompany(shop),
      shop,
      kiosco.id,
      'Caramelos',
    );
    await adoption.adopt(shop, user, catalogId, {
      items: [one(ids['Mogul'])],
      equivalencias: [
        {
          categoria: ' golosinas P49 ',
          subcategoria: 'GOMITAS',
          familiaId: kiosco.id,
          subfamiliaId: caramelos.id,
        },
      ],
    });
    const mogul = await system.producto.findFirstOrThrow({
      where: { businessId: shop, catalogoBaseItemId: ids['Mogul'] },
    });
    expect([mogul.familiaId, mogul.subfamiliaId]).toEqual([kiosco.id, caramelos.id]);
    // No «Gomitas» was created: the choice replaced the name.
    expect(await system.subfamilia.count({ where: { businessId: shop, nombre: 'Gomitas' } })).toBe(
      0,
    );

    // Rocklets shares Bon o Bon's saved category: it lands there without asking.
    await adoption.adopt(shop, user, catalogId, { items: [one(ids['Rocklets'])] });
    const [rocklets, bonobon] = await Promise.all(
      ['Rocklets', 'Bon o Bon'].map((n) =>
        system.producto.findFirstOrThrow({
          where: { businessId: shop, catalogoBaseItemId: ids[n] },
        }),
      ),
    );
    expect(rocklets.subfamiliaId).toBe(bonobon.subfamiliaId);
    expect(await system.productoProveedor.count({ where: { productoId: rocklets.id } })).toBe(0);
  });

  it('refuses a subcategory of another category of the business', async () => {
    const families = await system.familia.findMany({
      where: { businessId: shop },
      include: { Subfamilia: true },
    });
    const byName = (n: string) => families.find((f) => f.nombre === n) as (typeof families)[0];
    const golosinas = byName('Golosinas P49');
    const kiosco = byName('Kiosco P49');
    await expect(
      adoption.adopt(shop, user, catalogId, {
        items: [one(ids['Topline'])],
        equivalencias: [
          {
            categoria: 'Golosinas P49',
            subcategoria: 'Chicles',
            familiaId: golosinas.id,
            subfamiliaId: kiosco.Subfamilia[0].id,
          },
        ],
      }),
    ).rejects.toThrow(/no es de esa categoría/);
  });

  it('never uses or shows what belongs to another business', async () => {
    // Another business's distributor is not found.
    await expect(
      adoption.adopt(shop, user, catalogId, {
        items: [one(ids['Topline'])],
        proveedorId: foreignDistributor,
      }),
    ).rejects.toThrow(/Proveedor no encontrado/);
    // Neither are its categories, even with right ids.
    const mine = await system.familia.findFirstOrThrow({
      where: { businessId: shop, nombre: 'Kiosco P49' },
      include: { Subfamilia: true },
    });
    await expect(
      adoption.adopt(other, otherUser, catalogId, {
        items: [one(ids['Topline'])],
        equivalencias: [
          {
            categoria: 'Golosinas P49',
            subcategoria: 'Chicles',
            familiaId: mine.id,
            subfamiliaId: mine.Subfamilia[0].id,
          },
        ],
      }),
    ).rejects.toThrow(/no es de esa categoría/);
    // The shop's saved equivalences are invisible to the other business…
    expect(
      (await catalogs.items(other, catalogId, {})).categorias.every((c) => c.origen === 'NUEVA'),
    ).toBe(true);
    expect(await scoped.forCompany(other).equivalenciaCategoria.count({ where: {} })).toBe(0);
    // …and the database refuses one pointing to the shop's category (composite FK).
    await expect(
      system.equivalenciaCategoria.create({
        data: {
          businessId: other,
          categoria: 'x',
          familiaId: mine.id,
          subfamiliaId: mine.Subfamilia[0].id,
        },
      }),
    ).rejects.toThrow();
    // Inside a business, RLS hides the other's rows: raw SQL skips the extension's own filter.
    const seen = await scoped.forCompany(other).$transaction(
      async (tx) =>
        tx.$queryRaw<Array<{ n: number }>>`
          SELECT count(*)::int AS n FROM "EquivalenciaCategoria" WHERE "businessId" = ${shop}`,
    );
    expect(Number(seen[0].n)).toBe(0);
    expect(await system.producto.count({ where: { businessId: other } })).toBe(0);
  });
});
