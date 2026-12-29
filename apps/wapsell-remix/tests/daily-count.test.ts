import { describe, expect, it } from 'vitest';
import { dailyCountLink } from '~/utils/inventory';

describe('plan v2 stage H — conteo diario sugerido', () => {
  it('opens the count sheet on that product by its own code', () => {
    expect(dailyCountLink({ codigoInterno: 'BEB-GAS 12' })).toBe('/panel/inventario/conteo?q=BEB-GAS%2012');
  });
});
