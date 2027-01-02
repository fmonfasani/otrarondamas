import { PERMISSIONS, ROLE_PERMISSIONS } from './canonical-permissions';
import { RISKY_COMBINATIONS, risksAdded, risksOf } from './risky-combinations';

const ids = (risks: Array<{ id: string }>) => risks.map((r) => r.id);

describe('risky combinations (OR-B4-088 D-PRO-04)', () => {
  it('uses permissions that exist', () => {
    for (const { permisos } of RISKY_COMBINATIONS) {
      for (const permiso of permisos) expect(PERMISSIONS).toContain(permiso);
    }
  });

  it('matches what the proposal says of the fixed roles (05b §5)', () => {
    expect(ids(risksOf(ROLE_PERMISSIONS.GESTOR_DE_STOCK))).toEqual(['SOD-03']);
    expect(risksOf(ROLE_PERMISSIONS.ADMIN)).toHaveLength(RISKY_COMBINATIONS.length);
    expect(risksOf(ROLE_PERMISSIONS.VENDEDOR)).toEqual([]);
  });

  it('only counts what the sum adds', () => {
    expect(ids(risksAdded(['CASH_CLOSE', 'CASH_ADJUST'], ['CASH_CLOSE']))).toEqual(['SOD-01']);
    const known = ['CASH_CLOSE', 'CASH_ADJUST'];
    expect(risksAdded([...known, 'SALES_VIEW'], known)).toEqual([]);
    expect(risksAdded(['CASH_CLOSE'], [])).toEqual([]);
  });
});
