import {
  CICLO_ESTADOS,
  CICLO_NEXT,
  PROYECTO_ESTADOS,
  PROYECTO_NEXT,
  cicloSiguientes,
  proyectoSiguientes,
} from './evolution-states';

describe('evolution states (Gestión de Desarrollo §5.1-§5.2)', () => {
  it('every target is a known state', () => {
    for (const t of Object.values(CICLO_NEXT).flat()) expect(CICLO_ESTADOS).toContain(t);
    for (const t of Object.values(PROYECTO_NEXT).flat()) expect(PROYECTO_ESTADOS).toContain(t);
  });

  it('finished and cancelled projects and archived cycles go nowhere', () => {
    expect(PROYECTO_NEXT.FINALIZADO).toEqual([]);
    expect(PROYECTO_NEXT.CANCELADO).toEqual([]);
    expect(cicloSiguientes('ARCHIVADO')).toEqual([]);
  });

  it('a suspended project resumes where it was, or is cancelled', () => {
    expect(proyectoSiguientes('SUSPENDIDO', 'PLANIFICADO')).toEqual(['PLANIFICADO', 'CANCELADO']);
    expect(proyectoSiguientes('SUSPENDIDO', null)).toEqual(['CANCELADO']);
  });

  it('a project only finishes from release, after validation', () => {
    const into = (target: string) =>
      PROYECTO_ESTADOS.filter((s) => PROYECTO_NEXT[s].includes(target as never));
    expect(into('FINALIZADO')).toEqual(['EN_LIBERACION']);
    expect(into('EN_LIBERACION')).toEqual(['EN_VALIDACION']);
  });

  it('a cycle is only closed from its transition', () => {
    expect(CICLO_ESTADOS.filter((s) => CICLO_NEXT[s].includes('CERRADO'))).toEqual([
      'EN_TRANSICION',
    ]);
  });
});
