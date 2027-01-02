import { runInBranchScope, type BranchScope } from './branch-scope';
import { checkoutsOf, depositOf, lotsOf, ordersOf, storeStock, visibleLots } from './branch-stock';

const scope: BranchScope = {
  businessId: 'n',
  allowed: [
    { id: 'a', estado: 'ACTIVA' },
    { id: 'b', estado: 'ACTIVA' },
  ],
  selected: 'a',
};

describe('which stock an operation looks at (SSD-SUC-001 E3)', () => {
  it('VISIBLE adds nothing: the business client already limits it', () => {
    expect([lotsOf('VISIBLE'), ordersOf('VISIBLE'), checkoutsOf('VISIBLE')]).toEqual([{}, {}, {}]);
  });

  it('a row older than branches looks at everything, as before', () => {
    expect(lotsOf({ sucursalId: null })).toEqual({});
    expect(ordersOf({ sucursalId: undefined })).toEqual({});
  });

  it('a sale or an order looks at its branch (BR-SUC-030, BR-SUC-031)', () => {
    expect(lotsOf({ sucursalId: 'a' })).toEqual({ Ubicacion: { sucursalId: 'a' } });
    expect(ordersOf({ sucursalId: 'a' })).toEqual({ sucursalId: 'a' });
    // A checkout waiting for its transfer holds units only if that branch serves the store.
    expect(checkoutsOf({ sucursalId: 'a' })).toEqual({
      Empresa: { Sucursal: { some: { id: 'a', atiendeTienda: true } } },
    });
  });

  it('a count looks at its deposit only', () => {
    expect(lotsOf({ ubicacionId: 'u' })).toEqual({ ubicacionId: 'u' });
  });

  it('the store looks at the branch that serves it, whatever branch the person chose', async () => {
    await runInBranchScope(scope, async () => {
      expect(visibleLots('n')).toEqual({ Ubicacion: { sucursalId: { in: ['a'] } } });
      const inside = await storeStock(async (of) => ({ of: lotsOf(of), limit: visibleLots('n') }));
      expect(inside).toEqual({
        of: { Ubicacion: { Sucursal: { atiendeTienda: true } } },
        limit: {},
      });
    });
  });
});

describe('the deposit where goods enter', () => {
  const db = (found: { id: string } | null) => ({
    ubicacion: { findFirst: jest.fn().mockResolvedValue(found) },
  });

  it('without a branch leaves it to the database', async () => {
    const reader = db({ id: 'u' });
    expect(await depositOf(reader as never, 'n', undefined)).toBeUndefined();
    expect(reader.ubicacion.findFirst).not.toHaveBeenCalled();
  });

  it('gives the one of the branch, and refuses a branch without any', async () => {
    expect(await depositOf(db({ id: 'u' }) as never, 'n', 'a')).toBe('u');
    await expect(depositOf(db(null) as never, 'n', 'a')).rejects.toThrow('depósito activo');
  });
});
