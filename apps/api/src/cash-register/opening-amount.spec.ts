import { BadRequestException } from '@nestjs/common';
import { openingReason } from './opening-amount';

describe('openingReason (BR-CASH-043 / D-CASH-25)', () => {
  it('asks for nothing on the first opening or when the amount matches the last closing', () => {
    expect(openingReason(null, 1500, undefined)).toBeNull();
    expect(openingReason(1500, 1500, undefined)).toBeNull();
    expect(openingReason(0.1 + 0.2, 0.3, undefined)).toBeNull();
    expect(openingReason(1500, 1500, 'Sobra')).toBeNull();
  });

  it('asks for a reason of at least 3 characters when the amount changes', () => {
    expect(() => openingReason(1500, 1000, undefined)).toThrow(BadRequestException);
    expect(() => openingReason(1500, 1000, '  ab ')).toThrow(/motivo es obligatorio/);
    const reason = openingReason(1500, 1000, '  Retiré 500 para el banco ');
    expect(reason).toBe('Retiré 500 para el banco');
    expect(openingReason(0, 200, 'Cambio del día')).toBe('Cambio del día');
  });
});
