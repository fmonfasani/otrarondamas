import { BadRequestException, ConflictException } from '@nestjs/common';
import { canMove, validateAnswer } from './pedidos-wapsell.service';

describe('«Pedidos a Wapsell» states (OR-B4-060 C3)', () => {
  it('moves forward only, and a closed request is final', () => {
    expect(canMove('ABIERTO', 'EN_CURSO')).toBe(true);
    expect(canMove('ABIERTO', 'RESUELTO')).toBe(true);
    expect(canMove('EN_CURSO', 'RECHAZADO')).toBe(true);
    expect(canMove('EN_CURSO', 'ABIERTO')).toBe(false);
    expect(canMove('RESUELTO', 'EN_CURSO')).toBe(false);
    expect(canMove('RECHAZADO', 'RESUELTO')).toBe(false);
    expect(canMove('INVENTADO', 'RESUELTO')).toBe(false);
  });

  it('closing needs an answer for the Business', () => {
    expect(() => validateAnswer('ABIERTO', 'RESUELTO', undefined)).toThrow(BadRequestException);
    expect(() => validateAnswer('ABIERTO', 'RECHAZADO', '   ')).toThrow(BadRequestException);
    expect(() => validateAnswer('ABIERTO', 'RESUELTO', 'Listo')).not.toThrow();
    expect(() => validateAnswer('ABIERTO', 'EN_CURSO', undefined)).not.toThrow();
  });

  it('a closed request cannot be answered again', () => {
    expect(() => validateAnswer('RESUELTO', 'RECHAZADO', 'otra')).toThrow(ConflictException);
  });
});
