import type { Palette } from './marca';

/**
 * OR-B4-069 — the logos drawn with AI, as the API sends them (src/negocio/logo-ia.ts): shapes with
 * a color role. The browser paints them with the store's palette and writes the Business's name;
 * the one chosen is uploaded as any other logo.
 */
export const LOGO_STYLES = [
  { id: 'SIMPLE', nombre: 'Simple' },
  { id: 'MODERNO', nombre: 'Moderno' },
  { id: 'CLASICO', nombre: 'Clásico' },
  { id: 'DIVERTIDO', nombre: 'Divertido' },
] as const;
export const LOGO_BRIEF_MAX = 200;

type LogoColor = 'PRIMARIO' | 'CLARO' | 'SUAVE';
export type LogoDrawing = {
  forma: 'CIRCULO' | 'CUADRADO';
  fondo: 'PRIMARIO' | 'SUAVE';
  idea: string;
  trazos: { d: string; color: LogoColor }[];
};
export type LogoAiStatus = { disponible: boolean; plan: string; cupo: number | null; usados: number };
export type LogoAiAnswer = { opciones: LogoDrawing[]; cupo: number | null; usados: number };

/** «Te quedan 2 de 3 pedidos este mes en tu plan Negocio.»; nothing to count in Holding. */
export function logosLeft({ cupo, usados, plan }: Omit<LogoAiStatus, 'disponible'>) {
  if (cupo === null) return null;
  const left = Math.max(0, cupo - usados);
  if (left === 0) return `Ya usaste los ${cupo} pedidos de este mes de tu plan ${plan}. El mes que viene tenés de nuevo.`;
  return `Te ${left === 1 ? 'queda' : 'quedan'} ${left} de ${cupo} pedidos este mes en tu plan ${plan}. Cada pedido trae hasta 4 logos.`;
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

/** Paints a logo on a square canvas of `size` pixels. A null name leaves only the drawing. */
export function paintLogo(ctx: CanvasRenderingContext2D, size: number, logo: LogoDrawing, paleta: Palette, nombre: string | null) {
  const colors: Record<LogoColor, string> = { PRIMARIO: paleta.primario, CLARO: paleta.sobrePrimario, SUAVE: paleta.suave };
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.scale(size / 100, size / 100);
  ctx.beginPath();
  if (logo.forma === 'CIRCULO') ctx.arc(50, 50, 50, 0, Math.PI * 2);
  else ctx.roundRect(0, 0, 100, 100, 20);
  ctx.fillStyle = colors[logo.fondo];
  ctx.fill();

  // The drawing's own 100×100 canvas, centered; with the name it goes smaller and higher.
  const side = nombre ? 46 : 62;
  ctx.save();
  ctx.translate(50 - side / 2, nombre ? 15 : 50 - side / 2);
  ctx.scale(side / 100, side / 100);
  ctx.beginPath();
  ctx.rect(0, 0, 100, 100);
  ctx.clip();
  for (const { d, color } of logo.trazos) {
    ctx.fillStyle = colors[color];
    ctx.fill(new Path2D(d));
  }
  ctx.restore();

  if (nombre) {
    const lines = nameLines(nombre);
    const room = logo.forma === 'CIRCULO' ? 64 : 84;
    ctx.fillStyle = logo.fondo === 'PRIMARIO' ? colors.CLARO : colors.PRIMARIO;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 10px ${FONT}`;
    const widest = Math.max(...lines.map((line) => ctx.measureText(line).width));
    const px = Math.min(lines.length > 1 ? 9.5 : 13, (10 * room) / Math.max(widest, 1));
    ctx.font = `800 ${px}px ${FONT}`;
    lines.forEach((line, i) => ctx.fillText(line, 50, 74 + (i - (lines.length - 1) / 2) * px * 1.15));
  }
  ctx.restore();
}

const LOGO_FILE_SIDE = 512;

/** The chosen logo as a PNG, ready to upload. */
export async function logoFile(logo: LogoDrawing, paleta: Palette, nombre: string | null): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = LOGO_FILE_SIDE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  paintLogo(ctx, LOGO_FILE_SIDE, logo, paleta, nombre);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
