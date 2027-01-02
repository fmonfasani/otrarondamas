import { variantOf } from './product-variant';

describe('variantOf', () => {
  it('reads model, colour and size whatever their case or order', () => {
    expect(
      variantOf([
        { nombre: 'talle', valor: '38' },
        { nombre: 'MODELO', valor: ' Vans knu ' },
        { nombre: 'Color', valor: 'negra' },
      ]),
    ).toEqual({ modelo: 'Vans knu', color: 'negra', talle: '38' });
  });

  it('a model may have no colour or no size', () => {
    expect(variantOf([{ nombre: 'Modelo', valor: 'Cintos' }])).toEqual({
      modelo: 'Cintos',
      color: null,
      talle: null,
    });
  });

  it('is null without a model, or with anything that is not a list of attributes', () => {
    expect(variantOf([{ nombre: 'Color', valor: 'negra' }])).toBeNull();
    expect(variantOf([])).toBeNull();
    expect(variantOf(null)).toBeNull();
    expect(variantOf('x')).toBeNull();
  });
});
