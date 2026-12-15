import { OrderRatingsService } from '../../src/orders/order-ratings.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * P04-V05 (Owner, 2026-12-10): a customer rates a delivered order once; each store sees only its
 * own ratings. Real database (constraints, RLS-scoped client).
 */
describe('P32 — valoraciones de pedidos', () => {
  let prisma: PrismaService;
  let ratings: OrderRatingsService;
  const companies: string[] = [];
  let customerA: string;
  let customerB: string;
  let deliveredA: string;
  let onTheWayA: string;
  let deliveredB: string;

  const order = (empresaId: string, clienteId: string, estado: 'ENTREGADO' | 'EN_CAMINO') =>
    prisma.pedido
      .create({
        data: { businessId: empresaId, clienteId, estado, canalOrigen: 'TIENDA', total: 1000 },
      })
      .then((p) => p.id);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    ratings = new OrderRatingsService(new CompanyScopedPrismaService(prisma));
    const suffix = Date.now();
    for (const tag of ['a', 'b']) {
      companies.push(
        (
          await prisma.empresa.create({
            data: {
              nombre: `P32 ${tag} ${suffix}`,
              slug: `p32-${tag}-${suffix}`,
              configuracion: {},
            },
          })
        ).id,
      );
    }
    customerA = (
      await prisma.cliente.create({ data: { businessId: companies[0], nombre: 'Ana Gómez' } })
    ).id;
    customerB = (
      await prisma.cliente.create({ data: { businessId: companies[1], nombre: 'Beto' } })
    ).id;
    deliveredA = await order(companies[0], customerA, 'ENTREGADO');
    onTheWayA = await order(companies[0], customerA, 'EN_CAMINO');
    deliveredB = await order(companies[1], customerB, 'ENTREGADO');
  });

  afterAll(async () => {
    await prisma.valoracionPedido.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.pedido.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.cliente.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await prisma.$disconnect();
  });

  it('rates a delivered order once, and not one on the way', async () => {
    await expect(
      ratings.rate(companies[0], customerA, onTheWayA, { estrellas: 4 }),
    ).rejects.toThrow('cuando te llegue');
    await ratings.rate(companies[0], customerA, deliveredA, {
      estrellas: 5,
      comentario: 'Llegó frío',
    });
    await expect(
      ratings.rate(companies[0], customerA, deliveredA, { estrellas: 1 }),
    ).rejects.toThrow('Ya calificaste');
    expect(await ratings.mine(companies[0], customerA, deliveredA)).toMatchObject({
      estrellas: 5,
      comentario: 'Llegó frío',
    });
  });

  it('keeps each store to its own orders and ratings', async () => {
    // Another store's order, even with that store's customer id, is not found from store A.
    await expect(
      ratings.rate(companies[0], customerB, deliveredB, { estrellas: 1 }),
    ).rejects.toThrow('no encontrado');
    await expect(ratings.mine(companies[0], customerA, deliveredB)).rejects.toThrow(
      'no encontrado',
    );
    await ratings.rate(companies[1], customerB, deliveredB, { estrellas: 2 });

    expect(await ratings.summary(companies[0])).toMatchObject({
      promedio: 5,
      cantidad: 1,
      recientes: [{ nombre: 'Ana G.', comentario: 'Llegó frío' }],
    });
    expect(await ratings.summary(companies[1])).toMatchObject({
      promedio: 2,
      cantidad: 1,
      recientes: [],
    });
  });

  it('refuses stars outside 1–5 in the database itself', async () => {
    await expect(
      prisma.$executeRaw`INSERT INTO "ValoracionPedido" ("id","businessId","pedidoId","clienteId","estrellas") VALUES (gen_random_uuid()::text, ${companies[0]}, ${onTheWayA}, ${customerA}, 6)`,
    ).rejects.toThrow();
  });
});
