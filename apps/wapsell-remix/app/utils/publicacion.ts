import type { CSSProperties } from 'react';
import { customPalette, hexOf, luminance, mix, rgbOf, type Palette, type Rgb } from './marca';

/**
 * OR-B4-072 — how a store shows its products, as the API returns it (`marca.publicacion`), and how
 * it is painted. Every rule of taste is here, so the preview and the store never differ:
 * the background is always light and the shadow is a soft gray, never black.
 */
export const PHOTO_LABELS = { LLENA: 'Llena todo el espacio', FUNDIDA: 'Entera, sin su fondo blanco', MARCO: 'Con marco' } as const;
export const BACKDROP_LABELS = { LISO: 'Liso', DEGRADE: 'Degradé', ESTUDIO: 'Estudio (pared y piso)' } as const;
export const LIGHT_LABELS = { NINGUNA: 'Sin luz', CENTRO: 'Al centro', ARRIBA: 'Desde arriba', LATERAL: 'De costado' } as const;
export const SHADOW_LABELS = { NINGUNA: 'Sin sombra', SUAVE: 'Suave', MARCADA: 'Marcada' } as const;
export const DEPTH_LABELS = { NINGUNO: 'Sin efecto', FLOTANTE: 'Flota', GIRADO: 'En perspectiva' } as const;
export const ATTRIBUTE_LABELS = { NO: 'No mostrarlos', LISTA: 'Lista', ETIQUETAS: 'Etiquetas', TABLA: 'Tabla' } as const;
export const DESCRIPTION_LABELS = { SIMPLE: 'Simple', TARJETA: 'En una tarjeta', GRANDE: 'Letra grande' } as const;

export type ProductStyle = {
  foto: keyof typeof PHOTO_LABELS;
  fondo: keyof typeof BACKDROP_LABELS;
  /** A palette id or #RRGGBB; null follows the store. `colores` is what it is painted with. */
  color: string | null;
  colores?: Palette | null;
  /** 0 (white) to 100 (the most color that still looks light). */
  intensidad: number;
  luz: keyof typeof LIGHT_LABELS;
  sombra: keyof typeof SHADOW_LABELS;
  efecto3d: keyof typeof DEPTH_LABELS;
  atributos: keyof typeof ATTRIBUTE_LABELS;
  descripcion: keyof typeof DESCRIPTION_LABELS;
};
export type Attribute = { nombre: string; valor: string };

/** The store before anyone chose a style. */
export const PLAIN_STYLE: ProductStyle = {
  foto: 'LLENA',
  fondo: 'LISO',
  color: null,
  intensidad: 45,
  luz: 'NINGUNA',
  sombra: 'NINGUNA',
  efecto3d: 'NINGUNO',
  atributos: 'NO',
  descripcion: 'SIMPLE',
};

type Look = Pick<ProductStyle, 'foto' | 'fondo' | 'intensidad' | 'luz' | 'sombra' | 'efecto3d'>;
const look = (foto: Look['foto'], fondo: Look['fondo'], intensidad: number, luz: Look['luz'], sombra: Look['sombra'], efecto3d: Look['efecto3d']): Look => ({ foto, fondo, intensidad, luz, sombra, efecto3d });

/** What Wapsell recommends. They change how the photo looks; color, attributes and description stay. */
export const PRESETS: ReadonlyArray<{ id: string; nombre: string; look: Look }> = [
  { id: 'clasico', nombre: 'Clásico', look: look('LLENA', 'LISO', 45, 'NINGUNA', 'NINGUNA', 'NINGUNO') },
  { id: 'limpio', nombre: 'Limpio', look: look('FUNDIDA', 'LISO', 0, 'NINGUNA', 'SUAVE', 'NINGUNO') },
  { id: 'suave', nombre: 'Suave', look: look('FUNDIDA', 'LISO', 60, 'CENTRO', 'SUAVE', 'NINGUNO') },
  { id: 'estudio', nombre: 'Estudio', look: look('FUNDIDA', 'ESTUDIO', 80, 'ARRIBA', 'MARCADA', 'NINGUNO') },
  { id: 'flotante', nombre: 'Flotante', look: look('FUNDIDA', 'DEGRADE', 80, 'CENTRO', 'MARCADA', 'FLOTANTE') },
  { id: 'vitrina', nombre: 'Vitrina', look: look('MARCO', 'DEGRADE', 70, 'LATERAL', 'SUAVE', 'NINGUNO') },
  { id: 'perspectiva', nombre: 'Perspectiva', look: look('MARCO', 'DEGRADE', 100, 'LATERAL', 'MARCADA', 'GIRADO') },
];

/** The recommendation this style is, if nobody touched it up. */
export const presetOf = (style: ProductStyle) =>
  PRESETS.find((p) => (Object.keys(p.look) as (keyof Look)[]).every((key) => p.look[key] === style[key]))?.id ?? null;

/** A 3D effect without a shadow looks cut out: it takes the soft one. */
export const shadowOf = (style: ProductStyle) => (style.efecto3d !== 'NINGUNO' && style.sombra === 'NINGUNA' ? 'SUAVE' : style.sombra);

const WHITE: Rgb = [255, 255, 255];
/** Shadows are this gray with a touch of the color: with more of it, an orange store gets brown ones. */
const SHADOW_GRAY: Rgb = [52, 58, 74];
/** Below this a background starts to look dark, and a tag or a photo on it gets lost. */
export const LIGHTEST_FLOOR = 0.72;

/** `color` as a background: from white (0) to the most of it that is still light (100). */
export function backdropColor(color: string, intensidad: number): string {
  const rgb = rgbOf(color);
  let most = 0.6;
  while (most > 0 && luminance(mix(WHITE, rgb, most)) < LIGHTEST_FLOOR) most -= 0.02;
  return hexOf(mix(WHITE, rgb, (Math.max(0, most) * Math.min(100, Math.max(0, intensidad))) / 100));
}

function backdrop(fondo: ProductStyle['fondo'], color: string, intensidad: number) {
  const full = backdropColor(color, intensidad);
  if (fondo === 'DEGRADE') return `linear-gradient(160deg, ${backdropColor(color, intensidad * 0.2)}, ${full})`;
  if (fondo === 'ESTUDIO') {
    // The wall gets darker towards the floor, and the floor starts light: a corner without a line.
    return `linear-gradient(180deg, ${backdropColor(color, intensidad * 0.45)} 0%, ${full} 72%, ${backdropColor(color, intensidad * 0.55)} 78%, ${backdropColor(color, intensidad * 0.25)} 100%)`;
  }
  return full;
}

/**
 * The class and the colors of a product's picture. Only colors computed here reach the style, and
 * a photo that fills its box is shown as it always was.
 */
export function pictureProps(style: ProductStyle | null | undefined, paleta: Palette | null | undefined): { className: string; style?: CSSProperties } {
  const own = style?.colores ?? paleta;
  if (!style || style.foto === 'LLENA' || !own) return { className: 'product-visual' };
  // The color itself, not the one darkened to be read: here nothing is written on it.
  const color = customPalette(own.id)?.id ?? own.primario;
  const shade = rgbOf(customPalette(color)?.primario ?? color);
  const names = ['is-styled', `photo-${style.foto}`, `light-${style.luz}`, `shadow-${shadowOf(style)}`, `depth-${style.efecto3d}`];
  return {
    className: `product-visual ${names.join(' ').toLowerCase()}`,
    style: {
      background: backdrop(style.fondo, color, style.intensidad),
      '--pub-shade': mix(shade, SHADOW_GRAY, 0.85).map(Math.round).join(' '),
    } as CSSProperties,
  };
}
