import { describe, expect, it } from 'vitest';
import { adoptionItems } from '../app/utils/catalog';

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
