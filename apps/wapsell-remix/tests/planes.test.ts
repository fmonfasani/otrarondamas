import { describe, expect, it } from 'vitest';
import { planLimits, planName, planPrice } from '../app/utils/planes';

describe('D-PLT-03 Wapsell plans in the panel', () => {
  it('says the price a month, or a consultar', () => {
    expect(planPrice({ precioMensual: 499000 })).toBe('$499.000 por mes');
    expect(planPrice({ precioMensual: null })).toBe('A consultar');
  });

  it('says the limits in plain words', () => {
    expect(planLimits({ limites: { locales: 1, equipo: 2, productosPublicados: 300, gruposChat: 3, logosIA: 3, ajustesFotoIA: 30 } })).toEqual([
      '1 local',
      '2 personas en el equipo',
      '300 productos publicados',
      '3 grupos de chat',
      '3 pedidos de logo o portada con IA por mes',
      '30 ajustes de fotos con IA por mes',
    ]);
    expect(planLimits({ limites: { locales: null, equipo: null, productosPublicados: null, gruposChat: null, logosIA: null, ajustesFotoIA: null } })).toEqual([
      'Locales sin límite',
      'Equipo a medida',
      'Productos sin límite',
      'Grupos de chat a medida',
      'Logos y portadas con IA a medida',
      'Ajustes de fotos con IA a medida',
    ]);
  });

  it('names a plan by its id', () => {
    expect(planName('HOLDING')).toBe('Holding');
    expect(planName('OTRO')).toBe('OTRO');
  });
});
