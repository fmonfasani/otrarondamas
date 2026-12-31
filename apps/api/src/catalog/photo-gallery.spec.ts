import {
  galleryPage,
  galleryParams,
  type GalleryPhoto,
  type GalleryProduct,
} from './photo-gallery';
import {
  isCutoutPng,
  pngSize,
  MAX_TAGS,
  PHOTOS_PAGE,
  parseStorePhotoRef,
  photoVersionOf,
  retag,
  showsCutout,
  storePhotoRef,
  tagMatch,
  tagOf,
  tagsOf,
} from './product-photos';

const product = (nombre: string): GalleryProduct => ({
  nombre,
  codigo: nombre.toUpperCase(),
  publicado: true,
  activo: true,
});
const photo = (
  id: string,
  productoId: string,
  orden: number,
  etiquetas: string[] = [],
  day = 1,
  cutout: Date | null = null,
) =>
  ({
    id,
    productoId,
    orden,
    etiquetas,
    textoAlternativo: null,
    sinFondoKey: cutout ? `b/${id}.png` : null,
    sinFondoAt: cutout,
    usarSinFondo: true,
    ajuste: null,
    ajusteOrigen: null,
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
    ).toEqual({ etiquetas: ['promo', 'sin-etiqueta'], fondo: [], orden: 'recientes', pagina: 2 });
    expect(galleryParams({ etiqueta: 'x', orden: 'raro', fondo: ['sacado', 'otro'] })).toEqual({
      etiquetas: ['x'],
      fondo: ['sacado'],
      orden: 'producto',
      pagina: 1,
    });
  });

  it('follows the order of the products and then the photo place, marking the main one', () => {
    const page = galleryPage(
      [photo('b', 'p2', 1), photo('a', 'p2', 0), photo('c', 'p1', 0)],
      ['p2', 'p1'],
      products,
      { etiquetas: [], fondo: [], orden: 'producto', pagina: 1 },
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
      fondo: [],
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
      { etiquetas: [], fondo: [], orden: 'recientes', pagina: 1 },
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
      { etiquetas: ['promo'], fondo: [], orden: 'producto', pagina: 1 },
    );
    expect(page.fotos.map((f) => f.id)).toEqual(['a']);
    expect(page.total).toBe(1);
    expect(page.etiqueta).toEqual([
      { valor: 'frente', etiqueta: 'frente', cantidad: 2 },
      { valor: 'promo', etiqueta: 'promo', cantidad: 1 },
      { valor: 'sin-etiqueta', etiqueta: 'Sin etiqueta', cantidad: 1 },
    ]);
  });

  it('filters by background and says which photos the store shows without it', () => {
    const at = new Date(Date.UTC(2026, 11, 30));
    const photos = [photo('a', 'p1', 0, [], 1, at), photo('b', 'p2', 0)];
    const cut = galleryPage(photos, ['p1', 'p2'], products, {
      etiquetas: [],
      fondo: ['sacado'],
      orden: 'producto',
      pagina: 1,
    });
    expect(cut.fotos.map((f) => [f.id, f.sinFondo, f.enTiendaSinFondo, f.sinFondoAt])).toEqual([
      ['a', true, true, at.toISOString()],
    ]);
    expect(cut.fondo).toEqual([
      { valor: 'sacado', etiqueta: 'Fondo sacado', cantidad: 1 },
      { valor: 'con-fondo', etiqueta: 'Con su fondo', cantidad: 1 },
    ]);
    const kept = galleryPage(photos, ['p1', 'p2'], products, {
      etiquetas: [],
      fondo: ['con-fondo'],
      orden: 'producto',
      pagina: 1,
    });
    expect(kept.fotos.map((f) => f.id)).toEqual(['b']);
  });

  it('pages by 48 and keeps the page inside the range', () => {
    const many = Array.from({ length: PHOTOS_PAGE + 2 }, (_, i) =>
      photo(`f${String(i).padStart(3, '0')}`, 'p1', i),
    );
    const last = galleryPage(many, ['p1'], products, {
      etiquetas: [],
      fondo: [],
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
      galleryPage([], [], products, { etiquetas: [], fondo: [], orden: 'producto', pagina: 1 }),
    ).toMatchObject({ fotos: [], total: 0, pagina: 1, paginas: 1, etiqueta: [] });
  });
});

describe('photo versions (SSD-CAT-FOTO-001 BR-FOTO-005)', () => {
  const at = new Date(Date.UTC(2026, 11, 30, 12));
  const cut = { id: 'f1', sinFondoKey: 'b/x.png', sinFondoAt: at, usarSinFondo: true };

  it('shows the version without background only when there is one and it is on', () => {
    expect(showsCutout(cut)).toBe(true);
    expect(showsCutout({ ...cut, usarSinFondo: false })).toBe(false);
    expect(showsCutout({ ...cut, sinFondoKey: null, sinFondoAt: null })).toBe(false);
  });

  it('names a store photo by the file it shows, so a new version is a new address', () => {
    const ref = storePhotoRef(cut);
    expect(ref).toBe(`f1.${at.getTime().toString(36)}`);
    expect(parseStorePhotoRef(ref)).toEqual({ id: 'f1', version: 'tienda' });
    expect(storePhotoRef({ ...cut, sinFondoAt: new Date(at.getTime() + 1) })).not.toBe(ref);
    expect(storePhotoRef({ ...cut, usarSinFondo: false })).toBe('f1');
    expect(parseStorePhotoRef('f1')).toEqual({ id: 'f1', version: 'original' });
  });

  it('reads only the known versions', () => {
    expect(photoVersionOf('sin-fondo')).toBe('sin-fondo');
    expect(photoVersionOf('tienda')).toBe('tienda');
    expect(photoVersionOf('../x')).toBe('original');
    expect(photoVersionOf(undefined)).toBe('original');
  });
});

describe('the PNG without background (BR-FOTO-003)', () => {
  const png = (width: number, height: number) => {
    const head = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
    head.writeUInt32BE(13, 8);
    head.write('IHDR', 12, 'latin1');
    head.writeUInt32BE(width, 16);
    head.writeUInt32BE(height, 20);
    return head;
  };

  it('reads the size from the bytes and takes up to 2000 px a side', () => {
    expect(pngSize(png(800, 600))).toEqual({ width: 800, height: 600 });
    expect(isCutoutPng(png(2000, 1200))).toBe(true);
    expect(isCutoutPng(png(2001, 10))).toBe(false);
    expect(isCutoutPng(png(0, 10))).toBe(false);
    expect(isCutoutPng(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]))).toBe(false);
  });
});
