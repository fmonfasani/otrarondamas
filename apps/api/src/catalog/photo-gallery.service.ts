import { Injectable } from '@nestjs/common';
import { galleryPage, galleryParams } from './photo-gallery';
import { GALLERY_SELECT } from './product-photos.service';
import { ProductSearchService } from './product-search.service';

/**
 * SSD-CAT-FOTO-001 PR-FOTO-01 — the Fotos screen. The products are chosen by the same search as
 * Productos (its filters, its rules on who sees suppliers); then their photos are read through
 * the same scoped client, so only the Business's photos can come back.
 */
@Injectable()
export class PhotoGalleryService {
  constructor(private readonly productSearch: ProductSearchService) {}

  async list(companyId: string, role: string, query: Record<string, unknown>) {
    const { db, ids, opciones, sugerencias, products } = await this.productSearch.matching(
      companyId,
      role,
      query,
    );
    const photos = ids.length
      ? await db.productoFoto.findMany({
          where: { productoId: { in: ids } },
          select: GALLERY_SELECT,
        })
      : [];
    const { etiqueta, fondo, ...page } = galleryPage(photos, ids, products, galleryParams(query));
    return { ...page, opciones: { ...opciones, etiqueta, fondo }, sugerencias };
  }
}
