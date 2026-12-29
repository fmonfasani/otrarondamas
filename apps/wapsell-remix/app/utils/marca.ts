/**
 * Tu marca (Owner decision 2026-12-01) — the store's palette, logo and document settings, as the
 * API returns them (GET /negocio/marca, and `marca` in GET /:slug/tienda). The palettes are a closed
 * list in the API, each one checked for readable text; the page only paints what it receives.
 */
export type Palette = { id: string; nombre: string; primario: string; sobrePrimario: string; suave: string };
export type LogoShape = 'CIRCULO' | 'CUADRADO' | 'INCLINADO';
export type BrandLogo = { tipo: 'GENERADO'; texto: string; forma: LogoShape } | { tipo: 'IMAGEN'; version: string };
export type DocumentSettings = { logoEnComprobantes: boolean; contactoEnComprobantes: boolean; pie: string };
export type Brand = { paleta: Palette; logo: BrandLogo | null; documentos: DocumentSettings };
export type BrandPanel = Brand & {
  /** The wide picture on top of the panel's Inicio; only the team sees it. */
  portada: { version: string } | null;
  opciones: { paletas: Palette[]; formas: LogoShape[]; iniciales: string };
  puedeEditar: boolean;
};

export const SHAPE_LABELS: Record<LogoShape, string> = {
  CIRCULO: 'Círculo',
  CUADRADO: 'Cuadrado',
  INCLINADO: 'Inclinado',
};

const HEX = /^#[0-9a-f]{6}$/i;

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
