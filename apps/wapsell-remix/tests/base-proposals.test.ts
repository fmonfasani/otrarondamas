import { describe, expect, it } from 'vitest';
import { proposalPayload, proposalStatus, proposalSummary } from '~/utils/base-proposals';

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  Object.entries(entries).forEach(([k, v]) => f.append(k, v));
  return f;
};

describe('F1e E5 — propuestas al catálogo base', () => {
  it('describes what travels: name, brand, barcode and packs (never a price)', () => {
    expect(
      proposalSummary({
        nombre: 'Alfajor triple',
        marca: 'Arcor',
        gtin: '7790580100018',
        categoria: 'Golosinas',
        presentaciones: [{ nombre: 'Caja x24' }],
      }),
    ).toBe('Alfajor triple · Arcor · código 7790580100018 · Caja x24');
    expect(proposalSummary({ nombre: 'Pan', marca: null, gtin: null, categoria: 'Panadería', presentaciones: [] })).toBe('Pan');
  });

  it('labels each state', () => {
    expect(proposalStatus('PENDIENTE').tone).toBe('warning');
    expect(proposalStatus('APROBADA').tone).toBe('success');
    expect(proposalStatus('RECHAZADA').label).toBe('Rechazada');
  });

  it('checks the form before the API', () => {
    expect(proposalPayload(form({}))).toEqual({ ok: false, message: 'Elegí el producto a proponer.' });
    expect(proposalPayload(form({ productoId: 'p1', comentario: '  ' }))).toEqual({ ok: true, body: { productoId: 'p1' } });
    expect(proposalPayload(form({ productoId: 'p1', comentario: ' se vende ' }))).toEqual({ ok: true, body: { productoId: 'p1', comentario: 'se vende' } });
    expect(proposalPayload(form({ productoId: 'p1', comentario: 'x'.repeat(501) })).ok).toBe(false);
  });
});
