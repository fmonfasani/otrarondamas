import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OrderRatingsService, publicName } from './order-ratings.service';

function setup(order: { estado: string } | null) {
  const db = {
    pedido: { findFirst: jest.fn().mockResolvedValue(order) },
    valoracionPedido: {
      create: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({
            estrellas: data.estrellas,
            comentario: data.comentario,
            createdAt: new Date(0),
          }),
        ),
      findFirst: jest.fn().mockResolvedValue(null),
      aggregate: jest.fn().mockResolvedValue({ _avg: { estrellas: 4.333 }, _count: { _all: 3 } }),
      findMany: jest
        .fn()
        .mockResolvedValue([
          {
            estrellas: 5,
            comentario: 'Rápido',
            createdAt: new Date(0),
            Cliente: { nombre: 'María José Pérez' },
          },
        ]),
    },
  };
  const factory = { forCompany: jest.fn().mockReturnValue(db) };
  return { service: new OrderRatingsService(factory as never), db, factory };
}

describe('OrderRatingsService (P04-V05)', () => {
  it('rates a delivered order of the customer, pinned to business and customer', async () => {
    const { service, db, factory } = setup({ estado: 'ENTREGADO' });
    const rating = await service.rate('b1', 'c1', 'o1', {
      estrellas: 5,
      comentario: '  Todo bien ',
    });
    expect(factory.forCompany).toHaveBeenCalledWith('b1');
    expect(db.pedido.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o1', clienteId: 'c1' } }),
    );
    expect(db.valoracionPedido.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          empresaId: 'b1',
          pedidoId: 'o1',
          clienteId: 'c1',
          estrellas: 5,
          comentario: 'Todo bien',
        },
      }),
    );
    expect(rating.estrellas).toBe(5);
  });

  it('refuses an order that is not the customer’s', async () => {
    await expect(
      setup(null).service.rate('b1', 'c1', 'o1', { estrellas: 3 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses an order not delivered yet', async () => {
    await expect(
      setup({ estado: 'EN_CAMINO' }).service.rate('b1', 'c1', 'o1', { estrellas: 3 }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses a second rating of the same order', async () => {
    const { service, db } = setup({ estado: 'ENTREGADO' });
    db.valoracionPedido.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }),
    );
    await expect(service.rate('b1', 'c1', 'o1', { estrellas: 4 })).rejects.toThrow(
      'Ya calificaste este pedido.',
    );
  });

  it('sums up the store with one decimal and short names', async () => {
    const summary = await setup(null).service.summary('b1');
    expect(summary).toMatchObject({
      promedio: 4.3,
      cantidad: 3,
      recientes: [{ nombre: 'María J.', estrellas: 5 }],
    });
  });

  it('shortens names', () => {
    expect(publicName('Juan')).toBe('Juan');
    expect(publicName('  ')).toBe('Cliente');
    expect(publicName('ana lópez')).toBe('ana L.');
  });
});
