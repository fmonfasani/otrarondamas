import { describe, expect, it } from 'vitest';
import { destinationsOf } from '../app/utils/categories';

describe('destinationsOf', () => {
  it('offers only active categories and their active subcategories, in the order of the API', () => {
    const { categories, subcategories } = destinationsOf({
      familias: [
        { id: 'f2', nombre: 'Viejos', activo: false },
        { id: 'f1', nombre: 'Bebidas', activo: true },
        { id: 'f3', nombre: 'Almacén', activo: true },
      ],
      subfamilias: [
        { id: 's0', nombre: 'General', activo: true, familiaId: 'f2' },
        { id: 's1', nombre: 'Gaseosas', activo: true, familiaId: 'f1' },
        { id: 's2', nombre: 'Aguas', activo: false, familiaId: 'f1' },
        { id: 's3', nombre: 'General', activo: true, familiaId: 'f3' },
      ],
    });
    expect(categories.map((c) => c.id)).toEqual(['f1', 'f3']);
    expect(subcategories).toEqual([
      { id: 's1', label: 'Bebidas › Gaseosas' },
      { id: 's3', label: 'Almacén › General' },
    ]);
  });
});
