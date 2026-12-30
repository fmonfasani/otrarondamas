import { Prisma } from '@prisma/client';

/**
 * Tu marca (Owner decision 2026-12-01) — how a Business's store and documents look: a palette
 * from Wapsell's design system, its own logo (uploaded) or a simple generated one, and what the
 * documents it prints carry. Kept in Empresa.configuracion.marca; no schema change.
 *
 * The palettes are a closed list on purpose: every one keeps readable text on its main color
 * (checked in marca.spec.ts), so a Business cannot pick a store nobody can read.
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
type Rgb = [number, number, number];
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hexOf = (rgb: Rgb) =>
  `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
/** `amount` of `b` into `a`: 0 leaves `a`, 1 gives `b`. */
const mix = (a: Rgb, b: Rgb, amount: number) => a.map((c, i) => c + (b[i] - c) * amount) as Rgb;

/** WCAG relative luminance. */
function luminance(rgb: Rgb) {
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
};

export const FOOTER_MAX = 200;
export const LOGO_TEXT_MAX = 3;

/** One of Wapsell's palettes, or the one of a color as #RRGGBB; null when it is neither. */
export function knownPalette(id: unknown): Palette | null {
  if (typeof id !== 'string') return null;
  return PALETTES.find((p) => p.id === id) ?? customPalette(id);
}

export function paletteOf(id: unknown): Palette {
  return knownPalette(id) ?? (PALETTES.find((p) => p.id === DEFAULT_PALETTE) as Palette);
}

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

/** `value` if it is one of `known`; the first one otherwise. */
const oneOf = <T extends string>(known: readonly T[], value: unknown): T =>
  known.find((k) => k === value) ?? known[0];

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
  };
}

/** What is stored in configuracion.marca (the palette by id; the logo as it is). */
export function storedBrand(brand: Brand) {
  return {
    paleta: brand.paleta.id,
    logo: brand.logo,
    portada: brand.portada,
    documentos: brand.documentos,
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

/** What the team sees: the public brand plus the cover, which the store does not show. */
export function panelBrand(brand: Brand) {
  return {
    ...publicBrand(brand),
    portada: brand.portada && { version: brand.portada.version },
  };
}
