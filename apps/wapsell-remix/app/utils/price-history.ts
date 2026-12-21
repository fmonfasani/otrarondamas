import { formatMoney } from './format';

/** SSD-CAT-001 D-CAT-04: a line of a product's price history, as `GET /catalogo/productos/:id/historial-precios` returns it. */
export type PriceHistoryField = 'precioMinorista' | 'precioMayorista' | 'descuentoPorcentaje' | 'costo' | 'costoPromedio' | 'precioSugerido';

export type PriceHistoryLine = {
  id: string;
  fecha: string;
  accion: string;
  nombre: string;
  cambios: Array<{ campo: PriceHistoryField; antes: number | null; despues: number | null }>;
  motivo: string | null;
  persona: { id: string; nombre: string } | null;
};

export const PRICE_FIELD_LABELS: Record<PriceHistoryField, string> = {
  precioMinorista: 'Precio minorista',
  precioMayorista: 'Precio mayorista',
  descuentoPorcentaje: 'Descuento',
  costo: 'Costo',
  costoPromedio: 'Costo promedio',
  precioSugerido: 'Precio sugerido',
};

function valueText(campo: PriceHistoryField, value: number | null): string {
  if (value === null) return 'sin valor';
  return campo === 'descuentoPorcentaje' ? `${value.toLocaleString('es-AR')} %` : formatMoney(value);
}

/** «Precio minorista: $ 150 → $ 180»; a creation shows only the starting value. */
export function priceChangeText(cambio: PriceHistoryLine['cambios'][number]): string {
  const label = PRICE_FIELD_LABELS[cambio.campo] ?? cambio.campo;
  const after = valueText(cambio.campo, cambio.despues);
  if (cambio.antes === null && cambio.despues !== null) return `${label}: ${after}`;
  return `${label}: ${valueText(cambio.campo, cambio.antes)} → ${after}`;
}

/** Who made the change: their name when the viewer may see it (OR-B4-041), otherwise no name. */
export function priceChangeAuthor(line: Pick<PriceHistoryLine, 'persona'>): string {
  return line.persona?.nombre ?? 'Otra persona o el sistema';
}
