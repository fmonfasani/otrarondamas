import { brandOf, panelBrand, publicBrand, storeBrand, storedBrand } from './marca';
import { INTENSITY_DEFAULT, productStyleOf } from './publicacion';

/** A store that never chose a style looks as it did before OR-B4-072. */
const BEFORE = {
  foto: 'LLENA',
  fondo: 'LISO',
  color: null,
  intensidad: INTENSITY_DEFAULT,
  luz: 'NINGUNA',
  sombra: 'NINGUNA',
  efecto3d: 'NINGUNO',
  atributos: 'NO',
  descripcion: 'SIMPLE',
};

describe('the style of the publications (OR-B4-072)', () => {
  it('without a style, or with values it does not know, the store stays as it was', () => {
    expect(productStyleOf(undefined)).toEqual(BEFORE);
    expect(productStyleOf('x')).toEqual(BEFORE);
    expect(
      productStyleOf({ foto: 'url(x)', color: 'red;}body{}', intensidad: '80', luz: 3 }),
    ).toEqual(BEFORE);
  });

  it('keeps the intensity between 0 and 100', () => {
    expect(productStyleOf({ intensidad: 900 }).intensidad).toBe(100);
    expect(productStyleOf({ intensidad: -3 }).intensidad).toBe(0);
    expect(productStyleOf({ intensidad: 33.4 }).intensidad).toBe(33);
    expect(productStyleOf({ intensidad: NaN }).intensidad).toBe(INTENSITY_DEFAULT);
  });

  it('goes to the store with the palette of its color, and is stored without it', () => {
    const brand = brandOf({ marca: { publicacion: { foto: 'MARCO', color: '#BE185D' } } });
    expect(storedBrand(brand).publicacion).toEqual({ ...BEFORE, foto: 'MARCO', color: '#be185d' });
    expect(storeBrand(brand).publicacion.colores?.primario).toBe('#be185d');
    expect(panelBrand(brand).publicacion).toEqual(storeBrand(brand).publicacion);
    expect(storeBrand(brandOf(null)).publicacion.colores).toBeNull();
    // Chats, carts and the explorer do not need it.
    expect(publicBrand(brand)).not.toHaveProperty('publicacion');
  });
});
