import {
  MAX_READ_LINES,
  READING_SCHEMA,
  UNION_PARAMS_LIMIT,
  unionParams,
  cleanHeader,
  cleanReading,
  ivasOf,
  netPrice,
  perceptionsOf,
} from './document-reading';
import { DocumentReadingService } from './document-reading.service';

const NO_HEADER = {
  tipo: null,
  letra: null,
  puntoVenta: null,
  numero: null,
  fecha: null,
  vencimiento: null,
  cuitEmisor: null,
  nombreEmisor: null,
  cuitReceptor: null,
  cae: null,
  caeVencimiento: null,
  notaRecepcion: null,
  fechaRecepcion: null,
};

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

describe('SSD-PROC-DOC-001 E2 — lectura de renglones con IA (D-DOC-05)', () => {
  it('keeps the schema within the union types Haiku 5.5 accepts, every property required', () => {
    expect(unionParams(READING_SCHEMA)).toBeLessThanOrEqual(UNION_PARAMS_LIMIT);
    const optional = (node: unknown): number => {
      if (!node || typeof node !== 'object') return 0;
      const n = node as {
        properties?: Record<string, unknown>;
        required?: string[];
        items?: unknown;
      };
      const own = Object.keys(n.properties ?? {}).filter((k) => !(n.required ?? []).includes(k));
      return (
        own.length +
        optional(n.items) +
        Object.values(n.properties ?? {}).reduce<number>((sum, v) => sum + optional(v), 0)
      );
    };
    expect(optional(READING_SCHEMA)).toBe(0);
  });

  it('reads "" and 0 as not printed, and SIN_IVA / CON_IVA as the prices', () => {
    const reading = cleanReading({
      legible: true,
      preciosSinIva: 'SIN_IVA',
      encabezado: { tipo: 'NO_SE', letra: '', puntoVenta: 0, numero: 0, fecha: '', cae: '' },
      renglones: [{ codigo: '', descripcion: 'TAKIS', cantidadTexto: '3', cantidad: 3 }],
    });
    expect(reading.preciosSinIva).toBe(true);
    expect(reading.encabezado).toMatchObject({
      tipo: null,
      letra: null,
      puntoVenta: null,
      numero: null,
      fecha: null,
      cae: null,
    });
    expect(reading.renglones[0].codigo).toBeNull();
    expect(cleanReading({ preciosSinIva: 'CON_IVA' }).preciosSinIva).toBe(false);
    expect(cleanReading({ preciosSinIva: 'NO_SE' }).preciosSinIva).toBeNull();
  });

  it('keeps what fits and turns the rest into null, never inventing values', () => {
    const reading = cleanReading({
      legible: true,
      preciosSinIva: true,
      total: 12345.678,
      renglones: [
        {
          codigo: ' 4432 ',
          descripcion: 'TAKIS   FUEGO 56 GR',
          cantidadTexto: '0.003',
          cantidad: null,
          precioUnitario: 1500.5,
          alicuotaIva: 21,
          importe: 4501.5,
        },
        {
          codigo: null,
          descripcion: 'Agua 2L',
          cantidadTexto: '6',
          cantidad: 6,
          precioUnitario: -3,
          alicuotaIva: 19,
          importe: 'x',
        },
        { codigo: '', descripcion: '', cantidadTexto: '1' },
        'no es un renglón',
      ],
    });
    expect(reading).toEqual({
      legible: true,
      encabezado: NO_HEADER,
      preciosSinIva: true,
      total: 12345.68,
      impuestosInternos: null,
      percepciones: null,
      netoNoGravado: null,
      exento: null,
      ivas: [],
      percepcionesDetalle: [],
      renglones: [
        {
          codigo: '4432',
          descripcion: 'TAKIS FUEGO 56 GR',
          cantidadTexto: '0.003',
          cantidad: null,
          precioUnitario: 1500.5,
          alicuotaIva: 21,
          importe: 4501.5,
          impuestoInterno: null,
          bonificacion: null,
        },
        {
          codigo: null,
          descripcion: 'Agua 2L',
          cantidadTexto: '6',
          cantidad: 6,
          precioUnitario: null,
          alicuotaIva: null,
          importe: null,
          impuestoInterno: null,
          bonificacion: null,
        },
      ],
    });
  });

  it('keeps a line discount between 0 and 100 and costs the line after it (plan v2 stage A)', () => {
    const line = (bonificacion: unknown) =>
      cleanReading({
        renglones: [
          { descripcion: 'COMBO 6UN', cantidadTexto: '1', precioUnitario: 1000, bonificacion },
        ],
      }).renglones[0].bonificacion;
    expect(line(26)).toBe(26);
    expect(line(12.345)).toBe(12.35);
    expect([line(0), line(100), line(-5), line('26'), line(null)]).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(netPrice({ precioUnitario: 1000, bonificacion: 26 })).toBe(740);
    expect(netPrice({ precioUnitario: 38164.04, bonificacion: 12.5 })).toBe(33393.535);
    expect(netPrice({ precioUnitario: 1000, bonificacion: null })).toBe(1000);
    expect(netPrice({ precioUnitario: null, bonificacion: 26 })).toBeNull();
  });

  it('is unreadable when the AI says so or brings no lines, and never throws on garbage', () => {
    expect(
      cleanReading({ legible: false, renglones: [{ descripcion: 'x', cantidadTexto: '1' }] })
        .legible,
    ).toBe(false);
    expect(cleanReading({ legible: true, renglones: [] }).legible).toBe(false);
    expect(cleanReading(null)).toEqual({
      legible: false,
      encabezado: NO_HEADER,
      preciosSinIva: null,
      total: null,
      impuestosInternos: null,
      percepciones: null,
      netoNoGravado: null,
      exento: null,
      ivas: [],
      percepcionesDetalle: [],
      renglones: [],
    });
    const many = Array.from({ length: MAX_READ_LINES + 10 }, (_, i) => ({
      descripcion: `P${i}`,
      cantidadTexto: '1',
    }));
    expect(cleanReading({ renglones: many }).renglones).toHaveLength(MAX_READ_LINES);
  });

  it('reads the header like the ARCA QR gives it, and only what fits', () => {
    expect(
      cleanHeader({
        tipo: 'FACTURA',
        letra: ' b ',
        puntoVenta: 5,
        numero: 89818,
        fecha: '2026-07-22',
        vencimiento: '2026-02-30',
        cuitEmisor: '30-71234567-1',
        nombreEmisor: '  Junival   SRL ',
        cuitReceptor: '20-12345678-0',
        cae: 'CAE 7612 3456 7890 12',
        caeVencimiento: '2026-08-01',
        notaRecepcion: '  Recibido   14/11 ',
        fechaRecepcion: '2026-11-14',
      }),
    ).toEqual({
      tipo: 'FACTURA',
      letra: 'B',
      puntoVenta: 5,
      numero: 89818,
      fecha: '2026-07-22',
      // Not a real day: null.
      vencimiento: null,
      cuitEmisor: '30712345671',
      nombreEmisor: 'Junival SRL',
      // A wrong check digit: a misread CUIT never finds a supplier.
      cuitReceptor: null,
      cae: '76123456789012',
      caeVencimiento: '2026-08-01',
      notaRecepcion: 'Recibido 14/11',
      fechaRecepcion: '2026-11-14',
    });
    expect(
      cleanHeader({ tipo: 'TICKET', letra: 'Z', puntoVenta: 0, numero: 1.5, fecha: '10/12/26' }),
    ).toEqual(NO_HEADER);
  });

  it('sends the AI only photos or a PDF, up to 5 sheets, by their bytes', () => {
    const file = (buffer: Buffer) => ({ buffer, size: buffer.length }) as Express.Multer.File;
    expect(DocumentReadingService.filesOf([file(JPEG)])).toEqual([
      { mimeType: 'image/jpeg', data: JPEG },
    ]);
    expect(() => DocumentReadingService.filesOf([])).toThrow('Elegí la foto');
    expect(() =>
      DocumentReadingService.filesOf(Array.from({ length: 6 }, () => file(JPEG))),
    ).toThrow('hasta 5 hojas');
    expect(() => DocumentReadingService.filesOf([file(Buffer.from('hola, soy texto'))])).toThrow(
      'fotos',
    );
  });
});

describe('plan v2 stage E — el pie fiscal leído con IA', () => {
  it('keeps one row per known IVA rate, with both amounts', () => {
    expect(
      ivasOf([
        { alicuota: 21, neto: 1000, iva: 210 },
        { alicuota: 10.5, neto: 200, iva: 21 },
        { alicuota: 21, neto: 5, iva: 1 },
        { alicuota: 19, neto: 10, iva: 1.9 },
        { alicuota: 27, neto: null, iva: 3 },
        'basura',
      ]),
    ).toEqual([
      { alicuota: 21, neto: 1000, iva: 210 },
      { alicuota: 10.5, neto: 200, iva: 21 },
    ]);
    expect(ivasOf(null)).toEqual([]);
  });

  it('keeps each perception with its kind and jurisdiction; an unknown kind is OTRA', () => {
    expect(
      perceptionsOf([
        { tipo: 'IIBB', jurisdiccion: ' Buenos Aires ', importe: 35.5 },
        { tipo: 'IVA', jurisdiccion: null, importe: 30 },
        { tipo: 'SELLOS', jurisdiccion: '', importe: 2 },
        { tipo: 'IVA', jurisdiccion: null, importe: 0 },
      ]),
    ).toEqual([
      { tipo: 'IIBB', jurisdiccion: 'Buenos Aires', importe: 35.5 },
      { tipo: 'IVA', jurisdiccion: null, importe: 30 },
      { tipo: 'OTRA', jurisdiccion: null, importe: 2 },
    ]);
  });
});
