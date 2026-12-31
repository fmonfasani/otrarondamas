import {
  ADJUST_INSTRUCTIONS,
  ADJUST_SCHEMA,
  adjustOf,
  isNeutral,
  lightColor,
  suggestedAdjust,
} from './photo-adjust';
import { photoAdjustOf } from './product-photos';

// SSD-CAT-FOTO-001 §24.3 — the adjustment: numbers inside fixed ranges, never pixels.
const valid = { brillo: 12, contraste: -5, saturacion: 0, calidez: 8, fondoSugerido: '#f5efe6' };

describe('photo adjustment (BR-FOTO-009)', () => {
  it('takes what a person sends only when every level is an integer inside its range', () => {
    expect(adjustOf(valid)).toEqual(valid);
    expect(adjustOf({ ...valid, fondoSugerido: undefined })).toEqual({
      ...valid,
      fondoSugerido: null,
    });
    expect(adjustOf({ ...valid, brillo: 31 })).toBeNull();
    expect(adjustOf({ ...valid, calidez: -21 })).toBeNull();
    expect(adjustOf({ ...valid, contraste: 1.5 })).toBeNull();
    expect(adjustOf({ ...valid, saturacion: '10' })).toBeNull();
    expect(adjustOf({ brillo: 1 })).toBeNull();
    expect(adjustOf({ ...valid, fondoSugerido: '#222222' })).toBeNull();
    expect(adjustOf([1, 2])).toBeNull();
    expect(adjustOf(null)).toBeNull();
  });

  it('brings what the AI answers inside the ranges and drops a dark backdrop', () => {
    expect(
      suggestedAdjust({
        brillo: 80,
        contraste: -4.6,
        saturacion: -100,
        calidez: 3,
        fondoSugerido: '#101010',
        explicacion: '  Estaba   oscura.  ',
      }),
    ).toEqual({
      ajuste: { brillo: 30, contraste: -5, saturacion: -30, calidez: 3, fondoSugerido: null },
      explicacion: 'Estaba oscura.',
    });
    expect(suggestedAdjust({ brillo: 1, contraste: 0, saturacion: 0 })).toBeNull();
    expect(suggestedAdjust('nada')).toBeNull();
    const plain = suggestedAdjust({ brillo: 0, contraste: 0, saturacion: 0, calidez: 0 });
    expect(plain?.explicacion).toBe('Este es el ajuste que sugiere la IA.');
    expect(plain && isNeutral(plain.ajuste)).toBe(true);
  });

  it('keeps only light backdrops', () => {
    expect(lightColor('#FFFFFF')).toBe('#ffffff');
    expect(lightColor('#e8f0ff')).toBe('#e8f0ff');
    expect(lightColor('#3366cc')).toBeNull();
    expect(lightColor('white')).toBeNull();
  });

  it('reads a stored adjustment again on the way out', () => {
    expect(photoAdjustOf({ ajuste: valid })).toEqual(valid);
    expect(photoAdjustOf({ ajuste: { ...valid, brillo: 99 } })).toBeNull();
    expect(photoAdjustOf({ ajuste: null })).toBeNull();
  });

  it('asks the AI only about the photo (BR-FOTO-014)', () => {
    expect(ADJUST_SCHEMA.required).toEqual([
      'brillo',
      'contraste',
      'saturacion',
      'calidez',
      'fondoSugerido',
      'explicacion',
    ]);
    // No placeholders for the Business, the product or a price.
    expect(ADJUST_INSTRUCTIONS).not.toMatch(/\$\{|negocio|precio/i);
  });
});
