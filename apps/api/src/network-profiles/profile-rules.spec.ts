import { ageAt, canChangeAlias, isValidAlias, normalizeAlias } from './profile-rules';

describe('SSD-PRF-001 profile rules', () => {
  it('normalizes and validates the alias (BR-PRF-002)', () => {
    expect(normalizeAlias('  @Juana.Cocina ')).toBe('juana.cocina');
    for (const ok of ['ana', 'juana.cocina', 'a_b.c', 'x'.repeat(30)]) {
      expect(isValidAlias(ok)).toBe(true);
    }
    for (const bad of ['ab', 'x'.repeat(31), '.ana', 'ana.', 'a..na', 'ana-x', 'añá', 'Ana']) {
      expect(isValidAlias(bad)).toBe(false);
    }
  });

  it('counts completed years (BR-PRF-004)', () => {
    const birth = new Date('2008-12-18T00:00:00Z');
    expect(ageAt(birth, new Date('2026-12-17T12:00:00Z'))).toBe(17);
    expect(ageAt(birth, new Date('2026-12-18T00:00:00Z'))).toBe(18);
  });

  it('lets the alias change once every 30 days (BR-PRF-003)', () => {
    const now = new Date('2026-12-17T00:00:00Z');
    expect(canChangeAlias(null, now)).toBe(true);
    expect(canChangeAlias(new Date('2026-11-20T00:00:00Z'), now)).toBe(false);
    expect(canChangeAlias(new Date('2026-11-17T00:00:00Z'), now)).toBe(true);
  });
});
