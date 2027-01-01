/** Shapes of /reportes/rentabilidad and the pure helpers of the Rentabilidad screen (SSD-RNT-001). */

export type ProfitRow = {
  nombre: string;
  cantidad: number;
  ventas: number;
  ventasSinCosto: number;
  costo: number;
  /** Null when nothing of it has a known cost. */
  ganancia: number | null;
  margen: number | null;
};

export type ProfitProduct = ProfitRow & { productoId: string; ganancia: number };

export type ProfitabilityReport = {
  desde: string;
  hasta: string;
  dias: number;
  ventas: number;
  devoluciones: number;
  costo: number;
  costoEstimado: number;
  ganancia: number;
  margen: number | null;
  ventasSinCosto: number;
  porcentajeSinCosto: number;
  categorias: ProfitRow[];
  masGanancia: ProfitProduct[];
  aPerdida: ProfitProduct[];
  stock: {
    capital: number;
    productosSinCosto: number;
    retorno: number | null;
    cobertura: number | null;
    sinVentas: {
      productos: number;
      capital: number;
      items: Array<{ productoId: string; nombre: string; stock: number; capital: number }>;
    };
  };
};

/** «12,5 %», or a dash when there is nothing to measure. */
export const percentText = (value: number | null) =>
  value === null ? '—' : `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(value)} %`;

/** What the person must know before trusting the number (BR-RNT-04, BR-RNT-05). */
export function profitNotices(report: ProfitabilityReport, money: (n: number) => string): string[] {
  const notices: string[] = [];
  if (report.ventasSinCosto > 0) {
    notices.push(
      `${percentText(report.porcentajeSinCosto)} de lo vendido (${money(report.ventasSinCosto)}) es de productos sin costo cargado: no entra en la ganancia. Cargales el costo para verla completa.`,
    );
  }
  if (report.costoEstimado > 0) {
    notices.push(
      `${money(report.costoEstimado)} del costo es estimado: son pedidos pagados que todavía no salieron.`,
    );
  }
  return notices;
}
