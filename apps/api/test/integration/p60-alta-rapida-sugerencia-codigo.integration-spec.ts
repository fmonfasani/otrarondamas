import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { CatalogStructureService } from '../../src/catalog/catalog-structure.service';
import { BaseCatalogAdminService } from '../../src/platform-admin/catalogos-base/base-catalog-admin.service';
import { BaseCatalogAdoptService } from '../../src/catalog/base/base-catalog-adopt.service';
import { lookupCode } from '../../src/catalog/quick-create-suggestion';
import { gtinCheckDigit } from '../../src/catalog/gtin';
import { writeXlsx } from '../../src/catalog/import/xlsx';
import { deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * SSD-CAT-ALTA-001, D-ALTA-04 A (Owner 2026-12-23) — the code read in the quick create is looked
 * up first among the business's own products (the create stops: BR-ALTA-007) and then in the
 * published base catalogs, whose category lands on the business's own one (D-CATB-02). Nothing is
 * saved, a draft catalog suggests nothing, and one business never sees another's products.
 */
describe('P60 — alta rápida: sugerencia por código desde el catálogo base', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let scoped: CompanyScopedPrismaService;
  let admin: BaseCatalogAdminService;
  let adoption: BaseCatalogAdoptService;
  let suffix: number;
  let shop: string;
  let other: string;
  let user: string;
  let published: string;
  let draft: string;
  /** Valid EAN-13 codes, unique per run. */
  const codes: Record<string, string> = {};

  const ean = (n: number) => {
    const body = `77${String(suffix).slice(-7)}${String(n).padStart(3, '0')}`;
    return `${body}${gtinCheckDigit(body)}`;
  };
  const excel = (rows: Array<Array<string | null>>) =>
    ({ buffer: Buffer.from(writeXlsx([{ name: 'P', rows }])), size: 1 }) as Express.Multer.File;
  const lookup = (companyId: string, raw: string) => lookupCode(scoped.forCompany(companyId), raw);

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    app = new TenantPrismaService();
    await app.$connect();
    scoped = new CompanyScopedPrismaService(app);
    admin = new BaseCatalogAdminService(system);
    adoption = new BaseCatalogAdoptService(scoped, new CatalogStructureService());
    suffix = Date.now();
    for (const [index, name] of ['cola', 'agua', 'alfajor', 'chicle', 'borrador', 'nada'].entries())
      codes[name] = ean(index + 1);
    const company = async (tag: string) =>
      (
        await system.empresa.create({
          data: { nombre: `P60 ${tag} ${suffix}`, slug: `p60-${tag}-${suffix}`, configuracion: {} },
          select: { id: true },
        })
      ).id;
    shop = await company('shop');
    other = await company('other');
    user = (
      await system.usuario.create({
        data: {
          businessId: shop,
          nombre: 'P60',
          email: `p60-shop-${suffix}@example.test`,
          activo: true,
          rol: 'OWNER',
        },
        select: { id: true },
      })
    ).id;

    const header = ['GTIN', 'Nombre', 'Marca', 'Unidad', 'Contenido', 'Categoría', 'Subcategoría'];
    published = (await admin.create({ nombre: `P60 Bebidas ${suffix}`, tipo: 'MARCA' })).id;
    await admin.loadItems(
      published,
      excel([
        header,
        [codes.cola, 'Gaseosa Cola P60', 'Marca P60', 'unidad', '1,5 L', 'Bebidas P60', 'Gaseosas'],
        [codes.agua, 'Agua P60', 'Marca P60', 'unidad', '500 ml', 'Bebidas P60', 'Aguas'],
        [codes.alfajor, 'Alfajor P60', null, 'unidad', null, 'Golosinas P60', null],
        [codes.chicle, 'Chicle P60', null, 'unidad', null, 'Golosinas P60', null],
      ]),
    );
    await admin.update(published, { estado: 'PUBLICADO' });
    draft = (await admin.create({ nombre: `P60 Borrador ${suffix}`, tipo: 'MARCA' })).id;
    await admin.loadItems(
      draft,
      excel([
        header,
        [codes.borrador, 'Sin publicar P60', null, 'unidad', null, 'Varios P60', null],
      ]),
    );
  }, 60000);

  afterAll(async () => {
    const both = { businessId: { in: [shop, other] } };
    await system.auditLog.deleteMany({ where: both });
    await system.usuario.deleteMany({ where: { id: user } });
    await deleteStoreCompanies(system, [shop, other]);
    await system.catalogoBase.deleteMany({ where: { nombre: { startsWith: 'P60 ' } } });
    await app.$disconnect();
    await system.$disconnect();
  });

  it('suggests the base product, with its content, for a category the business does not have', async () => {
    await expect(lookup(shop, codes.cola)).resolves.toEqual({
      existente: null,
      problema: null,
      fuente: 'CATALOGO_BASE',
      sugerencia: {
        itemId: expect.any(String),
        titulo: 'Gaseosa Cola P60 1,5 L',
        marca: 'Marca P60',
        unidadBase: 'UNIDAD',
        atributos: [{ nombre: 'Contenido', valor: '1,5 L' }],
        categoria: { id: null, nombre: 'Bebidas P60', nueva: true },
        subcategoria: { id: null, nombre: 'Gaseosas', nueva: true },
        catalogo: `P60 Bebidas ${suffix}`,
      },
    });
    // BR-ALTA-002: looking up saves nothing.
    expect(await system.producto.count({ where: { businessId: shop } })).toBe(0);
    expect(await system.familia.count({ where: { businessId: shop } })).toBe(0);
  });

  it('reads the same code with or without its leading zero (GTIN-14 form)', async () => {
    const result = await lookup(shop, `0${codes.agua}`);
    expect(result.sugerencia?.titulo).toBe('Agua P60 500 ml');
  });

  it('points to the business category once it exists, and stops on a code it already has', async () => {
    const [cola] = await system.catalogoBaseItem.findMany({
      where: { catalogoId: published, gtin: codes.cola },
      select: { id: true },
    });
    await adoption.adopt(shop, user, published, {
      items: [{ itemId: cola.id, costo: 10, precioMinorista: 20 }],
    });
    const family = await system.familia.findFirstOrThrow({
      where: { businessId: shop, nombre: 'Bebidas P60' },
    });
    const water = await lookup(shop, codes.agua);
    expect(water.sugerencia?.categoria).toEqual({
      id: family.id,
      nombre: 'Bebidas P60',
      nueva: false,
    });
    expect(water.sugerencia?.subcategoria).toMatchObject({ nombre: 'Aguas', nueva: true });

    // BR-ALTA-007: the copied product already has this code.
    const product = await system.producto.findFirstOrThrow({
      where: { businessId: shop, codigoBarras: codes.cola },
    });
    await expect(lookup(shop, codes.cola)).resolves.toEqual({
      existente: { id: product.id, nombre: product.nombre },
      problema: null,
      fuente: 'NINGUNA',
      sugerencia: null,
    });
    // Another business does not see that product: it gets the suggestion.
    const foreign = await lookup(other, codes.cola);
    expect(foreign.existente).toBeNull();
    expect(foreign.sugerencia?.categoria).toEqual({ id: null, nombre: 'Bebidas P60', nueva: true });
  });

  it('suggests the general subcategory and no brand or content when the base has none', async () => {
    await expect(lookup(shop, codes.chicle)).resolves.toMatchObject({
      sugerencia: {
        titulo: 'Chicle P60',
        marca: null,
        atributos: [],
        categoria: { id: null, nombre: 'Golosinas P60', nueva: true },
        subcategoria: { id: null, nombre: 'General', nueva: true },
      },
    });
  });

  it('suggests nothing from a draft catalog or for an unknown code', async () => {
    for (const code of [codes.borrador, codes.nada, 'CODIGO-PROPIO-P60']) {
      await expect(lookup(shop, code)).resolves.toEqual({
        existente: null,
        problema: null,
        fuente: 'NINGUNA',
        sugerencia: null,
      });
    }
  });

  it('says a Wapsell QR of no product of the business cannot be the code (BR-ALTA-008)', async () => {
    const result = await lookup(shop, 'WPS-7KX9M2QA');
    expect(result.existente).toBeNull();
    expect(result.sugerencia).toBeNull();
    expect(result.problema).toMatch(/QR de Wapsell/);
  });
});
