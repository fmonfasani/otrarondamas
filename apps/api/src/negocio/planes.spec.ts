import { PLANES, isPlan, planInfo } from './planes';

describe('D-PLT-03 Wapsell plans', () => {
  it('has the four plans the Owner set, smallest first, with their prices', () => {
    expect(PLANES.map((p) => [p.id, p.nombre, p.precioMensual])).toEqual([
      ['NEGOCIO', 'Negocio', 39_000],
      ['CADENA', 'Cadena', 89_000],
      ['FRANQUICIA', 'Franquicia', 499_000],
      ['HOLDING', 'Holding', null],
    ]);
  });

  it('grows in locales, team and chat groups from one plan to the next', () => {
    const [negocio, cadena, franquicia, holding] = PLANES.map((p) => p.limites);
    expect(negocio).toEqual({
      locales: 1,
      equipo: 2,
      productosPublicados: 300,
      gruposChat: 3,
      logosIA: 3,
      ajustesFotoIA: 30,
    });
    expect(cadena).toEqual({
      locales: 3,
      equipo: 5,
      productosPublicados: 2_000,
      gruposChat: 6,
      logosIA: 10,
      ajustesFotoIA: 150,
    });
    expect(franquicia).toEqual({
      locales: 10,
      equipo: 15,
      productosPublicados: null,
      gruposChat: 10,
      logosIA: 30,
      ajustesFotoIA: 500,
    });
    expect(holding).toEqual({
      locales: null,
      equipo: null,
      productosPublicados: null,
      gruposChat: null,
      logosIA: null,
      ajustesFotoIA: null,
    });
  });

  it('knows a plan by its id, and reads anything else as the smallest one', () => {
    expect(isPlan('FRANQUICIA')).toBe(true);
    expect(isPlan('franquicia')).toBe(false);
    expect(isPlan(undefined)).toBe(false);
    expect(planInfo('CADENA').nombre).toBe('Cadena');
    expect(planInfo('OTRO').id).toBe('NEGOCIO');
  });
});
