import { describe, expect, it } from 'vitest';
import { presentationPayload } from '../app/utils/catalog';

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};

describe('presentationPayload', () => {
  it('builds the body with a manual price when the role may price', () => {
    const r = presentationPayload(form({ nombre: ' Pack x6 ', factorConversion: '6', codigoBarras: '', precioManual: '1000' }), { changePrices: true });
    expect(r).toEqual({ ok: true, body: { nombre: 'Pack x6', factorConversion: 6, codigoBarras: '', precioManual: 1000 } });
  });
  it('an empty price goes back to calculated', () => {
    const r = presentationPayload(form({ nombre: 'Caja', factorConversion: '12', precioManual: '' }), { changePrices: true });
    expect(r.ok && r.body.precioManual).toBeNull();
  });
  it('never sends a price when the role may not price', () => {
    const r = presentationPayload(form({ nombre: 'Caja', factorConversion: '12', precioManual: '5' }), { changePrices: false });
    expect(r.ok && 'precioManual' in r.body).toBe(false);
  });
  it('rejects a missing name or a factor that is not positive', () => {
    expect(presentationPayload(form({ nombre: '', factorConversion: '6' }), { changePrices: true }).ok).toBe(false);
    expect(presentationPayload(form({ nombre: 'X', factorConversion: '0' }), { changePrices: true }).ok).toBe(false);
  });
});
