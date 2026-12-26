import { BadRequestException } from '@nestjs/common';
import { NEW_PRODUCT_FLAGS, NO_PHOTO_TO_PUBLISH, nextCatalogFlags } from './catalog-flags';

describe('nextCatalogFlags (OR-B4-046)', () => {
  const published = { activo: true, publicado: true, destacado: true };

  it('a new product starts active and outside the store', () => {
    expect(nextCatalogFlags(NEW_PRODUCT_FLAGS, {})).toEqual({
      activo: true,
      publicado: false,
      destacado: false,
    });
  });

  it('publishes and features an active product', () => {
    expect(nextCatalogFlags(NEW_PRODUCT_FLAGS, { publicado: true, destacado: true })).toEqual(
      published,
    );
  });

  it('deactivating takes the product out of the store and drops the featured mark', () => {
    expect(nextCatalogFlags(published, { activo: false })).toEqual({
      activo: false,
      publicado: false,
      destacado: false,
    });
  });

  it('unpublishing drops the featured mark', () => {
    expect(nextCatalogFlags(published, { publicado: false })).toEqual({
      activo: true,
      publicado: false,
      destacado: false,
    });
  });

  it('reactivating does not publish again by itself', () => {
    const inactive = { activo: false, publicado: false, destacado: false };
    expect(nextCatalogFlags(inactive, { activo: true }).publicado).toBe(false);
  });

  it('keeps what the change does not mention', () => {
    expect(nextCatalogFlags(published, {})).toEqual(published);
  });

  it('refuses to publish an inactive product', () => {
    expect(() => nextCatalogFlags(NEW_PRODUCT_FLAGS, { activo: false, publicado: true })).toThrow(
      BadRequestException,
    );
  });

  it('refuses to publish a product Wapsell suspended, and says why (OR-B4-065)', () => {
    const suspended = {
      ...NEW_PRODUCT_FLAGS,
      suspendidoAt: new Date('2026-12-23T10:00:00Z'),
      suspensionMotivo: 'Es una réplica.',
    };
    expect(() => nextCatalogFlags(suspended, { publicado: true })).toThrow(
      'Wapsell suspendió este producto y no se puede publicar. Motivo: Es una réplica.',
    );
    // The rest of the product can still be edited, and nothing of the suspension comes out.
    expect(nextCatalogFlags(suspended, { publicado: false })).toEqual(NEW_PRODUCT_FLAGS);
  });

  it('refuses to feature a product that is not published', () => {
    expect(() => nextCatalogFlags(NEW_PRODUCT_FLAGS, { destacado: true })).toThrow(
      'Solo un producto publicado en la tienda puede ser destacado.',
    );
  });
});

describe('nextCatalogFlags: nothing is published without a photo (Owner 2026-12-25)', () => {
  const off = { activo: true, publicado: false, destacado: false };

  it('refuses to publish a product with no photos, new or existing', () => {
    expect(() => nextCatalogFlags({ ...NEW_PRODUCT_FLAGS, fotos: 0 }, { publicado: true })).toThrow(
      NO_PHOTO_TO_PUBLISH,
    );
    expect(() => nextCatalogFlags({ ...off, fotos: 0 }, { publicado: true })).toThrow(
      BadRequestException,
    );
  });

  it('publishes it once it has a photo', () => {
    expect(nextCatalogFlags({ ...off, fotos: 1 }, { publicado: true })).toEqual({
      activo: true,
      publicado: true,
      destacado: false,
    });
  });

  it('leaves alone a product already published and edits that do not publish', () => {
    const on = { activo: true, publicado: true, destacado: false, fotos: 0 };
    expect(nextCatalogFlags(on, { publicado: true }).publicado).toBe(true);
    expect(nextCatalogFlags({ ...off, fotos: 0 }, { activo: true }).publicado).toBe(false);
  });

  it('does not check when the photos are not known (a bulk import publishes; the store hides it)', () => {
    expect(nextCatalogFlags(off, { publicado: true }).publicado).toBe(true);
  });
});
