import type { CSSProperties } from 'react';

/**
 * SSD-CAT-FOTO-001 §24.3 — the adjustment of a product photo, applied when it is shown: the file
 * never changes (BR-FOTO-001). Brightness, contrast and saturation are CSS filters; warmth is a
 * color matrix (an SVG filter in the page, PhotoAdjustFilters), because CSS alone can warm a photo
 * (sepia) but not cool it. PR-FOTO-05 applies the same numbers when it draws the styled file.
 */
export type Ajuste = {
  brillo: number;
  contraste: number;
  saturacion: number;
  calidez: number;
  fondoSugerido: string | null;
};

export type AdjustLevel = 'brillo' | 'contraste' | 'saturacion' | 'calidez';

export const ADJUST_LEVELS: ReadonlyArray<{ key: AdjustLevel; label: string; max: number; less: string; more: string }> = [
  { key: 'brillo', label: 'Brillo', max: 30, less: 'Más oscura', more: 'Más clara' },
  { key: 'contraste', label: 'Contraste', max: 30, less: 'Más suave', more: 'Más marcada' },
  { key: 'saturacion', label: 'Color', max: 30, less: 'Más apagado', more: 'Más vivo' },
  { key: 'calidez', label: 'Calidez', max: 20, less: 'Más fría', more: 'Más cálida' },
];

export const NEUTRAL: Ajuste = { brillo: 0, contraste: 0, saturacion: 0, calidez: 0, fondoSugerido: null };

/** Warmth goes in steps of 2: one filter each, from -20 to 20. */
export const WARMTH_STEP = 2;
export const WARMTH_STEPS = Array.from({ length: 21 }, (_, i) => -20 + i * WARMTH_STEP);
export const warmthFilterId = (step: number) => `wps-calidez-${step < 0 ? 'm' : 'p'}${Math.abs(step)}`;

/** The color matrix of a warmth: more red and less blue (warmer), or the other way (cooler). */
export function warmthMatrix(calidez: number): string {
  const t = Math.max(-20, Math.min(20, calidez)) / 20;
  const red = 1 + 0.12 * t;
  const green = 1 + 0.03 * t;
  const blue = 1 - 0.12 * t;
  const n = (v: number) => Number(v.toFixed(3));
  return `${n(red)} 0 0 0 0 0 ${n(green)} 0 0 0 0 0 ${n(blue)} 0 0 0 0 0 1 0`;
}

/** An adjustment that changes nothing is the same as none. */
export const isNeutral = (ajuste: Ajuste | null | undefined) =>
  !ajuste || ADJUST_LEVELS.every(({ key }) => ajuste[key] === 0);

/** Equal levels (the backdrop suggestion does not count). */
export const sameLevels = (a: Ajuste | null | undefined, b: Ajuste | null | undefined) =>
  ADJUST_LEVELS.every(({ key }) => (a?.[key] ?? 0) === (b?.[key] ?? 0));

/** The CSS filter of an adjustment; null when there is nothing to change. */
export function adjustFilter(ajuste: Ajuste | null | undefined): string | null {
  if (!ajuste || isNeutral(ajuste)) return null;
  const parts: string[] = [];
  if (ajuste.brillo) parts.push(`brightness(${(1 + ajuste.brillo / 100).toFixed(2)})`);
  if (ajuste.contraste) parts.push(`contrast(${(1 + ajuste.contraste / 100).toFixed(2)})`);
  if (ajuste.saturacion) parts.push(`saturate(${(1 + ajuste.saturacion / 100).toFixed(2)})`);
  const step = Math.round(ajuste.calidez / WARMTH_STEP) * WARMTH_STEP;
  if (step) parts.push(`url(#${warmthFilterId(step)})`);
  return parts.length ? parts.join(' ') : null;
}

/** The style for the <img> of a photo: only a filter, so the brand's styles keep their own. */
export function adjustStyle(ajuste: Ajuste | null | undefined): CSSProperties | undefined {
  const filter = adjustFilter(ajuste);
  return filter ? { filter } : undefined;
}

/** «+12» / «-5» / «0» for the sliders. */
export const signed = (value: number) => (value > 0 ? `+${value}` : String(value));
