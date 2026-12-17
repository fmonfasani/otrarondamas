import { BadRequestException } from '@nestjs/common';
import { businessDayRange } from './shift-filters';
import { businessDay } from './cash-register.service';

describe('businessDayRange', () => {
  it('is null without dates', () => {
    expect(businessDayRange(undefined, undefined, 0)).toBeNull();
    expect(businessDayRange('', '', 6)).toBeNull();
  });

  it('covers whole business days, Argentina time', () => {
    expect(businessDayRange('2026-12-01', '2026-12-17', 0)).toEqual({
      gte: new Date('2026-12-01T03:00:00Z'),
      lt: new Date('2026-12-18T03:00:00Z'),
    });
  });

  it('moves with the start hour, like businessDay()', () => {
    const range = businessDayRange('2026-12-17', '2026-12-17', 6);
    expect(range).toEqual({
      gte: new Date('2026-12-17T09:00:00Z'),
      lt: new Date('2026-12-18T09:00:00Z'),
    });
    const lt = range?.lt ?? new Date(0);
    expect(businessDay(range?.gte ?? new Date(0), 6)).toBe('2026-12-17');
    expect(businessDay(new Date(lt.getTime() - 1), 6)).toBe('2026-12-17');
    expect(businessDay(lt, 6)).toBe('2026-12-18');
  });

  it('takes one end alone', () => {
    expect(businessDayRange('2026-12-17', undefined, 0)).toEqual({
      gte: new Date('2026-12-17T03:00:00Z'),
    });
    expect(businessDayRange(undefined, '2026-12-17', 0)).toEqual({
      lt: new Date('2026-12-18T03:00:00Z'),
    });
  });

  it('refuses bad dates and a reversed range', () => {
    expect(() => businessDayRange('17/12/2026', undefined, 0)).toThrow(BadRequestException);
    expect(() => businessDayRange('2026-02-30', undefined, 0)).toThrow(BadRequestException);
    expect(() => businessDayRange(undefined, '2026-13-01', 0)).toThrow(BadRequestException);
    expect(() => businessDayRange('2026-12-18', '2026-12-17', 0)).toThrow(BadRequestException);
  });
});
