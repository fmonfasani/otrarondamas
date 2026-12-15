import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * D-SAL-03 (SSD-SAL-001, decided by the Owner 2026-12-15): the database numbers the sales of each
 * business through the "Venta_numerar" trigger, and UNIQUE ("businessId", "numero") refuses a
 * repeated number. Before, the counter and the delivered order computed MAX + 1 in the service.
 */
describe('D-SAL-03 — el número de venta lo asigna la base y es único por negocio', () => {
  let system: PrismaService;
  let suffix: number;
  let A: string;
  let B: string;
  const users: Record<string, string> = {};

  const sale = (businessId: string, numero?: number) =>
    system.venta.create({
      data: {
        businessId,
        usuarioId: users[businessId],
        canal: 'presencial',
        total: 10,
        ...(numero === undefined ? {} : { numero }),
      },
      select: { id: true, numero: true },
    });

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    suffix = Date.now();
    const business = async (label: string) => {
      const { id } = await system.empresa.create({
        data: {
          nombre: `DSAL03 ${label} ${suffix}`,
          slug: `dsal03-${label}-${suffix}`,
          configuracion: {},
        },
        select: { id: true },
      });
      const user = await system.usuario.create({
        data: {
          businessId: id,
          nombre: `DSAL03 ${label}`,
          email: `dsal03-${label}-${suffix}@example.test`,
          passwordHash: 'x',
        },
        select: { id: true },
      });
      users[id] = user.id;
      return id;
    };
    A = await business('a');
    B = await business('b');
  });

  afterAll(async () => {
    const businessId = { in: [A, B].filter(Boolean) };
    await system.venta.deleteMany({ where: { businessId } });
    await system.usuario.deleteMany({ where: { businessId } });
    await system.empresa.deleteMany({ where: { id: businessId } });
    await system.$disconnect();
  });

  it('numbers 1, 2, 3 per business, each business on its own', async () => {
    const a1 = await sale(A);
    const a2 = await sale(A);
    const b1 = await sale(B);
    const a3 = await sale(A);
    expect([a1.numero, a2.numero, a3.numero]).toEqual([1, 2, 3]);
    expect(b1.numero).toBe(1);
  });

  it('ten sales at the same moment take ten different numbers', async () => {
    const created = await Promise.all(Array.from({ length: 10 }, () => sale(B)));
    const numbers = created.map((s) => s.numero);
    expect(new Set(numbers).size).toBe(10);
  });

  it('the database refuses a repeated number in the same business, not in another', async () => {
    const taken = (await sale(A)).numero as number;
    await expect(sale(A, taken)).rejects.toMatchObject({ code: 'P2002' });
    await expect(sale(B, taken + 1000)).resolves.toMatchObject({ numero: taken + 1000 });
  });
});
