import { describe, expect, it } from 'vitest';
import { ratingsHeadline, starsFrom, starsText } from '~/utils/ratings';

describe('P04-V05 ratings', () => {
  it('reads 1–5 stars only', () => {
    expect(starsFrom('4')).toBe(4);
    for (const bad of ['0', '6', '2.5', '', null, 'x']) expect(starsFrom(bad)).toBeNull();
  });
  it('says the average and how many, or nothing with none', () => {
    expect(ratingsHeadline({ promedio: 4.3, cantidad: 12 })).toBe('4,3 · 12 opiniones');
    expect(ratingsHeadline({ promedio: 5, cantidad: 1 })).toBe('5,0 · 1 opinión');
    expect(ratingsHeadline({ promedio: null, cantidad: 0 })).toBeNull();
  });
  it('draws the stars', () => expect(starsText(3)).toBe('★★★☆☆'));
});
