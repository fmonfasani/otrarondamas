import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Design System 2.0 (DS-WAPSELL-002 §2, §8): every approved foreground/background pair of the
 * token registry (app/styles/wapsell.css) meets WCAG 2.2 AA. Reads the registry itself and
 * resolves var() and color-mix(in oklch, …), so a token change that breaks contrast fails here.
 */

const css = readFileSync(join(__dirname, '../app/styles/wapsell.css'), 'utf8');
const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')));
const tokens = new Map<string, string>();
for (const m of root.matchAll(/--([\w-]+):\s*([^;]+);/g)) tokens.set(m[1], m[2].trim());
// The store's own state tones (app.css :root), built from registry tokens.
const store = readFileSync(join(__dirname, '../app/app.css'), 'utf8');
const storeRoot = store.slice(store.indexOf(':root'), store.indexOf('}', store.indexOf(':root')));
for (const m of storeRoot.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/--(status-[\w-]+-strong):\s*([^;]+);/g)) tokens.set(m[1], m[2].trim());
// The chat's own palette (chat.css :root): the Owner-approved colors (#270) plus registry tones.
const chat = readFileSync(join(__dirname, '../app/styles/chat.css'), 'utf8');
const chatRoot = chat.slice(chat.indexOf(':root'), chat.indexOf('}', chat.indexOf(':root')));
for (const m of chatRoot.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/--(chat-[\w-]+):\s*([^;]+);/g)) {
  if (!m[2].startsWith('0 ')) tokens.set(m[1], m[2].trim());
}

type Rgb = [number, number, number];

function hex(value: string): Rgb {
  const h = value.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as Rgb;
}
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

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
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return rgb.map((c) => Math.min(1, Math.max(0, gam(c)))) as Rgb;
}
/** Mix in OKLCH (hue interpolated the shorter way), as color-mix(in oklch, a p%, b). */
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

function resolve(value: string): Rgb {
  const v = value.trim();
  if (v.startsWith('#')) return hex(v);
  if (v === 'white') return [1, 1, 1];
  const ref = v.match(/^var\(--([\w-]+)(?:,\s*[^)]+)?\)$/);
  if (ref) return resolve(token(ref[1]));
  const mix = v.match(/^color-mix\(in oklch,\s*(.+?)\s+(\d+)%,\s*(.+)\)$/);
  if (mix) return mixOklch(resolve(mix[1]), resolve(mix[3]), Number(mix[2]) / 100);
  throw new Error(`Unsupported color: ${v}`);
}
function token(name: string): string {
  const value = tokens.get(name);
  if (!value) throw new Error(`Missing token --${name}`);
  return value;
}

const luminance = ([r, g, b]: Rgb) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
function contrast(fg: string, bg: string) {
  const [x, y] = [luminance(resolve(fg)), luminance(resolve(bg))].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
const t = (name: string) => `var(--${name})`;

const BACKGROUNDS = ['background-default', 'background-subtle', 'surface-card'];

describe('Design System 2.0 tokens — WCAG 2.2 AA', () => {
  it('the converter matches a known value (white on #d97757 is 3.12:1)', () => {
    expect(contrast('#ffffff', '#d97757')).toBeCloseTo(3.12, 2);
  });

  it.each(BACKGROUNDS)('body text (primary and secondary) is readable on %s', (bg) => {
    expect(contrast(t('text-primary'), t(bg))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t('text-secondary'), t(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it('the primary action keeps its label readable', () => {
    expect(contrast(t('on-action-primary'), t('action-primary'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#ffffff', t('action-primary-strong'))).toBeGreaterThanOrEqual(4.5);
    // The panel's primary button: white on terracota 600 (it vanished once when the registry was redone).
    expect(contrast(t('surface-card'), t('action-primary-600'))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(BACKGROUNDS)('terracota text (links, highlights) uses the strong tone on %s', (bg) => {
    expect(contrast(t('action-primary-strong'), t(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['blue', 'green', 'red', 'yellow', 'orange'])('a %s status badge keeps its text readable', (tone) => {
    expect(contrast(t('text-primary'), t(`tone-${tone}-bg`))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t('action-primary-strong'), t('tone-red-bg'))).toBeGreaterThanOrEqual(4.5);
  });

  it('the focus ring and strong borders are visible (3:1 for UI parts)', () => {
    for (const bg of BACKGROUNDS) {
      expect(contrast(t('border-focus'), t(bg))).toBeGreaterThanOrEqual(3);
      expect(contrast(t('border-strong'), t(bg))).toBeGreaterThanOrEqual(3);
    }
  });

  it('decorative tokens are never offered as text', () => {
    // --text-muted (#b0aea5) is for borders and disabled marks only; text uses --text-secondary.
    expect(contrast(t('text-muted'), t('background-default'))).toBeLessThan(4.5);
    const stylesheets = ['styles/wapsell.css', 'styles/panel.css', 'styles/landing.css', 'styles/chat.css', 'app.css'].map((f) =>
      readFileSync(join(__dirname, '../app', f), 'utf8'),
    );
    for (const sheet of stylesheets) expect(sheet).not.toMatch(/(?<![-\w])color:\s*var\(--text-muted[,)]/);
  });

  it.each(BACKGROUNDS)('success text (stock in, «pagado») is readable on %s', (bg) => {
    expect(contrast(t('status-success-strong'), t(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['gris', 'rojo', 'naranja', 'amarillo', 'verde', 'celeste', 'azul', 'violeta'])(
    'the %s conversation label keeps its text readable',
    (name) => {
      expect(contrast(t(`label-${name}-ink`), t(`label-${name}-bg`))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('the panel takes every color from the registry (no hard-coded colors)', () => {
    const panel = readFileSync(join(__dirname, '../app/styles/panel.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(panel.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });

  it.each(['success', 'danger', 'warning', 'info'])('%s said in text is readable on its tint and on the canvas', (state) => {
    expect(contrast(t(`status-${state}-strong`), t(`status-${state}-bg`))).toBeGreaterThanOrEqual(4.5);
    for (const bg of BACKGROUNDS) expect(contrast(t(`status-${state}-strong`), t(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it('the store takes its colors from the registry (only translucent shadows stay as hex)', () => {
    const store = readFileSync(join(__dirname, '../app/app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const opaque = (store.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).filter((h) => h.length !== 5 && h.length !== 9);
    expect(opaque).toEqual([]);
  });

  it('the chat keeps its text readable on both bubbles and its states', () => {
    for (const bubble of ['chat-mine', 'chat-theirs']) expect(contrast(t('chat-ink'), t(bubble))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t('chat-meta'), t('chat-theirs'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t('chat-meta-mine'), t('chat-mine'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t('chat-read'), t('chat-theirs'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t('chat-author'), t('chat-theirs'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t('chat-danger'), t('status-danger-bg'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t('chat-warning'), t('status-warning-bg'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t('surface-card'), t('chat-danger'))).toBeGreaterThanOrEqual(4.5);
  });

  it('the chat takes every color outside its approved palette from the registry', () => {
    const body = chat.slice(chat.indexOf('}', chat.indexOf(':root')) + 1).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(body.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });

  it('explorar, the checkout and the light map take their colors from the registry', () => {
    const sheet = (f: string) => readFileSync(join(__dirname, '../app/styles', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const f of ['explorer.css', 'checkout.css']) expect(sheet(f).match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
    // The dark map stays dark by the Owner's decision (OR-B4-054, tracking and courier screens).
    const light = sheet('map.css').split('\n').filter((l) => !l.includes('oscuro'));
    expect(light.join('\n').match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });

  it('the platform admin takes its colors from the registry (no hex, no white/black classes)', () => {
    const dirs = [join(__dirname, '../app/routes'), join(__dirname, '../app/components/platform')];
    for (const dir of dirs) {
      for (const f of readdirSync(dir).filter((n) => (n.startsWith('_platform') || dir.endsWith('platform')) && n.endsWith('.tsx'))) {
        const code = readFileSync(join(dir, f), 'utf8');
        expect([f, code.match(/-\[#[0-9a-fA-F]{3,8}\]|\b(?:bg|text|border)-(?:white|black)\b|color: '#[0-9a-fA-F]{3,8}'|stroke="#/g) ?? []]).toEqual([f, []]);
      }
    }
  });
});
