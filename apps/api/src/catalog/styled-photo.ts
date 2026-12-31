import { createHash } from 'node:crypto';
import {
  hexOf,
  knownPalette,
  luminance,
  mix,
  rgbOf,
  type Palette,
  type Rgb,
} from '../negocio/paletas';
import type { ProductStyle } from '../negocio/publicacion';
import type { Ajuste } from './photo-adjust';

/**
 * SSD-CAT-FOTO-001 PR-FOTO-05 (D-FOTO-05) — the plan of the styled file: a product photo on the
 * brand's backdrop, with its light, its shadow and its frame, and the photo's adjustment, for use
 * outside the store (chat, share). Pure: the numbers and the SVG; `StyledPhotoService` draws it
 * with `sharp`. The rules are the store's (apps/wapsell-remix `pictureProps` and app.css
 * `.product-visual.is-styled`), measured on a square, so the file looks like the store's card.
 * Not drawn: the 3D turn («En perspectiva»), which `sharp` cannot do; the photo is drawn facing.
 */

/** The side of the styled file: square, the size chats and social networks show best. */
export const STYLED_SIDE = 1080;
/** Changes when the drawing changes, so every styled file is drawn again with the new rules. */
export const RENDER_VERSION = 1;
/** The card the store's CSS is measured on (px): borders and shadows grow with the file. */
const CARD_SIDE = 240;
/** What the store paints a frame with (`--surface-card`). */
const CARD_COLOR = '#fffefd';
const WHITE: Rgb = [255, 255, 255];
const SHADOW_GRAY: Rgb = [52, 58, 74];
/** Below this a background starts to look dark (the web's LIGHTEST_FLOOR). */
const LIGHTEST_FLOOR = 0.72;

export type Look = Pick<
  ProductStyle,
  'foto' | 'fondo' | 'color' | 'intensidad' | 'luz' | 'sombra' | 'efecto3d'
>;
export type Box = { left: number; top: number; width: number; height: number };
export type StyledPlan = {
  side: number;
  /** The photo fills the square (LLENA, or a store without a color). */
  plain: boolean;
  /** Where the photo goes, and how. */
  box: Box;
  fit: 'cover' | 'contain';
  /** FUNDIDA with a photo that still has its background: its white melts into the backdrop. */
  multiply: boolean;
  /** MARCO: the card around the photo and its corner, in px. */
  frame: { border: number; radius: number } | null;
  /** Everything behind the photo: backdrop, light, floor shadow, the frame's shadow and card. */
  backdropSvg: string;
};

/** `color` as a background: from white (0) to the most of it that is still light (100). */
export function backdropColor(color: string, intensidad: number): string {
  const rgb = rgbOf(color);
  let most = 0.6;
  while (most > 0 && luminance(mix(WHITE, rgb, most)) < LIGHTEST_FLOOR) most -= 0.02;
  return hexOf(mix(WHITE, rgb, (Math.max(0, most) * Math.min(100, Math.max(0, intensidad))) / 100));
}

/** A 3D effect without a shadow looks cut out: it takes the soft one (the web's shadowOf). */
export const shadowOf = (look: Pick<Look, 'efecto3d' | 'sombra'>) =>
  look.efecto3d !== 'NINGUNO' && look.sombra === 'NINGUNA' ? 'SUAVE' : look.sombra;

/** The color the backdrop is made of, and the tint of the shadows; null paints nothing. */
export function styleColors(look: Look, paleta: Palette | null) {
  const own = knownPalette(look.color) ?? paleta;
  if (look.foto === 'LLENA' || !own) return null;
  // The color itself, not the one darkened to be read: nothing is written on it.
  const color = own.id.startsWith('#') ? own.id : own.primario;
  const shade = rgbOf(knownPalette(color)?.primario ?? color);
  return { color, shade: mix(shade, SHADOW_GRAY, 0.85).map(Math.round) as Rgb };
}

/** A CSS linear-gradient angle as SVG coordinates on a square (0..1). */
export function gradientLine(angle: number) {
  const rad = (angle * Math.PI) / 180;
  const [dx, dy] = [Math.sin(rad), -Math.cos(rad)];
  const half = (Math.abs(dx) + Math.abs(dy)) / 2;
  // `+ 0` turns -0 into 0.
  const r = (v: number) => Number(v.toFixed(4)) + 0;
  return {
    x1: r(0.5 - dx * half),
    y1: r(0.5 - dy * half),
    x2: r(0.5 + dx * half),
    y2: r(0.5 + dy * half),
  };
}

const inset = (side: number, top: number, right: number, bottom: number, left: number): Box => ({
  left: Math.round(side * left),
  top: Math.round(side * top),
  width: Math.round(side * (1 - left - right)),
  height: Math.round(side * (1 - top - bottom)),
});

const rgba = ([r, g, b]: Rgb, alpha: number) => `rgba(${r},${g},${b},${alpha})`;

function backdropFill(look: Look, color: string) {
  const full = backdropColor(color, look.intensidad);
  if (look.fondo === 'DEGRADE') {
    const { x1, y1, x2, y2 } = gradientLine(160);
    return {
      def: `<linearGradient id="bg" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${backdropColor(color, look.intensidad * 0.2)}"/><stop offset="1" stop-color="${full}"/></linearGradient>`,
      fill: 'url(#bg)',
    };
  }
  if (look.fondo === 'ESTUDIO') {
    const stops: Array<[number, number]> = [
      [0, 0.45],
      [0.72, 1],
      [0.78, 0.55],
      [1, 0.25],
    ];
    return {
      def: `<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">${stops
        .map(
          ([at, part]) =>
            `<stop offset="${at}" stop-color="${backdropColor(color, look.intensidad * part)}"/>`,
        )
        .join('')}</linearGradient>`,
      fill: 'url(#bg)',
    };
  }
  return { def: '', fill: full };
}

function lightOf(look: Look) {
  if (look.luz === 'CENTRO') {
    // circle at 50% 46%, transparent at 62% of the farthest corner.
    const r = 0.62 * Math.hypot(0.5, 0.54);
    return `<radialGradient id="light" cx="0.5" cy="0.46" r="${r.toFixed(4)}"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;
  }
  if (look.luz === 'ARRIBA') {
    // ellipse 75% 85% at 50% 0, transparent at 78%.
    return `<radialGradient id="light" cx="0.5" cy="0" r="${(0.75 * 0.78).toFixed(4)}" gradientTransform="translate(0.5 0) scale(1 ${(0.85 / 0.75).toFixed(4)}) translate(-0.5 0)"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;
  }
  if (look.luz === 'LATERAL') {
    const { x1, y1, x2, y2 } = gradientLine(115);
    return `<linearGradient id="light" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="#fff" stop-opacity="0.9"/><stop offset="0.58" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
  }
  return null;
}

/** The photo's box (app.css insets, top right bottom left), by frame and by floating. */
const BOXES = {
  MARCO: { flat: [0.11, 0.11, 0.11, 0.11], floating: [0.07, 0.11, 0.15, 0.11] },
  FUNDIDA: { flat: [0.09, 0.09, 0.09, 0.09], floating: [0.05, 0.09, 0.13, 0.09] },
} as const;

/** The frame's box-shadow of app.css, [x, y, blur, spread, alpha], by depth and strength. */
const FRAME_SHADOWS = {
  GIRADO: { SUAVE: [10, 10, 20, 0, 0.18], MARCADA: [14, 14, 26, 0, 0.34] },
  FLOTANTE: { SUAVE: [0, 18, 22, -8, 0.24], MARCADA: [0, 22, 26, -8, 0.42] },
  NINGUNO: { SUAVE: [0, 6, 16, 0, 0.16], MARCADA: [0, 12, 26, 0, 0.32] },
} as const;

type Strength = 'SUAVE' | 'MARCADA';
type Layer = { def: string; shape: string };

/** The shadow on the floor (`::after`): an ellipse under the product. */
function floorShadow(side: number, shade: Rgb, floating: boolean, strength: Strength): Layer {
  const [bottom, width, height] = floating ? [0.04, 0.42, 0.06] : [0.06, 0.58, 0.08];
  const cy = (side * (1 - bottom - height / 2)).toFixed(1);
  const ry = ((side * height) / 2).toFixed(1);
  return {
    def: `<radialGradient id="floor"><stop offset="0" stop-color="${rgba(shade, 0.5)}"/><stop offset="1" stop-color="${rgba(shade, 0)}"/></radialGradient>`,
    shape: `<ellipse cx="${side / 2}" cy="${cy}" rx="${(side * width) / 2}" ry="${ry}" fill="url(#floor)" opacity="${strength === 'MARCADA' ? 1 : 0.6}"/>`,
  };
}

/** The frame's shadow: a blurred rectangle of the shade under the card. */
function frameShadow(
  box: Box,
  radius: number,
  shade: Rgb,
  look: Look,
  strength: Strength,
  px: (v: number) => number,
): Layer {
  const [x, y, blur, spread, alpha] = FRAME_SHADOWS[look.efecto3d][strength];
  return {
    def: `<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${(px(blur) / 2).toFixed(1)}"/></filter>`,
    shape: `<rect x="${box.left + px(x) - px(spread)}" y="${box.top + px(y) - px(spread)}" width="${box.width + 2 * px(spread)}" height="${box.height + 2 * px(spread)}" rx="${radius}" fill="${rgba(shade, alpha)}" filter="url(#blur)"/>`,
  };
}

const svgOf = (side: number, defs: string[], layers: string[]) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><defs>${defs.join('')}</defs>${layers.join('')}</svg>`;

/** The plan of the styled file of a photo with this look; the photo itself goes on top of it. */
export function styledPlan(
  look: Look,
  paleta: Palette | null,
  options: { cutout: boolean; side?: number },
): StyledPlan {
  const side = options.side ?? STYLED_SIDE;
  const colors = styleColors(look, paleta);
  if (!colors) {
    return {
      side,
      plain: true,
      box: { left: 0, top: 0, width: side, height: side },
      fit: 'cover',
      multiply: false,
      frame: null,
      backdropSvg: svgOf(side, [], [`<rect width="${side}" height="${side}" fill="#ffffff"/>`]),
    };
  }
  const k = side / CARD_SIDE;
  const px = (v: number) => Math.round(v * k);
  const floating = look.efecto3d === 'FLOTANTE';
  const shadow = shadowOf(look);
  const framed = look.foto === 'MARCO';
  const [top, right, bottom, left] =
    BOXES[framed ? 'MARCO' : 'FUNDIDA'][floating ? 'floating' : 'flat'];
  const box = inset(side, top, right, bottom, left);
  const backdrop = backdropFill(look, colors.color);
  const light = lightOf(look);
  const defs: string[] = [backdrop.def, light ?? ''];
  const layers: string[] = [`<rect width="${side}" height="${side}" fill="${backdrop.fill}"/>`];
  if (light) layers.push(`<rect width="${side}" height="${side}" fill="url(#light)"/>`);
  const frame = framed ? { border: px(4), radius: px(12) } : null;
  const extra: Layer[] = [];
  if (shadow !== 'NINGUNA') {
    extra.push(
      frame
        ? frameShadow(box, frame.radius, colors.shade, look, shadow, px)
        : floorShadow(side, colors.shade, floating, shadow),
    );
  }
  if (frame) {
    extra.push({
      def: '',
      shape: `<rect x="${box.left}" y="${box.top}" width="${box.width}" height="${box.height}" rx="${frame.radius}" fill="${CARD_COLOR}"/>`,
    });
  }
  for (const layer of extra) {
    defs.push(layer.def);
    layers.push(layer.shape);
  }
  const inner = frame
    ? {
        left: box.left + frame.border,
        top: box.top + frame.border,
        width: box.width - 2 * frame.border,
        height: box.height - 2 * frame.border,
      }
    : box;
  return {
    side,
    plain: false,
    box: inner,
    fit: framed ? 'cover' : 'contain',
    // `.photo-fundida .product-photo { mix-blend-mode: multiply }`, but not a cutout (BR-FOTO-006).
    multiply: look.foto === 'FUNDIDA' && !options.cutout,
    frame,
    backdropSvg: svgOf(side, defs, layers),
  };
}

/** Where a photo of this size goes inside the box (cover crops it, contain sits it on the floor). */
export function placement(box: Box, fit: 'cover' | 'contain', width: number, height: number) {
  const scale =
    fit === 'cover'
      ? Math.max(box.width / width, box.height / height)
      : Math.min(box.width / width, box.height / height);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  // contain: bottom center (`object-position: 50% 100%`); cover: centered, then cropped to the box.
  const left = box.left + Math.round((box.width - w) / 2);
  const top =
    fit === 'contain' ? box.top + box.height - h : box.top + Math.round((box.height - h) / 2);
  return { width: w, height: h, left, top };
}

/** A rounded rectangle to cut the photo of a frame with. */
export const roundedMask = (width: number, height: number, radius: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="${radius}" fill="#fff"/></svg>`;

const clamp = (v: number) => Math.min(255, Math.max(0, v));

/**
 * The adjustment on raw pixels, in the order the store's CSS filter applies it: brightness,
 * contrast, saturate (the CSS matrix), then the warmth matrix of the web's `warmthMatrix`.
 * Each step is clamped like a filter. Alpha, when there is one, is left alone.
 */
export function adjustPixels(data: Uint8Array | Buffer, channels: number, ajuste: Ajuste | null) {
  if (!ajuste) return;
  const b = 1 + ajuste.brillo / 100;
  const c = 1 + ajuste.contraste / 100;
  const s = 1 + ajuste.saturacion / 100;
  const t = Math.max(-20, Math.min(20, ajuste.calidez)) / 20;
  const warm = [1 + 0.12 * t, 1 + 0.03 * t, 1 - 0.12 * t];
  // Brightness then contrast depend on one channel only: a table of 256 values.
  const tone = new Float64Array(256);
  for (let v = 0; v < 256; v += 1) tone[v] = clamp((clamp(v * b) - 127.5) * c + 127.5);
  if (s === 1) {
    // Without saturation each channel is a table to the end: three lookups per pixel.
    const out = warm.map((w) => Uint8Array.from(tone, (v) => Math.round(clamp(v * w))));
    for (let i = 0; i + 2 < data.length; i += channels) {
      data[i] = out[0][data[i]];
      data[i + 1] = out[1][data[i + 1]];
      data[i + 2] = out[2][data[i + 2]];
    }
    return;
  }
  const [m00, m01, m02] = [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s];
  const [m10, m11, m12] = [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s];
  const [m20, m21, m22] = [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s];
  const [w0, w1, w2] = warm;
  for (let i = 0; i + 2 < data.length; i += channels) {
    const r = tone[data[i]];
    const g = tone[data[i + 1]];
    const bl = tone[data[i + 2]];
    data[i] = Math.round(clamp(clamp(m00 * r + m01 * g + m02 * bl) * w0));
    data[i + 1] = Math.round(clamp(clamp(m10 * r + m11 * g + m12 * bl) * w1));
    data[i + 2] = Math.round(clamp(clamp(m20 * r + m21 * g + m22 * bl) * w2));
  }
}

/** The look of a brand's style: what of it changes the file. */
export const lookOf = (style: ProductStyle): Look => ({
  foto: style.foto,
  fondo: style.fondo,
  color: style.color,
  intensidad: style.intensidad,
  luz: style.luz,
  sombra: style.sombra,
  efecto3d: style.efecto3d,
});

/**
 * BR-FOTO-008 — the fingerprint of a styled file: the drawing's rules, the image it starts from
 * (the original or its cutout, each a file that never changes), the adjustment, the look and the
 * colors. A different one means the stored file is out of date.
 */
export function styleFingerprint(input: {
  source: string;
  ajuste: Ajuste | null;
  look: Look;
  paleta: Palette | null;
}): string {
  const { ajuste } = input;
  const levels = ajuste
    ? [ajuste.brillo, ajuste.contraste, ajuste.saturacion, ajuste.calidez]
    : null;
  const colors = styleColors(input.look, input.paleta);
  return createHash('sha256')
    .update(JSON.stringify([RENDER_VERSION, input.source, levels, input.look, colors]))
    .digest('hex')
    .slice(0, 24);
}
