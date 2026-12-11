import { gtinCheckDigit, gtinProblem, normalizeGtin } from './gtin';

describe('GTIN (F1, D5)', () => {
  it('accepts valid EAN-13, EAN-8, UPC-A and GTIN-14 codes', () => {
    expect(normalizeGtin('7790895000997')).toBe('7790895000997');
    expect(normalizeGtin('4006381333931')).toBe('4006381333931');
    expect(normalizeGtin('96385074')).toBe('96385074');
    expect(normalizeGtin('036000291452')).toBe('036000291452');
    expect(normalizeGtin('10012345678902')).toBe('10012345678902');
  });

  it('ignores spaces and dashes people type', () => {
    expect(normalizeGtin('779 0895 00099-7')).toBe('7790895000997');
  });

  it('rejects a wrong check digit, letters and other lengths', () => {
    expect(normalizeGtin('7790895000998')).toBeNull();
    expect(normalizeGtin('77908950009A7')).toBeNull();
    expect(normalizeGtin('12345')).toBeNull();
  });

  it('computes the check digit', () => {
    expect(gtinCheckDigit('779089500099')).toBe(7);
    expect(gtinCheckDigit('400638133393')).toBe(1);
  });

  it('explains what is wrong', () => {
    expect(gtinProblem('7790895000997')).toBeNull();
    expect(gtinProblem('abc')).toContain('solo números');
    expect(gtinProblem('123')).toContain('8, 12, 13 o 14');
    expect(gtinProblem('7790895000998')).toContain('no es válido');
  });
});
