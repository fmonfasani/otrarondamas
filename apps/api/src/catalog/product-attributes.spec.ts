import { cleanAttributes, storedAttributes } from './product-attributes';

describe('SSD-CAT-ALTA-001: product attributes', () => {
  it('trims them and drops the ones without name or value', () => {
    expect(
      cleanAttributes([
        { nombre: ' Contenido ', valor: ' 750 cc ' },
        { nombre: 'Color', valor: '  ' },
        { nombre: '', valor: 'bordó' },
      ]),
    ).toEqual({ ok: true, atributos: [{ nombre: 'Contenido', valor: '750 cc' }] });
  });

  it('refuses a repeated name, whatever its case', () => {
    expect(
      cleanAttributes([
        { nombre: 'Color', valor: 'bordó' },
        { nombre: 'color', valor: 'rojo' },
      ]),
    ).toMatchObject({ ok: false });
  });
});

describe('storedAttributes', () => {
  it('reads the list and leaves out what is not a name with its value', () => {
    const good = { nombre: 'Contenido', valor: '750 cc' };
    expect(storedAttributes([{ ...good, otro: 1 }, null, 'x', { nombre: 'Color' }])).toEqual([
      good,
    ]);
    expect(storedAttributes({})).toEqual([]);
  });
});
