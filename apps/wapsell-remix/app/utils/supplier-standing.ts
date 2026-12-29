import type { QuantityFormat } from './document-loading';

/** Plan v2 stage I: a supplier's standing, as `GET /proveedores/:id/estado` answers. */
export interface SupplierStanding {
  etapa: 'SIN_DOCUMENTOS' | 'APRENDIENDO' | 'ENTRA_SOLO';
  documentos: number;
  leidosConIa: number;
  sinCorrecciones: number;
  seguidasSinCorregir: number;
  ultimoDocumento: string | null;
  aprendido: {
    codigos: number;
    descripciones: number;
    combos: number;
    formato: { cantidad: QuantityFormat; origen: 'APRENDIDO' | 'MANUAL' } | null;
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The pill: where the supplier stands. */
export function standingPill(s: Pick<SupplierStanding, 'etapa'>): { label: string; className: string } {
  if (s.etapa === 'ENTRA_SOLO') return { label: 'Ya entra solo', className: 'ws-pill ws-pill--success' };
  if (s.etapa === 'APRENDIENDO') return { label: 'Aprendiendo', className: 'ws-pill ws-pill--secondary' };
  return { label: 'Sin documentos', className: 'ws-pill ws-pill--muted' };
}

/** How the AI readings went, in one line. */
export function readingsLine(s: SupplierStanding): string {
  if (s.documentos === 0) return 'Todavía no cargaste documentos de este proveedor.';
  const loaded = plural(s.documentos, 'documento cargado', 'documentos cargados');
  if (s.leidosConIa === 0) return `${loaded}, ninguno leído con IA.`;
  const asRead = `${s.sinCorrecciones} de ${s.leidosConIa} leídos con IA entraron sin corregir`;
  return `${loaded}. ${asRead}.`;
}

const FORMATS: Record<QuantityFormat, string> = {
  UNIDADES: 'cantidades en unidades',
  BULTOS_PUNTO_UNIDADES: 'cantidades como bultos.unidades',
  COLUMNA_UNIDAD: 'cantidades con columna de unidad',
};

/** What the system learned from this supplier, as short phrases. */
export function learnedList(s: SupplierStanding): string[] {
  const { codigos, descripciones, combos, formato } = s.aprendido;
  return [
    codigos > 0 ? plural(codigos, 'código de producto', 'códigos de producto') : null,
    descripciones > 0 ? plural(descripciones, 'descripción', 'descripciones') : null,
    combos > 0 ? plural(combos, 'combo', 'combos') : null,
    formato ? `${FORMATS[formato.cantidad]}${formato.origen === 'MANUAL' ? ' (elegido a mano)' : ''}` : null,
  ].filter((x): x is string => x !== null);
}

/** What is left for the supplier to load on its own. */
export function nextStep(s: SupplierStanding): string | null {
  if (s.etapa === 'ENTRA_SOLO') return null;
  if (s.etapa === 'SIN_DOCUMENTOS') return 'Con la primera factura aprende sus códigos y cómo escribe las cantidades.';
  const left = 3 - s.seguidasSinCorregir;
  return `Le faltan ${plural(left, 'carga', 'cargas')} seguidas sin corregir para entrar solo.`;
}
