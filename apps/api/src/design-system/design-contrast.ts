/**
 * DSM-WAPSELL-001 §13 — the server-side checks that block a publish: the WCAG 2.2 AA pairs of
 * the panel's own test (apps/wapsell-remix/tests/design-tokens.test.ts) and, by D-20 (Owner,
 * 2026-12-02), a minimum OKLab distance between the four status tones so they never look alike.
 * Resolves var() and color-mix(in oklch, …) exactly like the browser and that test do.
 */
type Rgb = [number, number, number];
export type TokenValues = Readonly<Record<string, string>>;

export interface CheckResult {
  id: string;
  label: string;
  value: number;
  min: number;
  ok: boolean;
  /** CSS variables involved, so the editor can show which change broke it. */
  tokens: string[];
}

/**
 * D-20: OKLab ΔE below this, two status tones read as the same color. A just-noticeable
 * difference is ≈ 0.02; the baseline's closest pair (success–warning, warning–danger) is 0.139.
 */
export const MIN_STATUS_DISTANCE = 0.06;

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function hex(value: string): Rgb {
  const h = value.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as Rgb;
}
function toOklab([r, g, b]: Rgb): Rgb {
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function fromOklab([L, a, b]: Rgb): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => Math.min(1, Math.max(0, gam(c)))) as Rgb;
}
function mixOklch(a: Rgb, b: Rgb, p: number): Rgb {
  const [La, aa, ba] = toOklab(a);
  const [Lb, ab, bb] = toOklab(b);
  const [Ca, Cb] = [Math.hypot(aa, ba), Math.hypot(ab, bb)];
  let [ha, hb] = [Math.atan2(ba, aa), Math.atan2(bb, ab)];
  if (Ca < 1e-4) ha = hb;
  if (Cb < 1e-4) hb = ha;
  let dh = hb - ha;
  if (dh > Math.PI) dh -= 2 * Math.PI;
  if (dh < -Math.PI) dh += 2 * Math.PI;
  const q = 1 - p;
  const L = La * p + Lb * q;
  const C = Ca * p + Cb * q;
  const h = ha + dh * q;
  return fromOklab([L, C * Math.cos(h), C * Math.sin(h)]);
}

/** Resolves a token value to sRGB; throws on a value that is not a color. */
export function resolveColor(values: TokenValues, value: string, depth = 0): Rgb {
  if (depth > 10) throw new Error('Circular token reference');
  const v = value.trim();
  if (v.startsWith('#')) return hex(v);
  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  if (ref) {
    const next = values[ref[1]];
    if (next === undefined) throw new Error(`Unknown token ${ref[1]}`);
    return resolveColor(values, next, depth + 1);
  }
  const mix = /^color-mix\(in oklch,\s*(.+?)\s+(\d+)%,\s*(.+)\)$/.exec(v);
  if (mix) {
    const p = Number(mix[2]) / 100;
    return mixOklch(
      resolveColor(values, mix[1], depth + 1),
      resolveColor(values, mix[3], depth + 1),
      p,
    );
  }
  throw new Error(`Not a color: ${v}`);
}

const luminance = ([r, g, b]: Rgb) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

export function contrastOf(values: TokenValues, fg: string, bg: string): number {
  const [x, y] = [luminance(resolveColor(values, fg)), luminance(resolveColor(values, bg))].sort(
    (m, n) => n - m,
  );
  return (x + 0.05) / (y + 0.05);
}

export function distanceOf(values: TokenValues, a: string, b: string): number {
  const [p, q] = [toOklab(resolveColor(values, a)), toOklab(resolveColor(values, b))];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

const BACKGROUNDS = ['--background-default', '--background-subtle', '--surface-card'];
const BG_NAMES: Record<string, string> = {
  '--background-default': 'el fondo de la página',
  '--background-subtle': 'el fondo suave',
  '--surface-card': 'las tarjetas',
};
const TONE_NAMES: Record<string, string> = {
  blue: 'azul',
  green: 'verde',
  red: 'rojo',
  yellow: 'amarillo',
  orange: 'naranja',
};
const LABELS = ['gris', 'rojo', 'naranja', 'amarillo', 'verde', 'celeste', 'azul', 'violeta'];
const STATUS = ['success', 'warning', 'info', 'danger'];
const STATUS_NAMES: Record<string, string> = {
  success: 'éxito',
  warning: 'aviso',
  info: 'información',
  danger: 'error',
};
const v = (name: string) => `var(${name})`;

/** The AA pairs (same list as the panel test) as [id, label, fg, bg, min]. */
function contrastPairs(): Array<[string, string, string, string, number]> {
  const pairs: Array<[string, string, string, string, number]> = [];
  for (const bg of BACKGROUNDS) {
    const on = BG_NAMES[bg];
    pairs.push([`text-primary/${bg}`, `Texto principal sobre ${on}`, '--text-primary', bg, 4.5]);
    pairs.push([
      `text-secondary/${bg}`,
      `Texto secundario sobre ${on}`,
      '--text-secondary',
      bg,
      4.5,
    ]);
    pairs.push([
      `primary-strong/${bg}`,
      `Enlaces y destacados sobre ${on}`,
      '--action-primary-strong',
      bg,
      4.5,
    ]);
    pairs.push([
      `success-strong/${bg}`,
      `Texto de éxito sobre ${on}`,
      '--status-success-strong',
      bg,
      4.5,
    ]);
    pairs.push([
      `focus/${bg}`,
      `Anillo de foco sobre ${on}`,
      '--border-focus',
      bg,
      3,
    ]);
    pairs.push([
      `border-strong/${bg}`,
      `Borde marcado sobre ${on}`,
      '--border-strong',
      bg,
      3,
    ]);
  }
  pairs.push([
    'on-primary',
    'Texto del botón principal',
    '--on-action-primary',
    '--action-primary',
    4.5,
  ]);
  pairs.push([
    'panel-button',
    'Botón principal del panel',
    '--surface-card',
    '--action-primary-600',
    4.5,
  ]);
  pairs.push([
    'button-primary',
    'Texto del botón principal',
    '--button-primary-fg',
    '--button-primary-bg',
    4.5,
  ]);
  pairs.push([
    'button-secondary',
    'Texto del botón secundario',
    '--button-secondary-fg',
    '--button-secondary-bg',
    4.5,
  ]);
  for (const tone of ['blue', 'green', 'red', 'yellow', 'orange']) {
    pairs.push([
      `badge-${tone}`,
      `Texto sobre fondo ${TONE_NAMES[tone]}`,
      '--text-primary',
      `--tone-${tone}-bg`,
      4.5,
    ]);
  }
  for (const [badge, name] of [
    ['success', 'éxito'],
    ['warning', 'aviso'],
    ['info', 'información'],
    ['danger', 'error'],
    ['muted', 'neutra'],
  ]) {
    pairs.push([
      `badge-${badge}`,
      `Texto de la etiqueta de ${name}`,
      `--badge-${badge}-fg`,
      `--badge-${badge}-bg`,
      4.5,
    ]);
  }
  pairs.push([
    'strong-on-red',
    'Destacado sobre fondo rojo',
    '--action-primary-strong',
    '--tone-red-bg',
    4.5,
  ]);
  for (const name of LABELS) {
    pairs.push([
      `label-${name}`,
      `Etiqueta ${name}`,
      `--label-${name}-ink`,
      `--label-${name}-bg`,
      4.5,
    ]);
  }
  return pairs;
}

/** Every blocking check for a set of values. A pair that cannot be resolved fails (value 0). */
export function checkTokens(values: TokenValues): CheckResult[] {
  const results: CheckResult[] = [];
  for (const [id, label, fg, bg, min] of contrastPairs()) {
    let value = 0;
    try {
      value = contrastOf(values, v(fg), v(bg));
    } catch {
      value = 0;
    }
    results.push({
      id: `contrast:${id}`,
      label,
      value: round(value),
      min,
      ok: value >= min,
      tokens: [fg, bg],
    });
  }
  for (let i = 0; i < STATUS.length; i++) {
    for (let j = i + 1; j < STATUS.length; j++) {
      const [a, b] = [`--status-${STATUS[i]}-fg`, `--status-${STATUS[j]}-fg`];
      let value = 0;
      try {
        value = distanceOf(values, v(a), v(b));
      } catch {
        value = 0;
      }
      results.push({
        id: `status:${STATUS[i]}-${STATUS[j]}`,
        label: `Los colores de ${STATUS_NAMES[STATUS[i]]} y ${STATUS_NAMES[STATUS[j]]} se distinguen`,
        value: round(value),
        min: MIN_STATUS_DISTANCE,
        ok: value >= MIN_STATUS_DISTANCE,
        tokens: [a, b],
      });
    }
  }
  return results;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
