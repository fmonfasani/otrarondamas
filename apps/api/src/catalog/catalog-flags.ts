import { BadRequestException } from '@nestjs/common';
import { productSuspended } from '../moderation/suspension';

/** Where a product stands in the store (OR-B4-046): active, published in the Catálogo, featured. */
export type CatalogFlags = { activo: boolean; publicado: boolean; destacado: boolean };

/**
 * The flags a product ends with after a change. Only an active product is published and only a
 * published one is featured: deactivating takes it out of the store, unpublishing drops the
 * featured mark. Asking for the impossible (publishing an inactive product or one Wapsell
 * suspended, featuring one that is not published) is refused instead of silently ignored.
 */
export function nextCatalogFlags(
  current: CatalogFlags & {
    suspendidoAt?: Date | null;
    suspensionMotivo?: string | null;
    /** How many photos it has; when told, publishing one without photos is refused. */
    fotos?: number;
  },
  change: Partial<CatalogFlags>,
): CatalogFlags {
  if (current.suspendidoAt && change.publicado === true) {
    throw new BadRequestException(productSuspended(current.suspensionMotivo));
  }
  // Owner 2026-12-25: nothing is published without a photo.
  if (change.publicado === true && !current.publicado && current.fotos === 0) {
    throw new BadRequestException(NO_PHOTO_TO_PUBLISH);
  }
  const activo = change.activo ?? current.activo;
  if (!activo && change.publicado === true) {
    throw new BadRequestException('Un producto inactivo no se publica en la tienda.');
  }
  const publicado = activo && (change.publicado ?? current.publicado);
  if (!publicado && change.destacado === true) {
    throw new BadRequestException('Solo un producto publicado en la tienda puede ser destacado.');
  }
  const destacado = publicado && (change.destacado ?? current.destacado);
  return { activo, publicado, destacado };
}

/** A new product: active unless told otherwise, and outside the store until someone publishes it. */
export const NEW_PRODUCT_FLAGS: CatalogFlags = { activo: true, publicado: false, destacado: false };

/** Owner 2026-12-25: why a product without a photo is not published. */
export const NO_PHOTO_TO_PUBLISH =
  'Subí al menos una foto del producto antes de publicarlo en la tienda.';

/** Owner 2026-12-25: why the only photo of a published product is not removed. */
export const LAST_PHOTO_OF_PUBLISHED =
  'Es la única foto y el producto está publicado: subí otra antes de sacarla, o despublicalo.';
