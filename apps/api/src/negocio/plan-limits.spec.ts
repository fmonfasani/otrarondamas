import { ConflictException } from '@nestjs/common';
import { assertCanPublish, assertWithinPlan, planLimitMessage } from './plan-limits';

describe('D-PLT-03 plan limits', () => {
  const db = (plan: string | null) => ({
    empresa: { findUnique: jest.fn(async () => (plan ? { plan } : null)) },
  });

  it('lets the Business add one more while it is under its plan', async () => {
    await expect(
      assertWithinPlan(db('NEGOCIO') as never, 'b1', 'gruposChat', 2),
    ).resolves.toBeUndefined();
  });

  it('refuses one more at the limit, saying the plan and how to get more', async () => {
    const refused = assertWithinPlan(db('NEGOCIO') as never, 'b1', 'gruposChat', 3);
    await expect(refused).rejects.toBeInstanceOf(ConflictException);
    await expect(refused).rejects.toThrow(
      'Tu plan Negocio incluye hasta 3 grupos de chat. Para sumar más, pedí un cambio de plan desde Pedidos a Wapsell.',
    );
    await expect(
      assertWithinPlan(db('FRANQUICIA') as never, 'b1', 'gruposChat', 10),
    ).rejects.toThrow('Tu plan Franquicia incluye hasta 10 grupos de chat.');
  });

  it('never refuses what a plan does not cap', async () => {
    await expect(
      assertWithinPlan(db('HOLDING') as never, 'b1', 'gruposChat', 500),
    ).resolves.toBeUndefined();
  });

  it('says each limit in plain words', () => {
    expect(planLimitMessage('Negocio', 'locales', 1)).toContain('incluye 1 local.');
    expect(planLimitMessage('Cadena', 'productosPublicados', 2000)).toContain(
      'hasta 2.000 productos publicados',
    );
    expect(planLimitMessage('Cadena', 'equipo', 5)).toContain('hasta 5 personas en el equipo');
  });
});

describe('D-PLT-03 published products', () => {
  const db = (plan: string, published: number) => ({
    empresa: { findUnique: jest.fn(async () => ({ plan })) },
    producto: { count: jest.fn(async () => published) },
  });

  it('publishes while there is room, and nothing at all when a batch does not fit', async () => {
    await expect(assertCanPublish(db('NEGOCIO', 299) as never, 'b1')).resolves.toBeUndefined();
    await expect(assertCanPublish(db('NEGOCIO', 300) as never, 'b1')).rejects.toThrow(
      'Tu plan Negocio incluye hasta 300 productos publicados.',
    );
    await expect(assertCanPublish(db('NEGOCIO', 295) as never, 'b1', 8)).rejects.toThrow(
      'Te queda lugar para 5.',
    );
  });

  it('counts only this Business’s published products and skips empty batches', async () => {
    const reader = db('CADENA', 0);
    await assertCanPublish(reader as never, 'b1', 0);
    expect(reader.producto.count).not.toHaveBeenCalled();
    await assertCanPublish(reader as never, 'b1', 2);
    expect(reader.producto.count).toHaveBeenCalledWith({
      where: { businessId: 'b1', publicado: true },
    });
    await expect(
      assertCanPublish(db('FRANQUICIA', 50_000) as never, 'b1'),
    ).resolves.toBeUndefined();
  });
});
