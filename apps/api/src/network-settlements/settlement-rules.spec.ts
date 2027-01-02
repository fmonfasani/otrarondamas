import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma } from '@prisma/client';
import {
  assertNoBankData,
  assertPastDay,
  closingDay,
  dayOf,
  lastDay,
  monthName,
  nextMonth,
  shareOf,
  takenBack,
} from './settlement-rules';

const d = (n: string | number) => new Prisma.Decimal(n);

describe('SSD-STL-001 — reglas de la cuenta con un creador', () => {
  it('§34: never imports payments nor the cash register (BR-STL-001)', () => {
    const dir = join(process.cwd(), 'src', 'network-settlements');
    const files = readdirSync(dir).filter((f) => !f.endsWith('.spec.ts'));
    expect(files.length).toBeGreaterThan(5);
    const imports = files.flatMap((f) =>
      [...readFileSync(join(dir, f), 'utf8').matchAll(/from '([^']+)'/g)].map(([, from]) => from),
    );
    expect(imports.filter((i) => /payments|pagos|cash-register|caja|mercadopago/.test(i))).toEqual(
      [],
    );
  });

  it('BR-STL-004: the part of a sale, to the cent', () => {
    expect(shareOf(d(100000), d(10)).toFixed(2)).toBe('10000.00');
    expect(shareOf(d('33.33'), d('12.5')).toFixed(2)).toBe('4.17');
    expect(shareOf(d(100), d(0)).toFixed(2)).toBe('0.00');
  });

  it('a sale returned little by little takes off exactly what it had added', () => {
    const percent = d('7.5');
    const left = ['99.99', '66.66', '33.33', '0'].map(d);
    const back = left.slice(1).map((after, i) => takenBack(left[i], after, percent));
    const sum = back.reduce((a, b) => a.plus(b), shareOf(left[0], percent));
    expect(sum.toFixed(2)).toBe('0.00');
    for (const b of back) expect(b.lte(0)).toBe(true);
  });

  it('the day is the one in Argentina, and a month closes an hour after it ends', () => {
    expect(dayOf(new Date('2027-02-01T02:59:00Z'))).toBe('2027-01-31');
    expect(dayOf(new Date('2027-02-01T03:00:00Z'))).toBe('2027-02-01');
    expect(closingDay(new Date('2027-02-01T03:59:00Z'))).toBe('2027-01-31');
    expect(closingDay(new Date('2027-02-01T04:00:00Z'))).toBe('2027-02-01');
    expect(nextMonth({ anio: 2026, mes: 12 })).toEqual({ anio: 2027, mes: 1 });
    expect(lastDay({ anio: 2028, mes: 2 })).toBe('2028-02-29');
    expect(monthName({ anio: 2027, mes: 1 })).toBe('enero de 2027');
  });

  it('BR-STL-009: no CBU, CVU or card, however it is written', () => {
    const refused = [
      '0170099220000067797370',
      'CBU 0170 0992 2000 0067 7973 70',
      '4509-9535-6623-3704',
      'tarjeta 4509.9535.6623.3704',
    ];
    for (const text of refused) expect(() => assertNoBankData('ok', text)).toThrow(/CBU/);
    const fine = [undefined, 'Transferencia del viernes', 'CUIT 20-40987654-3', '0001-00001234'];
    expect(() => assertNoBankData(...fine)).not.toThrow();
  });

  it('a payment is on a day that exists and already came', () => {
    expect(() => assertPastDay('2027-01-02', '2027-01-02')).not.toThrow();
    expect(() => assertPastDay('2027-01-03', '2027-01-02')).toThrow(/futura/);
    expect(() => assertPastDay('2026-02-31', '2027-01-02')).toThrow(/no existe/);
  });
});
