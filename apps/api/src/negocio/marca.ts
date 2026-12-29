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

export const LOGO_SHAPES = ['CIRCULO', 'CUADRADO', 'INCLINADO'] as const;
export type LogoShape = (typeof LOGO_SHAPES)[number];

/** A simple logo Wapsell draws: up to 3 letters on the palette color, in a shape. */
export type GeneratedLogo = { tipo: 'GENERADO'; texto: string; forma: LogoShape };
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

export function paletteOf(id: unknown): Palette {
  return (
    PALETTES.find((p) => p.id === id) ?? (PALETTES.find((p) => p.id === DEFAULT_PALETTE) as Palette)
  );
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

function logoOf(raw: unknown): Logo | null {
  if (!raw || typeof raw !== 'object') return null;
  const logo = raw as Record<string, unknown>;
  if (logo.tipo === 'GENERADO') {
    const texto = logoText(logo.texto);
    const forma = LOGO_SHAPES.includes(logo.forma as LogoShape)
      ? (logo.forma as LogoShape)
      : 'CIRCULO';
    return texto ? { tipo: 'GENERADO', texto, forma } : null;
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
  const logo =
    brand.logo?.tipo === 'IMAGEN'
      ? { tipo: 'IMAGEN' as const, version: brand.logo.version }
      : brand.logo;
  return { paleta: brand.paleta, logo, documentos: brand.documentos };
}

/** What the team sees: the public brand plus the cover, which the store does not show. */
export function panelBrand(brand: Brand) {
  return {
    ...publicBrand(brand),
    portada: brand.portada && { version: brand.portada.version },
  };
}
