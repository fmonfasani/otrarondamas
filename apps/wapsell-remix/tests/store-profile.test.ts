import { describe, expect, it } from 'vitest';
import { profileTabHref, profileTabOf } from '~/components/tiendas/StoreProfile';

const tabOf = (path: string) => profileTabOf(new URL(`http://x${path}`));

describe('P02-05 solapas del perfil de tienda', () => {
  it('sin nada abre el catálogo; con oferta=1, Ofertas', () => {
    expect(tabOf('/tienda/a')).toBe('catalogo');
    expect(tabOf('/tienda/a?oferta=1&q=yerba')).toBe('ofertas');
  });
  it('Info y Opiniones van por ?seccion=; lo desconocido cae en Catálogo', () => {
    expect(tabOf('/tienda/a?seccion=info')).toBe('info');
    expect(tabOf('/tienda/a?seccion=opiniones')).toBe('opiniones');
    expect(tabOf('/tienda/a?seccion=<script>')).toBe('catalogo');
  });
  it('los links de cada solapa', () => {
    expect(profileTabHref('/tienda/a', 'catalogo')).toBe('/tienda/a');
    expect(profileTabHref('/tienda/a', 'ofertas')).toBe('/tienda/a?oferta=1');
    expect(profileTabHref('/tienda/a', 'info')).toBe('/tienda/a?seccion=info');
  });
});
