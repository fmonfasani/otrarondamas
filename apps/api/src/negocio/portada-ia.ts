import {
  briefLines,
  colorRule,
  shapesOf,
  STYLE_WORDS,
  type LogoDrawing,
  type LogoStyle,
  type Shape,
} from './logo-ia';

/**
 * OR-B4-070 — the cover of Inicio drawn with AI, the same way as the logos (OR-B4-069): the AI
 * answers shapes on a wide canvas, and Wapsell puts the colors and the Business's name in the
 * middle.
 */
export type CoverDrawing = { fondo: LogoDrawing['fondo']; idea: string; trazos: Shape[] };

type Direction = Pick<CoverDrawing, 'fondo'> & { pedido: string };

export const COVER_DIRECTIONS: readonly Direction[] = [
  {
    fondo: 'SUAVE',
    pedido: 'Una fila de productos del rubro apoyados sobre una misma línea, a los dos costados.',
  },
  {
    fondo: 'PRIMARIO',
    pedido: 'Un estampado de objetos chicos del rubro, repartidos con aire y de tamaños parecidos.',
  },
  {
    fondo: 'SUAVE',
    pedido: 'El frente o el mostrador de un local del rubro, con su toldo y sus estantes.',
  },
  {
    fondo: 'PRIMARIO',
    pedido: 'Una composición geométrica y abstracta, con figuras grandes que sugieran el rubro.',
  },
];

const MAX_SHAPES = 40;

/** What is asked for one cover. Never the Business's name: Wapsell writes it itself. */
export function coverInstructions(brief: string, style: LogoStyle, direction: Direction): string {
  return [
    'Sos una persona que ilustra. Dibujá la portada ancha de un comercio, como un banner.',
    ...briefLines(brief),
    `Estilo: ${STYLE_WORDS[style]}.`,
    `Idea para este dibujo: ${direction.pedido}`,
    'Reglas:',
    '- Lienzo de 400 de ancho por 100 de alto, con el origen arriba a la izquierda.',
    '- El centro, entre x=125 y x=275, queda vacío: ahí va el nombre del comercio.',
    '- En el celular solo se ve entre x=75 y x=325: poné lo más importante entre 78 y 122 y entre 278 y 322, y completá los extremos con más dibujo.',
    `- Entre 6 y ${MAX_SHAPES} trazos. Cada uno es el atributo «d» de un path de SVG, cerrado, que se pinta relleno y en orden: los últimos tapan a los primeros. No hay contornos: una línea se dibuja como una figura fina.`,
    '- Los dos costados tienen un peso parecido. Figuras claras, sin detalles muy finos.',
    colorRule(direction.fondo),
    '- Sin letras, números ni palabras. Sin el fondo: ya está puesto.',
    '- No copies el logo, el envase ni el personaje de ninguna marca que exista.',
    '- En «idea» poné en pocas palabras qué se ve, en español.',
  ].join('\n');
}

/** A usable cover, or null. */
export function coverOf(output: unknown, direction: Direction): CoverDrawing | null {
  const drawn = shapesOf(output, direction.fondo, MAX_SHAPES);
  return drawn && { fondo: direction.fondo, idea: drawn.idea || 'Portada', trazos: drawn.trazos };
}
