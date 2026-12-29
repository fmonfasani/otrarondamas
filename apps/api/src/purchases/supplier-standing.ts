/**
 * Plan v2 stage I «Estado de cada proveedor»: how far the system has learned a supplier, so the
 * person sees when its documents already load on their own. Pure, so the rule is easy to test.
 */

/** Loads read with AI that must come in as read, in a row, to say a supplier «entra solo». */
export const CLEAN_STREAK = 3;

export type SupplierStage = 'SIN_DOCUMENTOS' | 'APRENDIENDO' | 'ENTRA_SOLO';

export interface StandingInput {
  /** Documents loaded from this supplier. */
  documentos: number;
  /** Corrections of each load read with AI, newest first (null loads left out). */
  lecturas: number[];
}

export interface StandingSummary {
  etapa: SupplierStage;
  documentos: number;
  leidosConIa: number;
  sinCorrecciones: number;
  /** Loads read as they were, in a row, counting from the newest. */
  seguidasSinCorregir: number;
}

export function supplierStanding(input: StandingInput): StandingSummary {
  const clean = input.lecturas.filter((n) => n === 0).length;
  let streak = 0;
  for (const n of input.lecturas) {
    if (n !== 0) break;
    streak += 1;
  }
  let etapa: SupplierStage = 'APRENDIENDO';
  if (input.documentos === 0) etapa = 'SIN_DOCUMENTOS';
  else if (streak >= CLEAN_STREAK) etapa = 'ENTRA_SOLO';
  return {
    etapa,
    documentos: input.documentos,
    leidosConIa: input.lecturas.length,
    sinCorrecciones: clean,
    seguidasSinCorregir: streak,
  };
}
