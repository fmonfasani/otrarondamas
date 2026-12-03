import { BadRequestException } from '@nestjs/common';
import { cleanPermissions, codeFor } from './business-roles-design.service';

describe('designing a Business role (OR-B4-060 C3b)', () => {
  it('accepts only catalogue permissions, never platform ones, without repeats', () => {
    expect(cleanPermissions(['SALES_VIEW', 'SALES_VIEW', 'CASH_OPEN'])).toEqual([
      'SALES_VIEW',
      'CASH_OPEN',
    ]);
    expect(() => cleanPermissions(['SALES_VIEW', 'HACER_TODO'])).toThrow(BadRequestException);
    expect(() => cleanPermissions(['PLATFORM_BUSINESSES_MANAGE'])).toThrow(BadRequestException);
  });

  it('makes a stable code from the name', () => {
    expect(codeFor('Cajero sábado')).toBe('CAJERO_SABADO');
    expect(codeFor('  Depósito / turno noche ')).toBe('DEPOSITO_TURNO_NOCHE');
    expect(codeFor('!!!')).toBe('ROL');
  });
});
