import { supplierStanding } from './supplier-standing';

describe('plan v2 stage I — estado de cada proveedor', () => {
  it('has nothing to say before the first document', () => {
    expect(supplierStanding({ documentos: 0, lecturas: [] })).toMatchObject({
      etapa: 'SIN_DOCUMENTOS',
      leidosConIa: 0,
    });
  });

  it('says it loads on its own after three readings in a row that needed nothing', () => {
    expect(supplierStanding({ documentos: 6, lecturas: [0, 0, 0, 2, 0] })).toEqual({
      etapa: 'ENTRA_SOLO',
      documentos: 6,
      leidosConIa: 5,
      sinCorrecciones: 4,
      seguidasSinCorregir: 3,
    });
  });

  it('keeps learning while the newest reading needed corrections', () => {
    expect(supplierStanding({ documentos: 4, lecturas: [1, 0, 0, 0] })).toMatchObject({
      etapa: 'APRENDIENDO',
      sinCorrecciones: 3,
      seguidasSinCorregir: 0,
    });
    // Loaded by hand only: still learning, nothing read.
    expect(supplierStanding({ documentos: 2, lecturas: [] }).etapa).toBe('APRENDIENDO');
  });
});
