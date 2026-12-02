import { describe, expect, it } from 'vitest';
import { areaCount, areaLevel, type Level, type RoleCatalog } from '~/utils/roles';

const perm = (codigo: string, nivel: Level, roles: string[]) => ({
  codigo,
  nivel,
  nombre: codigo,
  sensible: false,
  roles,
});
const area: RoleCatalog['areas'][number] = {
  id: 'pedidos',
  nombre: 'Pedidos y ventas',
  permisos: [
    perm('ORDERS_VIEW', 'LEER', ['OWNER', 'VENDEDOR']),
    perm('SALES_CREATE', 'ESCRIBIR', ['OWNER', 'VENDEDOR']),
    perm('ORDER_CANCEL', 'BORRAR', ['OWNER']),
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
