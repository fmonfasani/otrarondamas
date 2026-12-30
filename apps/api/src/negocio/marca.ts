import { Prisma } from '@prisma/client';
import { knownPalette, oneOf, paletteOf, type Palette } from './paletas';
import { productStyleOf, publicProductStyle, type ProductStyle } from './publicacion';

/**
 * Tu marca (Owner decision 2026-12-01) — how a Business's store and documents look: a palette
 * from Wapsell's design system, its own logo (uploaded) or a simple generated one, and what the
 * documents it prints carry. Kept in Empresa.configuracion.marca; no schema change.
 */
export {
  DEFAULT_PALETTE,
  PALETTES,
  contrast,
  customPalette,
  knownPalette,
  paletteOf,
  type Palette,
} from './paletas';

export const LOGO_SHAPES = [
  'CIRCULO',
  'CUADRADO',
  'INCLINADO',
  'HEXAGONO',
  'ESCUDO',
  'SELLO',
  'FLOR',
  'HOJA',
  'ARCO',
] as const;
export type LogoShape = (typeof LOGO_SHAPES)[number];
/** PLENO: white letters on the color. SUAVE: the color on its soft background. CONTORNO: an outline. */
export const LOGO_FILLS = ['PLENO', 'SUAVE', 'CONTORNO'] as const;
export type LogoFill = (typeof LOGO_FILLS)[number];
export const LOGO_LETTERS = ['MODERNA', 'CLASICA', 'INCLINADA'] as const;
export type LogoLetters = (typeof LOGO_LETTERS)[number];

/** A simple logo Wapsell draws: up to 3 letters in a shape. */
export type GeneratedLogo = {
  tipo: 'GENERADO';
  texto: string;
  forma: LogoShape;
  relleno: LogoFill;
  letra: LogoLetters;
  /** Its own color, a palette id or #RRGGBB; null follows the store. */
  color: string | null;
};
/** The Business's own logo file. `version` changes with every upload, for caching. */
export type UploadedLogo = {
  tipo: 'IMAGEN';
  storageKey: string;
  mimeType: string;
  version: string;
};
export type Logo = GeneratedLogo | UploadedLogo;
/** The wide picture at the top of the panel's Inicio (Owner, 2026-12-29). Same file rules as the logo. */
export type Cover = Omit<UploadedLogo, 'tipo'>;

/** What the documents the Business prints carry (receipts today; other documents later). */
export type DocumentSettings = {
  /** The logo at the top of a receipt. */
  logoEnComprobantes: boolean;
  /** Phone and address under the name. */
  contactoEnComprobantes: boolean;
  /** A closing line («¡Gracias por tu compra!», return policy…). */
  pie: string;
};

export type Brand = {
  paleta: Palette;
  logo: Logo | null;
  portada: Cover | null;
  documentos: DocumentSettings;
  /** OR-B4-072: how the store shows its products. */
  publicacion: ProductStyle;
};

export const FOOTER_MAX = 200;
export const LOGO_TEXT_MAX = 3;

/** Up to 3 letters or digits, upper case; null when nothing usable is left. */
export function logoText(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const text = input
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}&]/gu, '')
    .slice(0, LOGO_TEXT_MAX)
    .toUpperCase();
  return text || null;
}

/** The initials Wapsell suggests for a name: «Almacén La Esquina» → «AL». */
export function initialsOf(nombre: string): string {
  const words = nombre.trim().split(/\s+/).filter(Boolean);
  const raw = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? 'W').slice(0, 2);
  return logoText(raw) ?? 'W';
}

/** A stored file: its key, its type and the version that names it. */
function fileOf(raw: Record<string, unknown>): Cover | null {
  const { storageKey, mimeType, version } = raw;
  if (
    typeof storageKey !== 'string' ||
    typeof mimeType !== 'string' ||
    typeof version !== 'string'
  ) {
    return null;
  }
  return { storageKey, mimeType, version };
}

function logoOf(raw: unknown): Logo | null {
  if (!raw || typeof raw !== 'object') return null;
  const logo = raw as Record<string, unknown>;
  if (logo.tipo === 'GENERADO') {
    const texto = logoText(logo.texto);
    if (!texto) return null;
    return {
      tipo: 'GENERADO',
      texto,
      forma: oneOf(LOGO_SHAPES, logo.forma),
      relleno: oneOf(LOGO_FILLS, logo.relleno),
      letra: oneOf(LOGO_LETTERS, logo.letra),
      color: knownPalette(logo.color)?.id ?? null,
    };
  }
  const file = logo.tipo === 'IMAGEN' ? fileOf(logo) : null;
  return file && { tipo: 'IMAGEN', ...file };
}

export function brandOf(configuracion: Prisma.JsonValue | null): Brand {
  const raw = ((configuracion ?? {}) as { marca?: Record<string, unknown> }).marca ?? {};
  const docs = (raw.documentos ?? {}) as Record<string, unknown>;
  return {
    paleta: paletteOf(raw.paleta),
    logo: logoOf(raw.logo),
    portada: fileOf((raw.portada ?? {}) as Record<string, unknown>),
    documentos: {
      logoEnComprobantes: docs.logoEnComprobantes !== false,
      contactoEnComprobantes: docs.contactoEnComprobantes !== false,
      pie: typeof docs.pie === 'string' ? docs.pie.slice(0, FOOTER_MAX) : '',
    },
    publicacion: productStyleOf(raw.publicacion),
  };
}

/** What is stored in configuracion.marca (the palette by id; the logo as it is). */
export function storedBrand(brand: Brand) {
  return {
    paleta: brand.paleta.id,
    logo: brand.logo,
    portada: brand.portada,
    documentos: brand.documentos,
    publicacion: brand.publicacion,
  };
}

/**
 * What the store and the panel see: no storage key, and the logo of a file as an address with
 * its version (so a new logo is never served from an old cache).
 */
export function publicBrand(brand: Brand) {
  return { paleta: brand.paleta, logo: publicLogo(brand.logo), documentos: brand.documentos };
}

function publicLogo(logo: Logo | null) {
  if (!logo) return null;
  if (logo.tipo === 'IMAGEN') return { tipo: 'IMAGEN' as const, version: logo.version };
  // With its own color, the colors it is painted with.
  return { ...logo, colores: knownPalette(logo.color) };
}

/** What the store's own pages see: the public brand plus how its products are shown. */
export function storeBrand(brand: Brand) {
  return { ...publicBrand(brand), publicacion: publicProductStyle(brand.publicacion) };
}

/** What the team sees: the store's brand plus the cover, which the store does not show. */
export function panelBrand(brand: Brand) {
  return {
    ...storeBrand(brand),
    portada: brand.portada && { version: brand.portada.version },
  };
}
