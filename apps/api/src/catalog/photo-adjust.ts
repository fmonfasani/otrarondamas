/**
 * SSD-CAT-FOTO-001 §24.3 — the adjustment of a product photo: a few numbers, never pixels. The
 * file stays as it was (BR-FOTO-001); the store and the panel apply them when they show it. The AI
 * only suggests them (D-FOTO-01): what it answers is read again here, inside fixed ranges
 * (BR-FOTO-009), and nothing is saved until a person accepts it.
 *
 * Framing (encuadre) is left for PR-FOTO-05, where it is drawn into the styled file: in the store
 * a CSS crop would also scale the frame and the 3D turn of the brand's style.
 */

export type Ajuste = {
  /** -30..30 (%). */
  brillo: number;
  /** -30..30 (%). */
  contraste: number;
  /** -30..30 (%). */
  saturacion: number;
  /** -20..20: warmer (+) or cooler (-). */
  calidez: number;
  /** A light backdrop color the AI suggests for the brand's style; it only suggests. */
  fondoSugerido: string | null;
};

export const ADJUST_RANGES = {
  brillo: 30,
  contraste: 30,
  saturacion: 30,
  calidez: 20,
} as const;

type Level = keyof typeof ADJUST_RANGES;
const LEVELS = Object.keys(ADJUST_RANGES) as Level[];
const HEX = /^#[0-9a-f]{6}$/i;

/** A light color: every channel high enough that dark text and the product read on it. */
export function lightColor(value: unknown): string | null {
  if (typeof value !== 'string' || !HEX.test(value.trim())) return null;
  const hex = value.trim().toLowerCase();
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  // Relative luminance (sRGB, simplified): at least that of a pale gray.
  return 0.2126 * r + 0.7152 * g + 0.0722 * b >= 200 ? hex : null;
}

/**
 * What a person sends (PATCH): every level an integer inside its range, or it is refused (null).
 * The suggested backdrop is kept only when it is a light color.
 */
export function adjustOf(input: unknown): Ajuste | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const out: Partial<Ajuste> = {};
  for (const level of LEVELS) {
    const value = raw[level];
    if (typeof value !== 'number' || !Number.isInteger(value)) return null;
    if (Math.abs(value) > ADJUST_RANGES[level]) return null;
    out[level] = value;
  }
  const backdrop = raw.fondoSugerido;
  if (backdrop !== undefined && backdrop !== null && lightColor(backdrop) === null) return null;
  return { ...(out as Omit<Ajuste, 'fondoSugerido'>), fondoSugerido: lightColor(backdrop) };
}

/**
 * What the AI answers (BR-FOTO-009): numbers are rounded and brought inside their ranges; an answer
 * without the four numbers is no answer (null). A dark backdrop is dropped, not refused.
 */
export function suggestedAdjust(output: unknown): { ajuste: Ajuste; explicacion: string } | null {
  if (!output || typeof output !== 'object') return null;
  const raw = output as Record<string, unknown>;
  const out: Partial<Ajuste> = {};
  for (const level of LEVELS) {
    const value = raw[level];
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    const max = ADJUST_RANGES[level];
    out[level] = Math.max(-max, Math.min(max, Math.round(value)));
  }
  const why =
    typeof raw.explicacion === 'string' ? raw.explicacion.replace(/\s+/g, ' ').trim() : '';
  return {
    ajuste: {
      ...(out as Omit<Ajuste, 'fondoSugerido'>),
      fondoSugerido: lightColor(raw.fondoSugerido),
    },
    explicacion: why.slice(0, 200) || 'Este es el ajuste que sugiere la IA.',
  };
}

/** An adjustment that changes nothing is the same as none. */
export const isNeutral = (ajuste: Ajuste) => LEVELS.every((level) => ajuste[level] === 0);

/** What the AI must answer: the JSON Schema of the provider contract (ai-provider.ts). */
export const ADJUST_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['brillo', 'contraste', 'saturacion', 'calidez', 'fondoSugerido', 'explicacion'],
  properties: {
    brillo: { type: 'integer', minimum: -30, maximum: 30 },
    contraste: { type: 'integer', minimum: -30, maximum: 30 },
    saturacion: { type: 'integer', minimum: -30, maximum: 30 },
    calidez: { type: 'integer', minimum: -20, maximum: 20 },
    fondoSugerido: { type: ['string', 'null'] },
    explicacion: { type: 'string' },
  },
};

/**
 * BR-FOTO-014: the instructions say what to look at and how to answer, and nothing about the
 * Business, the product or its price; the photo goes alone.
 */
export const ADJUST_INSTRUCTIONS = [
  'Sos un retocador de fotos de productos para una tienda online.',
  'Mirá la foto y elegí un ajuste suave para que el producto se vea claro, con colores fieles y sin exagerar.',
  'No dibujes ni cambies la foto: solo devolvé números.',
  '- brillo: de -30 a 30 (positivo aclara; si la foto está bien, 0).',
  '- contraste: de -30 a 30.',
  '- saturacion: de -30 a 30 (no exageres los colores de la comida o la ropa).',
  '- calidez: de -20 a 20 (positivo más cálido, negativo más frío; corrige una luz amarilla o azulada).',
  '- fondoSugerido: un color claro en formato #RRGGBB que combine con el producto como fondo de la tienda, o null.',
  '- explicacion: una frase corta en español rioplatense que diga qué cambiaste y por qué, por ejemplo «Estaba oscura: subí el brillo y bajé un poco el amarillo».',
  'Si la foto ya está bien, devolvé todo en 0 y decilo en la explicación.',
].join('\n');
