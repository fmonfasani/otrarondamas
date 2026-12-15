import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { OpenCashRegisterDto } from './open-cash-register.dto';

const errorsFor = (montoInicial: unknown) =>
  validateSync(plainToInstance(OpenCashRegisterDto, { montoInicial })).length;

describe('OpenCashRegisterDto (D-CASH-06)', () => {
  it('accepts opening with no change and with a positive amount', () => {
    expect(errorsFor(0)).toBe(0);
    expect(errorsFor(1500.5)).toBe(0);
  });

  it('rejects negative amounts, more than two decimals and non-numbers', () => {
    expect(errorsFor(-1)).toBeGreaterThan(0);
    expect(errorsFor(10.123)).toBeGreaterThan(0);
    expect(errorsFor('100')).toBeGreaterThan(0);
  });
});
