import type { QuantityExample, QuantityFormat } from './quantity-format';

/**
 * Plan v2 stage I (Owner 2026-12-29: «Sí, pasarle lo aprendido»): what Wapsell already learned of a
 * supplier, as a few lines added to the reading instructions when the supplier is known before the
 * reading. Only what the supplier prints on its own documents (its codes, its descriptions, how it
 * writes quantities): never the Business's name, prices or products. Capped so a reading costs a few
 * hundred tokens more at most.
 */

export const MAX_HINT_CODES = 40;
export const MAX_HINT_COMBOS = 15;
const MAX_HINT_EXAMPLES = 3;
const MAX_DESCRIPTION = 40;

export interface SupplierHintsInput {
  formato: QuantityFormat | null;
  ejemplos: QuantityExample[];
  /** Codes already matched, most recently bought first. */
  codigos: { codigo: string; descripcion: string | null }[];
  combos: { codigo: string; descripcion: string }[];
}

const FORMAT_LINE: Record<QuantityFormat, string> = {
  UNIDADES: 'la cantidad impresa son unidades ("3.000" o "3,00" es 3 unidades).',
  BULTOS_PUNTO_UNIDADES:
    'la cantidad se imprime como bultos.unidades ("0.003" es 3 unidades sueltas y "1.000" es 1 bulto): copiá cantidadTexto exacto, con todos sus ceros.',
  COLUMNA_UNIDAD:
    'bultos y unidades van en dos columnas: en cantidadTexto poné las dos, en el orden impreso ("0 14").',
};

/** One line of the prompt: no line breaks and nothing longer than it needs to be. */
function oneLine(text: string, max: number) {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? clean.slice(0, max).trimEnd() : clean;
}

function units(example: QuantityExample) {
  const box = example.porBulto ? ` (bulto de ${example.porBulto})` : '';
  return `"${oneLine(example.texto, 20)}" = ${example.unidades} unidades${box}`;
}

/** The added instructions, or null when nothing was learned yet (the reading stays as before). */
export function supplierHints(input: SupplierHintsInput): string | null {
  const parts: string[] = [];
  if (input.formato) {
    const examples = input.ejemplos.slice(0, MAX_HINT_EXAMPLES).map(units);
    parts.push(
      `- Cantidades: ${FORMAT_LINE[input.formato]}` +
        (examples.length ? ` Ejemplos ya confirmados: ${examples.join('; ')}.` : ''),
    );
  }
  const seen = new Set<string>();
  const codes = input.codigos
    .filter((c) => {
      const code = oneLine(c.codigo, 30);
      if (!code || seen.has(code)) return false;
      seen.add(code);
      return true;
    })
    .slice(0, MAX_HINT_CODES)
    .map((c) => {
      const description = c.descripcion ? oneLine(c.descripcion, MAX_DESCRIPTION) : '';
      return description ? `${oneLine(c.codigo, 30)} ${description}` : oneLine(c.codigo, 30);
    });
  if (codes.length) {
    parts.push(
      `- Códigos que este proveedor ya trajo (sirven para leer bien un dígito dudoso; copiá siempre el código como está impreso y nunca agregues un renglón por esta lista): ${codes.join(' | ')}.`,
    );
  }
  const combos = input.combos
    .slice(0, MAX_HINT_COMBOS)
    .map((c) => `${oneLine(c.codigo, 30)} ${oneLine(c.descripcion, MAX_DESCRIPTION)}`.trim());
  if (combos.length) {
    parts.push(
      `- Estos códigos son combos o packs: leé cada uno como un solo renglón, sin separarlo en productos: ${combos.join(' | ')}.`,
    );
  }
  if (parts.length === 0) return null;
  return `Lo que ya se sabe de este proveedor por sus comprobantes anteriores (es ayuda; si la hoja dice otra cosa, vale la hoja):\n${parts.join('\n')}`;
}
