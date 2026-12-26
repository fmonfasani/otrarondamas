import { describe, expect, it } from 'vitest';
import { publishMessage } from '../app/utils/catalog';

// Owner 2026-12-25: nothing is published without a photo; publishing many at once says how many
// were left out for that.
describe('Publishing many products: the ones without a photo stay out', () => {
  it('says how many were not published for lack of a photo', () => {
    expect(publishMessage(0, true, 0, 1)).toBe('1 producto no se publicó porque no tiene foto.');
    expect(publishMessage(4, true, 0, 2)).toBe('Listo: 4 productos en la tienda. 2 productos no se publicaron porque no tienen foto.');
  });

  it('adds it after the suspended ones, and says nothing when every one had a photo', () => {
    expect(publishMessage(1, true, 1, 1)).toBe(
      'Listo: 1 producto en la tienda. 1 producto no se publicó porque Wapsell lo suspendió. 1 producto no se publicó porque no tiene foto.',
    );
    expect(publishMessage(3, true)).toBe('Listo: 3 productos en la tienda.');
  });
});
