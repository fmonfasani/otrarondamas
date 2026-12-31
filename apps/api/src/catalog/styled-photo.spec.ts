import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import sharp from 'sharp';
import { paletteOf } from '../negocio/paletas';
import { productStyleOf } from '../negocio/publicacion';
import {
  adjustPixels,
  backdropColor,
  gradientLine,
  lookOf,
  placement,
  styledPlan,
  styleFingerprint,
  STYLED_SIDE,
  type Look,
} from './styled-photo';
import { renderStyled } from './styled-photo.service';

// SSD-CAT-FOTO-001 PR-FOTO-05 (D-FOTO-05) — the styled file: the store's rules on a square.
const naranja = paletteOf('naranja');
const look = (over: Partial<Look> = {}): Look =>
  lookOf(productStyleOf({ foto: 'FUNDIDA', fondo: 'LISO', intensidad: 60, ...over }));
const neutral = { brillo: 0, contraste: 0, saturacion: 0, calidez: 0, fondoSugerido: null };

/** A product: a dark red square in the middle of a white photo (or a transparent cutout). */
async function product(cutout = false) {
  const side = 400;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}">${
    cutout ? '' : `<rect width="${side}" height="${side}" fill="#ffffff"/>`
  }<rect x="120" y="120" width="160" height="160" fill="#a01010"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function pixel(jpeg: Buffer, x: number, y: number) {
  const { data, info } = await sharp(jpeg).raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return [data[i], data[i + 1], data[i + 2]];
}
const near = (a: number[], b: number[], tolerance = 8) =>
  a.every((v, i) => Math.abs(v - b[i]) <= tolerance);
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

describe('styled photo plan', () => {
  it('backdropColor stays light and grows with the intensity, like the web', () => {
    expect(backdropColor('#ea580c', 0)).toBe('#ffffff');
    const light = hex(backdropColor('#ea580c', 50));
    const strong = hex(backdropColor('#ea580c', 100));
    expect(strong[2]).toBeLessThan(light[2]);
    expect(Math.min(...strong)).toBeGreaterThan(120);
  });

  it('gradientLine turns a CSS angle into SVG points', () => {
    expect(gradientLine(180)).toEqual({ x1: 0.5, y1: 0, x2: 0.5, y2: 1 });
    expect(gradientLine(90)).toEqual({ x1: 0, y1: 0.5, x2: 1, y2: 0.5 });
  });

  it('LLENA, or a store without a color, fills the square with the photo', () => {
    const plan = styledPlan(look({ foto: 'LLENA' }), naranja, { cutout: false });
    expect(plan).toMatchObject({
      plain: true,
      fit: 'cover',
      box: { left: 0, top: 0, width: STYLED_SIDE },
    });
    expect(styledPlan(look(), null, { cutout: false }).plain).toBe(true);
  });

  it('FUNDIDA sits the photo on the floor, blended unless it is a cutout', () => {
    const plan = styledPlan(look(), naranja, { cutout: false });
    expect(plan).toMatchObject({ plain: false, fit: 'contain', multiply: true, frame: null });
    // inset 9%.
    expect(plan.box).toEqual({ left: 97, top: 97, width: 886, height: 886 });
    expect(styledPlan(look(), naranja, { cutout: true }).multiply).toBe(false);
    // Floating: inset 5% 9% 13%.
    expect(styledPlan(look({ efecto3d: 'FLOTANTE' }), naranja, { cutout: true }).box).toEqual({
      left: 97,
      top: 54,
      width: 886,
      height: 886,
    });
  });

  it('MARCO frames the photo on the card color, with the frame inside the box', () => {
    const plan = styledPlan(look({ foto: 'MARCO', sombra: 'MARCADA' }), naranja, { cutout: false });
    expect(plan.fit).toBe('cover');
    expect(plan.frame).toEqual({ border: 18, radius: 54 });
    expect(plan.box.left).toBe(Math.round(STYLED_SIDE * 0.11) + 18);
    expect(plan.backdropSvg).toContain('#fffefd');
    expect(plan.backdropSvg).toContain('feGaussianBlur');
  });

  it('a 3D effect without a shadow takes the soft one; no shadow draws no floor', () => {
    expect(
      styledPlan(look({ efecto3d: 'FLOTANTE' }), naranja, { cutout: true }).backdropSvg,
    ).toContain('opacity="0.6"');
    expect(
      styledPlan(look({ sombra: 'NINGUNA' }), naranja, { cutout: true }).backdropSvg,
    ).not.toContain('ellipse');
  });

  it('only colors computed here reach the SVG', () => {
    const svg = styledPlan(look({ color: 'red;"/><script>' } as never), naranja, {
      cutout: true,
    }).backdropSvg;
    expect(svg).not.toContain('script');
  });

  it('placement: contain sits on the floor, cover fills and is centered', () => {
    const box = { left: 100, top: 100, width: 800, height: 800 };
    expect(placement(box, 'contain', 400, 200)).toEqual({
      width: 800,
      height: 400,
      left: 100,
      top: 500,
    });
    expect(placement(box, 'cover', 400, 200)).toEqual({
      width: 1600,
      height: 800,
      left: -300,
      top: 100,
    });
  });

  it('adjustPixels follows the store: brightness, contrast, saturate, then warmth', () => {
    const gray = Buffer.from([150, 150, 150, 255]);
    adjustPixels(gray, 4, { ...neutral, calidez: 20 });
    // The web's warmth matrix at +20: red ×1.12, green ×1.03, blue ×0.88 (see tests/photo-adjust).
    expect([...gray]).toEqual([168, 155, 132, 255]);
    const bright = Buffer.from([100, 100, 100]);
    adjustPixels(bright, 3, { ...neutral, brillo: 30 });
    expect([...bright]).toEqual([130, 130, 130]);
    const red = Buffer.from([200, 100, 100]);
    adjustPixels(red, 3, { ...neutral, saturacion: -30 });
    expect(red[0] - red[1]).toBeLessThan(100);
    const same = Buffer.from([10, 20, 30]);
    adjustPixels(same, 3, null);
    expect([...same]).toEqual([10, 20, 30]);
  });

  it('the fingerprint changes with the source, the adjustment, the look and the colors', () => {
    const base = { source: 'b/1.jpg', ajuste: null, look: look(), paleta: naranja };
    const hash = styleFingerprint(base);
    expect(hash).toMatch(/^[0-9a-f]{24}$/);
    expect(styleFingerprint({ ...base })).toBe(hash);
    expect(styleFingerprint({ ...base, source: 'b/1.png' })).not.toBe(hash);
    expect(styleFingerprint({ ...base, ajuste: { ...neutral, brillo: 5 } })).not.toBe(hash);
    expect(styleFingerprint({ ...base, look: look({ luz: 'ARRIBA' }) })).not.toBe(hash);
    expect(styleFingerprint({ ...base, paleta: paletteOf('verde') })).not.toBe(hash);
    // The suggested backdrop is only a suggestion: it does not change the file.
    expect(styleFingerprint({ ...base, ajuste: { ...neutral, fondoSugerido: '#f5efe6' } })).toBe(
      styleFingerprint({ ...base, ajuste: { ...neutral } }),
    );
  });
});

describe('renderStyled (sharp)', () => {
  // Real image work: CI runs many suites at once, so 5 s is not enough for these.
  jest.setTimeout(30000);
  const samples = process.env.STYLED_SAMPLES_DIR;
  const keep = async (name: string, jpeg: Buffer) => {
    if (samples) await fs.writeFile(path.join(samples, `${name}.jpg`), jpeg);
  };

  it('draws a square JPEG with the backdrop around the cutout and the product in it', async () => {
    const jpeg = await renderStyled(await product(true), {
      look: look({ sombra: 'MARCADA' }),
      paleta: naranja,
      cutout: true,
      ajuste: null,
    });
    await keep('fundida-recorte', jpeg);
    const meta = await sharp(jpeg).metadata();
    expect(meta).toMatchObject({ format: 'jpeg', width: STYLED_SIDE, height: STYLED_SIDE });
    expect(near(await pixel(jpeg, 20, 20), hex(backdropColor(naranja.primario, 60)))).toBe(true);
    // The product, at the bottom center: its middle is dark red.
    const middle = await pixel(jpeg, 540, 983 - 443);
    expect(middle[0]).toBeGreaterThan(130);
    expect(middle[1]).toBeLessThan(40);
  });

  it('FUNDIDA with its white background: the white melts into the backdrop', async () => {
    const jpeg = await renderStyled(await product(false), {
      look: look(),
      paleta: naranja,
      cutout: false,
      ajuste: null,
    });
    await keep('fundida-multiply', jpeg);
    // Inside the photo's box, where the photo is white, the backdrop shows.
    expect(near(await pixel(jpeg, 150, 900), hex(backdropColor(naranja.primario, 60)), 10)).toBe(
      true,
    );
  });

  it('LLENA fills the square; the adjustment is applied to the photo', async () => {
    const jpeg = await renderStyled(await product(false), {
      look: look({ foto: 'LLENA' }),
      paleta: naranja,
      cutout: false,
      ajuste: { ...neutral, calidez: 20 },
    });
    await keep('llena-calida', jpeg);
    // White stays at the top for red; blue goes down with the warmth.
    const corner = await pixel(jpeg, 20, 20);
    expect(corner[0]).toBeGreaterThan(245);
    expect(corner[2]).toBeLessThan(235);
  });

  it('MARCO: the frame and its shadow, the photo cut with round corners', async () => {
    const style = { foto: 'MARCO', fondo: 'DEGRADE', luz: 'LATERAL', sombra: 'MARCADA' } as const;
    const jpeg = await renderStyled(await product(false), {
      look: look(style),
      paleta: naranja,
      cutout: false,
      ajuste: null,
    });
    await keep('marco', jpeg);
    const box = styledPlan(look(style), naranja, { cutout: false }).box;
    // The card's border, just outside the photo.
    expect(near(await pixel(jpeg, 540, box.top - 9), [255, 254, 253], 6)).toBe(true);
    for (const [name, extra] of [
      ['estudio', { fondo: 'ESTUDIO', luz: 'ARRIBA', sombra: 'MARCADA' }],
      ['flotante', { fondo: 'DEGRADE', luz: 'CENTRO', sombra: 'MARCADA', efecto3d: 'FLOTANTE' }],
      [
        'perspectiva',
        {
          foto: 'MARCO',
          fondo: 'DEGRADE',
          intensidad: 100,
          luz: 'LATERAL',
          sombra: 'MARCADA',
          efecto3d: 'GIRADO',
        },
      ],
    ] as const) {
      const sample = await renderStyled(await product(true), {
        look: look(extra as Partial<Look>),
        paleta: naranja,
        cutout: true,
        ajuste: null,
      });
      expect((await sharp(sample).metadata()).width).toBe(STYLED_SIDE);
      await keep(name, sample);
    }
  });
});
