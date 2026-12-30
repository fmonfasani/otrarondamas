/**
 * Tu marca (Owner decision 2026-12-01) — the store's palette, logo and document settings, as the
 * API returns them (GET /negocio/marca, and `marca` in GET /:slug/tienda). The palettes are a closed
 * list in the API, each one checked for readable text; the page only paints what it receives.
 */
import type { ProductStyle } from './publicacion';

export type Palette = { id: string; nombre: string; primario: string; sobrePrimario: string; suave: string };
export type LogoShape = 'CIRCULO' | 'CUADRADO' | 'INCLINADO' | 'HEXAGONO' | 'ESCUDO' | 'SELLO' | 'FLOR' | 'HOJA' | 'ARCO';
export type LogoFill = 'PLENO' | 'SUAVE' | 'CONTORNO';
export type LogoLetters = 'MODERNA' | 'CLASICA' | 'INCLINADA';
export type GeneratedLogo = {
  tipo: 'GENERADO';
  texto: string;
  forma: LogoShape;
  relleno?: LogoFill;
  letra?: LogoLetters;
  /** Its own color (a palette id or #RRGGBB), and what it is painted with; null follows the store. */
  color?: string | null;
  colores?: Palette | null;
};
export type BrandLogo = GeneratedLogo | { tipo: 'IMAGEN'; version: string };
export type DocumentSettings = { logoEnComprobantes: boolean; contactoEnComprobantes: boolean; pie: string };
export type Brand = { paleta: Palette; logo: BrandLogo | null; documentos: DocumentSettings; /** OR-B4-072: how the store shows its products (its own pages and the panel). */ publicacion?: ProductStyle };
export type BrandPanel = Brand & {
  /** The wide picture on top of the panel's Inicio; only the team sees it. */
  portada: { version: string } | null;
  opciones: { paletas: Palette[]; formas: LogoShape[]; iniciales: string };
  puedeEditar: boolean;
};

const HEX = /^#[0-9a-f]{6}$/i;
export type Rgb = [number, number, number];
export const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
export const hexOf = (rgb: Rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
/** `amount` of `b` into `a`: 0 leaves `a`, 1 gives `b`. */
export const mix = (a: Rgb, b: Rgb, amount: number) => a.map((c, i) => c + (b[i] - c) * amount) as Rgb;

/** WCAG relative luminance. */
export function luminance(rgb: Rgb) {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(rgbOf(a)), luminance(rgbOf(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** «1D4ED8» or «#1d4ed8» as #1d4ed8; null when it is not a color yet. */
export function hexColor(text: string): string | null {
  const hex = `#${text.trim().replace(/^#/, '')}`.toLowerCase();
  return HEX.test(hex) ? hex : null;
}

/**
 * OR-B4-071: the palette of a color the Owner mixed, darkened until it reads (the same function as
 * src/negocio/marca.ts in the API, so the preview is what is saved).
 */
export function customPalette(color: string): Palette | null {
  const hex = hexColor(color);
  if (!hex) return null;
  const chosen = rgbOf(hex);
  const suave = hexOf(mix(chosen, [255, 255, 255], 0.88));
  let primario = hex;
  for (let dark = 0.02; dark <= 1 && contrast(primario, suave) < 4.5; dark += 0.02) {
    primario = hexOf(mix(chosen, [0, 0, 0], dark));
  }
  return { id: hex, nombre: 'Tu color', primario, sobrePrimario: '#ffffff', suave };
}

/**
 * The CSS variables a store page paints with. Colors only pass if they are plain hex values, so
 * nothing else can reach the style sheet.
 */
export function brandCss(paleta: Palette | null | undefined): string {
  if (!paleta || ![paleta.primario, paleta.sobrePrimario, paleta.suave].every((c) => HEX.test(c))) return '';
  return `:root{--store-primary:${paleta.primario};--store-on-primary:${paleta.sobrePrimario};--store-soft:${paleta.suave};}`;
}

/** Where a store's uploaded logo is served, with its version so a new logo is never stale. */
export const storeLogoUrl = (slug: string, version: string) =>
  `/tienda/${encodeURIComponent(slug)}/logo?v=${encodeURIComponent(version)}`;

/** The panel's copy of the logo (private to the team). */
export const panelLogoUrl = (version: string) => `/panel/marca/logo?v=${encodeURIComponent(version)}`;

/** The cover of the panel's Inicio (private to the team). */
export const panelCoverUrl = (version: string) => `/panel/marca/portada?v=${encodeURIComponent(version)}`;

/** Text field limits, as the API checks them. */
export const LOGO_TEXT_MAX = 3;
export const FOOTER_MAX = 200;
export const LOGO_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
export const COVER_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
