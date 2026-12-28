import { describe, expect, it } from 'vitest';
import { listIsOld, overCheapest } from '~/utils/inventory';

describe('PROC-V09 — comparar proveedores', () => {
  it('says how much more a supplier costs than the cheapest, per base unit', () => {
    expect(overCheapest(110, 100)).toBe(10);
    expect(overCheapest(125.5, 100)).toBe(26);
  });

  it('says nothing for the cheapest, a supplier without cost, or no cheapest', () => {
    expect(overCheapest(100, 100)).toBeNull();
    expect(overCheapest(null, 100)).toBeNull();
    expect(overCheapest(110, null)).toBeNull();
  });

  it('marks a list as old with the panel rule already in use (90 days)', () => {
    const now = new Date('2026-12-28T12:00:00Z');
    expect(listIsOld('2026-10-01T00:00:00.000Z', now)).toBe(false);
    expect(listIsOld('2026-09-01T00:00:00.000Z', now)).toBe(true);
  });
});
