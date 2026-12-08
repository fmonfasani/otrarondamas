/**
 * GESTION-DESARROLLO-SPEC v0.1 §5.1-§5.2 — the life of an evolution cycle and of a project. One
 * table each; nothing else decides transitions.
 */
export const CICLO_ESTADOS = [
  'PROPUESTO',
  'PLANIFICADO',
  'ACTIVO',
  'EN_TRANSICION',
  'CERRADO',
  'ARCHIVADO',
] as const;
export type CicloEstado = (typeof CICLO_ESTADOS)[number];

export const CICLO_NEXT: Readonly<Record<CicloEstado, readonly CicloEstado[]>> = {
  PROPUESTO: ['PLANIFICADO'],
  PLANIFICADO: ['ACTIVO', 'PROPUESTO'],
  ACTIVO: ['EN_TRANSICION'],
  EN_TRANSICION: ['CERRADO', 'ACTIVO'],
  CERRADO: ['ARCHIVADO'],
  ARCHIVADO: [],
};

export const PROGRAMA_ESTADOS = ['ACTIVO', 'PAUSADO', 'CERRADO'] as const;
export const PROYECTO_TIPOS = ['TRANSVERSAL', 'HORIZONTAL'] as const;
export const ENTREGABLE_ESTADOS = [
  'PENDIENTE',
  'ENTREGADO',
  'ACEPTADO',
  'RECHAZADO',
  'DESCARTADO',
] as const;

export const PROYECTO_ESTADOS = [
  'IDEA',
  'PROPUESTO',
  'EN_EVALUACION',
  'APROBADO',
  'PLANIFICADO',
  'EN_EJECUCION',
  'EN_VALIDACION',
  'EN_LIBERACION',
  'FINALIZADO',
  'CANCELADO',
  'SUSPENDIDO',
] as const;
export type ProyectoEstado = (typeof PROYECTO_ESTADOS)[number];

/**
 * Where a project can go from each state. SUSPENDIDO resumes to the state it was suspended from
 * (kept in estadoPrevio), see proyectoSiguientes.
 */
export const PROYECTO_NEXT: Readonly<Record<ProyectoEstado, readonly ProyectoEstado[]>> = {
  IDEA: ['PROPUESTO', 'CANCELADO'],
  PROPUESTO: ['EN_EVALUACION', 'CANCELADO'],
  EN_EVALUACION: ['APROBADO', 'CANCELADO'],
  APROBADO: ['PLANIFICADO', 'SUSPENDIDO', 'CANCELADO'],
  PLANIFICADO: ['EN_EJECUCION', 'SUSPENDIDO', 'CANCELADO'],
  EN_EJECUCION: ['EN_VALIDACION', 'SUSPENDIDO', 'CANCELADO'],
  EN_VALIDACION: ['EN_LIBERACION', 'EN_EJECUCION'],
  EN_LIBERACION: ['FINALIZADO', 'EN_VALIDACION'],
  FINALIZADO: [],
  CANCELADO: [],
  SUSPENDIDO: ['CANCELADO'],
};

export function proyectoSiguientes(estado: string, estadoPrevio: string | null): ProyectoEstado[] {
  const next = [...(PROYECTO_NEXT[estado as ProyectoEstado] ?? [])];
  if (estado === 'SUSPENDIDO' && estadoPrevio) next.unshift(estadoPrevio as ProyectoEstado);
  return next;
}

export function cicloSiguientes(estado: string): CicloEstado[] {
  return [...(CICLO_NEXT[estado as CicloEstado] ?? [])];
}
