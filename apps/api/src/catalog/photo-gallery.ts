import {
  PHOTOS_PAGE,
  UNTAGGED,
  photoAdjustOf,
  showsCutout,
  tagMatch,
  tagOf,
} from './product-photos';
import type { SearchOption } from './product-search';

/**
 * SSD-CAT-FOTO-001 PR-FOTO-01 — the Fotos screen: every photo of the products that match the
 * filters of Productos, plus its own filter by tags. Pure rules; the service reads the rows.
 */

export const GALLERY_ORDERS = ['producto', 'recientes'] as const;
export type GalleryOrder = (typeof GALLERY_ORDERS)[number];

/** PR-FOTO-03: photos with a version without background, or still without one. */
export const BACKGROUND_FILTERS = ['sacado', 'con-fondo'] as const;
export type BackgroundFilter = (typeof BACKGROUND_FILTERS)[number];

export type GalleryParams = {
  etiquetas: string[];
  fondo: BackgroundFilter[];
  orden: GalleryOrder;
  pagina: number;
};

export type GalleryPhoto = {
  id: string;
  productoId: string;
  orden: number;
  etiquetas: string[];
  textoAlternativo: string | null;
  sinFondoKey: string | null;
  sinFondoAt: Date | null;
  usarSinFondo: boolean;
  ajuste: unknown;
  ajusteOrigen: 'MANUAL' | 'IA' | null;
  createdAt: Date;
  updatedAt: Date;
};

/** PR-FOTO-05: whether the styled file is drawn and up to date (BR-FOTO-008). */
export type StyledState = 'AL_DIA' | 'DESACTUALIZADA' | 'NO';

export type GalleryProduct = {
  nombre: string;
  codigo: string;
  publicado: boolean;
  activo: boolean;
};

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);

/** What the screen asks for. Unknown tags or orders are ignored; «sin-etiqueta» is kept as is. */
export function galleryParams(query: Record<string, unknown>): GalleryParams {
  const etiquetas = [
    ...new Set(
      listOf(query.etiqueta).flatMap((v) => (v === UNTAGGED ? [UNTAGGED] : (tagOf(v) ?? []))),
    ),
  ].slice(0, 20);
  // «orden» is shared with Productos: «recientes» is the photos' own; any product order keeps the
  // products' order (and productSearchParams ignores «recientes»).
  const orden = typeof query.orden === 'string' ? query.orden : '';
  const fondo = [
    ...new Set(
      listOf(query.fondo).filter((v): v is BackgroundFilter =>
        (BACKGROUND_FILTERS as readonly unknown[]).includes(v),
      ),
    ),
  ];
  return {
    etiquetas,
    fondo,
    orden: (GALLERY_ORDERS as readonly string[]).includes(orden)
      ? (orden as GalleryOrder)
      : 'producto',
    pagina: Math.max(1, Math.trunc(Number(query.pagina)) || 1),
  };
}

/**
 * One page of photos. «producto» follows the order of the products (the one of Productos) and
 * then the photo's place, so the main photo comes first; «recientes» goes by upload, newest first.
 * The tag options count the photos of the matching products whatever tags are chosen, so the
 * person sees the other tags they could pick.
 */
export function galleryPage(
  photos: GalleryPhoto[],
  productOrder: string[],
  products: Map<string, GalleryProduct>,
  params: GalleryParams,
  styles: Map<string, StyledState> = new Map(),
) {
  const place = new Map(productOrder.map((id, i) => [id, i]));
  const first = new Map<string, number>();
  for (const p of photos)
    first.set(p.productoId, Math.min(first.get(p.productoId) ?? p.orden, p.orden));

  const counts = new Map<string, number>();
  let untagged = 0;
  for (const p of photos) {
    if (!p.etiquetas.length) untagged += 1;
    for (const t of p.etiquetas) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  const cut = photos.filter((p) => p.sinFondoKey).length;
  const fondo: SearchOption[] = photos.length
    ? [
        { valor: 'sacado', etiqueta: 'Fondo sacado', cantidad: cut },
        { valor: 'con-fondo', etiqueta: 'Con su fondo', cantidad: photos.length - cut },
      ]
    : [];
  const backgroundOk = (p: GalleryPhoto) =>
    !params.fondo.length || params.fondo.includes(p.sinFondoKey ? 'sacado' : 'con-fondo');
  const etiqueta: SearchOption[] = [
    ...[...counts]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
      .map(([valor, cantidad]) => ({ valor, etiqueta: valor, cantidad })),
    ...(photos.length ? [{ valor: UNTAGGED, etiqueta: 'Sin etiqueta', cantidad: untagged }] : []),
  ];

  const kept = photos
    .filter(
      (p) => place.has(p.productoId) && tagMatch(p.etiquetas, params.etiquetas) && backgroundOk(p),
    )
    .sort((a, b) =>
      params.orden === 'recientes'
        ? b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id)
        : (place.get(a.productoId) ?? Infinity) - (place.get(b.productoId) ?? Infinity) ||
          a.orden - b.orden,
    );
  const paginas = Math.max(1, Math.ceil(kept.length / PHOTOS_PAGE));
  const pagina = Math.min(params.pagina, paginas);
  const fotos = kept.slice((pagina - 1) * PHOTOS_PAGE, pagina * PHOTOS_PAGE).flatMap((p) => {
    const product = products.get(p.productoId);
    if (!product) return [];
    return {
      id: p.id,
      productoId: p.productoId,
      producto: { nombre: product.nombre, codigo: product.codigo, publicado: product.publicado },
      orden: p.orden,
      principal: first.get(p.productoId) === p.orden,
      etiquetas: p.etiquetas,
      textoAlternativo: p.textoAlternativo,
      sinFondo: Boolean(p.sinFondoKey),
      usarSinFondo: p.usarSinFondo,
      /** What the store shows now (BR-FOTO-005). */
      enTiendaSinFondo: showsCutout(p),
      sinFondoAt: p.sinFondoAt?.toISOString() ?? null,
      /** §24.3: the adjustment the store applies, and who chose it. */
      ajuste: photoAdjustOf(p),
      ajusteOrigen: p.ajusteOrigen,
      /** D-FOTO-05: the styled file for outside the store; drawn again when it is asked for. */
      estilo: styles.get(p.id) ?? 'NO',
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  });
  return { fotos, total: kept.length, pagina, paginas, porPagina: PHOTOS_PAGE, etiqueta, fondo };
}
