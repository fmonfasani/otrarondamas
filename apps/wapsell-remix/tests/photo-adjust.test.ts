import { describe, expect, it } from 'vitest';
import { NEUTRAL, WARMTH_STEPS, adjustFilter, adjustStyle, isNeutral, sameLevels, signed, warmthFilterId, warmthMatrix } from '../app/utils/photo-adjust';

// SSD-CAT-FOTO-001 §24.3 — the adjustment is applied when the photo is shown; the file stays.
describe('photo adjustment on screen', () => {
  it('turns the levels into a CSS filter, and nothing when there is nothing to change', () => {
    expect(adjustFilter({ brillo: 10, contraste: -5, saturacion: 20, calidez: 0, fondoSugerido: null })).toBe(
      'brightness(1.10) contrast(0.95) saturate(1.20)',
    );
    expect(adjustFilter(NEUTRAL)).toBeNull();
    expect(adjustFilter(null)).toBeNull();
    expect(adjustStyle(undefined)).toBeUndefined();
  });

  it('warms or cools with a color matrix, in steps of 2', () => {
    expect(adjustFilter({ ...NEUTRAL, calidez: 7 })).toBe(`url(#${warmthFilterId(8)})`);
    expect(adjustFilter({ ...NEUTRAL, calidez: -20 })).toBe('url(#wps-calidez-m20)');
    expect(adjustFilter({ ...NEUTRAL, calidez: 1 })).toBe('url(#wps-calidez-p2)');
    expect(WARMTH_STEPS).toHaveLength(21);
    // Warmer: more red, less blue; cooler: the other way.
    expect(warmthMatrix(20)).toBe('1.12 0 0 0 0 0 1.03 0 0 0 0 0 0.88 0 0 0 0 0 1 0');
    expect(warmthMatrix(-20)).toBe('0.88 0 0 0 0 0 0.97 0 0 0 0 0 1.12 0 0 0 0 0 1 0');
  });

  it('compares levels and writes them signed', () => {
    expect(isNeutral({ ...NEUTRAL, fondoSugerido: '#ffffff' })).toBe(true);
    expect(sameLevels({ ...NEUTRAL, brillo: 3 }, { ...NEUTRAL, brillo: 3, fondoSugerido: '#fafafa' })).toBe(true);
    expect(sameLevels({ ...NEUTRAL, brillo: 3 }, NEUTRAL)).toBe(false);
    expect([signed(12), signed(-5), signed(0)]).toEqual(['+12', '-5', '0']);
  });
});
