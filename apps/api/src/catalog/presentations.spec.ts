import {
  calculatedPrice,
  lineInBaseUnits,
  presentationPrice,
  unitListPrice,
} from './presentations';
import { decimalPlaces, quantityProblem } from './quantities';

describe('presentation price (F1)', () => {
  it('is the unit price times the factor, rounded to cents', () => {
    expect(calculatedPrice('1800', 6).toFixed(2)).toBe('10800.00');
    expect(calculatedPrice('333.33', '0.5').toFixed(2)).toBe('166.67');
  });

  it('uses the manual price when the Owner fixed one', () => {
    expect(presentationPrice('1800', { factorConversion: 6, precioManual: null })).toEqual({
      precio: '10800.00',
      precioCalculado: '10800.00',
    });
    expect(presentationPrice('1800', { factorConversion: 6, precioManual: '9990' })).toEqual({
      precio: '9990.00',
      precioCalculado: '10800.00',
    });
  });
});

describe('quantities by unit (F1, D8)', () => {
  it('counts decimal places', () => {
    expect(decimalPlaces(1)).toBe(0);
    expect(decimalPlaces(1.25)).toBe(2);
    expect(decimalPlaces(0.0001)).toBe(4);
  });

  it('takes up to 3 decimals in kilos, litres and metres', () => {
    expect(quantityProblem('KILOGRAMO', 1.255)).toBeNull();
    expect(quantityProblem('LITRO', 0.5)).toBeNull();
    expect(quantityProblem('METRO', 1.2555)).toContain('3 decimales');
  });

  it('takes whole numbers for units, packs and boxes', () => {
    expect(quantityProblem('UNIDAD', 3)).toBeNull();
    expect(quantityProblem('PACK', 1.5)).toContain('enteros');
    expect(quantityProblem('CAJA', 0)).toContain('mayor a cero');
  });
});

describe('lines in base units (F1c)', () => {
  it('turns presentations into base units and keeps the rules', () => {
    expect(lineInBaseUnits('UNIDAD', 2, '6')).toEqual({ cantidad: 12, factor: 6 });
    expect(lineInBaseUnits('KILOGRAMO', 3, '0.25')).toEqual({ cantidad: 0.75, factor: 0.25 });
    expect(lineInBaseUnits('UNIDAD', 1.5, '6')).toEqual({
      problem: expect.stringContaining('enteros'),
    });
    expect(lineInBaseUnits('UNIDAD', 2.5, null)).toEqual({
      problem: expect.stringContaining('enteros'),
    });
    expect(lineInBaseUnits('KILOGRAMO', 1.255, null)).toEqual({ cantidad: 1.255, factor: 1 });
  });

  it('splits a manual price per unit so the line total is what was shown', () => {
    expect(unitListPrice('1800', null).toFixed(2)).toBe('1800.00');
    expect(unitListPrice('1800', { factorConversion: 6, precioManual: null }).toFixed(2)).toBe(
      '1800.00',
    );
    expect(unitListPrice('1800', { factorConversion: 6, precioManual: '9990' }).toFixed(2)).toBe(
      '1665.00',
    );
    expect(unitListPrice('1800', { factorConversion: 6, precioManual: '1000' }).toFixed(2)).toBe(
      '166.67',
    );
  });
});
