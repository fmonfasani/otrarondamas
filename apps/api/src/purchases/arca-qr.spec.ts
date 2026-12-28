import { parseArcaQr } from './arca-qr';

/** The example of the specification, as pyafipws pyqr.py builds it. */
const sample = {
  ver: 1,
  fecha: '2020-10-13',
  cuit: 30000000007,
  ptoVta: 10,
  tipoCmp: 1,
  nroCmp: 94,
  importe: 12100,
  moneda: 'DOL',
  ctz: 65,
  tipoDocRec: 80,
  nroDocRec: 20000000001,
  tipoCodAut: 'E',
  codAut: 70417054367476,
};
const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64');

describe('parseArcaQr (D-DOC-05)', () => {
  it('reads the header of the specification example from its URL', () => {
    expect(parseArcaQr(`https://www.afip.gob.ar/fe/qr/?p=${encode(sample)}`)).toEqual({
      cuit: '30000000007',
      fecha: '2020-10-13',
      puntoVenta: 10,
      numero: 94,
      tipoComprobante: 1,
      tipo: 'FACTURA',
      letra: 'A',
      importe: 12100,
      moneda: 'DOL',
      cotizacion: 65,
      receptorDocumento: '20000000001',
      tipoAutorizacion: 'E',
      cae: '70417054367476',
    });
  });

  it('accepts the arca.gob.ar host and the bare base64', () => {
    expect(parseArcaQr(`https://www.arca.gob.ar/fe/qr/?p=${encode(sample)}`)?.numero).toBe(94);
    expect(parseArcaQr(encode(sample))?.cuit).toBe('30000000007');
  });

  it('maps B and C credit and debit notes', () => {
    expect(parseArcaQr(encode({ ...sample, tipoCmp: 8 }))).toMatchObject({
      tipo: 'NOTA_CREDITO',
      letra: 'B',
    });
    expect(parseArcaQr(encode({ ...sample, tipoCmp: 12 }))).toMatchObject({
      tipo: 'NOTA_DEBITO',
      letra: 'C',
    });
  });

  it('refuses other hosts, other receipt types and broken data', () => {
    expect(parseArcaQr(`https://example.com/fe/qr/?p=${encode(sample)}`)).toBeNull();
    expect(parseArcaQr(encode({ ...sample, tipoCmp: 91 }))).toBeNull();
    expect(parseArcaQr(encode({ ...sample, cuit: 123 }))).toBeNull();
    expect(parseArcaQr(encode({ ...sample, codAut: undefined }))).toBeNull();
    expect(parseArcaQr('WPS-ABCDEFGH')).toBeNull();
    expect(parseArcaQr('')).toBeNull();
  });
});
