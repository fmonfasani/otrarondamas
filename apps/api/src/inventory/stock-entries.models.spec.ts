import { wholeModels } from './stock-entries.service';

const row = (id: string, modelo = '', color = 'negra') => ({
  id,
  atributos: [
    { nombre: 'Modelo', valor: modelo },
    { nombre: 'Color', valor: color },
  ],
});
const ids = (rows: Array<{ id: string }>) => rows.map((r) => r.id);

describe('wholeModels — the count sheet never shows half a model', () => {
  it('leaves out the model and colour that continues after the limit', () => {
    const page = [row('1'), row('2', 'Vans', 'blanca'), row('3', 'Vans'), row('4', 'Vans')];
    expect(ids(wholeModels(page, row('5', 'Vans')))).toEqual(['1', '2']);
  });

  it('keeps everything when the next product is another one, or there is none', () => {
    const page = [row('1', 'Vans'), row('2', 'Vans')];
    expect(wholeModels(page, row('3', 'Croc'))).toHaveLength(2);
    expect(wholeModels(page, row('3'))).toHaveLength(2);
    expect(wholeModels(page)).toHaveLength(2);
  });

  it('a model that fills the sheet stays: an empty sheet would help nobody', () => {
    expect(wholeModels([row('1', 'Vans')], row('2', 'Vans'))).toHaveLength(1);
  });
});
