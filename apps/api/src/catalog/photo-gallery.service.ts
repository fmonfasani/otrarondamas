import { Injectable } from '@nestjs/common';
import { galleryPage, galleryParams } from './photo-gallery';
import { GALLERY_SELECT } from './product-photos.service';
import { ProductSearchService } from './product-search.service';
import type { RoleHolder } from '../authorization/canonical-permissions';
import { StyledPhotoService } from './styled-photo.service';

/**
 * SSD-CAT-FOTO-001 PR-FOTO-01 — the Fotos screen. The products are chosen by the same search as
 * Productos (its filters, its rules on who sees suppliers); then their photos are read through
 * the same scoped client, so only the Business's photos can come back.
 */
@Injectable()
export class PhotoGalleryService {
  constructor(
    private readonly productSearch: ProductSearchService,
    private readonly styled: StyledPhotoService,
  ) {}

  async list(companyId: string, holder: RoleHolder, query: Record<string, unknown>) {
    const { db, ids, opciones, sugerencias, products, tarjetas } =
      await this.productSearch.matching(companyId, holder, query);
    // The cards count every photo of the Business, whatever the filters.
    const [total, sinFondo, sinEtiqueta] = await Promise.all([
      db.productoFoto.count(),
      db.productoFoto.count({ where: { sinFondoKey: { not: null } } }),
      db.productoFoto.count({ where: { etiquetas: { isEmpty: true } } }),
    ]);
    const photos = ids.length
      ? await db.productoFoto.findMany({
          where: { productoId: { in: ids } },
          // PR-FOTO-05: what the styled file is made from (read here, never sent).
          select: { ...GALLERY_SELECT, storageKey: true, estiloKey: true, estiloHash: true },
        })
      : [];
    const styles = await this.styled.states(companyId, photos);
    const { etiqueta, fondo, ...page } = galleryPage(
      photos,
      ids,
      products,
      galleryParams(query),
      styles,
    );
    return {
      ...page,
      tarjetas: {
        fotos: total,
        fondoSacado: sinFondo,
        conFondo: total - sinFondo,
        sinEtiqueta,
        productosSinFoto: tarjetas.sinFoto,
      },
      opciones: { ...opciones, etiqueta, fondo },
      sugerencias,
    };
  }
}
