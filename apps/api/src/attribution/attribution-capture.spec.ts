import { isCode, linkCounts, normalizeCode } from './attribution-capture';

const DAY = 86_400_000;
const now = new Date('2027-01-10T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);

describe('SSD-ATR-001 — reglas de la captura', () => {
  it('normalizes the code as it is stored', () => {
    expect(normalizeCode('  juana10 ')).toBe('JUANA10');
    expect(normalizeCode('   ')).toBe('');
    expect(normalizeCode(undefined)).toBe('');
  });

  it('accepts 3 to 20 letters or digits', () => {
    expect(['ABC', 'JUANA10', 'A'.repeat(20)].every(isCode)).toBe(true);
    expect(['AB', 'A'.repeat(21), 'JUANA-10', 'ÑANDU', ''].some(isCode)).toBe(false);
  });

  it('a link counts for 7 days (D-RED-06)', () => {
    expect(linkCounts(ago(0), now)).toBe(true);
    expect(linkCounts(ago(7 * DAY), now)).toBe(true);
    expect(linkCounts(ago(7 * DAY + 1), now)).toBe(false);
    expect(linkCounts(undefined, now)).toBe(false);
  });

  it('a buyer’s clock may be a little ahead, never a day', () => {
    expect(linkCounts(ago(-60_000), now)).toBe(true);
    expect(linkCounts(ago(-DAY), now)).toBe(false);
  });
});
