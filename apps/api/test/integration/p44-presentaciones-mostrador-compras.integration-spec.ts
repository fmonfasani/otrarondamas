import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import { PurchasesService } from '../../src/purchases/purchases.service';
import { SalesService } from '../../src/sales/sales.service';
import { createStoreProduct, deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * Mercadería F1c (Owner 2026-12-11) — the counter sells a pack x6 and takes 6 bottles out of the
 * stock; the sale line keeps the presentation and factor; a manual pack price is split per unit;
 * half a pack is refused. A purchase of boxes x12 is kept in base units with the cost per unit.
 * Another business's presentation is refused.
 */
describe('P44 — presentaciones en mostrador y compras (F1c)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let sales: SalesService;
  let purchases: PurchasesService;
  let suffix: number;
  let shop: string;
  let other: string;
  let staff: string;
  let product: string;
  let pack: string;
  let box: string;
  let otherPack: string;

  const stock = async () =>
    (await prisma.lote.findMany({ where: { productoId: product } })).reduce(
      (sum, lot) => sum + Number(lot.cantidad),
      0,
    );

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    prisma = moduleRef.get(PrismaService);
    sales = moduleRef.get(SalesService);
    purchases = moduleRef.get(PurchasesService);
    suffix = Date.now();
    const company = async (tag: string) =>
      (
        await prisma.empresa.create({
          data: { nombre: `P44 ${tag} ${suffix}`, slug: `p44-${tag}-${suffix}`, configuracion: {} },
          select: { id: true },
        })
      ).id;
    shop = await company('shop');
    other = await company('other');
    staff = (
      await prisma.usuario.create({
        data: {
          businessId: shop,
          nombre: 'P44',
          email: `p44-${suffix}@example.test`,
          activo: true,
          rol: 'OWNER',
        },
        select: { id: true },
      })
    ).id;
    // Price 10 per bottle; 20 bottles.
    product = (await createStoreProduct(prisma, shop, 'P44', 'A', suffix)).id;
    await prisma.lote.updateMany({ where: { productoId: product }, data: { cantidad: 20 } });
    pack = (
      await prisma.presentacion.create({
        data: {
          businessId: shop,
          productoId: product,
          nombre: 'Pack x6',
          factorConversion: 6,
          precioManual: 50,
        },
      })
    ).id;
    box = (
      await prisma.presentacion.create({
        data: { businessId: shop, productoId: product, nombre: 'Caja x12', factorConversion: 12 },
      })
    ).id;
    const theirs = await createStoreProduct(prisma, other, 'P44', 'B', suffix);
    otherPack = (
      await prisma.presentacion.create({
        data: { businessId: other, productoId: theirs.id, nombre: 'Pack x6', factorConversion: 6 },
      })
    ).id;
  }, 60000);

  afterAll(async () => {
    const companies = [shop, other];
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compraItem.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.ventaItem.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.venta.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.usuario.deleteMany({ where: { businessId: { in: companies } } });
    await deleteStoreCompanies(prisma, companies);
    await moduleRef.close();
  });

  it('sells a pack at the counter: 6 bottles leave, the line keeps the presentation', async () => {
    // D-SAL-05: left owing, so it goes to a known customer.
    const customer = await prisma.cliente.create({
      data: { businessId: shop, nombre: 'Mostrador', email: `p44-counter-${suffix}@example.test` },
      select: { id: true },
    });
    const sale = await sales.create(
      {
        canal: 'presencial',
        clienteId: customer.id,
        items: [
          { productoId: product, presentacionId: pack, cantidad: 1 },
          { productoId: product, cantidad: 2 },
        ],
      } as never,
      shop,
      staff,
    );
    // Pack at 50 by hand → 8,33 × 6 = 49,98; two bottles at 10.
    expect(Number(sale.total)).toBeCloseTo(69.98, 2);
    const packLine = sale.VentaItem.find((i) => i.presentacionId === pack);
    expect(packLine).toMatchObject({ presentacionId: pack });
    expect(Number(packLine?.cantidad)).toBe(6);
    expect(Number(packLine?.factor)).toBe(6);
    expect(String(packLine?.precioUnitario)).toBe('8.33');
    expect(await stock()).toBe(12);
  });

  it('the counter search finds a pack by its own barcode and prices its presentations (F1d)', async () => {
    const code = `779${String(suffix).slice(-10)}`;
    await prisma.presentacion.update({ where: { id: pack }, data: { codigoBarras: code } });
    const [found] = await sales.searchProducts(shop, code);
    expect(found.id).toBe(product);
    expect(found.presentacionEscaneada).toBe(pack);
    expect(found.presentaciones.map((p) => [p.nombre, p.factor, p.precioVenta])).toEqual([
      ['Pack x6', 6, '49.98'],
      ['Caja x12', 12, '120.00'],
    ]);
    // Another business's search never sees it.
    expect(await sales.searchProducts(other, code)).toEqual([]);
    await prisma.presentacion.update({ where: { id: pack }, data: { codigoBarras: null } });
  });

  it('refuses half a pack and another business’s presentation', async () => {
    await expect(
      sales.create(
        {
          canal: 'presencial',
          items: [{ productoId: product, presentacionId: pack, cantidad: 0.5 }],
        } as never,
        shop,
        staff,
      ),
    ).rejects.toThrow('enteros');
    await expect(
      sales.create(
        {
          canal: 'presencial',
          items: [{ productoId: product, presentacionId: otherPack, cantidad: 1 }],
        } as never,
        shop,
        staff,
      ),
    ).rejects.toThrow('PRESENTACION_NO_DISPONIBLE');
  });

  it('buys boxes x12: kept in base units with the cost per unit', async () => {
    const supplier = await prisma.proveedor.create({
      data: { businessId: shop, nombre: `P44 Proveedor ${suffix}` },
      select: { id: true },
    });
    const purchase = await purchases.createPurchase(
      shop,
      {
        proveedorId: supplier.id,
        items: [{ productoId: product, presentacionId: box, cantidadPedida: 3, costoUnitario: 60 }],
      } as never,
      staff,
    );
    expect(Number(purchase.total)).toBe(180);
    const [line] = purchase.CompraItem;
    expect(line).toMatchObject({ presentacionId: box });
    expect(Number(line.cantidadPedida)).toBe(36);
    expect(Number(line.factor)).toBe(12);
    expect(Number(line.costoUnitario)).toBe(5);
    // The detail names the box, so the receipt can be counted in boxes.
    const detail = await purchases.getPurchase(shop, purchase.id);
    expect(detail.CompraItem[0].Presentacion?.nombre).toEqual(expect.any(String));
  });
});
