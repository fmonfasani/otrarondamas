import { describe, expect, it } from 'vitest';
import { adoptionChoices, adoptionItems, destinationLabel } from '../app/utils/catalog';

const form = (entries: Array<[string, string]>) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};

describe('adoptionItems (F1e E2)', () => {
  it('takes the ticked rows with their cost and price', () => {
    expect(
      adoptionItems(form([['elegido', 'a'], ['costo-a', '1.234,5'], ['precio-a', '2000'], ['costo-b', '9'], ['precio-b', '9']])),
    ).toEqual({ ok: true, items: [{ itemId: 'a', costo: 1234.5, precioMinorista: 2000 }] });
  });
  it('refuses a ticked row without price, and nothing ticked', () => {
    const r = adoptionItems(form([['elegido', 'a'], ['nombre-a', 'Alfajor'], ['costo-a', '10'], ['precio-a', '']]));
    expect(r).toEqual({ ok: false, message: 'Poné costo y precio de «Alfajor» (sin precio no se copia).' });
    expect(adoptionItems(form([])).ok).toBe(false);
  });
});

describe('adoptionChoices (D-CATB)', () => {
  it('takes the distributor and only the categories the owner placed', () => {
    expect(
      adoptionChoices(
        form([
          ['proveedorId', 'p1'],
          ['eq-cat-0', 'Golosinas'],
          ['eq-sub-0', 'Gomitas'],
          ['eq-dest-0', 'f1:s1'],
          ['eq-cat-1', 'Golosinas'],
          ['eq-sub-1', ''],
          ['eq-dest-1', ''],
        ]),
      ),
    ).toEqual({
      proveedorId: 'p1',
      equivalencias: [{ categoria: 'Golosinas', subcategoria: 'Gomitas', familiaId: 'f1', subfamiliaId: 's1' }],
    });
    expect(adoptionChoices(form([['proveedorId', '']]))).toEqual({ equivalencias: [] });
  });
  it('says where a category goes before the owner changes it', () => {
    const base = { categoria: 'Golosinas', subcategoria: 'Gomitas', familiaId: null, subfamiliaId: null, familia: 'Golosinas', subfamilia: 'Gomitas' };
    expect(destinationLabel({ ...base, origen: 'NUEVA' })).toBe('Crear «Golosinas › Gomitas»');
    expect(destinationLabel({ ...base, origen: 'GUARDADA', familia: 'Kiosco', subfamilia: 'General' })).toBe('Kiosco (la que elegiste antes)');
  });
});
