import {
  brandOf,
  initialsOf,
  logoText,
  PALETTES,
  paletteOf,
  panelBrand,
  publicBrand,
  storedBrand,
} from './marca';

/** WCAG relative luminance and contrast ratio. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('Tu marca', () => {
  it('every palette keeps text readable on its main color and on white (WCAG AA)', () => {
    for (const p of PALETTES) {
      expect({ id: p.id, ratio: contrast(p.primario, p.sobrePrimario) >= 4.5 }).toEqual({
        id: p.id,
        ratio: true,
      });
      expect({ id: p.id, ratio: contrast(p.primario, '#ffffff') >= 4.5 }).toEqual({
        id: p.id,
        ratio: true,
      });
    }
  });

  it('palette ids are unique', () => {
    expect(new Set(PALETTES.map((p) => p.id)).size).toBe(PALETTES.length);
  });

  it('a Business without a brand gets the default palette, no logo and documents with logo and contact', () => {
    expect(brandOf(null)).toEqual({
      paleta: paletteOf('naranja'),
      logo: null,
      portada: null,
      documentos: { logoEnComprobantes: true, contactoEnComprobantes: true, pie: '' },
    });
  });

  it('an unknown palette falls back to the default', () => {
    expect(brandOf({ marca: { paleta: 'fucsia-neon' } }).paleta.id).toBe('naranja');
  });

  it('a generated logo keeps up to 3 letters, upper case, and a known shape', () => {
    const brand = brandOf({
      marca: { logo: { tipo: 'GENERADO', texto: 'la esquina', forma: 'ROMBO' } },
    });
    expect(brand.logo).toEqual({ tipo: 'GENERADO', texto: 'LAE', forma: 'CIRCULO' });
  });

  it('logo text drops symbols and markup', () => {
    expect(logoText('<b>')).toBe('B');
    expect(logoText('  ')).toBeNull();
    expect(logoText('ñu')).toBe('ÑU');
  });

  it('suggests initials from the name', () => {
    expect(initialsOf('Almacén La Esquina')).toBe('AL');
    expect(initialsOf('Kiosco')).toBe('KI');
  });

  it('the public brand never carries the storage key of an uploaded logo', () => {
    const brand = brandOf({
      marca: {
        logo: { tipo: 'IMAGEN', storageKey: 'empresa/x.png', mimeType: 'image/png', version: 'v1' },
      },
    });
    expect(publicBrand(brand).logo).toEqual({ tipo: 'IMAGEN', version: 'v1' });
    expect(JSON.stringify(publicBrand(brand))).not.toContain('storageKey');
  });

  it('the cover is for the team: kept with the brand, never in what the store shows', () => {
    const portada = { storageKey: 'marca/x/y.png', mimeType: 'image/png', version: 'y' };
    const brand = brandOf({ marca: { portada } });
    expect(storedBrand(brand).portada).toEqual(portada);
    expect(panelBrand(brand).portada).toEqual({ version: 'y' });
    expect(publicBrand(brand)).not.toHaveProperty('portada');
    expect(brandOf({ marca: { portada: { version: 'y' } } }).portada).toBeNull();
  });

  it('stores the palette by id', () => {
    expect(storedBrand(brandOf({ marca: { paleta: 'azul' } })).paleta).toBe('azul');
  });

  it('the footer is cut at 200 characters', () => {
    expect(
      brandOf({ marca: { documentos: { pie: 'x'.repeat(500) } } }).documentos.pie,
    ).toHaveLength(200);
  });
});
