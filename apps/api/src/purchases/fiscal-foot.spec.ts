import { fiscalFoot } from './supplier-documents.service';

describe('plan v2 stage E — el pie fiscal del documento', () => {
  it('keeps the IVA by rate and the perceptions one by one; their sum is the total', () => {
    const foot = fiscalFoot({
      ivas: [{ alicuota: 21, neto: 1000, iva: 210 }],
      percepcionesDetalle: [
        { tipo: 'IIBB', jurisdiccion: 'Buenos Aires', importe: 35.5 },
        { tipo: 'IVA', importe: 30 },
      ],
    });
    expect(foot.percepciones.toString()).toBe('65.5');
    expect(foot.ivas[0].alicuotaPorcentaje.toString()).toBe('21');
    expect(foot.detalle[1]).toMatchObject({ tipo: 'IVA', jurisdiccion: null });
  });

  it('without detail, the printed total is kept', () => {
    expect(fiscalFoot({ percepciones: 12.3 }).percepciones.toString()).toBe('12.3');
    expect(fiscalFoot({}).percepciones.toString()).toBe('0');
  });

  it('never stops the load: a rate twice adds up, and perceptions that do not add up keep both with a note', () => {
    const twice = fiscalFoot({
      ivas: [
        { alicuota: 21, neto: 1, iva: 0.21 },
        { alicuota: 21, neto: 2, iva: 0.42 },
      ],
    });
    expect(twice.ivas).toHaveLength(1);
    expect(twice.ivas[0].neto.toString()).toBe('3');
    const off = fiscalFoot({
      percepciones: 100,
      percepcionesDetalle: [{ tipo: 'IVA', importe: 30 }],
    });
    expect(off.percepciones.toString()).toBe('100');
    expect(off.aviso).toBe(
      'Las percepciones por tipo suman $30.00 y el total dice $100.00: revisarlas',
    );
    const close = fiscalFoot({
      percepciones: 30.01,
      percepcionesDetalle: [{ tipo: 'IVA', importe: 30 }],
    });
    expect(close.aviso).toBeNull();
  });
});
