import {
  brandOf,
  contrast,
  customPalette,
  initialsOf,
  logoText,
  PALETTES,
  paletteOf,
  panelBrand,
  publicBrand,
  storedBrand,
} from './marca';
import { productStyleOf } from './publicacion';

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

  it('any color the Owner mixes ends up readable, and a readable one is left alone', () => {
    const colors = ['#ffff00', '#00ff00', '#ffffff', '#87ceeb', '#ff69b4', '#000000', '#808080'];
    for (const hex of colors) {
      const p = customPalette(hex);
      const readable = p && [p.sobrePrimario, p.suave].every((c) => contrast(p.primario, c) >= 4.5);
      expect({ hex, readable }).toEqual({ hex, readable: true });
    }
    expect(customPalette('#1D4ED8')).toMatchObject({ id: '#1d4ed8', primario: '#1d4ed8' });
    expect(customPalette('#FFD700')).toMatchObject({ primario: '#857000', suave: '#fffae0' });
    expect(customPalette('red;}')).toBeNull();
    expect(brandOf({ marca: { paleta: '#1d4ed8' } }).paleta.nombre).toBe('Tu color');
  });

  it('a logo can have its own color, and the store gets the colors to paint it', () => {
    const logo = { tipo: 'GENERADO', texto: 'KS', forma: 'ESCUDO', relleno: 'SUAVE' };
    const own = publicBrand(brandOf({ marca: { logo: { ...logo, color: 'azul' } } })).logo;
    expect(own).toMatchObject({ forma: 'ESCUDO', relleno: 'SUAVE', colores: { id: 'azul' } });
    const store = publicBrand(brandOf({ marca: { logo: { ...logo, color: 'x' } } })).logo;
    expect(store).toMatchObject({ color: null, colores: null });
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
      publicacion: productStyleOf(undefined),
    });
  });

  it('an unknown palette falls back to the default', () => {
    expect(brandOf({ marca: { paleta: 'fucsia-neon' } }).paleta.id).toBe('naranja');
  });

  it('a generated logo keeps up to 3 letters, upper case, and a known shape', () => {
    const brand = brandOf({
      marca: { logo: { tipo: 'GENERADO', texto: 'la esquina', forma: 'NUBE' } },
    });
    expect(brand.logo).toEqual({
      tipo: 'GENERADO',
      texto: 'LAE',
      forma: 'CIRCULO',
      relleno: 'PLENO',
      letra: 'MODERNA',
      color: null,
    });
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
