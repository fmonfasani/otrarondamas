import type { Reading } from '../../purchases/document-reading';
import { scoreReading, type ExpectedDocument } from './score-reading';

// A made-up remito with the shape of a real one: 3 lines, quantities written as «3.000».
const expected: ExpectedDocument = {
  encabezado: { tipo: 'REMITO', letra: 'X', puntoVenta: 1, numero: 850, fecha: '2026-12-10' },
  total: 20960,
  renglones: [
    { codigo: '515821', cantidad: 3, precioUnitario: 2620 },
    { codigo: '515274', cantidad: 3, precioUnitario: 2620 },
    { codigo: '516662', cantidad: 2, precioUnitario: 2620 },
  ],
};

const line = (codigo: string | null, cantidad: number | null, precioUnitario: number | null) => ({
  codigo,
  descripcion: 'X',
  cantidadTexto: String(cantidad),
  cantidad,
  precioUnitario,
  alicuotaIva: null,
  importe: null,
  impuestoInterno: null,
  bonificacion: null,
});

const reading = (patch: Partial<Reading>): Reading =>
  ({
    legible: true,
    encabezado: {
      tipo: 'REMITO',
      letra: 'X',
      puntoVenta: 1,
      numero: 850,
      fecha: '2026-12-10',
      vencimiento: null,
      cuitEmisor: null,
      nombreEmisor: null,
      cuitReceptor: null,
      cae: null,
      caeVencimiento: null,
      notaRecepcion: null,
      fechaRecepcion: null,
    },
    total: 20960,
    renglones: [line('515821', 3, 2620), line('515274', 3, 2620), line('516662', 2, 2620)],
    ...patch,
  }) as Reading;

describe('plan v2 stage I — juego de prueba de la lectura', () => {
  it('scores a perfect reading as all right', () => {
    expect(scoreReading(expected, reading({}))).toEqual({
      encabezado: [5, 5],
      renglones: { esperados: 3, encontrados: 3, cantidad: 3, precio: 3 },
      sobrantes: 0,
      totalBien: true,
      errores: [],
    });
  });

  it('says what was wrong: a quantity read as thousands, a missing line, an extra one, the date', () => {
    const score = scoreReading(
      expected,
      reading({
        encabezado: { ...reading({}).encabezado, fecha: '2026-10-12' },
        total: 20000,
        renglones: [line(' 515821 ', 3000, 2620), line('515274', 3, 2165.29), line('999', 1, 1)],
      }),
    );
    expect(score).toMatchObject({
      encabezado: [4, 5],
      renglones: { esperados: 3, encontrados: 2, cantidad: 1, precio: 1 },
      sobrantes: 1,
      totalBien: false,
    });
    expect(score.errores).toEqual([
      'encabezado.fecha: leyó 2026-10-12, es 2026-12-10',
      'renglón 1 (515821): cantidad 3000, es 3',
      'renglón 2 (515274): precio 2165.29, es 2620',
      'renglón 3 (516662): no lo leyó',
      'total: leyó 20000, es 20960',
    ]);
  });
});
