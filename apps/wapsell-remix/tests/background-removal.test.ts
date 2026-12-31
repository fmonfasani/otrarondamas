import { describe, expect, it } from 'vitest';
import {
  BRUSH_ERASE,
  BRUSH_KEEP,
  autoAlpha,
  borderColors,
  contentBox,
  dropIslands,
  finalAlpha,
  floodBackground,
  paintBrush,
  prepare,
  toLab,
  workSize,
} from '../app/utils/background-removal';

// SSD-CAT-FOTO-001 §26.1 — taking the background out without AI, on synthetic photos.
type Pixel = [number, number, number];
const photo = (width: number, height: number, paint: (x: number, y: number) => Pixel) => {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      rgba.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return rgba;
};
const W = 60;
const H = 60;
const inBox = (x: number, y: number, x0: number, y0: number, x1: number, y1: number) => x >= x0 && x < x1 && y >= y0 && y < y1;
const at = (alpha: ArrayLike<number>, x: number, y: number) => alpha[y * W + x];

describe('taking the background out (D-FOTO-04)', () => {
  it('converts colors to Lab', () => {
    expect(toLab(255, 255, 255)[0]).toBeCloseTo(100, 0);
    expect(toLab(0, 0, 0)[0]).toBeCloseTo(0, 5);
  });

  it('takes a plain background and keeps the product, with a soft edge', () => {
    const rgba = photo(W, H, (x, y) => (inBox(x, y, 20, 15, 40, 50) ? [200, 30, 30] : [245, 245, 245]));
    const { dist, hard } = prepare(rgba, W, H);
    expect(hard).toBe(false);
    const alpha = autoAlpha(dist, W, H, 22);
    expect(at(alpha, 2, 2)).toBe(0);
    expect(at(alpha, 30, 30)).toBe(255);
    // The edge pixel is between the two.
    expect(at(alpha, 20, 30)).toBeGreaterThan(0);
    expect(at(alpha, 20, 30)).toBeLessThan(255);
  });

  it('keeps a white label inside the product: only what touches the border goes', () => {
    const rgba = photo(W, H, (x, y) => {
      if (inBox(x, y, 27, 27, 33, 33)) return [245, 245, 245]; // white label
      if (inBox(x, y, 20, 20, 40, 40)) return [30, 60, 200];
      return [245, 245, 245];
    });
    const { dist } = prepare(rgba, W, H);
    const alpha = autoAlpha(dist, W, H, 22);
    expect(at(alpha, 30, 30)).toBe(255);
    expect(at(alpha, 5, 5)).toBe(0);
  });

  it('handles a two-tone background (wall and table)', () => {
    const rgba = photo(W, H, (x, y) => {
      if (inBox(x, y, 22, 18, 38, 48)) return [20, 120, 40];
      return y < 30 ? [230, 225, 210] : [140, 100, 70];
    });
    const { centers } = borderColors(rgba, W, H);
    expect(centers.length).toBeGreaterThanOrEqual(2);
    const alpha = autoAlpha(prepare(rgba, W, H).dist, W, H, 22);
    expect(at(alpha, 3, 5)).toBe(0);
    expect(at(alpha, 3, 55)).toBe(0);
    expect(at(alpha, 30, 30)).toBe(255);
  });

  it('takes more background as the slider goes up', () => {
    const rgba = photo(W, H, (x, y) => (inBox(x, y, 20, 20, 40, 40) ? [215, 215, 215] : [245, 245, 245]));
    const { dist } = prepare(rgba, W, H);
    expect(at(autoAlpha(dist, W, H, 8), 30, 30)).toBe(255);
    expect(at(autoAlpha(dist, W, H, 40), 30, 30)).toBe(0);
  });

  it('says when the border is busy (a table with things on it)', () => {
    const rgba = photo(W, H, (x, y) => [(x * 37) % 256, (y * 53) % 256, ((x + y) * 29) % 256]);
    expect(prepare(rgba, W, H).hard).toBe(true);
  });

  it('floods only from the border', () => {
    const dist = new Float32Array(9).fill(0);
    dist[4] = 0; // the center is like the background but the ring around it is not
    for (const i of [1, 3, 5, 7]) dist[i] = 99;
    const background = floodBackground(dist, 3, 3, 10);
    expect(Array.from(background)).toEqual([1, 0, 1, 0, 0, 0, 1, 0, 1]);
  });

  it('turns loose bits into background', () => {
    const background = new Uint8Array(100).fill(1);
    background[0] = 0; // a speck
    for (let y = 3; y < 8; y++) for (let x = 3; x < 8; x++) background[y * 10 + x] = 0; // the product
    const out = dropIslands(background, 10, 10, 3);
    expect(out[0]).toBe(1);
    expect(out[55]).toBe(0);
  });

  it('lets the brush erase and restore over the automatic result', () => {
    const auto = new Uint8ClampedArray([255, 255, 0, 0]);
    const brush = new Uint8Array([BRUSH_ERASE, 0, BRUSH_KEEP, 0]);
    expect(Array.from(finalAlpha(auto, brush))).toEqual([0, 255, 255, 0]);
    const big = new Uint8Array(100);
    const box = paintBrush(big, 10, 10, 5, 5, 2, BRUSH_KEEP);
    expect(big[55]).toBe(BRUSH_KEEP);
    expect(big[0]).toBe(0);
    expect(box).toEqual({ x: 3, y: 3, width: 5, height: 5 });
  });

  it('crops to what stays, with a margin, and works at a reasonable size', () => {
    const alpha = new Uint8ClampedArray(W * H);
    for (let y = 20; y < 40; y++) for (let x = 10; x < 30; x++) alpha[y * W + x] = 255;
    expect(contentBox(alpha, W, H, 0.1)).toEqual({ x: 8, y: 18, width: 24, height: 24 });
    expect(contentBox(new Uint8ClampedArray(W * H), W, H)).toBeNull();
    expect(workSize(3200, 1600)).toEqual({ width: 1600, height: 800 });
    expect(workSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
