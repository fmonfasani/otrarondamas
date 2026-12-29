import { describe, expect, it } from 'vitest';
import { emptyFoot, footBody, footFromReading, perceptionsGap } from '../app/utils/fiscal-foot';

describe('plan v2 stage E — el pie fiscal en el panel', () => {
  it('fills the foot from the photo only while nothing was typed', () => {
    const read = {
      ivas: [{ alicuota: 21, neto: 1000, iva: 210 }],
      netoNoGravado: 5,
      exento: null,
      percepcionesDetalle: [{ tipo: 'IIBB' as const, jurisdiccion: 'Buenos Aires', importe: 35.4 }],
    };
    const filled = footFromReading(undefined, read);
    expect(filled).toEqual({
      ivas: [{ key: expect.any(String), alicuota: '21', neto: '1000', iva: '210' }],
      netoNoGravado: '5',
      exento: '',
      percepcionesDetalle: [{ key: expect.any(String), tipo: 'IIBB', jurisdiccion: 'Buenos Aires', importe: '35,4' }],
    });
    const typed = { ...emptyFoot(), exento: '9' };
    expect(footFromReading(typed, read)).toBe(typed);
    expect(footFromReading(undefined, {})).toBeUndefined();
  });

  it('sends numbers, leaves blank rows out and checks the perceptions add up', () => {
    const foot = {
      ivas: [
        { key: 'a', alicuota: '21', neto: '1.000,00', iva: '210' },
        { key: 'b', alicuota: '10,5', neto: '', iva: '' },
      ],
      netoNoGravado: '',
      exento: '10',
      percepcionesDetalle: [
        { key: 'c', tipo: 'IIBB' as const, jurisdiccion: ' CABA ', importe: '35,40' },
        { key: 'd', tipo: 'IVA' as const, jurisdiccion: '', importe: '30' },
      ],
    };
    expect(footBody(foot)).toEqual({
      ok: true,
      body: {
        ivas: [{ alicuota: 21, neto: 1000, iva: 210 }],
        exento: 10,
        percepcionesDetalle: [
          { tipo: 'IIBB', jurisdiccion: 'CABA', importe: 35.4 },
          { tipo: 'IVA', importe: 30 },
        ],
      },
    });
    // Nothing stops the load: a gap is told, and the API keeps both with a note.
    expect(perceptionsGap(foot, 100)).toContain('suman 65,4');
    expect(perceptionsGap(foot, 65.4)).toBeNull();
    expect(footBody({ ...foot, ivas: [foot.ivas[0], foot.ivas[0]] })).toMatchObject({ ok: true });
    expect(footBody({ ...foot, exento: 'abc' })).toMatchObject({ ok: false });
    expect(footBody(undefined)).toEqual({ ok: true, body: {} });
  });
});
