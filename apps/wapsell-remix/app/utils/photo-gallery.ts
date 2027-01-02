import type { ListSearchDefinition, SearchOptions, SearchSuggestion } from './list-search';
import { PRODUCT_SEARCH } from './product-search';
import type { Ajuste } from '~/utils/photo-adjust';

/**
 * SSD-CAT-FOTO-001 PR-FOTO-01 — the Fotos screen. The same search as Productos (D-FOTO-03: its
 * filters plus free tags), with the photos' own orders. «orden» is shared with Productos: the API
 * takes «recientes» as the photos' order and any other value as the products' order.
 */
export const PHOTO_SEARCH: ListSearchDefinition = {
  ...PRODUCT_SEARCH,
  noun: ['foto', 'fotos'],
  quick: [
    { key: 'fondo', value: 'con-fondo', label: 'Falta sacar el fondo' },
    { key: 'etiqueta', value: 'sin-etiqueta', label: 'Sin etiqueta' },
    { key: 'tienda', value: 'publicados', label: 'En la tienda' },
    { key: 'tienda', value: 'sin-publicar', label: 'Sin publicar' },
  ],
  buttons: ['etiqueta', 'fondo', 'categoria', 'marca'],
  filters: [
    { key: 'etiqueta', label: 'Etiqueta' },
    // PR-FOTO-03: «sacado» (it has a version without background) or «con-fondo».
    { key: 'fondo', label: 'Fondo' },
    // The IVA rate has nothing to do with the photos.
    ...PRODUCT_SEARCH.filters.filter((f) => f.key !== 'foto' && f.key !== 'iva'),
  ],
  orders: [
    { value: 'nombre', label: 'Producto' },
    { value: 'recientes', label: 'Más recientes' },
  ],
};

/** BR-FOTO-011: tags per photo and letters per tag (the API checks them again). */
export const MAX_TAGS = 10;
export const TAG_MAX_LENGTH = 30;
/** BR-FOTO-013. */
export const MAX_BATCH = 100;

/** A photo as the Fotos screen gets it (GET /catalogo/fotos). */
export interface GalleryPhoto {
  id: string;
  productoId: string;
  producto: { nombre: string; codigo: string; publicado: boolean };
  orden: number;
  principal: boolean;
  etiquetas: string[];
  textoAlternativo: string | null;
  /** PR-FOTO-03: it has a version without background; the store uses it when `usarSinFondo`. */
  sinFondo: boolean;
  usarSinFondo: boolean;
  enTiendaSinFondo: boolean;
  sinFondoAt: string | null;
  /** PR-FOTO-04: the adjustment the store applies, and who chose it. */
  ajuste?: Ajuste | null;
  ajusteOrigen?: 'MANUAL' | 'IA' | null;
  /** PR-FOTO-05: the styled file for outside the store (drawn when it is opened). */
  estilo?: StyledState;
  createdAt: string;
  updatedAt: string;
}

export interface GalleryResults {
  fotos: GalleryPhoto[];
  total: number;
  pagina: number;
  paginas: number;
  porPagina: number;
  opciones: SearchOptions;
  sugerencias: SearchSuggestion[];
}

/** «promo, frente» → ['promo', 'frente']: commas separate, empty pieces are dropped. */
export function tagList(text: string): string[] {
  return text
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

/** The filters to come back to after an action, without what only reported the last one. */
export function backQuery(text: string): string {
  const params = new URLSearchParams(text.startsWith('?') ? text.slice(1) : text);
  for (const key of ['guardado', 'f']) params.delete(key);
  return params.toString();
}

/** Where the screen goes after an action: the same filters, the same photo open, and a message. */
export function galleryHref(back: string, message: string, photoId?: string): string {
  const params = new URLSearchParams(backQuery(back));
  if (photoId) params.set('f', photoId);
  params.set('guardado', message);
  return `/panel/mercaderia/fotos?${params.toString()}`;
}

/** Where the background editor of a photo is, keeping the filters to come back to. */
export function backgroundEditorHref(photo: Pick<GalleryPhoto, 'productoId' | 'id'>, back: string): string {
  const query = backQuery(back);
  return `/panel/mercaderia/fotos/${encodeURIComponent(photo.productoId)}/${encodeURIComponent(photo.id)}/fondo${query ? `?${query}` : ''}`;
}

/** Where the adjustment editor of a photo is, keeping the filters to come back to. */
export function adjustEditorHref(photo: Pick<GalleryPhoto, 'productoId' | 'id'>, back: string): string {
  const query = backQuery(back);
  return `/panel/mercaderia/fotos/${encodeURIComponent(photo.productoId)}/${encodeURIComponent(photo.id)}/ajuste${query ? `?${query}` : ''}`;
}

/** How many of a product's options would stay, from the search options («con foto» / «sin foto»). */
export function optionCount(options: SearchOptions, key: string, value: string): number {
  return options[key]?.find((o) => o.valor === value)?.cantidad ?? 0;
}

/** SSD-CAT-FOTO-001 BR-FOTO-008: whether the styled file is drawn and up to date. */
export type StyledState = 'AL_DIA' | 'DESACTUALIZADA' | 'NO';

/** What the panel says about the styled file; it is drawn (again) when someone opens it. */
export const styledStateText = (state: StyledState | undefined) =>
  state === 'AL_DIA'
    ? 'Lista, con el estilo de hoy.'
    : state === 'DESACTUALIZADA'
      ? 'Cambiaste la foto, su ajuste o el estilo: se rehace al abrirla.'
      : 'Se arma la primera vez que la abrís.';
