import { PrismaService } from '../../src/prisma/prisma.service';
import { createStoreProduct, deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * F1a (Mercadería ERP, Owner 2026-12-11) — the database guards of presentations: a positive
 * factor, a GTIN-shaped barcode unique within the business (another business may use the same
 * one), a non-negative manual price; existing lines read as the base unit with factor 1.
 */
describe('P41 — presentaciones (F1a, base de datos)', () => {
  let prisma: PrismaService;
  let suffix: number;
  const shops: Record<string, string> = {};
  const products: Record<string, string> = {};

  const presentation = (tag: string, data: Record<string, unknown>) =>
    prisma.presentacion.create({
      data: {
        businessId: shops[tag],
        productoId: products[tag],
        nombre: `Pack ${Math.random()}`,
        factorConversion: 6,
        ...data,
      },
    });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    for (const tag of ['a', 'b']) {
      shops[tag] = (
        await prisma.empresa.create({
          data: { nombre: `P41 ${tag} ${suffix}`, slug: `p41-${tag}-${suffix}`, configuracion: {} },
          select: { id: true },
        })
      ).id;
      products[tag] = (await createStoreProduct(prisma, shops[tag], 'P41', tag, suffix)).id;
    }
  }, 60000);

  afterAll(async () => {
    const companies = Object.values(shops);
    await prisma.presentacion.deleteMany({ where: { businessId: { in: companies } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('stores a presentation with its GTIN, manual price and order', async () => {
    const created = await presentation('a', {
      codigoBarras: '7790895000997',
      precioManual: 9999.5,
      orden: 2,
    });
    expect(created).toMatchObject({ codigoBarras: '7790895000997', orden: 2 });
    expect(Number(created.precioManual)).toBe(9999.5);
  });

  it('rejects a zero factor, a negative price and a barcode that is not a GTIN', async () => {
    await expect(presentation('a', { factorConversion: 0 })).rejects.toThrow();
    await expect(presentation('a', { precioManual: -1 })).rejects.toThrow();
    await expect(presentation('a', { codigoBarras: 'ABC123' })).rejects.toThrow();
    await expect(presentation('a', { codigoBarras: '12345' })).rejects.toThrow();
  });

  it('a barcode is unique within the business, not across businesses', async () => {
    await presentation('a', { codigoBarras: '4006381333931' });
    await expect(presentation('a', { codigoBarras: '4006381333931' })).rejects.toThrow();
    await expect(presentation('b', { codigoBarras: '4006381333931' })).resolves.toBeDefined();
  });

  it('a presentation of one business cannot be used with a product of another', async () => {
    await expect(
      prisma.presentacion.create({
        data: {
          businessId: shops.a,
          productoId: products.b,
          nombre: 'Cruzada',
          factorConversion: 6,
        },
      }),
    ).rejects.toThrow();
  });

  it('categories start with order 0', async () => {
    const product = await prisma.producto.findUniqueOrThrow({
      where: { id: products.a },
      include: { Familia: true, Subfamilia: true },
    });
    expect(product.Familia.orden).toBe(0);
    expect(product.Subfamilia.orden).toBe(0);
  });
});
