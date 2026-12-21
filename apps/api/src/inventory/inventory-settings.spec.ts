import { defaultExpiryNoticeDays, inventorySettingsOf } from './inventory-settings';

describe('inventory settings of a business (SSD-INV-001 D-INV-06)', () => {
  it('reads the days the business chose', () => {
    expect(inventorySettingsOf({ inventario: { diasAvisoVencimiento: 15 } })).toEqual({
      diasAvisoVencimiento: 15,
    });
  });

  it('falls back to the default when nothing valid was chosen', () => {
    expect(inventorySettingsOf(null)).toEqual({ diasAvisoVencimiento: 7 });
    expect(inventorySettingsOf({ ventas: { topeDescuentoManual: 10 } }, 10)).toEqual({
      diasAvisoVencimiento: 10,
    });
    for (const wrong of [0, 91, 2.5, '15', null]) {
      expect(inventorySettingsOf({ inventario: { diasAvisoVencimiento: wrong } })).toEqual({
        diasAvisoVencimiento: 7,
      });
    }
  });

  it('the deployment variable still gives the default while a business has not chosen', () => {
    expect(defaultExpiryNoticeDays(undefined)).toBe(7);
    expect(defaultExpiryNoticeDays('')).toBe(7);
    expect(defaultExpiryNoticeDays('14')).toBe(14);
    expect(defaultExpiryNoticeDays('abc')).toBe(7);
    expect(defaultExpiryNoticeDays('0')).toBe(7);
  });
});
