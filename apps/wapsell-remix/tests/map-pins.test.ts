import { describe, expect, it } from 'vitest';
import { PIN_ICONS, editLabel, pinClass } from '~/utils/map-pins';

describe('map pins', () => {
  it('draws the store and the address differently', () => {
    expect(PIN_ICONS.tienda).not.toBe(PIN_ICONS.destino);
    expect(pinClass('', 'tienda')).toBe('wmap-pin is-tienda');
    expect(pinClass('is-edit', 'destino')).toBe('wmap-pin is-edit is-destino');
    expect(pinClass('')).toBe('wmap-pin');
  });

  it('tells the customer the draggable pin is their address, not a store', () => {
    expect(editLabel('destino')).toBe('Tu dirección (arrastrala)');
    expect(editLabel('tienda')).toBe('Tu negocio (arrastralo)');
  });
});
