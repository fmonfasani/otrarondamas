import { cuitMatchesIdentification, formatCuit, isValidCuit, normalizeCuit } from './cuit';

describe('CUIT (OR-B4-058)', () => {
  it('accepts a CUIT with a right check digit and rejects a wrong one', () => {
    expect(isValidCuit('20275708993')).toBe(true);
    expect(isValidCuit('30500010912')).toBe(true);
    expect(isValidCuit('20201797064')).toBe(true);
    expect(isValidCuit('20275708994')).toBe(false);
    expect(isValidCuit('2027570899')).toBe(false);
  });

  it('reads it with dashes, dots or spaces and writes it with dashes', () => {
    expect(normalizeCuit('20-27570899-3')).toBe('20275708993');
    expect(normalizeCuit(' 20.27570899.3 ')).toBe('20275708993');
    expect(normalizeCuit('20-2757089-3')).toBeNull();
    expect(formatCuit('20275708993')).toBe('20-27570899-3');
  });

  it('matches a Mercado Pago account by the same CUIT or by the DNI inside it', () => {
    expect(cuitMatchesIdentification('20275708993', { type: 'CUIT', number: '20275708993' })).toBe(
      true,
    );
    expect(cuitMatchesIdentification('20275708993', { type: 'DNI', number: '27570899' })).toBe(
      true,
    );
    expect(cuitMatchesIdentification('20075708993', { type: 'DNI', number: '7570899' })).toBe(true);
    expect(cuitMatchesIdentification('20275708993', { type: 'DNI', number: '27570898' })).toBe(
      false,
    );
    expect(cuitMatchesIdentification('20275708993', { type: 'CUIT', number: '30500010912' })).toBe(
      false,
    );
    expect(cuitMatchesIdentification('20275708993', null)).toBe(false);
  });
});
