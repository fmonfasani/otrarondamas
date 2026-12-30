import type { LogoFill, LogoLetters, LogoShape, Palette } from './marca';

/**
 * OR-B4-071 — the shapes of a logo, as path data on a 100×100 canvas, for the logo Wapsell draws
 * (SVG) and for the ones drawn with AI (canvas). `room` is the width a line of text has at the
 * bottom of the shape.
 */
export const SHAPES: Record<LogoShape, { nombre: string; d: string; room: number }> = {
  CIRCULO: {
    nombre: 'Círculo',
    d: 'M2 50 A48 48 0 0 1 98 50 A48 48 0 0 1 2 50 Z',
    room: 64,
  },
  CUADRADO: {
    nombre: 'Cuadrado',
    d: 'M24 2 L76 2 A22 22 0 0 1 98 24 L98 76 A22 22 0 0 1 76 98 L24 98 A22 22 0 0 1 2 76 L2 24 A22 22 0 0 1 24 2 Z',
    room: 84,
  },
  INCLINADO: {
    nombre: 'Inclinado',
    d: 'M8.3 36.4 Q4.9 20.7 20.6 17.4 L63.6 8.3 Q79.3 4.9 82.6 20.6 L91.7 63.6 Q95.1 79.3 79.4 82.6 L36.4 91.7 Q20.7 95.1 17.4 79.4 Z',
    room: 62,
  },
  HEXAGONO: {
    nombre: 'Hexágono',
    d: 'M42.2 4.5 Q50 0 57.8 4.5 L85.5 20.5 Q93.3 25 93.3 34 L93.3 66 Q93.3 75 85.5 79.5 L57.8 95.5 Q50 100 42.2 95.5 L14.5 79.5 Q6.7 75 6.7 66 L6.7 34 Q6.7 25 14.5 20.5 Z',
    room: 66,
  },
  ESCUDO: {
    nombre: 'Escudo',
    d: 'M50 2 C62 10 78 13 93 13 L93 50 C93 75 75 91 50 98 C25 91 7 75 7 50 L7 13 C22 13 38 10 50 2 Z',
    room: 62,
  },
  SELLO: {
    nombre: 'Sello',
    d: 'M92.5 50 A8.6 8.6 0 0 1 89.3 66.3 A8.6 8.6 0 0 1 80.1 80.1 A8.6 8.6 0 0 1 66.3 89.3 A8.6 8.6 0 0 1 50 92.5 A8.6 8.6 0 0 1 33.7 89.3 A8.6 8.6 0 0 1 19.9 80.1 A8.6 8.6 0 0 1 10.7 66.3 A8.6 8.6 0 0 1 7.5 50 A8.6 8.6 0 0 1 10.7 33.7 A8.6 8.6 0 0 1 19.9 19.9 A8.6 8.6 0 0 1 33.7 10.7 A8.6 8.6 0 0 1 50 7.5 A8.6 8.6 0 0 1 66.3 10.7 A8.6 8.6 0 0 1 80.1 19.9 A8.6 8.6 0 0 1 89.3 33.7 A8.6 8.6 0 0 1 92.5 50 Z',
    room: 62,
  },
  FLOR: {
    nombre: 'Flor',
    d: 'M87 50 A14.7 14.7 0 0 1 76.2 76.2 A14.7 14.7 0 0 1 50 87 A14.7 14.7 0 0 1 23.8 76.2 A14.7 14.7 0 0 1 13 50 A14.7 14.7 0 0 1 23.8 23.8 A14.7 14.7 0 0 1 50 13 A14.7 14.7 0 0 1 76.2 23.8 A14.7 14.7 0 0 1 87 50 Z',
    room: 58,
  },
  HOJA: {
    nombre: 'Hoja',
    d: 'M50 2 L88 2 A10 10 0 0 1 98 12 L98 50 A48 48 0 0 1 50 98 L12 98 A10 10 0 0 1 2 88 L2 50 A48 48 0 0 1 50 2 Z',
    room: 70,
  },
  ARCO: {
    nombre: 'Arco',
    d: 'M10 50 A40 40 0 0 1 90 50 L90 88 A10 10 0 0 1 80 98 L20 98 A10 10 0 0 1 10 88 Z',
    room: 70,
  },
};

export const FILL_LABELS: Record<LogoFill, string> = { PLENO: 'Lleno', SUAVE: 'Suave', CONTORNO: 'Contorno' };
export const LETTER_LABELS: Record<LogoLetters, string> = { MODERNA: 'Moderna', CLASICA: 'Clásica', INCLINADA: 'Inclinada' };

const SANS = 'Inter, system-ui, sans-serif';
export const LETTERS: Record<LogoLetters, { family: string; weight: number; italic: boolean }> = {
  MODERNA: { family: SANS, weight: 800, italic: false },
  CLASICA: { family: "Georgia, 'Times New Roman', serif", weight: 700, italic: false },
  INCLINADA: { family: SANS, weight: 800, italic: true },
};

/** How each fill is painted: the shape, its outline and what is written on it. */
export function fillColors(relleno: LogoFill, { primario, sobrePrimario, suave }: Palette) {
  if (relleno === 'PLENO') return { fondo: primario, borde: null, tinta: sobrePrimario };
  if (relleno === 'SUAVE') return { fondo: suave, borde: null, tinta: primario };
  return { fondo: '#ffffff', borde: primario, tinta: primario };
}
export const OUTLINE = 5;
