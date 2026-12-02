import { describe, expect, it } from 'vitest';
import { areaCount, areaLevel, type RoleCatalog } from '~/utils/roles';

const area: RoleCatalog['areas'][number] = {
  id: 'pedidos',
  nombre: 'Pedidos y ventas',
  permisos: [
    {
      codigo: 'ORDERS_VIEW',
      nivel: 'LEER',
      nombre: 'Ver',
      sensible: false,
      roles: ['OWNER', 'VENDEDOR'],
    },
    {
      codigo: 'SALES_CREATE',
      nivel: 'ESCRIBIR',
      nombre: 'Vender',
      sensible: false,
      roles: ['OWNER', 'VENDEDOR'],
    },
    {
      codigo: 'ORDER_CANCEL',
      nivel: 'BORRAR',
      nombre: 'Cancelar',
      sensible: true,
      roles: ['OWNER'],
    },
  ],
};

describe('Roles y permisos view (OR-B4-060 stage B)', () => {
  it('shows the highest level a role reaches in an area', () => {
    expect(areaLevel(area, 'OWNER')).toBe('BORRAR');
    expect(areaLevel(area, 'VENDEDOR')).toBe('ESCRIBIR');
    expect(areaLevel(area, 'REPARTIDOR')).toBeNull();
  });

  it('counts how many permissions of the area the role has', () => {
    expect(areaCount(area, 'VENDEDOR')).toEqual({ tiene: 2, de: 3 });
    expect(areaCount(area, 'REPARTIDOR')).toEqual({ tiene: 0, de: 3 });
  });
});
