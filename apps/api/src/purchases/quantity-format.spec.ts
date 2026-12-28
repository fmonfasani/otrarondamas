import {
  boxSizeFromDescription,
  learnFormat,
  quantityMeanings,
  unitCostOf,
  unitsOf,
} from './quantity-format';

describe('D-DOC-07 quantity formats (real documents)', () => {
  it('reads units with decimals as units: Fargo 3.000, Don Bosco 2.00, Impersur 5 Und', () => {
    expect(quantityMeanings('3.000', null).UNIDADES).toEqual({
      bultos: 0,
      sueltas: 3,
      unidades: 3,
    });
    expect(quantityMeanings('2.00', null).UNIDADES?.unidades).toBe(2);
    expect(quantityMeanings('2,00', null).UNIDADES?.unidades).toBe(2);
    expect(quantityMeanings('5 Und', null).UNIDADES?.unidades).toBe(5);
    expect(quantityMeanings('1.234,50', null).UNIDADES?.unidades).toBe(1234.5);
  });

  it('reads Junival boxes.units: 0.003 is 3 units and 1.000 is a box of 24 (CA-V03-2)', () => {
    expect(quantityMeanings('0.003', 24).BULTOS_PUNTO_UNIDADES).toEqual({
      bultos: 0,
      sueltas: 3,
      unidades: 3,
    });
    expect(quantityMeanings('1.000', 24).BULTOS_PUNTO_UNIDADES).toEqual({
      bultos: 1,
      sueltas: 0,
      unidades: 24,
    });
    expect(quantityMeanings('1.005', 12).BULTOS_PUNTO_UNIDADES?.unidades).toBe(17);
    expect(quantityMeanings('0.006', 12).BULTOS_PUNTO_UNIDADES?.unidades).toBe(6);
  });

  it('leaves the units blank when there are boxes and the box size is unknown', () => {
    expect(quantityMeanings('1.000', null).BULTOS_PUNTO_UNIDADES).toEqual({
      bultos: 1,
      sueltas: 0,
      unidades: null,
    });
    expect(quantityMeanings('0.003', null).BULTOS_PUNTO_UNIDADES?.unidades).toBe(3);
  });

  it('reads DSP two columns as boxes and units, and a written pack the same in every format', () => {
    expect(quantityMeanings('0 14', 12).COLUMNA_UNIDAD?.unidades).toBe(14);
    expect(quantityMeanings('2 3', 6).COLUMNA_UNIDAD?.unidades).toBe(15);
    expect(quantityMeanings('0 14', 12).UNIDADES).toBeNull();
    const pack = quantityMeanings('3 Caja x 12', null);
    expect(pack.UNIDADES?.unidades).toBe(36);
    expect(pack.BULTOS_PUNTO_UNIDADES?.unidades).toBe(36);
    expect(pack.COLUMNA_UNIDAD?.unidades).toBe(36);
  });

  it('reads nothing from blank, negative or zero quantities', () => {
    expect(quantityMeanings('', 12).UNIDADES).toBeNull();
    expect(quantityMeanings('-1', 12).UNIDADES).toBeNull();
    expect(quantityMeanings('0.000', 12).BULTOS_PUNTO_UNIDADES).toBeNull();
  });

  it('takes the box from the description, never a weight or a volume', () => {
    expect(boxSizeFromDescription('ANDES ORIG ROJA 1L X12')).toBe(12);
    expect(boxSizeFromDescription('SALCHICHAS X 24')).toBe(24);
    expect(boxSizeFromDescription('TAKIS INTENSE X 85G')).toBeNull();
    expect(boxSizeFromDescription('GASEOSA X 500 ML')).toBeNull();
    expect(boxSizeFromDescription('MALBEC 750')).toBeNull();
  });

  it('learns boxes.units from a load that tells it apart, and nothing from one that cannot', () => {
    expect(
      learnFormat([
        { texto: '0.003', unidades: 3, porBulto: 24 },
        { texto: '1.000', unidades: 24, porBulto: 24 },
      ]),
    ).toBe('BULTOS_PUNTO_UNIDADES');
    expect(learnFormat([{ texto: '3.000', unidades: 3, porBulto: 12 }])).toBe('UNIDADES'); // Fargo
    expect(
      learnFormat([
        { texto: '3.000', unidades: 3, porBulto: 12 },
        { texto: '0 14', unidades: 14, porBulto: 12 },
      ]),
    ).toBe('COLUMNA_UNIDAD');
    expect(learnFormat([{ texto: '20', unidades: 20, porBulto: null }])).toBe(null);
    expect(learnFormat([{ texto: '2.00', unidades: 7, porBulto: null }])).toBe(null);
  });

  it('learns units when another format reads the same line differently', () => {
    expect(learnFormat([{ texto: '2.50', unidades: 2.5, porBulto: 6 }])).toBe('UNIDADES');
    expect(learnFormat([{ texto: '2.50', unidades: 2.5, porBulto: null }])).toBe(null); // nothing else to compare
  });

  it('keeps the units of the known format, else what all agree on, else the fallback', () => {
    const junival = quantityMeanings('1.000', 24);
    expect(unitsOf(junival, 'BULTOS_PUNTO_UNIDADES', 1)).toBe(24);
    expect(unitsOf(junival, null, 1)).toBe(1);
    expect(unitsOf(junival, null, null)).toBeNull();
    expect(unitsOf(quantityMeanings('3 Caja x 12', null), null, null)).toBe(36);
    expect(unitsOf(quantityMeanings('1.000', null), 'BULTOS_PUNTO_UNIDADES', 1)).toBeNull();
  });

  it('splits a box price when only that adds up to the line amount (Delinter X12)', () => {
    expect(unitCostOf(6, 38164.04, 19082.02, 12)).toEqual({
      costo: 3180.3367,
      precioPorBulto: true,
    });
    expect(unitCostOf(24, 1042.15, 25011.63, 24)).toEqual({
      costo: 1042.15,
      precioPorBulto: false,
    });
    expect(unitCostOf(3, 2620, 7860, null)).toEqual({ costo: 2620, precioPorBulto: false });
    expect(unitCostOf(3, 2620, null, 12)).toEqual({ costo: 2620, precioPorBulto: false });
    expect(unitCostOf(5, 100, 999, 12)).toEqual({ costo: 100, precioPorBulto: false });
    expect(unitCostOf(5, null, 500, 12)).toBeNull();
  });
});
