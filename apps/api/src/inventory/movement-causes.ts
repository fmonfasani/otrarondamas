import type { CausaMovimiento } from '@prisma/client';

/**
 * D-INV-04 A (Owner 2026-12-21; list 2027-01-01) — why the stock moved, in words. The other modules
 * write their own cause (sale, purchase, return, annulment, opening stock, count); a person
 * adjusting a lot by hand chooses one of ADJUSTMENT_CAUSES.
 */
export const CAUSE_LABEL: Record<CausaMovimiento, string> = {
  VENTA: 'Venta',
  COMPRA: 'Compra',
  DEVOLUCION: 'Devolución',
  ANULACION: 'Anulación',
  CARGA_INICIAL: 'Carga inicial',
  CONTEO: 'Conteo físico',
  ROTURA: 'Rotura',
  VENCIMIENTO: 'Vencimiento',
  ROBO_PERDIDA: 'Robo o pérdida',
  CONSUMO_INTERNO: 'Consumo interno',
  ERROR: 'Error de carga',
  OTRO: 'Otro',
  TRANSFERENCIA: 'Transferencia entre sucursales',
};

/** The causes of a manual adjustment. «Otro» needs the reason in words. */
export const ADJUSTMENT_CAUSES = [
  'CONTEO',
  'ROTURA',
  'VENCIMIENTO',
  'ROBO_PERDIDA',
  'CONSUMO_INTERNO',
  'ERROR',
  'OTRO',
] as const satisfies readonly CausaMovimiento[];
export type AdjustmentCause = (typeof ADJUSTMENT_CAUSES)[number];
