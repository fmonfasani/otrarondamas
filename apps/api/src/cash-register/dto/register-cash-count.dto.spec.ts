import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RegisterCashCountDto } from './register-cash-count.dto';
import { billsTotal, businessDay } from '../cash-register.service';

const ID = '00000000-0000-4000-8000-000000000001';
const errorsFor = (body: object) =>
  validateSync(
    plainToInstance(RegisterCashCountDto, { usuarioEntranteId: ID, pinEntrante: '1234', ...body }),
  ).length;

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

  it('asks for a 4-digit PIN of whoever receives the cash (D-CASH-05)', () => {
    expect(errorsFor({ efectivoContado: 0, pinEntrante: '123' })).toBeGreaterThan(0);
    expect(errorsFor({ efectivoContado: 0, pinEntrante: '12345' })).toBeGreaterThan(0);
    expect(errorsFor({ efectivoContado: 0, pinEntrante: undefined })).toBeGreaterThan(0);
  });

  it('counts alone without someone receiving it nor a PIN (BR-CASH-041)', () => {
    const alone = (body: object) =>
      validateSync(
        plainToInstance(RegisterCashCountDto, { sinRelevo: true, efectivoContado: 0, ...body }),
      ).length;
    expect(alone({})).toBe(0);
    expect(alone({ motivoSinRelevo: 'Faltante del vuelto' })).toBe(0);
    expect(alone({ motivoSinRelevo: 'x'.repeat(201) })).toBeGreaterThan(0);
    expect(alone({ sinRelevo: 'si' })).toBeGreaterThan(0);
    expect(errorsFor({ efectivoContado: 0, usuarioEntranteId: undefined })).toBeGreaterThan(0);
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

describe('businessDay (D-CASH-21)', () => {
  it('uses Argentina time and the business start hour', () => {
    // 2026-12-15 03:00 in Argentina = 06:00 UTC.
    const at = new Date('2026-12-15T06:00:00Z');
    expect(businessDay(at, 0)).toBe('2026-12-15');
    expect(businessDay(at, 6)).toBe('2026-12-14');
    expect(businessDay(new Date('2026-12-15T09:00:00Z'), 6)).toBe('2026-12-15');
  });
});
