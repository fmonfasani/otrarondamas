import { describe, expect, it } from 'vitest';
import { categoryRows } from '../app/utils/categories';

describe('categoryRows', () => {
  const hierarchy = {
    familias: [
      { id: 'f2', nombre: 'Viejos', activo: false },
      { id: 'f1', nombre: 'Bebidas', activo: true },
      { id: 'f3', nombre: 'Almacén', activo: true },
    ],
    subfamilias: [
      { id: 's1', nombre: 'Gaseosas', activo: true, familiaId: 'f1' },
      { id: 's2', nombre: 'Aguas', activo: false, familiaId: 'f1' },
      { id: 's3', nombre: 'General', activo: true, familiaId: 'f3' },
    ],
  };

  it('puts active categories first, by name, and counts only active products', () => {
    const rows = categoryRows(hierarchy, [
      { subfamiliaId: 's1', activo: true },
      { subfamiliaId: 's1', activo: true },
      { subfamiliaId: 's1', activo: false },
      { subfamiliaId: 's3', activo: true },
    ]);
    expect(rows.map((r) => r.nombre)).toEqual(['Almacén', 'Bebidas', 'Viejos']);
    const drinks = rows[1];
    expect(drinks.productos).toBe(2);
    expect(drinks.subcategorias.map((s) => [s.nombre, s.productos])).toEqual([
      ['Gaseosas', 2],
      ['Aguas', 0],
    ]);
    expect(rows[2].subcategorias).toEqual([]);
  });
});
