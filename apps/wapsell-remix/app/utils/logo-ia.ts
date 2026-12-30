import { fillColors, OUTLINE, SHAPES } from './logo-shapes';
import type { LogoFill, LogoShape, Palette } from './marca';

/**
 * OR-B4-069 — the logos drawn with AI, as the API sends them (src/negocio/logo-ia.ts): shapes with
 * a color role. The browser paints them with the store's palette and writes the Business's name;
 * the one chosen is uploaded as any other logo. The covers of Inicio (OR-B4-070) work the same way.
 */
export const LOGO_STYLES = [
  { id: 'SIMPLE', nombre: 'Simple' },
  { id: 'MODERNO', nombre: 'Moderno' },
  { id: 'CLASICO', nombre: 'Clásico' },
  { id: 'DIVERTIDO', nombre: 'Divertido' },
] as const;
export const LOGO_BRIEF_MAX = 200;

type LogoColor = 'PRIMARIO' | 'CLARO' | 'SUAVE';
type Shape = { d: string; color: LogoColor };
export type LogoDrawing = {
  forma: LogoShape;
  relleno: LogoFill;
  fondo: 'PRIMARIO' | 'SUAVE';
  idea: string;
  trazos: Shape[];
};
/** A cover: shapes on a 400×100 canvas, with the middle left for the name. */
export type CoverDrawing = { fondo: LogoDrawing['fondo']; idea: string; trazos: Shape[] };
export type LogoAiStatus = { disponible: boolean; plan: string; cupo: number | null; usados: number };
export type BrandAiAnswer = { opciones: LogoDrawing[] | CoverDrawing[]; cupo: number | null; usados: number };

/** «Te quedan 2 de 3 pedidos este mes en tu plan Negocio.»; nothing to count in Holding. */
export function logosLeft({ cupo, usados, plan }: Omit<LogoAiStatus, 'disponible'>) {
  if (cupo === null) return null;
  const left = Math.max(0, cupo - usados);
  if (left === 0) return `Ya usaste los ${cupo} pedidos de este mes de tu plan ${plan}. El mes que viene tenés de nuevo.`;
  return `Te ${left === 1 ? 'queda' : 'quedan'} ${left} de ${cupo} pedidos este mes en tu plan ${plan}. Cada pedido, de logo o de portada, trae hasta 4 opciones.`;
}

/** The name in one line, or in the two most even ones when it is long. */
export function nameLines(nombre: string): string[] {
  const words = nombre.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.join(' ').length <= 12) return [words.join(' ')];
  let best = [words.join(' ')];
  let size = Infinity;
  for (let i = 1; i < words.length; i += 1) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const longest = Math.max(lines[0].length, lines[1].length);
    if (longest < size) [best, size] = [lines, longest];
  }
  return best;
}

const FONT = 'Inter, system-ui, sans-serif';

const colorsOf = (paleta: Palette): Record<LogoColor, string> => ({
  PRIMARIO: paleta.primario,
  CLARO: paleta.sobrePrimario,
  SUAVE: paleta.suave,
});

/** Sets the font so the longest line fits in `room`, up to `max`; returns its size and width. */
function fitText(ctx: CanvasRenderingContext2D, lines: string[], room: number, max: number) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 10px ${FONT}`;
  const widest = Math.max(...lines.map((line) => ctx.measureText(line).width), 1);
  const px = Math.min(max, (10 * room) / widest);
  ctx.font = `800 ${px}px ${FONT}`;
  return { px, width: (widest * px) / 10 };
}

/** The lines one under the other, centered on (x, y). */
function writeLines(ctx: CanvasRenderingContext2D, lines: string[], x: number, y: number, px: number) {
  lines.forEach((line, i) => ctx.fillText(line, x, y + (i - (lines.length - 1) / 2) * px * 1.15));
}

/** Paints a cover `width` pixels wide and a quarter as high. */
export function paintCover(ctx: CanvasRenderingContext2D, width: number, cover: CoverDrawing, paleta: Palette, nombre: string) {
  const colors = colorsOf(paleta);
  ctx.save();
  ctx.scale(width / 400, width / 400);
  ctx.fillStyle = colors[cover.fondo];
  ctx.fillRect(0, 0, 400, 100);
  for (const { d, color } of cover.trazos) {
    ctx.fillStyle = colors[color];
    ctx.fill(new Path2D(d));
  }
  const lines = nameLines(nombre);
  const text = fitText(ctx, lines, 136, lines.length > 1 ? 20 : 26);
  // Whatever the drawing left behind the name is covered, so it can always be read.
  const box = { w: text.width + 14, h: lines.length * text.px * 1.15 + 12 };
  ctx.fillStyle = colors[cover.fondo];
  ctx.beginPath();
  ctx.roundRect(200 - box.w / 2, 50 - box.h / 2, box.w, box.h, 8);
  ctx.fill();
  ctx.fillStyle = cover.fondo === 'PRIMARIO' ? colors.CLARO : colors.PRIMARIO;
  writeLines(ctx, lines, 200, 50, text.px);
  ctx.restore();
}

/** Paints a logo on a square canvas of `size` pixels. A null name leaves only the drawing. */
export function paintLogo(ctx: CanvasRenderingContext2D, size: number, logo: LogoDrawing, paleta: Palette, nombre: string | null) {
  const colors = colorsOf(paleta);
  const shape = SHAPES[logo.forma];
  const { fondo, borde, tinta } = fillColors(logo.relleno, paleta);
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.scale(size / 100, size / 100);
  const outline = new Path2D(shape.d);
  ctx.save();
  if (borde) {
    ctx.translate(3, 3);
    ctx.scale(0.94, 0.94);
  }
  ctx.fillStyle = fondo;
  ctx.fill(outline);
  if (borde) {
    ctx.strokeStyle = borde;
    ctx.lineWidth = OUTLINE;
    ctx.stroke(outline);
  }
  ctx.restore();

  // The drawing's own 100×100 canvas, centered; with the name it goes smaller and higher.
  const side = nombre ? 44 : 58;
  ctx.save();
  ctx.translate(50 - side / 2, nombre ? 15 : 50 - side / 2);
  ctx.scale(side / 100, side / 100);
  ctx.beginPath();
  ctx.rect(0, 0, 100, 100);
  ctx.clip();
  for (const { d, color } of logo.trazos) {
    // An outline has nothing behind: its cut-outs are white, and its details soft.
    const role = borde && color !== 'PRIMARIO' ? (color === 'SUAVE' ? 'CLARO' : 'SUAVE') : color;
    ctx.fillStyle = colors[role];
    ctx.fill(new Path2D(d));
  }
  ctx.restore();

  if (nombre) {
    const lines = nameLines(nombre);
    ctx.fillStyle = tinta;
    writeLines(ctx, lines, 50, 72, fitText(ctx, lines, shape.room, lines.length > 1 ? 9.5 : 13).px);
  }
  ctx.restore();
}

export type Size = { width: number; height: number };
export const LOGO_SIZE: Size = { width: 512, height: 512 };
export const COVER_SIZE: Size = { width: 1600, height: 400 };

/** What `paint` draws, as a PNG ready to upload. */
export async function paintedFile(size: Size, paint: (ctx: CanvasRenderingContext2D, width: number) => void): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  paint(ctx, size.width);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
