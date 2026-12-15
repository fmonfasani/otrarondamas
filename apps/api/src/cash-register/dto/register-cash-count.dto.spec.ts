import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RegisterCashCountDto } from './register-cash-count.dto';
import { billsTotal } from '../cash-register.service';

const ID = '00000000-0000-4000-8000-000000000001';
const errorsFor = (body: object) =>
  validateSync(plainToInstance(RegisterCashCountDto, { usuarioEntranteId: ID, ...body })).length;

describe('RegisterCashCountDto (D-CASH-11)', () => {
  it('accepts a count with or without the detail by bill', () => {
    expect(errorsFor({ efectivoContado: 1500 })).toBe(0);
    expect(
      errorsFor({
        efectivoContado: 21000,
        detalleBilletes: [
          { denominacion: 20000, cantidad: 1 },
          { denominacion: 1000, cantidad: 1 },
        ],
      }),
    ).toBe(0);
  });

  it('rejects broken lines: zero or negative bills, fractional quantities', () => {
    expect(
      errorsFor({ efectivoContado: 0, detalleBilletes: [{ denominacion: 0, cantidad: 1 }] }),
    ).toBeGreaterThan(0);
    expect(
      errorsFor({ efectivoContado: 0, detalleBilletes: [{ denominacion: 100, cantidad: 1.5 }] }),
    ).toBeGreaterThan(0);
    expect(errorsFor({ efectivoContado: 0, detalleBilletes: 'x' })).toBeGreaterThan(0);
  });

  it('adds the detail in cents', () => {
    expect(
      billsTotal([
        { denominacion: 0.1, cantidad: 3 },
        { denominacion: 1000, cantidad: 2 },
      ]),
    ).toBe(2000.3);
  });
});
