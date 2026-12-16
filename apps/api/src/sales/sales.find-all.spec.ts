import { Prisma } from '@prisma/client';
import { SalesService } from './sales.service';

/**
 * estadoCobro is derived from the approved payments. The list must filter the whole set
 * before paginating, so the page, `total` and the page count agree.
 */
describe('SalesService.findAll — collection status with pagination', () => {
  const sale = (id: string, total: number, paid: number[]) => ({
    id,
    numero: Number(id.replace(/\D/g, '')),
    total: new Prisma.Decimal(total),
    costoEnvio: new Prisma.Decimal(0),
    createdAt: new Date(),
    Usuario: null,
    Cliente: null,
    Pago: paid.map((monto) => ({ monto: new Prisma.Decimal(monto), medio: 'EFECTIVO' })),
    _count: { Pago: paid.length },
    VentaItem: [],
  });
  // Newest first: two paid sales, then one unpaid, then one partially paid.
  const rows = [
    sale('v1', 100, [100]),
    sale('v2', 50, [50]),
    sale('v3', 80, []),
    sale('v4', 60, [20]),
  ];

  function build() {
    const findMany = jest.fn(
      async (args: { where: { id?: { in: string[] } }; skip?: number; take?: number }) => {
        const pool = args.where.id
          ? rows.filter((r) => (args.where.id?.in ?? []).includes(r.id))
          : rows;
        const start = args.skip ?? 0;
        return pool.slice(start, args.take ? start + args.take : undefined);
      },
    );
    const count = jest.fn(async () => rows.length);
    const factory = { forCompany: () => ({ venta: { findMany, count } }) };
    const service = new SalesService(factory as never, {} as never, {} as never, {} as never);
    return { service, findMany, count };
  }

  it('returns the unpaid sale on page 1 even when it is not among the newest rows', async () => {
    const { service } = build();
    const result = await service.findAll('biz', { estadoCobro: 'PENDIENTE', page: 1, pageSize: 1 });
    expect(result.data.map((r) => r.id)).toEqual(['v3']);
    expect(result.total).toBe(1);
  });

  it('counts only the sales in that collection status', async () => {
    const { service } = build();
    const paid = await service.findAll('biz', { estadoCobro: 'COBRADA', page: 2, pageSize: 1 });
    expect(paid.total).toBe(2);
    expect(paid.data.map((r) => r.id)).toEqual(['v2']);
    const partial = await service.findAll('biz', { estadoCobro: 'PARCIAL', page: 1, pageSize: 25 });
    expect(partial.data.map((r) => r.id)).toEqual(['v4']);
    expect(partial.data[0].saldo).toBe('40');
  });

  it('returns an empty page past the end without querying the details', async () => {
    const { service, findMany } = build();
    const result = await service.findAll('biz', { estadoCobro: 'PENDIENTE', page: 3, pageSize: 1 });
    expect(result).toMatchObject({ data: [], total: 1, page: 3 });
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('without the filter keeps paginating in the database', async () => {
    const { service, findMany, count } = build();
    const result = await service.findAll('biz', { page: 2, pageSize: 2 });
    expect(result.data.map((r) => r.id)).toEqual(['v3', 'v4']);
    expect(result.total).toBe(4);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 2, take: 2 }));
    expect(count).toHaveBeenCalled();
  });
});
