import { branchesForPlan, stayingBranches } from './branch-plan';

// Oldest first, as the service reads them.
const branch = (id: string, rest: Partial<Parameters<typeof stayingBranches>[0][number]> = {}) => ({
  id,
  principal: false,
  estado: 'ACTIVA' as const,
  ...rest,
});
const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

describe('which branches go on with a smaller plan (BR-SUC-003, §36.4)', () => {
  const four = [branch('a'), branch('main', { principal: true }), branch('c'), branch('d')];

  it('without a choice, the main one and the oldest', () => {
    expect(ids(stayingBranches(four, 3))).toEqual(['main', 'a', 'c']);
    expect(branchesForPlan(four, 3)).toEqual({ toReadOnly: ['d'], toActive: [] });
  });

  it('the ones the Owner chose go before the oldest', () => {
    const chosen = four.map((b) => (b.id === 'd' ? { ...b, sigueAlBajar: true } : b));
    expect(ids(stayingBranches(chosen, 3))).toEqual(['main', 'd', 'a']);
    expect(branchesForPlan(chosen, 2).toReadOnly).toEqual(['a', 'c']);
  });

  it('the main one goes on even if only another was chosen', () => {
    const chosen = four.map((b) => ({ ...b, sigueAlBajar: b.id === 'd' }));
    expect(ids(stayingBranches(chosen, 1))).toEqual(['main']);
  });

  it('with room the ones in read only come back, and a closed one never does', () => {
    const rows = [
      branch('main', { principal: true }),
      branch('b', { estado: 'SOLO_LECTURA' }),
      branch('c', { estado: 'INACTIVA', sigueAlBajar: true }),
    ];
    expect(branchesForPlan(rows, null)).toEqual({ toReadOnly: [], toActive: ['b'] });
  });
});
