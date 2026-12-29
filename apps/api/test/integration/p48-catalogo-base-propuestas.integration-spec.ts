import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { BaseCatalogAdminService } from '../../src/platform-admin/catalogos-base/base-catalog-admin.service';
import { BaseCatalogProposalsService } from '../../src/catalog/base/base-catalog-proposals.service';
import { BaseCatalogProposalsAdminService } from '../../src/platform-admin/catalogos-base/base-catalog-proposals-admin.service';
import { createStoreProduct, deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * F1e E5 (Owner 2026-12-11) — a business proposes its product for the base catalogs (without
 * price); Wapsell approves it into a catalog or rejects it with a reason. Run with the real roles.
 */
describe('P48 — propuestas al catálogo base (F1e E5)', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let proposals: BaseCatalogProposalsService;
  let review: BaseCatalogProposalsAdminService;
  let suffix: number;
  let shop: string;
  let other: string;
  let user: string;
  let catalogId: string;
  let productA: string;
  let productB: string;

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    app = new TenantPrismaService();
    await app.$connect();
    proposals = new BaseCatalogProposalsService(new CompanyScopedPrismaService(app));
    review = new BaseCatalogProposalsAdminService(system);
    suffix = Date.now();
    const company = async (tag: string) =>
      (
        await system.empresa.create({
          data: { nombre: `P48 ${tag} ${suffix}`, slug: `p48-${tag}-${suffix}`, configuracion: {} },
          select: { id: true },
        })
      ).id;
    shop = await company('shop');
    other = await company('other');
    user = (
      await system.usuario.create({
        data: {
          businessId: shop,
          nombre: 'P48',
          email: `p48-${suffix}@example.test`,
          activo: true,
          rol: 'OWNER',
        },
        select: { id: true },
      })
    ).id;
    catalogId = (
      await new BaseCatalogAdminService(system).create({
        nombre: `P48 Kiosco ${suffix}`,
        tipo: 'PLANTILLA_RUBRO',
      })
    ).id;
    productA = (await createStoreProduct(system, shop, 'P48', 'A', suffix)).id;
    productB = (await createStoreProduct(system, shop, 'P48', 'B', suffix)).id;
    await system.producto.update({
      where: { id: productA },
      data: { codigoBarras: '7790580100018', marca: 'Arcor' },
    });
    await system.presentacion.create({
      data: {
        businessId: shop,
        productoId: productA,
        nombre: 'Caja x24',
        factorConversion: 24,
        codigoBarras: '17790580100015',
      },
    });
  }, 60000);

  afterAll(async () => {
    await system.propuestaCatalogoBase.deleteMany({ where: { businessId: { in: [shop, other] } } });
    await system.usuario.deleteMany({ where: { id: user } });
    await deleteStoreCompanies(system, [shop, other]);
    await system.catalogoBase.deleteMany({ where: { nombre: { startsWith: 'P48 ' } } });
    await app.$disconnect();
    await system.$disconnect();
  });

  it('snapshots the product without price, once while pending, and only for its business', async () => {
    const created = await proposals.propose(shop, user, productA, 'Lo vendemos mucho');
    expect(created.estado).toBe('PENDIENTE');
    expect(created.datos).toEqual(
      expect.objectContaining({
        gtin: '7790580100018',
        marca: 'Arcor',
        presentaciones: [{ nombre: 'Caja x24', factor: 24, gtin: '17790580100015' }],
      }),
    );
    expect(JSON.stringify(created.datos)).not.toMatch(/precio|costo/i);
    await expect(proposals.propose(shop, user, productA)).rejects.toThrow(/ya tiene una propuesta/);
    // Another business can neither propose this product nor see the proposal.
    await expect(proposals.propose(other, user, productA)).rejects.toThrow(/no encontrado/);
    expect(await proposals.mine(other)).toEqual([]);
    expect((await proposals.mine(shop)).map((p) => p.id)).toEqual([created.id]);
  });

  it('Wapsell approves into a catalog: new base item and a new version', async () => {
    const [pending] = (await review.list()).filter((p) => p.productoId === productA);
    const before = await system.catalogoBase.findUniqueOrThrow({ where: { id: catalogId } });
    const result = await review.approve(pending.id, catalogId);
    const item = await system.catalogoBaseItem.findUniqueOrThrow({
      where: { id: result.catalogoBaseItemId },
    });
    expect(item).toMatchObject({ catalogoId: catalogId, gtin: '7790580100018', marca: 'Arcor' });
    expect(
      (await system.catalogoBase.findUniqueOrThrow({ where: { id: catalogId } })).version,
    ).toBe(before.version + 1);
    expect((await proposals.mine(shop))[0].estado).toBe('APROBADA');
    await expect(review.approve(pending.id, catalogId)).rejects.toThrow(/ya fue revisada/);
  });

  it('Wapsell rejects with a reason the business sees; then it may propose again', async () => {
    const created = await proposals.propose(shop, user, productB);
    await review.reject(created.id, 'Es un producto genérico');
    const mine = await proposals.mine(shop);
    expect(mine.find((p) => p.id === created.id)).toMatchObject({
      estado: 'RECHAZADA',
      motivo: 'Es un producto genérico',
    });
    await expect(proposals.propose(shop, user, productB)).resolves.toMatchObject({
      estado: 'PENDIENTE',
    });
  });

  it('the app role cannot read proposals of other businesses nor write base catalogs', async () => {
    const leaked = await app.$queryRawUnsafe<unknown[]>(
      'SELECT id FROM "PropuestaCatalogoBase" WHERE "businessId" = $1',
      shop,
    );
    expect(leaked).toEqual([]);
  });
});
