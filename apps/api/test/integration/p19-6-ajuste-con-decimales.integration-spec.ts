import { InventoryService } from '../../src/inventory/inventory.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * SSD-INV-001 D-INV-05 A (Owner, 2026-12-21). A manual stock adjustment follows the product's
 * unit, like a count or a presentation does (quantities.ts): kilo, litre and metre take up to
 * 3 decimals; every other unit stays whole. The lot, its movement and the audit entry agree.
 */
describe('P19-6 — ajuste manual con decimales según la unidad', () => {
  let prisma: PrismaService;
  let inventory: InventoryService;
  let suffix: number;
  let company: string;
  let user: string;
  let cheese: string;
  let soda: string;

  async function lotOf(name: string, unidadBase: 'KILOGRAMO' | 'UNIDAD', cantidad: number) {
    const familia = await prisma.familia.create({
      data: {
        businessId: company,
        nombre: `P19-6 F ${name} ${suffix}`,
        prefijo: name.slice(0, 2).toUpperCase(),
      },
    });
    const subfamilia = await prisma.subfamilia.create({
      data: { businessId: company, familiaId: familia.id, nombre: 'General', prefijo: 'GEN' },
    });
    const tipo = await prisma.tipo.create({
      data: { businessId: company, subfamiliaId: subfamilia.id, nombre: 'General', prefijo: 'GEN' },
    });
    const subtipo = await prisma.subtipo.create({
      data: { businessId: company, tipoId: tipo.id, nombre: 'General', prefijo: 'GEN' },
    });
    const product = await prisma.producto.create({
      data: {
        businessId: company,
        nombre: `P19-6 ${name} ${suffix}`,
        codigoInterno: `P196-${name}-${suffix}`,
        familiaId: familia.id,
        subfamiliaId: subfamilia.id,
        tipoId: tipo.id,
        subtipoId: subtipo.id,
        unidadBase,
        costo: 10,
        precioMinorista: 20,
      },
    });
    return (
      await prisma.lote.create({
        data: { businessId: company, productoId: product.id, numeroLote: `L-${name}`, cantidad },
      })
    ).id;
  }

  /** The lot's quantity as the database keeps it (a Decimal), compared as text: no float rounding. */
  const lotQuantity = async (id: string) =>
    (await prisma.lote.findUniqueOrThrow({ where: { id } })).cantidad.toFixed(3);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    inventory = new InventoryService(new CompanyScopedPrismaService(prisma));
    suffix = Date.now();
    company = (
      await prisma.empresa.create({
        data: { nombre: `P19-6 ${suffix}`, slug: `p19-6-${suffix}`, configuracion: {} },
      })
    ).id;
    user = (
      await prisma.usuario.create({
        data: { businessId: company, nombre: 'P19-6', email: `p19-6-${suffix}@example.test` },
      })
    ).id;
    cheese = await lotOf('Queso', 'KILOGRAMO', 2);
    soda = await lotOf('Gaseosa', 'UNIDAD', 10);
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { businessId: company } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: company } });
    await prisma.lote.deleteMany({ where: { businessId: company } });
    await prisma.producto.deleteMany({ where: { businessId: company } });
    await prisma.subtipo.deleteMany({ where: { businessId: company } });
    await prisma.tipo.deleteMany({ where: { businessId: company } });
    await prisma.subfamilia.deleteMany({ where: { businessId: company } });
    await prisma.familia.deleteMany({ where: { businessId: company } });
    await prisma.usuario.deleteMany({ where: { businessId: company } });
    await prisma.empresa.deleteMany({ where: { id: company } });
    await prisma.$disconnect();
  });

  it('a product sold by the kilo is adjusted in grams', async () => {
    const movement = await inventory.registerAdjustment(
      company,
      { loteId: cheese, cantidad: -0.35, motivo: 'Merma de corte' },
      user,
    );
    expect(movement.cantidad.toFixed(3)).toBe('0.350');
    expect(movement.tipoMovimiento).toBe('Salida');
    expect(await lotQuantity(cheese)).toBe('1.650');
    const [entry] = await prisma.auditLog.findMany({
      where: { businessId: company, accion: 'STOCK_AJUSTE' },
    });
    expect(entry.valoresPosteriores).toMatchObject({ cantidad: 1.65 });
  });

  it('decimals add up exactly in the lot', async () => {
    await inventory.registerAdjustment(
      company,
      { loteId: cheese, cantidad: 0.1, motivo: 'Conteo físico' },
      user,
    );
    await inventory.registerAdjustment(
      company,
      { loteId: cheese, cantidad: 0.2, motivo: 'Conteo físico' },
      user,
    );
    expect(await lotQuantity(cheese)).toBe('1.950');
  });

  it('more than 3 decimals is refused and the lot does not change', async () => {
    await expect(
      inventory.registerAdjustment(
        company,
        { loteId: cheese, cantidad: 0.0005, motivo: 'Conteo físico' },
        user,
      ),
    ).rejects.toThrow('Se aceptan hasta 3 decimales');
    expect(await lotQuantity(cheese)).toBe('1.950');
  });

  it('a product sold by the unit stays whole', async () => {
    await expect(
      inventory.registerAdjustment(
        company,
        { loteId: soda, cantidad: 1.5, motivo: 'Rotura' },
        user,
      ),
    ).rejects.toThrow('Esta unidad se cuenta en números enteros.');
    expect(await lotQuantity(soda)).toBe('10.000');
    await inventory.registerAdjustment(
      company,
      { loteId: soda, cantidad: -2, motivo: 'Rotura' },
      user,
    );
    expect(await lotQuantity(soda)).toBe('8.000');
  });
});
