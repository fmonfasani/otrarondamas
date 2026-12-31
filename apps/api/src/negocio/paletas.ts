/**
 * The colors of a Business's brand: Wapsell's palettes, and the one of a color it mixed. Every one
 * keeps readable text on its main color (checked in marca.spec.ts), so a Business cannot pick a
 * store nobody can read.
 */
export type Palette = {
  id: string;
  nombre: string;
  /** Buttons, links, highlights. */
  primario: string;
  /** Text on the main color. */
  sobrePrimario: string;
  /** Soft background for chips and highlighted areas. */
  suave: string;
};

export const PALETTES: readonly Palette[] = [
  {
    id: 'naranja',
    nombre: 'Naranja',
    primario: '#c2410c',
    sobrePrimario: '#ffffff',
    suave: '#ffedd5',
  },
  { id: 'rojo', nombre: 'Rojo', primario: '#b91c1c', sobrePrimario: '#ffffff', suave: '#fee2e2' },
  { id: 'rosa', nombre: 'Rosa', primario: '#be185d', sobrePrimario: '#ffffff', suave: '#fce7f3' },
  {
    id: 'violeta',
    nombre: 'Violeta',
    primario: '#6d28d9',
    sobrePrimario: '#ffffff',
    suave: '#ede9fe',
  },
  { id: 'azul', nombre: 'Azul', primario: '#1d4ed8', sobrePrimario: '#ffffff', suave: '#dbeafe' },
  {
    id: 'turquesa',
    nombre: 'Turquesa',
    primario: '#0f766e',
    sobrePrimario: '#ffffff',
    suave: '#ccfbf1',
  },
  { id: 'verde', nombre: 'Verde', primario: '#15803d', sobrePrimario: '#ffffff', suave: '#dcfce7' },
  {
    id: 'grafito',
    nombre: 'Grafito',
    primario: '#262626',
    sobrePrimario: '#ffffff',
    suave: '#f0efed',
  },
];

export const DEFAULT_PALETTE = 'naranja';

const HEX = /^#[0-9a-f]{6}$/i;
export type Rgb = [number, number, number];
export const rgbOf = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
export const hexOf = (rgb: Rgb) =>
  `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
/** `amount` of `b` into `a`: 0 leaves `a`, 1 gives `b`. */
export const mix = (a: Rgb, b: Rgb, amount: number) =>
  a.map((c, i) => c + (b[i] - c) * amount) as Rgb;

/** WCAG relative luminance. */
export function luminance(rgb: Rgb) {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(rgbOf(a)), luminance(rgbOf(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * OR-B4-071: the palette of a color the Owner mixed. A light color is darkened, keeping its hue,
 * until white text reads on it and it reads on white and on its own soft background (WCAG AA).
 * The web has the same function, so the preview is what is saved.
 */
export function customPalette(hex: string): Palette | null {
  if (!HEX.test(hex)) return null;
  const chosen = rgbOf(hex.toLowerCase());
  const suave = hexOf(mix(chosen, [255, 255, 255], 0.88));
  let primario = hex.toLowerCase();
  for (let dark = 0.02; dark <= 1 && contrast(primario, suave) < 4.5; dark += 0.02) {
    primario = hexOf(mix(chosen, [0, 0, 0], dark));
  }
  return {
    id: hex.toLowerCase(),
    nombre: 'Tu color',
    primario,
    sobrePrimario: '#ffffff',
    suave,
  };
}

/** One of Wapsell's palettes, or the one of a color as #RRGGBB; null when it is neither. */
export function knownPalette(id: unknown): Palette | null {
  if (typeof id !== 'string') return null;
  return PALETTES.find((p) => p.id === id) ?? customPalette(id);
}

export function paletteOf(id: unknown): Palette {
  return knownPalette(id) ?? (PALETTES.find((p) => p.id === DEFAULT_PALETTE) as Palette);
}

/** `value` if it is one of `known`; the first one otherwise. */
export const oneOf = <T extends string>(known: readonly T[], value: unknown): T =>
  known.find((k) => k === value) ?? known[0];
