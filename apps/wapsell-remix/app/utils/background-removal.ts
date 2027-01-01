/**
 * SSD-CAT-FOTO-001 §26.1 (D-FOTO-04: in the browser, without AI) — takes the background out of a
 * product photo. Pure: it works on the pixels (RGBA, as a canvas gives them) and returns which
 * ones are background; the screen and the worker only move data in and out.
 *
 * 1. The colors of the border (2% of each side) are grouped in up to 3 dominant colors (k-means in
 *    Lab, the space where a distance is what the eye sees).
 * 2. Each pixel gets its distance to the nearest of them (computed once per photo).
 * 3. Background is what is near those colors AND touches the border through pixels like it (flood
 *    fill), so a white label inside a product on a white table stays.
 * 4. Small loose bits of «product» are background too; the edge is softened by a pixel.
 */

/** «How much background to take»: the most a pixel can differ from the border to go. */
export const THRESHOLD_MIN = 5;
export const THRESHOLD_MAX = 60;
export const THRESHOLD_DEFAULT = 22;
/** Working size: the longest side, in pixels (BR-FOTO-003 allows up to 2000). */
export const WORK_MAX_SIDE = 1600;
/** Loose bits smaller than this part of the photo are taken as background. */
export const ISLAND_SHARE = 0.002;
/** Borders whose colors are this spread out are hard (a table with things, a room). */
export const HARD_SPREAD = 18;

export type Lab = [number, number, number];

/** sRGB (0..255) to CIE Lab (D65). */
export function toLab(r: number, g: number, b: number): Lab {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const R = lin(r);
  const G = lin(g);
  const B = lin(b);
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

const distance = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Every pixel index on the border band of the photo. */
export function borderIndexes(width: number, height: number): number[] {
  const band = Math.max(1, Math.round(Math.min(width, height) * 0.02));
  const out: number[] = [];
  for (let y = 0; y < height; y++) {
    const edgeRow = y < band || y >= height - band;
    for (let x = 0; x < width; x++) {
      if (edgeRow || x < band || x >= width - band) out.push(y * width + x);
    }
  }
  return out;
}

/**
 * The dominant colors of the border (up to 3) and how spread out the border is (the mean distance
 * of its pixels to their nearest dominant color): a high spread is a hard background.
 */
export function borderColors(rgba: ArrayLike<number>, width: number, height: number): { centers: Lab[]; spread: number } {
  const all = borderIndexes(width, height);
  const step = Math.max(1, Math.floor(all.length / 4000));
  const samples: Lab[] = [];
  for (let i = 0; i < all.length; i += step) {
    const p = all[i] * 4;
    if (rgba[p + 3] < 16) continue; // already transparent: not a color of the background
    samples.push(toLab(rgba[p], rgba[p + 1], rgba[p + 2]));
  }
  if (!samples.length) return { centers: [], spread: 0 };
  // Start from three spread picks, then a few rounds of k-means.
  let centers: Lab[] = [samples[0], samples[Math.floor(samples.length / 3)], samples[Math.floor((2 * samples.length) / 3)]];
  for (let round = 0; round < 8; round++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const s of samples) {
      let best = 0;
      for (let c = 1; c < centers.length; c++) if (distance(s, centers[c]) < distance(s, centers[best])) best = c;
      sums[best][0] += s[0];
      sums[best][1] += s[1];
      sums[best][2] += s[2];
      sums[best][3] += 1;
    }
    centers = sums.filter((t) => t[3] > 0).map((t) => [t[0] / t[3], t[1] / t[3], t[2] / t[3]] as Lab);
  }
  // A center that covers almost nothing is noise (a cable, a shadow on the edge).
  const counts = centers.map(() => 0);
  let total = 0;
  for (const s of samples) {
    let best = 0;
    for (let c = 1; c < centers.length; c++) if (distance(s, centers[c]) < distance(s, centers[best])) best = c;
    counts[best] += 1;
    total += distance(s, centers[best]);
  }
  const kept = centers.filter((_, c) => counts[c] >= samples.length * 0.05);
  return { centers: kept.length ? kept : centers, spread: total / samples.length };
}

/** Each pixel's distance (Lab) to the nearest color of the background. Computed once per photo. */
export function distanceMap(rgba: ArrayLike<number>, width: number, height: number, centers: Lab[]): Float32Array {
  const out = new Float32Array(width * height);
  if (!centers.length) return out.fill(Infinity);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    if (rgba[p + 3] < 16) {
      out[i] = 0; // transparent pixels are background
      continue;
    }
    const lab = toLab(rgba[p], rgba[p + 1], rgba[p + 2]);
    let best = Infinity;
    for (const c of centers) best = Math.min(best, distance(lab, c));
    out[i] = best;
  }
  return out;
}

/** 1 for background: near the border colors and connected to the border through such pixels. */
export function floodBackground(dist: Float32Array, width: number, height: number, threshold: number): Uint8Array {
  const background = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  const push = (i: number) => {
    if (!background[i] && dist[i] < threshold) {
      background[i] = 1;
      queue[tail++] = i;
    }
  };
  for (let x = 0; x < width; x++) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    push(y * width);
    push(y * width + width - 1);
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % width;
    if (x > 0) push(i - 1);
    if (x < width - 1) push(i + 1);
    if (i >= width) push(i - width);
    if (i < width * (height - 1)) push(i + width);
  }
  return background;
}

/** Loose bits of «product» smaller than `minArea` pixels become background (dust, reflections). */
export function dropIslands(background: Uint8Array, width: number, height: number, minArea: number): Uint8Array {
  const out = background.slice();
  const seen = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const members: number[] = [];
  for (let start = 0; start < width * height; start++) {
    if (out[start] || seen[start]) continue;
    members.length = 0;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top > 0) {
      const i = stack[--top];
      members.push(i);
      const x = i % width;
      const near = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width];
      for (const n of near) {
        if (n >= 0 && n < width * height && !out[n] && !seen[n]) {
          seen[n] = 1;
          stack[top++] = n;
        }
      }
    }
    if (members.length < minArea) for (const i of members) out[i] = 1;
  }
  return out;
}

/** Alpha (0..255) from the background, with the edge softened by one pixel (3×3 average). */
export function softAlpha(background: Uint8Array, width: number, height: number): Uint8ClampedArray {
  const alpha = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          sum += background[yy * width + xx] ? 0 : 255;
          n += 1;
        }
      }
      alpha[y * width + x] = Math.round(sum / n);
    }
  }
  return alpha;
}

/** The automatic alpha for a «how much background» value: flood, loose bits, soft edge. */
export function autoAlpha(dist: Float32Array, width: number, height: number, threshold: number): Uint8ClampedArray {
  const background = floodBackground(dist, width, height, threshold);
  const cleaned = dropIslands(background, width, height, Math.max(1, Math.round(width * height * ISLAND_SHARE)));
  return softAlpha(cleaned, width, height);
}

/** What the brush did to a pixel: nothing, erased (background) or restored (product). */
export const BRUSH_NONE = 0;
export const BRUSH_ERASE = 1;
export const BRUSH_KEEP = 2;

/** The final alpha: the brush wins over the automatic one. */
export function finalAlpha(auto: Uint8ClampedArray, brush: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(auto.length);
  for (let i = 0; i < auto.length; i++) {
    out[i] = brush[i] === BRUSH_ERASE ? 0 : brush[i] === BRUSH_KEEP ? 255 : auto[i];
  }
  return out;
}

/** Paints a round brush stroke at (cx, cy); returns the box it touched, to redraw only that. */
export function paintBrush(brush: Uint8Array, width: number, height: number, cx: number, cy: number, radius: number, value: number) {
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(width - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.min(height - 1, Math.ceil(cy + radius));
  const r2 = radius * radius;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r2) brush[y * width + x] = value;
    }
  }
  return { x: x0, y: y0, width: Math.max(0, x1 - x0 + 1), height: Math.max(0, y1 - y0 + 1) };
}

/** The box around what stays (alpha > 0), with a margin (4% of its larger side); null when nothing stays. */
export function contentBox(alpha: ArrayLike<number>, width: number, height: number, margin = 0.04) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[y * width + x] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const pad = Math.round(Math.max(maxX - minX + 1, maxY - minY + 1) * margin);
  const x = Math.max(0, minX - pad);
  const y = Math.max(0, minY - pad);
  return { x, y, width: Math.min(width, maxX + pad + 1) - x, height: Math.min(height, maxY + pad + 1) - y };
}

/** The working size of a photo: its own, or smaller so the longest side is WORK_MAX_SIDE. */
export function workSize(width: number, height: number, max = WORK_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Everything the screen needs once per photo: distances, and whether the background is hard. */
export function prepare(rgba: ArrayLike<number>, width: number, height: number) {
  const { centers, spread } = borderColors(rgba, width, height);
  return { dist: distanceMap(rgba, width, height, centers), hard: spread > HARD_SPREAD };
}
