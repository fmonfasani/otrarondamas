import {
  galleryPage,
  galleryParams,
  type GalleryPhoto,
  type GalleryProduct,
} from './photo-gallery';
import { MAX_TAGS, PHOTOS_PAGE, retag, tagMatch, tagOf, tagsOf } from './product-photos';

const product = (nombre: string): GalleryProduct => ({
  nombre,
  codigo: nombre.toUpperCase(),
  publicado: true,
  activo: true,
});
const photo = (id: string, productoId: string, orden: number, etiquetas: string[] = [], day = 1) =>
  ({
    id,
    productoId,
    orden,
    etiquetas,
    textoAlternativo: null,
    createdAt: new Date(Date.UTC(2026, 11, day)),
    updatedAt: new Date(Date.UTC(2026, 11, day)),
  }) satisfies GalleryPhoto;

describe('photo tags (SSD-CAT-FOTO-001 BR-FOTO-011)', () => {
  it('keeps a tag in lowercase, with single spaces, from 1 to 30 letters', () => {
    expect(tagOf('  Promo   Verano ')).toBe('promo verano');
    expect(tagOf('')).toBeNull();
    expect(tagOf('   ')).toBeNull();
    expect(tagOf('x'.repeat(31))).toBeNull();
    expect(tagOf(3)).toBeNull();
  });

  it('takes up to 10 tags without repeats, and refuses the whole list if one is bad', () => {
    expect(tagsOf(['Frente', 'frente', 'Promo'])).toEqual(['frente', 'promo']);
    expect(tagsOf(['ok', ''])).toBeNull();
    expect(tagsOf(Array.from({ length: MAX_TAGS + 1 }, (_, i) => `t${i}`))).toBeNull();
  });

  it('adds and takes away tags in a batch, leaving a photo that would pass 10 as it was', () => {
    expect(retag(['a', 'b'], ['c', 'a'], ['b'])).toEqual(['a', 'c']);
    const full = Array.from({ length: MAX_TAGS }, (_, i) => `t${i}`);
    expect(retag(full, ['nueva'], [])).toBeNull();
    expect(retag(full, ['nueva'], ['t0'])).toHaveLength(MAX_TAGS);
  });

  it('filters by any of the tags chosen, and «sin-etiqueta» keeps the untagged ones', () => {
    expect(tagMatch(['a'], [])).toBe(true);
    expect(tagMatch(['a'], ['b', 'a'])).toBe(true);
    expect(tagMatch(['a'], ['b'])).toBe(false);
    expect(tagMatch([], ['sin-etiqueta'])).toBe(true);
    expect(tagMatch(['a'], ['sin-etiqueta'])).toBe(false);
  });
});

describe('Fotos screen (SSD-CAT-FOTO-001 PR-FOTO-01)', () => {
  const products = new Map([
    ['p1', product('agua')],
    ['p2', product('birra')],
    ['p3', product('cafe')],
  ]);

  it('reads the tags, the order and the page from the query, ignoring the rest', () => {
    expect(
      galleryParams({
        etiqueta: ['Promo', '', 'sin-etiqueta'],
        orden: 'recientes',
        pagina: '2',
      }),
    ).toEqual({ etiquetas: ['promo', 'sin-etiqueta'], orden: 'recientes', pagina: 2 });
    expect(galleryParams({ etiqueta: 'x', orden: 'raro' })).toEqual({
      etiquetas: ['x'],
      orden: 'producto',
      pagina: 1,
    });
  });

  it('follows the order of the products and then the photo place, marking the main one', () => {
    const page = galleryPage(
      [photo('b', 'p2', 1), photo('a', 'p2', 0), photo('c', 'p1', 0)],
      ['p2', 'p1'],
      products,
      { etiquetas: [], orden: 'producto', pagina: 1 },
    );
    expect(page.fotos.map((f) => [f.id, f.principal])).toEqual([
      ['a', true],
      ['b', false],
      ['c', true],
    ]);
    expect(page.fotos[0].producto).toEqual({ nombre: 'birra', codigo: 'BIRRA', publicado: true });
  });

  it('leaves out photos of products that do not match the filters', () => {
    const page = galleryPage([photo('a', 'p1', 0), photo('z', 'p3', 0)], ['p1'], products, {
      etiquetas: [],
      orden: 'producto',
      pagina: 1,
    });
    expect(page.fotos.map((f) => f.id)).toEqual(['a']);
  });

  it('orders by upload, newest first, when asked', () => {
    const page = galleryPage(
      [photo('old', 'p1', 0, [], 1), photo('new', 'p2', 0, [], 5)],
      ['p1', 'p2'],
      products,
      { etiquetas: [], orden: 'recientes', pagina: 1 },
    );
    expect(page.fotos.map((f) => f.id)).toEqual(['new', 'old']);
  });

  it('filters by tag but counts every tag of the matching photos', () => {
    const page = galleryPage(
      [
        photo('a', 'p1', 0, ['promo', 'frente']),
        photo('b', 'p2', 0, ['frente']),
        photo('c', 'p3', 0),
      ],
      ['p1', 'p2', 'p3'],
      products,
      { etiquetas: ['promo'], orden: 'producto', pagina: 1 },
    );
    expect(page.fotos.map((f) => f.id)).toEqual(['a']);
    expect(page.total).toBe(1);
    expect(page.etiqueta).toEqual([
      { valor: 'frente', etiqueta: 'frente', cantidad: 2 },
      { valor: 'promo', etiqueta: 'promo', cantidad: 1 },
      { valor: 'sin-etiqueta', etiqueta: 'Sin etiqueta', cantidad: 1 },
    ]);
  });

  it('pages by 48 and keeps the page inside the range', () => {
    const many = Array.from({ length: PHOTOS_PAGE + 2 }, (_, i) =>
      photo(`f${String(i).padStart(3, '0')}`, 'p1', i),
    );
    const last = galleryPage(many, ['p1'], products, {
      etiquetas: [],
      orden: 'producto',
      pagina: 9,
    });
    expect(last).toMatchObject({
      total: PHOTOS_PAGE + 2,
      pagina: 2,
      paginas: 2,
      porPagina: PHOTOS_PAGE,
    });
    expect(last.fotos).toHaveLength(2);
  });

  it('shows no options and an empty page when there are no photos', () => {
    expect(
      galleryPage([], [], products, { etiquetas: [], orden: 'producto', pagina: 1 }),
    ).toMatchObject({ fotos: [], total: 0, pagina: 1, paginas: 1, etiqueta: [] });
  });
});
