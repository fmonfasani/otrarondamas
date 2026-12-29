import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { exceptionsOf, type StoredReading } from './supplier-document-inbox';
import { readingFailure } from './supplier-document-inbox.service';

const clean: StoredReading = {
  preciosSinIva: false,
  total: 1210,
  percepciones: 0,
  encabezado: { tipo: 'FACTURA', cuitEmisor: '30712345671' },
  receptor: 'NEGOCIO',
  proveedor: { id: 'p1', nombre: 'Delinter', activo: true },
  repetido: null,
  renglones: [
    {
      descripcion: 'Brahma 1000cc',
      cantidad: 10,
      costoUnitario: 121,
      alicuotaIva: 21,
      importe: 1210,
      impuestoInterno: null,
      producto: { nombre: 'Brahma 1 L', costo: '121.0000' },
    },
  ],
};

describe('Plan v2 stage G: revisión por excepción', () => {
  it('a document that closes has no exceptions', () => {
    expect(exceptionsOf(clean, 'CON_IVA')).toEqual([]);
    expect(exceptionsOf(null, 'CON_IVA')).toEqual([]);
  });

  it('names an unknown supplier, a third party, a repeat and a credit note', () => {
    const notes = exceptionsOf(
      {
        ...clean,
        proveedor: null,
        receptor: 'OTRO',
        repetido: { fecha: '2026-12-20' },
        encabezado: { tipo: 'NOTA_CREDITO', cuitEmisor: '30712345671' },
      },
      'CON_IVA',
    );
    expect(notes).toEqual([
      'El CUIT 30712345671 no está en tus proveedores.',
      'Es una nota de crédito o de débito: va desde la orden, en «Factura y deuda».',
      'Está a nombre de otro CUIT: decidí si va al inventario.',
      'Ya cargaste este documento el 20/12/2026.',
    ]);
  });

  it('counts lines without product or with a doubtful quantity', () => {
    const line = clean.renglones![0];
    const notes = exceptionsOf(
      {
        ...clean,
        total: 0,
        renglones: [
          { ...line, producto: null },
          { ...line, producto: null, cantidad: null },
          { ...line, combo: { id: 'c' }, producto: null },
        ],
      },
      'CON_IVA',
    );
    expect(notes).toEqual(['2 renglones sin producto.', 'Un renglón con la cantidad dudosa.']);
  });

  it('flags a cost more than 15 % away from the current one, under the business cost rule', () => {
    const line = clean.renglones![0];
    // Printed without IVA: 100 + 21 % = 121 with IVA, the same as today; net it is 100.
    const net = { ...clean, preciosSinIva: true, total: 0 };
    const at = (costoUnitario: number, costo: string) =>
      exceptionsOf(
        { ...net, renglones: [{ ...line, costoUnitario, producto: { nombre: 'B', costo } }] },
        'CON_IVA',
      );
    expect(at(100, '121')).toEqual([]);
    expect(at(120, '121')).toEqual(['Costo distinto del actual: «B» +20 %.']);
    expect(at(70, '121')).toEqual(['Costo distinto del actual: «B» −30 %.']);
    // A «responsable inscripto» keeps it net: 100 against 100.
    expect(
      exceptionsOf(
        {
          ...net,
          renglones: [{ ...line, costoUnitario: 100, producto: { nombre: 'B', costo: '100' } }],
        },
        'NETO',
      ),
    ).toEqual([]);
  });

  it('says when the lines do not add up to the printed total', () => {
    expect(exceptionsOf({ ...clean, total: 1500 }, 'CON_IVA')).toEqual([
      'La suma de los renglones no da el total impreso.',
    ]);
    // A peso of rounding is not an exception.
    expect(exceptionsOf({ ...clean, total: 1210.8 }, 'CON_IVA')).toEqual([]);
  });

  it('keeps the reason of a failed reading only when it is for the person', () => {
    expect(readingFailure(new BadRequestException('No se lee bien.'))).toBe('No se lee bien.');
    expect(
      readingFailure(
        new ServiceUnavailableException({ message: 'La IA está apagada.', code: 'X' }),
      ),
    ).toBe('La IA está apagada.');
    expect(readingFailure(new Error('ECONNRESET at 10.0.0.1'))).toBe(
      'No se pudo leer: probá de nuevo en un rato.',
    );
  });
});
