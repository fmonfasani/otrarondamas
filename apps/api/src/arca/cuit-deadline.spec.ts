import { cuitDaysLeft, isCuitLimited, shouldWarnCuit } from './cuit-deadline';

const DAY = 24 * 60 * 60 * 1000;
const created = new Date('2026-12-01T12:00:00Z');
const at = (days: number) => new Date(created.getTime() + days * DAY);
const business = (cuitEstado: string | null, cuitExento = false) => ({
  createdAt: created,
  cuitEstado,
  cuitExento,
});

describe('CUIT deadline (OR-B4-058)', () => {
  it('limits a Business 90 days after it was created unless its CUIT is validated', () => {
    expect(isCuitLimited(business(null), at(89))).toBe(false);
    expect(isCuitLimited(business(null), at(90))).toBe(true);
    expect(isCuitLimited(business('PENDIENTE'), at(120))).toBe(true);
    expect(isCuitLimited(business('RECHAZADO'), at(120))).toBe(true);
    expect(isCuitLimited(business('VALIDADO'), at(400))).toBe(false);
  });

  it('never limits an exempt Business (rule 6)', () => {
    expect(isCuitLimited(business(null, true), at(400))).toBe(false);
    expect(cuitDaysLeft(business(null, true), at(1))).toBeNull();
  });

  it('warns from day 60 and counts the days left', () => {
    expect(shouldWarnCuit(business(null), at(59))).toBe(false);
    expect(shouldWarnCuit(business(null), at(60))).toBe(true);
    expect(cuitDaysLeft(business(null), at(60))).toBe(30);
    expect(cuitDaysLeft(business(null), at(89.5))).toBe(1);
    expect(cuitDaysLeft(business(null), at(100))).toBe(0);
  });
});
