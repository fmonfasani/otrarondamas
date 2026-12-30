import { knownPalette, oneOf } from './paletas';

/**
 * OR-B4-072 — how a Business's products are shown in its store: the photo, what is behind it, the
 * light, the shadow, the 3D effect, and how the attributes and the description read. Closed lists
 * on purpose: the web paints them within limits (the background is always light), so no choice
 * leaves a store that looks broken. Kept in Empresa.configuracion.marca.publicacion.
 */
/** LLENA: the photo fills the box. FUNDIDA: whole, its white melts into the background. MARCO: framed. */
export const PHOTO_FITS = ['LLENA', 'FUNDIDA', 'MARCO'] as const;
export const BACKDROPS = ['LISO', 'DEGRADE', 'ESTUDIO'] as const;
export const LIGHTS = ['NINGUNA', 'CENTRO', 'ARRIBA', 'LATERAL'] as const;
export const SHADOWS = ['NINGUNA', 'SUAVE', 'MARCADA'] as const;
export const DEPTHS = ['NINGUNO', 'FLOTANTE', 'GIRADO'] as const;
/** NO: the store does not show the attributes, as before this decision. */
export const ATTRIBUTE_LAYOUTS = ['NO', 'LISTA', 'ETIQUETAS', 'TABLA'] as const;
export const DESCRIPTION_LAYOUTS = ['SIMPLE', 'TARJETA', 'GRANDE'] as const;
export const INTENSITY_DEFAULT = 45;

export type ProductStyle = {
  foto: (typeof PHOTO_FITS)[number];
  fondo: (typeof BACKDROPS)[number];
  /** A palette id or #RRGGBB; null follows the store. */
  color: string | null;
  /** How much of the color the background takes, 0 (white) to 100 (the most that still looks light). */
  intensidad: number;
  luz: (typeof LIGHTS)[number];
  sombra: (typeof SHADOWS)[number];
  efecto3d: (typeof DEPTHS)[number];
  atributos: (typeof ATTRIBUTE_LAYOUTS)[number];
  descripcion: (typeof DESCRIPTION_LAYOUTS)[number];
};

const intensityOf = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.round(value)))
    : INTENSITY_DEFAULT;

/** The style of the publications; whatever is missing or unknown is as the store was before. */
export function productStyleOf(raw: unknown): ProductStyle {
  const style = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    foto: oneOf(PHOTO_FITS, style.foto),
    fondo: oneOf(BACKDROPS, style.fondo),
    color: knownPalette(style.color)?.id ?? null,
    intensidad: intensityOf(style.intensidad),
    luz: oneOf(LIGHTS, style.luz),
    sombra: oneOf(SHADOWS, style.sombra),
    efecto3d: oneOf(DEPTHS, style.efecto3d),
    atributos: oneOf(ATTRIBUTE_LAYOUTS, style.atributos),
    descripcion: oneOf(DESCRIPTION_LAYOUTS, style.descripcion),
  };
}

/** What the web paints with: the style, and the palette of its own color. */
export const publicProductStyle = (style: ProductStyle) => ({
  ...style,
  colores: knownPalette(style.color),
});
