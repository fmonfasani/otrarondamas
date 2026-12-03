import { describe, expect, it } from 'vitest';
import { permissionsFrom } from '~/utils/roles-design';

describe('designing roles from the platform admin (OR-B4-060 C3b)', () => {
  it('takes the ticked permissions once each', () => {
    const f = new FormData();
    for (const p of ['SALES_CREATE', 'CASH_OPEN', 'SALES_CREATE', '']) f.append('permiso', p);
    expect(permissionsFrom(f)).toEqual(['SALES_CREATE', 'CASH_OPEN']);
  });

  it('sends an empty set when nothing is ticked (a role with no permissions)', () => {
    expect(permissionsFrom(new FormData())).toEqual([]);
  });
});
